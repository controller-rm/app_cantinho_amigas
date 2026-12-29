import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {randomBytes,generateKeyPairSync} from "node:crypto";
import worker from "../src/index.js";
const origin="https://controller-rm.github.io",adminKey=randomBytes(32).toString("hex");
const rand=(n=32)=>randomBytes(n).toString("hex");
const publicKey=async()=>Buffer.from(await crypto.subtle.exportKey("raw",(await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"])).publicKey)).toString("base64url");
function fixture(migrated=true){
 const sq=new DatabaseSync(":memory:");sq.exec("PRAGMA foreign_keys=ON;");
 for(const f of ["0001_initial.sql","0002_v3_profiles.sql",...(migrated?["0003_v31_avatars.sql"]:[])])sq.exec(readFileSync(new URL("../migrations/"+f,import.meta.url),"utf8"));
 const wrap=(sql,args=[])=>({bind:(...xs)=>wrap(sql,xs),run:async()=>({meta:{changes:Number(sq.prepare(sql).run(...args).changes)}}),first:async()=>sq.prepare(sql).get(...args)||null,all:async()=>({results:sq.prepare(sql).all(...args)})});
 const env={APP_ORIGIN:origin,ADMIN_KEY:adminKey,DB:{prepare:sql=>wrap(sql),batch:async arr=>{sq.exec("BEGIN");try{const out=[];for(const x of arr)out.push(await x.run());sq.exec("COMMIT");return out;}catch(e){sq.exec("ROLLBACK");throw e;}}}};
 async function req(action,data={},token="",status=200,site=origin){const jobs=[];const r=await worker.fetch(new Request("https://api.example/api",{method:"POST",headers:{Origin:site,"Content-Type":"application/json","CF-Connecting-IP":"203.0.113.1",Authorization:"Bearer "+token},body:JSON.stringify({action,...data})}),env,{waitUntil:p=>jobs.push(p)});await Promise.all(jobs);const obj=await r.json();assert.equal(r.status,status,JSON.stringify(obj));return obj;}
 return {sq,env,req};
}
async function admin(req){return (await req("admin-login",{},adminKey)).token;}
async function add(req,a,nickname){const {id}=await req("admin-create",{nickname},a);const token=rand(),pub=await publicKey();const request=await req("request-access",{nickname,token,publicKey:pub});return {id,token,pub,...request};}
async function approve(req,a,p){await req("admin-approve",{request:p.request,checkCode:p.checkCode},a);assert.equal((await req("request-status",{request:p.request},p.token)).status,"approved");}
test("migração aditiva, autenticação, apelidos e autorização",async()=>{const {req,sq}=fixture();assert.equal((await req("health")).version,"3.2.0");await req("health",{},"",403,"https://evil.example");await req("admin-status",{},"",401);await req("admin-login",{},"incorrect",401);const a=await admin(req);const p=await add(req,a,"Líli");await req("admin-create",{nickname:"lili"},a,409);const reqs=(await req("admin-status",{},a)).requests;assert.equal(reqs.length,1);assert.equal(reqs[0].check_code,undefined);await req("state",{},p.token,401);assert.equal((await req("request-status",{request:p.request},p.token)).status,"pending");await req("admin-approve",{request:p.request,checkCode:"000000"},a,403);await approve(req,a,p);assert.equal((await req("state",{},p.token)).profile.nickname,"Líli");assert.notEqual(sq.prepare("SELECT token_hash FROM v3_profiles").get().token_hash,p.token);const ghost=await req("request-access",{nickname:"Desconhecida",token:rand(),publicKey:await publicKey()});assert.equal(ghost.checkCode.length,6);assert.equal((await req("admin-status",{},a)).requests.length,0);await req("admin-logout",{},a);await req("admin-status",{},a,401);});
test("convites, isolamento de terceiros, mensagens, sinais e revogação",async()=>{const {req,sq}=fixture(),a=await admin(req);const p=await add(req,a,"Lili"),q=await add(req,a,"Bia"),z=await add(req,a,"Nina");for(const x of [p,q,z])await approve(req,a,x);
 const st=await req("state",{},p.token);assert.deepEqual(st.contacts.map(c=>c.nickname),["Bia","Nina"]);const inv=await req("invite",{contact:q.id,kind:"video"},p.token);assert.equal(inv.status,"pending");const room=inv.room;assert.equal((await req("state",{},q.token)).rooms[0].other_name,"Lili");await req("accept",{room},p.token,403);await req("accept",{room},z.token,410);await req("messages",{room,cursor:0},q.token,403);await req("accept",{room},q.token);const s=await req("state",{},p.token);assert.equal(s.rooms[0].status,"open");assert.equal(s.rooms[0].other_key,q.pub);
 await req("send",{room,kind:"message",body:"texto claro"},p.token,400);const body=rand(12)+"."+rand(30);await req("send",{room,kind:"message",body},p.token);assert.equal((await req("state",{},q.token)).rooms[0].unread,1);const events=(await req("messages",{room,cursor:0},q.token)).events;assert.equal(events[0].body,body);await req("messages",{room,cursor:events[0].id},q.token);assert.equal((await req("state",{},q.token)).rooms[0].unread,0);await req("send",{room,kind:"signal",body},q.token);assert.equal((await req("state",{},p.token)).signals.length,1);assert.equal((await req("ice",{room},p.token)).relay,false);await req("messages",{room,cursor:0},z.token,410);await req("close",{room},p.token);assert.equal(sq.prepare("SELECT COUNT(*) n FROM v3_events").get().n,0);await req("admin-disable",{profile:q.id},a);await req("state",{},q.token,401);await req("invite",{contact:q.id,kind:"chat"},p.token,403);});
test("troca de aparelho, recusa e fim de sessão",async()=>{const {req}=fixture(),a=await admin(req);const p=await add(req,a,"Lili");await approve(req,a,p);const t=rand(),r=await req("request-access",{nickname:"Lili",token:t,publicKey:await publicKey()});await req("admin-reject",{request:r.request},a);assert.equal((await req("request-status",{request:r.request},t)).status,"rejected");const t2=rand(),r2=await req("request-access",{nickname:"Lili",token:t2,publicKey:await publicKey()});await approve(req,a,{...r2,token:t2});await req("state",{},p.token,401);await req("state",{},t2);await req("admin-revoke",{profile:p.id},a);await req("state",{},t2,401);});
test("Web Push: configuração, endpoint permitido, VAPID válido e envio",async()=>{const {req,env}=fixture(),a=await admin(req);const p=await add(req,a,"Lili"),q=await add(req,a,"Bia");await approve(req,a,p);await approve(req,a,q);assert.equal((await req("push-config",{},q.token)).enabled,false);
 const {privateKey,publicKey:pub}=generateKeyPairSync("ec",{namedCurve:"prime256v1"});env.PUSH_PRIVATE_JWK=JSON.stringify(privateKey.export({format:"jwk"}));const config=await req("push-config",{},q.token);assert.equal(config.publicKey.length,87);await req("push-register",{endpoint:"https://attacker.test/send"},q.token,400);await req("push-register",{endpoint:"https://fcm.googleapis.com/fcm/send/test"},q.token);
 const old=globalThis.fetch;let sent=0;globalThis.fetch=async(url,opts)=>{sent++;assert.equal(url,"https://fcm.googleapis.com/fcm/send/test");const token=opts.headers.Authorization.match(/vapid t=(.+), k=/)[1];const [h,p,s]=token.split(".");const key=await crypto.subtle.importKey("jwk",pub.export({format:"jwk"}),{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);assert.equal(await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,Buffer.from(s,"base64url"),Buffer.from(h+"."+p)),true);assert.equal(JSON.parse(Buffer.from(p,"base64url")).aud,"https://fcm.googleapis.com");assert.equal(opts.body,undefined);return new Response(null,{status:201});};
 try{await req("invite",{contact:q.id,kind:"chat"},p.token);assert.equal(sent,1);}finally{globalThis.fetch=old;}});
test("limpeza agendada",async()=>{const {req,sq,env}=fixture(),a=await admin(req),p=await add(req,a,"Lili"),q=await add(req,a,"Bia");await approve(req,a,p);await approve(req,a,q);const r=await req("invite",{contact:q.id,kind:"chat"},p.token);await req("accept",{room:r.room},q.token);await req("send",{room:r.room,kind:"message",body:rand(12)+"."+rand(32)},p.token);sq.exec("UPDATE v3_rooms SET expires=0");const jobs=[];await worker.scheduled({},env,{waitUntil:p=>jobs.push(p)});await Promise.all(jobs);assert.equal(sq.prepare("SELECT COUNT(*) n FROM v3_rooms").get().n,0);assert.equal(sq.prepare("SELECT COUNT(*) n FROM v3_events").get().n,0);});
test("V3.1: migração preserva aparelhos V3 já autorizados, mensagens e escolhidos",async()=>{
 const {req,sq}=fixture(false);
 const token=rand(),peerToken=rand(),p=rand(16),q=rand(16),room=rand(16),pub=await publicKey(),peerPub=await publicKey(),now=Date.now();
 const hash=async t=>Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t))).toString("hex");
 const insert=sq.prepare("INSERT INTO v3_profiles(id,nickname,nickname_key,enabled,token_hash,public_key,linked_at,last_seen,created_at) VALUES(?,?,?,1,?,?,?,?,?)");
 insert.run(p,"Lili","lili",await hash(token),pub,now,now,now);insert.run(q,"Bia","bia",await hash(peerToken),peerPub,now,now,now);
 sq.prepare("INSERT INTO v3_rooms(id,pair_key,from_id,to_id,invite_kind,status,created_at,expires) VALUES(?,?,?,?,'chat','open',?,?)").run(room,[p,q].sort().join(":"),p,q,now,now+86400000);
 const body=rand(12)+"."+rand(32);sq.prepare("INSERT INTO v3_events(room_id,sender_id,kind,body,created_at) VALUES(?,?,'message',?,?)").run(room,p,body,now);
 sq.prepare("INSERT INTO v3_push(profile_id,endpoint,updated_at) VALUES(?,?,?)").run(p,"https://fcm.googleapis.com/fcm/send/preserved",now);
 const adminSession=await admin(req);
 sq.exec(readFileSync(new URL("../migrations/0003_v31_avatars.sql",import.meta.url),"utf8"));
 const initial=await req("state",{},token);assert.equal(initial.profile.nickname,"Lili");assert.equal(initial.profile.avatar,null);assert.equal(initial.rooms[0].id,room);assert.equal(initial.rooms[0].other_key,peerPub);
 assert.equal((await req("messages",{room,cursor:0},peerToken)).events[0].body,body);
 assert.equal(sq.prepare("SELECT endpoint FROM v3_push WHERE profile_id=?").get(p).endpoint,"https://fcm.googleapis.com/fcm/send/preserved");
 assert.equal((await req("admin-status",{},adminSession)).profiles.length,2);
 await req("set-avatar",{avatar:16},token);
 const peerState=await req("state",{},peerToken);assert.equal(peerState.contacts.find(x=>x.id===p).avatar,16);assert.equal(peerState.rooms[0].other_avatar,16);
 assert.equal((await req("state",{},token)).profile.avatar,16);
 assert.equal((await req("admin-status",{},adminSession)).profiles.find(x=>x.id===p).avatar,16);
 assert.equal((await req("messages",{room,cursor:0},peerToken)).events[0].body,body);
});
test("V3.1: avatar restrito às 20 opções, salvo somente no próprio perfil",async()=>{
 const {req,sq}=fixture(),a=await admin(req),p=await add(req,a,"Lili"),q=await add(req,a,"Bia");await approve(req,a,p);await approve(req,a,q);
 for(const v of [0,21,-1,1.5,"2",null,{},["1"]])await req("set-avatar",{avatar:v},p.token,400);
 await req("set-avatar",{avatar:5},"",401);
 await req("set-avatar",{avatar:1,profile:q.id},p.token);
 assert.equal((await req("state",{},p.token)).profile.avatar,1);
 assert.equal((await req("state",{},q.token)).profile.avatar,null);
 await req("set-avatar",{avatar:20},p.token);
 assert.equal((await req("state",{},p.token)).profile.avatar,20);
 await req("admin-revoke",{profile:p.id},a);await req("set-avatar",{avatar:2},p.token,401);
 assert.equal(sq.prepare("SELECT avatar FROM v3_profiles WHERE id=?").get(p.id).avatar,20);
});
test("V3.2: ID da última mensagem recebida é estável ao ler, ignora mensagens próprias e sinalização",async()=>{
 const {req}=fixture(),a=await admin(req),p=await add(req,a,"Lili"),q=await add(req,a,"Bia");
 await approve(req,a,p);await approve(req,a,q);
 const {room}=await req("invite",{contact:q.id,kind:"chat"},p.token);await req("accept",{room},q.token);
 const body=rand(12)+"."+rand(32);const read=async x=>(await req("state",{},x.token)).rooms[0];
 assert.equal((await read(p)).latest_incoming_id,0);
 await req("send",{room,kind:"message",body},p.token);
 const first=(await read(q)).latest_incoming_id;assert.ok(first>0);assert.equal((await read(p)).latest_incoming_id,0);
 await req("messages",{room,cursor:first},q.token);assert.equal((await read(q)).unread,0);assert.equal((await read(q)).latest_incoming_id,first);
 await req("send",{room,kind:"signal",body},p.token);assert.equal((await read(q)).latest_incoming_id,first);
 await req("send",{room,kind:"message",body},q.token);assert.equal((await read(q)).latest_incoming_id,first);assert.ok((await read(p)).latest_incoming_id>first);
 await req("send",{room,kind:"message",body},p.token);assert.ok((await read(q)).latest_incoming_id>first);
});
