// Cantinho das Amigas — V3.0, Cloudflare Worker (sem dependências de runtime).
const DAY=86400000, MIN=60000, REQ_TTL=30*MIN, ADMIN_TTL=8*60*MIN;
const STUN=[{urls:["stun:stun.cloudflare.com:3478","stun:stun.l.google.com:19302"]}];
const enc=new TextEncoder();
const hex=a=>Array.from(a,v=>v.toString(16).padStart(2,"0")).join("");
const rnd=(n=32)=>hex(crypto.getRandomValues(new Uint8Array(n)));
const digest=async s=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))));
const ishex=(s,n=64)=>typeof s==="string"&&s.length===n&&/^[a-f0-9]+$/.test(s);
const b64=a=>{let str="";for(let i=0;i<a.length;i++)str+=String.fromCharCode(a[i]);return btoa(str).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");};
const un64=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")+"=".repeat((4-s.length%4)%4)),v=>v.charCodeAt(0));
const safe=(message,status=400)=>Object.assign(Error(message),{status});
const equal=(a,b)=>{if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;};
const nickname=s=>typeof s==="string"?s.normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g,"").trim().replace(/\s+/g," ").slice(0,28):"";
const nickKey=s=>nickname(s).normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR");
const bearer=req=>(req.headers.get("Authorization")||"").replace(/^Bearer /i,"");
const ip=req=>String(req.headers.get("CF-Connecting-IP")||"local");
function origins(env){return String(env.APP_ORIGIN||"").split(",").map(s=>s.trim()).filter(s=>{try{const u=new URL(s);return u.origin===s&&(u.protocol==="https:"||["localhost","127.0.0.1"].includes(u.hostname));}catch{return false;}});}
function response(origin,obj,status=200){const h={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Vary":"Origin"};if(origin)Object.assign(h,{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Max-Age":"600"});return new Response(status===204?null:JSON.stringify(obj),{status,headers:h});}
async function rate(db,key,limit,window,now){
 const bucket=Math.floor(now/window),k=await digest(key+"|"+bucket);
 const r=await db.prepare("INSERT INTO v3_rate(k,hits,expires) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET hits=hits+1 RETURNING hits").bind(k,(bucket+1)*window).first();
 if(!r||r.hits>limit)throw safe("Muitas tentativas. Aguarde um momento.",429);
}
async function purge(db,now){
 await db.batch([
  db.prepare("DELETE FROM v3_events WHERE room_id IN(SELECT id FROM v3_rooms WHERE expires<=?)").bind(now),
  db.prepare("DELETE FROM v3_reads WHERE room_id IN(SELECT id FROM v3_rooms WHERE expires<=?)").bind(now),
  db.prepare("DELETE FROM v3_rooms WHERE expires<=?").bind(now),
  db.prepare("DELETE FROM v3_requests WHERE expires<=?").bind(now),
  db.prepare("DELETE FROM v3_admin_sessions WHERE expires<=?").bind(now),
  db.prepare("DELETE FROM v3_rate WHERE expires<=?").bind(now),
  // A infraestrutura antiga é mantida, mas seus dados temporários seguem expirando.
  db.prepare("DELETE FROM events WHERE room_id IN(SELECT id FROM rooms WHERE expires<=?)").bind(now),
  db.prepare("DELETE FROM rooms WHERE expires<=?").bind(now),
  db.prepare("DELETE FROM rate_limits WHERE expires<=?").bind(now),
  db.prepare("UPDATE devices SET enrollment_hash=NULL,enrollment_expires=NULL WHERE enrollment_expires<=?").bind(now)
 ]);
}
async function validPublicKey(v){if(typeof v!=="string"||v.length!==87||!/^[-_A-Za-z0-9]+$/.test(v))return false;try{const raw=un64(v);if(raw.length!==65||raw[0]!==4)return false;await crypto.subtle.importKey("raw",raw,{name:"ECDH",namedCurve:"P-256"},false,[]);return true;}catch{return false;}}
async function user(req,env,now){
 const token=bearer(req);if(!ishex(token))throw safe("Acesse com seu apelido.",401);
 const u=await env.DB.prepare("SELECT * FROM v3_profiles WHERE enabled=1 AND token_hash=?").bind(await digest(token)).first();
 if(!u)throw safe("O acesso deste aparelho foi desautorizado. Peça ajuda ao responsável.",401);
 if(now-(u.last_seen||0)>10000){await env.DB.prepare("UPDATE v3_profiles SET last_seen=? WHERE id=? AND token_hash=? AND enabled=1").bind(now,u.id,u.token_hash).run();}
 return u;
}
async function admin(req,env,now){
 const token=bearer(req);if(!ishex(token)||!env.ADMIN_KEY||env.ADMIN_KEY.length<32)throw safe("Entre na área dos responsáveis.",401);
 const s=await env.DB.prepare("SELECT * FROM v3_admin_sessions WHERE token_hash=? AND expires>?").bind(await digest(token),now).first();
 if(!s||!equal(s.key_hash,await digest(env.ADMIN_KEY)))throw safe("Sua sessão terminou. Entre novamente.",401);
 return s;
}
const profileRoomWhere="(from_id=? OR to_id=?)";
function clearProfile(db,id,request=null,now=0){
 const roomIds="SELECT id FROM v3_rooms WHERE from_id=? OR to_id=?";
 const guard=request?" AND EXISTS(SELECT 1 FROM v3_requests q JOIN v3_profiles p ON p.id=q.profile_id WHERE q.id=? AND q.state='pending' AND q.expires>? AND p.enabled=1)":"";
 const extra=request?[request,now]:[];
 return [db.prepare("DELETE FROM v3_events WHERE room_id IN("+roomIds+")"+guard).bind(id,id,...extra),
 db.prepare("DELETE FROM v3_reads WHERE room_id IN("+roomIds+")"+guard).bind(id,id,...extra),
 db.prepare("DELETE FROM v3_rooms WHERE "+profileRoomWhere+guard).bind(id,id,...extra),
 db.prepare("DELETE FROM v3_push WHERE profile_id=?"+guard).bind(id,...extra)];
}
async function adminAction(req,env,b,now){
 const db=env.DB;
 if(b.action==="admin-login"){
  if(typeof env.ADMIN_KEY!=="string"||env.ADMIN_KEY.length<32)throw safe("O responsável precisa configurar ADMIN_KEY.",503);
  await rate(db,"admin-login:"+ip(req),10,MIN,now);
  const provided=bearer(req);
  if(provided.length>256||!equal(await digest(provided),await digest(env.ADMIN_KEY)))throw safe("Chave administrativa incorreta.",401);
  const token=rnd();await db.prepare("INSERT INTO v3_admin_sessions(token_hash,key_hash,expires) VALUES(?,?,?)").bind(await digest(token),await digest(env.ADMIN_KEY),now+ADMIN_TTL).run();
  return {token,expires:now+ADMIN_TTL};
 }
 const a=await admin(req,env,now);
 if(b.action==="admin-logout"){await db.prepare("DELETE FROM v3_admin_sessions WHERE token_hash=?").bind(a.token_hash).run();return {ok:true};}
 if(b.action==="admin-status"){
  const {results:profiles}=await db.prepare("SELECT id,nickname,avatar,enabled,linked_at,last_seen,token_hash IS NOT NULL AS linked FROM v3_profiles ORDER BY nickname_key").all();
  const {results:requests}=await db.prepare("SELECT r.id,r.profile_id,r.created_at,r.expires,p.nickname,p.token_hash IS NOT NULL AS replacement FROM v3_requests r JOIN v3_profiles p ON p.id=r.profile_id WHERE r.state='pending' AND r.expires>? AND p.enabled=1 ORDER BY r.created_at DESC").bind(now).all();
  const count=await db.prepare("SELECT COUNT(*) AS n FROM v3_rooms WHERE expires>? AND status='open'").bind(now).first();
  return {profiles,requests,openRooms:count.n,pushReady:pushReady(env),hasTurn:!!(env.TURN_KEY_ID&&env.TURN_KEY_API_TOKEN)};
 }
 if(b.action==="admin-create"){
  const n=nickname(b.nickname),k=nickKey(n);if(n.length<2||!k)throw safe("Informe um apelido com pelo menos 2 caracteres.");
  const count=await db.prepare("SELECT COUNT(*) AS n FROM v3_profiles").first();if(count.n>=30)throw safe("Limite de 30 perfis desta família.",409);
  const id=rnd(16);const out=await db.prepare("INSERT OR IGNORE INTO v3_profiles(id,nickname,nickname_key,created_at) VALUES(?,?,?,?)").bind(id,n,k,now).run();
  if(!out.meta.changes)throw safe("Já existe uma amiguinha com esse apelido.",409);return {ok:true,id};
 }
 if(b.action==="admin-approve"||b.action==="admin-reject"){
  if(!ishex(b.request,32))throw safe("Pedido inválido.");
  const r=await db.prepare("SELECT r.*,p.enabled FROM v3_requests r JOIN v3_profiles p ON p.id=r.profile_id WHERE r.id=? AND r.state='pending' AND r.expires>?").bind(b.request,now).first();
  if(!r||!r.enabled)throw safe("Este pedido não está mais disponível.",410);
  if(b.action==="admin-reject"){await db.prepare("UPDATE v3_requests SET state='rejected' WHERE id=? AND state='pending'").bind(r.id).run();return {ok:true};}
  // A conferência do código na tela da criança impede aprovar um pedido desconhecido.
  if(typeof b.checkCode!=="string"||!equal(b.checkCode.trim().toUpperCase(),r.check_code))throw safe("Confira o código exibido no aparelho da criança.",403);
  const result=await db.batch([
   ...clearProfile(db,r.profile_id,r.id,now),
   db.prepare("UPDATE v3_profiles SET token_hash=?,public_key=?,linked_at=?,last_seen=? WHERE id=? AND enabled=1 AND EXISTS(SELECT 1 FROM v3_requests WHERE id=? AND state='pending' AND expires>?)").bind(r.token_hash,r.public_key,now,now,r.profile_id,r.id,now),
   db.prepare("UPDATE v3_requests SET state=CASE WHEN id=? THEN 'approved' ELSE 'rejected' END WHERE profile_id=? AND state='pending' AND EXISTS(SELECT 1 FROM v3_profiles WHERE id=? AND token_hash=? AND enabled=1)").bind(r.id,r.profile_id,r.profile_id,r.token_hash)
  ]);
  if(!result[4].meta.changes)throw safe("Este pedido não está mais disponível.",410);
  return {ok:true};
 }
 if(b.action==="admin-close-all"){
  await db.batch([db.prepare("DELETE FROM v3_events"),db.prepare("DELETE FROM v3_reads"),db.prepare("DELETE FROM v3_rooms")]);return {ok:true};
 }
 if(["admin-revoke","admin-disable","admin-enable","admin-rename","admin-delete"].includes(b.action)){
  if(!ishex(b.profile,32))throw safe("Perfil inválido.");
  const p=await db.prepare("SELECT * FROM v3_profiles WHERE id=?").bind(b.profile).first();if(!p)throw safe("Perfil não encontrado.",404);
  if(b.action==="admin-enable"){await db.prepare("UPDATE v3_profiles SET enabled=1 WHERE id=?").bind(p.id).run();return {ok:true};}
  if(b.action==="admin-rename"){
   const n=nickname(b.nickname),k=nickKey(n);if(n.length<2||!k)throw safe("Apelido inválido.");
   const other=await db.prepare("SELECT id FROM v3_profiles WHERE nickname_key=? AND id<>?").bind(k,p.id).first();if(other)throw safe("Apelido já cadastrado.",409);
   await db.prepare("UPDATE v3_profiles SET nickname=?,nickname_key=? WHERE id=?").bind(n,k,p.id).run();return {ok:true};
  }
  await db.batch([...clearProfile(db,p.id),
   db.prepare("DELETE FROM v3_requests WHERE profile_id=?").bind(p.id),
   b.action==="admin-delete"?db.prepare("DELETE FROM v3_profiles WHERE id=?").bind(p.id):db.prepare("UPDATE v3_profiles SET token_hash=NULL,public_key=NULL,linked_at=NULL,last_seen=NULL,enabled=? WHERE id=?").bind(b.action==="admin-disable"?0:p.enabled,p.id)
  ]);
  return {ok:true};
 }
 throw safe("Operação administrativa inválida.",404);
}
async function loginRequest(req,env,b,now){
 const db=env.DB;await rate(db,"request-ip:"+ip(req),12,MIN,now);
 if(!ishex(b.token)||!(await validPublicKey(b.publicKey)))throw safe("Não foi possível preparar o acesso.");
 const n=nickKey(b.nickname);if(n.length<2)throw safe("Digite seu apelido.");
 const hash=await digest(b.token);
 const existing=await db.prepare("SELECT id,check_code,expires FROM v3_requests WHERE token_hash=? AND expires>?").bind(hash,now).first();
 if(existing)return {request:existing.id,checkCode:existing.check_code,expires:existing.expires};
 const p=await db.prepare("SELECT id FROM v3_profiles WHERE enabled=1 AND nickname_key=?").bind(n).first();
 const id=rnd(16),code=rnd(3).toUpperCase(),expires=now+REQ_TTL;
 // Não informa publicamente se um apelido pertence à família.
 if(!p)return {request:id,checkCode:code,expires};
 await rate(db,"request-profile:"+p.id,8,60*MIN,now);
 const count=await db.prepare("SELECT COUNT(*) AS n FROM v3_requests WHERE profile_id=? AND state='pending' AND expires>?").bind(p.id,now).first();
 if(count.n>=5)throw safe("Peça ao responsável para verificar os pedidos de acesso.",429);
 await db.prepare("INSERT INTO v3_requests(id,profile_id,token_hash,public_key,check_code,created_at,expires) VALUES(?,?,?,?,?,?,?)").bind(id,p.id,hash,b.publicKey,code,now,expires).run();
 return {request:id,checkCode:code,expires};
}
async function requestStatus(req,env,b,now){
 const token=bearer(req);if(!ishex(token)||!ishex(b.request,32))throw safe("Solicitação inválida.",401);
 const hash=await digest(token);
 const p=await env.DB.prepare("SELECT id,nickname,avatar FROM v3_profiles WHERE enabled=1 AND token_hash=?").bind(hash).first();
 if(p)return {status:"approved",profile:p};
 const r=await env.DB.prepare("SELECT state,expires FROM v3_requests WHERE id=? AND token_hash=?").bind(b.request,hash).first();
 if(r&&r.state==="rejected")return {status:"rejected"};
 if(r&&r.expires<=now)return {status:"expired"};
 return {status:"pending"};
}
function pushPublic(env){
 try{const j=JSON.parse(env.PUSH_PRIVATE_JWK);if(j.kty!=="EC"||j.crv!=="P-256"||typeof j.d!=="string")return null;
 const x=un64(j.x),y=un64(j.y);if(x.length!==32||y.length!==32||un64(j.d).length!==32)return null;
 const raw=new Uint8Array(65);raw[0]=4;raw.set(x,1);raw.set(y,33);return b64(raw);
 }catch{return null;}
}
function pushReady(env){return !!pushPublic(env);}
function pushEndpoint(value){
 try{if(typeof value!=="string"||value.length>2048)return null;const u=new URL(value),h=u.hostname.toLowerCase();
  const match=h==="fcm.googleapis.com"||h==="updates.push.services.mozilla.com"||h.endsWith(".push.services.mozilla.com")||h==="web.push.apple.com"||h.endsWith(".push.apple.com")||h==="notify.windows.com"||h.endsWith(".notify.windows.com")||h.endsWith(".wns.windows.com");
  if(!match||u.protocol!=="https:"||u.port||u.username||u.password||u.hash||u.pathname.length<3)return null;return u;
 }catch{return null;}
}
async function notification(env,id,now,tag){
 if(!pushReady(env))return;
 try{
  await rate(env.DB,"push:"+id+":"+tag,2,30000,now);
  const row=await env.DB.prepare("SELECT endpoint FROM v3_push WHERE profile_id=?").bind(id).first();
  if(!row)return;const endpoint=pushEndpoint(row.endpoint);if(!endpoint)return;
  const priv=await crypto.subtle.importKey("jwk",JSON.parse(env.PUSH_PRIVATE_JWK),{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
  const header=b64(enc.encode(JSON.stringify({typ:"JWT",alg:"ES256"})));
  const sub=origins(env).find(x=>x.startsWith("https://"))||"https://controller-rm.github.io";
  const claims=b64(enc.encode(JSON.stringify({aud:endpoint.origin,exp:Math.floor(now/1000)+3600,sub})));
  const unsigned=header+"."+claims;
  const sign=b64(new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},priv,enc.encode(unsigned))));
  // Push sem conteúdo: nenhum apelido, texto ou segredo aparece no serviço de push.
  const res=await fetch(endpoint.href,{method:"POST",redirect:"manual",headers:{Authorization:"vapid t="+unsigned+"."+sign+", k="+pushPublic(env),TTL:tag==="call"?"60":"300",Urgency:tag==="call"?"high":"normal",Topic:tag==="call"?"amigas-call":"amigas-inbox"}});
  if(res.status===404||res.status===410)await env.DB.prepare("DELETE FROM v3_push WHERE profile_id=? AND endpoint=?").bind(id,row.endpoint).run();
 }catch{/* notificação é melhor esforço; o convite continua no servidor */}
}
function queuePush(ctx,env,id,now,tag){const p=notification(env,id,now,tag);if(ctx?.waitUntil)ctx.waitUntil(p);else p.catch(()=>{});}
async function getRoom(db,id,u,now,open=false){
 if(!ishex(id,32))throw safe("Conversa inválida.");
 const r=await db.prepare("SELECT * FROM v3_rooms WHERE id=? AND "+profileRoomWhere+" AND expires>?").bind(id,u.id,u.id,now).first();
 if(!r)throw safe("A conversa terminou ou não está disponível.",410);
 if(open&&r.status!=="open")throw safe("Aguardando a sua amiga aceitar.",403);
 return r;
}
function otherId(room,uid){return room.from_id===uid?room.to_id:room.from_id;}
async function closeRoom(db,id){await db.batch([db.prepare("DELETE FROM v3_events WHERE room_id=?").bind(id),db.prepare("DELETE FROM v3_reads WHERE room_id=?").bind(id),db.prepare("DELETE FROM v3_rooms WHERE id=?").bind(id)]);}
async function state(db,u,now,cursor){
 const {results:contacts}=await db.prepare("SELECT id,nickname,avatar,token_hash IS NOT NULL AS linked,last_seen FROM v3_profiles WHERE id<>? AND enabled=1 ORDER BY nickname_key").bind(u.id).all();
 const {results:rooms}=await db.prepare("SELECT r.id,r.from_id,r.to_id,r.status,r.invite_kind,r.created_at,r.expires,p.id AS other_id,p.nickname AS other_name,p.avatar AS other_avatar,p.public_key AS other_key,p.last_seen AS other_seen,COALESCE((SELECT MAX(e.id) FROM v3_events e WHERE e.room_id=r.id AND e.kind='message' AND e.sender_id=p.id),0) AS latest_incoming_id,(SELECT COUNT(*) FROM v3_events e WHERE e.room_id=r.id AND e.sender_id<>? AND e.kind='message' AND e.id>COALESCE((SELECT last_id FROM v3_reads WHERE room_id=r.id AND profile_id=?),0)) AS unread FROM v3_rooms r JOIN v3_profiles p ON p.id=CASE WHEN r.from_id=? THEN r.to_id ELSE r.from_id END WHERE (r.from_id=? OR r.to_id=?) AND r.expires>? AND p.enabled=1 ORDER BY r.created_at DESC").bind(u.id,u.id,u.id,u.id,u.id,now).all();
 const {results:signals}=await db.prepare("SELECT e.id,e.room_id,e.sender_id,e.body,e.created_at FROM v3_events e JOIN v3_rooms r ON r.id=e.room_id WHERE (r.from_id=? OR r.to_id=?) AND r.status='open' AND r.expires>? AND e.kind='signal' AND e.sender_id<>? AND e.id>? AND e.created_at>? ORDER BY e.id LIMIT 160").bind(u.id,u.id,now,u.id,cursor,now-120000).all();
 return {profile:{id:u.id,nickname:u.nickname,avatar:u.avatar??null},contacts:contacts.map(x=>({id:x.id,nickname:x.nickname,avatar:x.avatar??null,linked:!!x.linked,online:!!x.linked&&now-(x.last_seen||0)<35000})),rooms:rooms.map(r=>({...r,other_online:now-(r.other_seen||0)<35000})),signals};
}
async function iceServers(env){
 if(!env.TURN_KEY_ID||!env.TURN_KEY_API_TOKEN)return {iceServers:STUN,relay:false};
 try{const r=await fetch("https://rtc.live.cloudflare.com/v1/turn/keys/"+encodeURIComponent(env.TURN_KEY_ID)+"/credentials/generate-ice-servers",{method:"POST",headers:{Authorization:"Bearer "+env.TURN_KEY_API_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({ttl:3600})});const o=await r.json();if(!r.ok||!Array.isArray(o.iceServers)||!o.iceServers.length)throw Error();return {iceServers:o.iceServers,relay:true};}catch{return {iceServers:STUN,relay:false,warning:"TURN indisponível. A conexão pode falhar em algumas redes."};}
}
async function action(req,env,ctx,b,now){
 const db=env.DB;
 if(typeof b.action!=="string")throw safe("Operação inválida.");
 if(b.action.startsWith("admin-"))return adminAction(req,env,b,now);
 if(b.action==="health")return {ok:true,version:"3.2.0"};
 if(b.action==="request-access")return loginRequest(req,env,b,now);
 if(b.action==="request-status")return requestStatus(req,env,b,now);
 const u=await user(req,env,now);
 if(b.action==="state"){const cursor=Number.isSafeInteger(b.signalCursor)&&b.signalCursor>=0?b.signalCursor:0;return state(db,u,now,cursor);}
 if(b.action==="set-avatar"){
  if(!Number.isInteger(b.avatar)||b.avatar<1||b.avatar>20)throw safe("Escolha um dos 20 avatares.");
  await rate(db,"avatar:"+u.id,30,MIN,now);
  const result=await db.prepare("UPDATE v3_profiles SET avatar=? WHERE id=? AND token_hash=? AND enabled=1").bind(b.avatar,u.id,u.token_hash).run();
  if(!result.meta.changes)throw safe("O acesso deste aparelho foi desautorizado.",401);
  return {ok:true,avatar:b.avatar};
 }
 if(b.action==="push-config")return {enabled:pushReady(env),publicKey:pushPublic(env)};
 if(b.action==="push-register"){
  if(!pushReady(env))throw safe("Notificações ainda não configuradas pelo responsável.",503);
  const ep=pushEndpoint(b.endpoint);if(!ep)throw safe("Serviço de notificações não compatível.");
  // Uma inscrição não pode pertencer simultaneamente a dois perfis.
  await db.batch([db.prepare("DELETE FROM v3_push WHERE endpoint=? OR profile_id=?").bind(ep.href,u.id),db.prepare("INSERT INTO v3_push(profile_id,endpoint,updated_at) VALUES(?,?,?)").bind(u.id,ep.href,now)]);
  return {ok:true};
 }
 if(b.action==="push-remove"){await db.prepare("DELETE FROM v3_push WHERE profile_id=?").bind(u.id).run();return {ok:true};}
 if(b.action==="invite"){
  await rate(db,"invite:"+u.id,20,MIN,now);
  if(!ishex(b.contact,32)||b.contact===u.id||!["chat","video"].includes(b.kind))throw safe("Escolha uma amiguinha.");
  const p=await db.prepare("SELECT id FROM v3_profiles WHERE id=? AND enabled=1 AND token_hash IS NOT NULL AND public_key IS NOT NULL").bind(b.contact).first();
  if(!p)throw safe("A amiguinha ainda precisa de autorização no aparelho.",403);
  const pair=[u.id,p.id].sort().join(":");
  const old=await db.prepare("SELECT * FROM v3_rooms WHERE pair_key=?").bind(pair).first();
  if(old&&old.expires>now)return {room:old.id,status:old.status,incoming:old.to_id===u.id};
  if(old)await closeRoom(db,old.id);
  const id=rnd(16),expires=now+(b.kind==="video"?2*MIN:30*MIN);
  const out=await db.prepare("INSERT OR IGNORE INTO v3_rooms(id,pair_key,from_id,to_id,invite_kind,status,created_at,expires) VALUES(?,?,?,?,?,'pending',?,?)").bind(id,pair,u.id,p.id,b.kind,now,expires).run();
  if(!out.meta.changes){const r=await db.prepare("SELECT * FROM v3_rooms WHERE pair_key=?").bind(pair).first();if(!r)throw safe("Tente novamente.",409);return {room:r.id,status:r.status,incoming:r.to_id===u.id};}
  queuePush(ctx,env,p.id,now,b.kind==="video"?"call":"inbox");
  return {room:id,status:"pending",incoming:false};
 }
 const r=await getRoom(db,b.room,u,now);
 if(b.action==="accept"){
  if(r.status==="open")return {ok:true};if(r.to_id!==u.id)throw safe("Somente a convidada pode aceitar.",403);
  await db.prepare("UPDATE v3_rooms SET status='open',expires=? WHERE id=? AND to_id=? AND status='pending' AND expires>?").bind(now+DAY,r.id,u.id,now).run();
  queuePush(ctx,env,r.from_id,now,"inbox");return {ok:true};
 }
 if(b.action==="close"){await closeRoom(db,r.id);return {ok:true};}
 if(r.status!=="open")throw safe("Aguarde a aceitação da amiguinha.",403);
 if(b.action==="messages"){
  const cursor=Number.isSafeInteger(b.cursor)&&b.cursor>=0?b.cursor:0;
  // Marca apenas IDs que de fato pertencem a esta conversa.
  const max=await db.prepare("SELECT COALESCE(MAX(id),0) AS n FROM v3_events WHERE room_id=? AND kind='message' AND id<=?").bind(r.id,cursor).first();
  if(max.n>0)await db.prepare("INSERT INTO v3_reads(room_id,profile_id,last_id) VALUES(?,?,?) ON CONFLICT(room_id,profile_id) DO UPDATE SET last_id=MAX(last_id,excluded.last_id)").bind(r.id,u.id,max.n).run();
  const {results}=await db.prepare("SELECT id,room_id,sender_id,body,created_at FROM v3_events WHERE room_id=? AND kind='message' AND id>? ORDER BY id LIMIT 150").bind(r.id,cursor).all();
  return {events:results};
 }
 if(b.action==="send"){
  if(!["message","signal"].includes(b.kind)||typeof b.body!=="string"||b.body.length<30||b.body.length>(b.kind==="message"?9000:32000)||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(b.body))throw safe("Conteúdo inválido.");
  const latest=await db.prepare("SELECT COUNT(*) AS n FROM v3_events WHERE sender_id=? AND created_at>?").bind(u.id,now-MIN).first();if(latest.n>=180)throw safe("Aguarde um momento.",429);
  const total=await db.prepare("SELECT COUNT(*) AS n FROM v3_events WHERE room_id=?").bind(r.id).first();if(total.n>=12000)throw safe("Limite da conversa atingido; crie outra.",429);
  const out=await db.prepare("INSERT INTO v3_events(room_id,sender_id,kind,body,created_at) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM v3_rooms WHERE id=? AND status='open' AND expires>?) AND EXISTS(SELECT 1 FROM v3_profiles WHERE id=? AND token_hash=? AND enabled=1)").bind(r.id,u.id,b.kind,b.body,now,r.id,now,u.id,u.token_hash).run();
  if(!out.meta.changes)throw safe("A conversa terminou.",410);
  if(b.kind==="message"||b.kind==="signal"&&b.notify===true)queuePush(ctx,env,otherId(r,u.id),now,b.kind==="signal"?"call":"inbox");
  return {ok:true};
 }
 if(b.action==="ice"){await rate(db,"ice:"+u.id,10,MIN,now);return iceServers(env);}
 throw safe("Operação inválida.",404);
}
export default {
 async fetch(req,env,ctx){
  const origin=req.headers.get("Origin");if(!origin||!origins(env).includes(origin))return response(null,{error:"Origem não autorizada."},403);
  if(new URL(req.url).pathname!=="/api")return response(origin,{error:"Caminho inválido."},404);
  if(req.method==="OPTIONS")return response(origin,null,204);
  if(req.method!=="POST")return response(origin,{error:"Método inválido."},405);
  if(!env.DB)return response(origin,{error:"Banco não configurado."},503);
  try{
   if(Number(req.headers.get("Content-Length")||0)>40000||!req.body)throw safe("Solicitação inválida.");
   const reader=req.body.getReader(),chunks=[];let len=0;
   for(;;){const {done,value}=await reader.read();if(done)break;len+=value.length;if(len>40000){await reader.cancel();throw safe("Solicitação muito grande.",413);}chunks.push(value);}
   const all=new Uint8Array(len);let at=0;for(const a of chunks){all.set(a,at);at+=a.length;}
   let b;try{b=JSON.parse(new TextDecoder().decode(all));}catch{throw safe("Solicitação inválida.");}
   if(!b||typeof b!=="object"||Array.isArray(b))throw safe("Solicitação inválida.");
   return response(origin,await action(req,env,ctx,b,Date.now()));
  }catch(e){return response(origin,{error:e.status?e.message:"Servidor indisponível. Confira a migração e a publicação da V3."},e.status||503);}
 },
 async scheduled(event,env,ctx){ctx.waitUntil(purge(env.DB,Date.now()));}
};
