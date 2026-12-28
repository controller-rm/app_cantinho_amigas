import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import worker from "../src/index.js";
const rand=n=>randomBytes(n||32).toString("hex");
const ORIGIN="https://responsavel.github.io", API="https://worker.example/api";
const key=rand();
function fixture(){
 const sq=new DatabaseSync(":memory:"); sq.exec("PRAGMA foreign_keys=ON;");
 sq.exec(readFileSync(new URL("../migrations/0001_initial.sql",import.meta.url),"utf8"));
 function wrap(sql,args=[]){
  return {bind:(...xs)=>wrap(sql,xs),run:async()=>({meta:{changes:Number(sq.prepare(sql).run(...args).changes)}}),first:async()=>sq.prepare(sql).get(...args)||null,all:async()=>({results:sq.prepare(sql).all(...args)})};
 }
 const DB={prepare:sql=>wrap(sql),batch:async arr=>{
  sq.exec("BEGIN");
  try{const out=[];for(const st of arr)out.push(await st.run());sq.exec("COMMIT");return out;}catch(e){sq.exec("ROLLBACK");throw e;}
 }};
 const env={DB,APP_ORIGIN:ORIGIN,ADMIN_KEY:key};
 async function req(action,data={},token=null,expected=200,origin=ORIGIN){
  const headers={"Origin":origin,"Content-Type":"application/json","CF-Connecting-IP":"203.0.113.1"};if(token)headers.Authorization="Bearer "+token;
  const res=await worker.fetch(new Request(API,{method:"POST",headers,body:JSON.stringify({action,...data})}),env);
  const json=await res.json();assert.equal(res.status,expected,JSON.stringify(json));
  if(origin===ORIGIN){assert.equal(res.headers.get("Access-Control-Allow-Origin"),ORIGIN);assert.equal(res.headers.get("Cache-Control"),"no-store");}
  return json;
 }
 return {sq,env,req};
}
test("CORS, painel e autenticação exigidos",async()=>{
 const {req,env}=fixture();
 await req("health",{},null,403,"https://terceiro.example");
 const options=await worker.fetch(new Request(API,{method:"OPTIONS",headers:{Origin:ORIGIN}}),env);
 assert.equal(options.status,204); assert.equal(options.headers.get("Access-Control-Allow-Origin"),ORIGIN);
 assert.equal((await req("health")).version,"2.0.0");
 await req("admin-status",{},null,401);await req("admin-status",{},"senha-fraca",401);
 const status=await req("admin-status",{},key);assert.equal(status.devices.length,2);
 await req("device-status",{},rand(),401);
});
test("ativação única de dois aparelhos, aprovação e convite restrito, mensagem e sinalização",async()=>{
 const {sq,req}=fixture();
 const c1=(await req("admin-new",{slot:1},key)).code;
 const c2=(await req("admin-new",{slot:2},key)).code;
 await req("admin-new",{slot:3},key,400);
 const t1=rand(),t2=rand(),t3=rand();
 assert.equal((await req("enroll",{code:c1,token:t1})).slot,1);
 assert.equal((await req("enroll",{code:c1,token:t1})).slot,1); // retry idempotente
 await req("enroll",{code:c1,token:t3},null,403);
 assert.equal((await req("enroll",{code:c2,token:t2})).slot,2);
 await req("enroll",{code:c2,token:t3},null,403);
 assert.equal((await req("device-status",{},t1)).otherLinked,true);
 assert.equal(sq.prepare("SELECT COUNT(*) AS n FROM devices WHERE token_hash IS NOT NULL").get().n,2);
 assert.notEqual(sq.prepare("SELECT token_hash FROM devices WHERE slot=1").get().token_hash,t1);
 const invite=rand(), created=await req("create",{nickname:"Amiga A",invite},t1);
 const room=created.id;
 await req("create",{nickname:"Amiga B",invite:rand()},t2,409);
 await req("poll",{room,cursor:0},t2,403);
 await req("join",{room,nickname:"Amiga B",invite:rand()},t2,403);
 await req("join",{room,nickname:"Amiga A",invite},t1,409);
 await req("join",{room,nickname:"Amiga B",invite},t3,401);
 await req("join",{room,nickname:"Amiga B",invite},t2);
 const before=await req("poll",{room,cursor:0},t1);assert.equal(before.room.guest,"Amiga B");assert.equal(before.room.approved,false);
 const body=rand(12)+"."+rand(30);
 await req("send",{room,kind:"message",body},t2,403);
 await req("ice",{room},t2,403);
 await req("approve",{room},t2,403);
 await req("approve",{room},t1);
 const guest=await req("poll",{room,cursor:0},t2);assert.equal(guest.room.approved,true);
 await req("send",{room,kind:"message",body:"texto em claro"},t1,400);
 await req("send",{room,kind:"message",body},t1);
 const received=await req("poll",{room,cursor:0},t2);
 assert.equal(received.events.length,1);assert.equal(received.events[0].body,body);
 await req("send",{room,kind:"signal",body:rand(12)+"."+rand(50)},t2);
 const after=await req("poll",{room,cursor:received.events[0].id},t1);assert.equal(after.events.length,1);assert.equal(after.events[0].kind,"signal");
 assert.equal((await req("ice",{room},t1)).relay,false);
 await req("close",{room},t2);
 await req("poll",{room,cursor:0},t1,410);
 assert.equal(sq.prepare("SELECT COUNT(*) AS n FROM events").get().n,0);
});
test("convite recusado, rotação, revogação e expiração",async()=>{
 const {sq,env,req}=fixture();
 const a=rand(),b=rand();
 await req("enroll",{code:(await req("admin-new",{slot:1},key)).code,token:a});
 await req("enroll",{code:(await req("admin-new",{slot:2},key)).code,token:b});
 const old=rand(),fresh=rand(),r=(await req("create",{nickname:"A",invite:old},a)).id;
 await req("join",{room:r,invite:old,nickname:"B"},b);
 // Uma visitante pendente pode retirar o pedido, sem destruir a sala.
 assert.equal((await req("close",{room:r},b)).withdrawn,true);
 assert.equal((await req("poll",{room:r,cursor:0},a)).room.guest,null);
 await req("join",{room:r,invite:old,nickname:"B"},b);
 await req("reject",{room:r,invite:fresh},a);
 await req("poll",{room:r,cursor:0},b,403);
 await req("join",{room:r,invite:old,nickname:"B"},b,403);
 await req("join",{room:r,invite:fresh,nickname:"B"},b);
 await req("approve",{room:r},a);
 await req("send",{room:r,kind:"message",body:rand(12)+"."+rand(30)},a);
 // Revogar um aparelho invalida seu token e encerra a conversa.
 await req("admin-revoke",{slot:2},key);
 await req("device-status",{},b,401);
 assert.equal(sq.prepare("SELECT COUNT(*) AS n FROM rooms").get().n,0);
 assert.equal(sq.prepare("SELECT COUNT(*) AS n FROM events").get().n,0);
 const r2=(await req("create",{nickname:"A",invite:rand()},a)).id;
 sq.prepare("UPDATE rooms SET expires=? WHERE id=?").run(Date.now()-1,r2);
 await req("poll",{room:r2,cursor:0},a,410);
 let completion;await worker.scheduled({},env,{waitUntil:p=>completion=p});await completion;
 assert.equal(sq.prepare("SELECT COUNT(*) AS n FROM rooms").get().n,0);
});
