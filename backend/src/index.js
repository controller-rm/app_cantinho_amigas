// Cantinho das Amigas V2 — Cloudflare Worker, sem dependências de runtime.
// Este servidor nunca recebe a chave de cifragem das salas.
const DAY = 86400000, MIN = 60000;
const STUN = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
const hex = a => Array.from(a, v => v.toString(16).padStart(2, "0")).join("");
const random = (n=32) => hex(crypto.getRandomValues(new Uint8Array(n)));
const digest = async s => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
const hexValid = (s,n=64) => typeof s==="string" && s.length===n && /^[a-f0-9]+$/.test(s);
const name = s => typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,28) : "";
const equal = (a,b) => { if(a.length!==b.length)return false; let x=0; for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0; };
const safeErr = (message,status=400) => Object.assign(new Error(message),{status});

function allowedOrigins(env){
  return String(env.APP_ORIGIN||"").split(",").map(x=>x.trim()).filter(x=>{
    try { const u=new URL(x); return u.origin===x && (u.protocol==="https:"||["localhost","127.0.0.1"].includes(u.hostname)); } catch { return false; }
  });
}
function answer(origin, data, status=200){
  const h = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Vary":"Origin"};
  if(origin)Object.assign(h,{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Max-Age":"600"});
  return new Response(status===204?null:JSON.stringify(data),{status,headers:h});
}
async function rate(db,key,limit,window,now){
  // Janela fixa com atualização atômica, incluindo as requisições concorrentes.
  const bucket=Math.floor(now/window), id=await digest(key+"|"+bucket);
  const out=await db.prepare("INSERT INTO rate_limits(k,hits,expires) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET hits=hits+1 RETURNING hits").bind(id,(bucket+1)*window).first();
  if(!out||out.hits>limit)throw safeErr("Muitas tentativas. Aguarde um momento.",429);
}
async function purge(db, now){
  await db.batch([
    db.prepare("DELETE FROM events WHERE room_id IN (SELECT id FROM rooms WHERE expires<=?)").bind(now),
    db.prepare("DELETE FROM rooms WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM rate_limits WHERE expires<=?").bind(now),
    db.prepare("UPDATE devices SET enrollment_hash=NULL,enrollment_expires=NULL WHERE enrollment_expires<=?").bind(now)
  ]);
}
function bearer(req){return (req.headers.get("Authorization")||"").replace(/^Bearer /i,"");}
async function device(db, req){
  const token=bearer(req);
  if(!hexValid(token))throw safeErr("Aparelho não autorizado. Peça um novo acesso ao responsável.",401);
  const d=await db.prepare("SELECT slot,token_hash FROM devices WHERE token_hash=?").bind(await digest(token)).first();
  if(!d)throw safeErr("Aparelho não autorizado ou acesso revogado.",401);
  return d;
}
async function requireAdmin(req,env,now){
  // Segredo forte, configurado apenas no ambiente do Worker.
  const provided=bearer(req);
  if(typeof env.ADMIN_KEY!=="string"||env.ADMIN_KEY.length<32||env.ADMIN_KEY.length>256)throw safeErr("O responsável precisa configurar a chave administrativa.",503);
  // Não guarda o IP em claro; a operação é limitada para o painel.
  const ip=String(req.headers.get("CF-Connecting-IP")||"local");
  await rate(env.DB,"admin:"+ip,35,MIN,now);
  if(provided.length>256||!equal(await digest(provided),await digest(env.ADMIN_KEY)))throw safeErr("Chave administrativa incorreta.",401);
}
async function getRoom(db,id,now){
  if(!hexValid(id,32))throw safeErr("Sala inválida.");
  const r=await db.prepare("SELECT * FROM rooms WHERE id=?").bind(id).first();
  if(!r||r.expires<=now)throw safeErr("A sala foi encerrada ou expirou.",410);
  return r;
}
function roomMember(r,d){if(r.host_slot===d.slot)return "host"; if(r.guest_slot===d.slot)return "guest"; throw safeErr("Convite e aprovação necessários.",403);}
async function removeRooms(db){
  await db.batch([db.prepare("DELETE FROM events"),db.prepare("DELETE FROM rooms")]);
}
async function adminAction(req,env,body,now){
  await requireAdmin(req,env,now);
  const db=env.DB;
  if(body.action==="admin-status"){
    const {results}=await db.prepare("SELECT slot,linked_at, enrollment_expires, token_hash IS NOT NULL AS linked FROM devices ORDER BY slot").all();
    const room=await db.prepare("SELECT id,expires,approved FROM rooms WHERE expires>?").bind(now).first();
    return {devices:results,activeRoom:!!room,hasTurn:!!(env.TURN_KEY_ID&&env.TURN_KEY_API_TOKEN)};
  }
  if(body.action==="admin-new"||body.action==="admin-revoke"){
    const slot=Number(body.slot);
    if(![1,2].includes(slot))throw safeErr("Aparelho inválido.");
    // A emissão de um novo convite revoga o dispositivo anterior e encerra a sala.
    const code=body.action==="admin-new"?random():null;
    const expires=code?now+DAY:null;
    await db.batch([
      db.prepare("UPDATE devices SET token_hash=NULL,linked_at=NULL,enrollment_hash=?,enrollment_expires=? WHERE slot=?").bind(code?await digest(code):null,expires,slot),
      db.prepare("DELETE FROM events"),
      db.prepare("DELETE FROM rooms")
    ]);
    return {ok:true,code,expires};
  }
  if(body.action==="admin-close"){await removeRooms(db);return {ok:true};}
  throw safeErr("Operação administrativa inválida.",404);
}
async function turnServers(env){
  if(!env.TURN_KEY_ID||!env.TURN_KEY_API_TOKEN)return {iceServers:STUN,relay:false};
  try{
    const res=await fetch("https://rtc.live.cloudflare.com/v1/turn/keys/"+encodeURIComponent(env.TURN_KEY_ID)+"/credentials/generate-ice-servers",{
      method:"POST",headers:{"Authorization":"Bearer "+env.TURN_KEY_API_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({ttl:3600})
    });
    if(!res.ok)throw Error("TURN");
    const data=await res.json();
    if(!Array.isArray(data.iceServers)||!data.iceServers.length)throw Error("TURN");
    return {iceServers:data.iceServers,relay:true};
  }catch{return {iceServers:STUN,relay:false,warning:"O servidor TURN não está disponível; a conexão pode falhar em algumas redes."};}
}
async function action(req,env,b,now){
  const db=env.DB;
  if(typeof b.action!=="string")throw safeErr("Operação inválida.");
  if(b.action.startsWith("admin-"))return adminAction(req,env,b,now);
  if(b.action==="health")return {ok:true,app:"Cantinho das Amigas",version:"2.0.0"};
  if(b.action==="enroll"){
    const ip=String(req.headers.get("CF-Connecting-IP")||"local");
    await rate(db,"enroll:"+ip,15,MIN,now);
    if(!hexValid(b.code)||!hexValid(b.token))throw safeErr("Código inválido.");
    const tokenHash=await digest(b.token),codeHash=await digest(b.code);
    // Repetição segura caso a primeira resposta tenha se perdido: o token já inscrito continua válido.
    const already=await db.prepare("SELECT slot FROM devices WHERE token_hash=?").bind(tokenHash).first();
    if(already)return {slot:already.slot};
    const result=await db.prepare("UPDATE devices SET token_hash=?,linked_at=?,enrollment_hash=NULL,enrollment_expires=NULL WHERE enrollment_hash=? AND enrollment_expires>? AND token_hash IS NULL RETURNING slot").bind(tokenHash,now,codeHash,now).first();
    if(!result)throw safeErr("Convite de ativação inválido, expirado ou já utilizado.",403);
    return {slot:result.slot};
  }
  const d=await device(db,req);
  if(b.action==="device-status"){
    const other=await db.prepare("SELECT token_hash IS NOT NULL AS linked FROM devices WHERE slot<>?").bind(d.slot).first();
    return {slot:d.slot,otherLinked:!!other?.linked};
  }
  if(b.action==="create"){
    await rate(db,"create:"+d.slot,10,MIN,now);
    if(!hexValid(b.invite)||!name(b.nickname))throw safeErr("Informe um apelido válido.");
    await purge(db,now);
    const id=random(16);
    const out=await db.prepare("INSERT OR IGNORE INTO rooms(id,host_slot,host_name,host_seen,invite_hash,expires) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM devices WHERE slot=? AND token_hash=?)").bind(id,d.slot,name(b.nickname),now,await digest(b.invite),now+DAY,d.slot,d.token_hash).run();
    if(!out.meta.changes)throw safeErr("Já existe uma sala ativa. Use o convite da outra participante ou peça ao responsável para encerrá-la.",409);
    return {id,expires:now+DAY};
  }
  const r=await getRoom(db,b.room,now);
  if(b.action==="join"){
    await rate(db,"join:"+d.slot,15,MIN,now);
    if(r.host_slot===d.slot)throw safeErr("Este é o aparelho que criou a sala.",409);
    if(r.guest_slot===d.slot&&r.approved===1)return {ok:true};
    if(!name(b.nickname)||!hexValid(b.invite)||!equal(await digest(b.invite),r.invite_hash))throw safeErr("Convite da sala inválido.",403);
    if(r.guest_slot===d.slot)return {ok:true};
    const out=await db.prepare("UPDATE rooms SET guest_slot=?,guest_name=?,guest_seen=? WHERE id=? AND guest_slot IS NULL AND invite_hash=? AND expires>? AND EXISTS(SELECT 1 FROM devices WHERE slot=? AND token_hash=?)").bind(d.slot,name(b.nickname),now,r.id,r.invite_hash,now,d.slot,d.token_hash).run();
    if(!out.meta.changes)throw safeErr("Esta sala não aceita outra participante.",409);
    return {ok:true};
  }
  const role=roomMember(r,d);
  const approved=r.approved===1;
  if(b.action==="poll"){
    const cursor=Number.isSafeInteger(b.cursor)&&b.cursor>=0?b.cursor:0;
    // Evita escrita contínua durante todos os polls, mas mantém presença recente.
    const last=role==="host"?r.host_seen:r.guest_seen;
    if(now-(last||0)>10000){
      const col=role==="host"?"host_seen":"guest_seen";
      await db.prepare("UPDATE rooms SET "+col+"=? WHERE id=? AND EXISTS(SELECT 1 FROM devices WHERE slot=? AND token_hash=?)").bind(now,r.id,d.slot,d.token_hash).run();
    }
    const events=approved?(await db.prepare("SELECT id,sender,kind,body,created_at FROM events WHERE room_id=? AND id>? ORDER BY id LIMIT 150").bind(r.id,cursor).all()).results:[];
    return {room:{host:r.host_name,guest:r.guest_name,approved,expires:r.expires,otherOnline:now-(role==="host"?r.guest_seen||0:r.host_seen)<30000},events,role};
  }
  if(b.action==="approve"&&role==="host"){
    if(r.guest_slot===null)throw safeErr("Nenhuma amiga está aguardando.");
    await db.prepare("UPDATE rooms SET approved=1 WHERE id=? AND guest_slot=? AND EXISTS(SELECT 1 FROM devices WHERE slot=? AND token_hash=?)").bind(r.id,r.guest_slot,d.slot,d.token_hash).run();
    return {ok:true};
  }
  if(b.action==="reject"&&role==="host"){
    if(approved)throw safeErr("Encerre a sala para remover a participante.");
    if(!hexValid(b.invite))throw safeErr("Convite inválido.");
    await db.prepare("UPDATE rooms SET guest_slot=NULL,guest_name=NULL,guest_seen=NULL,invite_hash=?,approved=0 WHERE id=? AND approved=0 AND EXISTS(SELECT 1 FROM devices WHERE slot=? AND token_hash=?)").bind(await digest(b.invite),r.id,d.slot,d.token_hash).run();
    return {ok:true};
  }
  if(b.action==="close"){
    if(role==="guest"&&!approved){
      await db.prepare("UPDATE rooms SET guest_slot=NULL,guest_name=NULL,guest_seen=NULL WHERE id=? AND guest_slot=? AND approved=0").bind(r.id,d.slot).run();
      return {ok:true,withdrawn:true};
    }
    await db.batch([db.prepare("DELETE FROM events WHERE room_id=?").bind(r.id),db.prepare("DELETE FROM rooms WHERE id=?").bind(r.id)]);
    return {ok:true};
  }
  if(!approved)throw safeErr("A entrada precisa ser aprovada.",403);
  if(b.action==="send"){
    if(!["message","signal"].includes(b.kind)||typeof b.body!=="string"||b.body.length<30||b.body.length>(b.kind==="message"?9000:32000)||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(b.body))throw safeErr("Conteúdo inválido.");
    const latest=await db.prepare("SELECT COUNT(*) AS n FROM events WHERE room_id=? AND sender=? AND created_at>?").bind(r.id,d.slot,now-MIN).first();
    if(latest.n>=160)throw safeErr("Aguarde um momento.",429);
    const total=await db.prepare("SELECT COUNT(*) AS n FROM events WHERE room_id=?").bind(r.id).first();
    if(total.n>=12000)throw safeErr("A sala atingiu seu limite. Encerre-a e crie outra.",429);
    const out=await db.prepare("INSERT INTO events(room_id,sender,kind,body,created_at) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM rooms WHERE id=? AND approved=1 AND expires>?) AND EXISTS(SELECT 1 FROM devices WHERE slot=? AND token_hash=?)").bind(r.id,d.slot,b.kind,b.body,now,r.id,now,d.slot,d.token_hash).run();
    if(!out.meta.changes)throw safeErr("A sala ou o acesso foi encerrado.",410);
    return {ok:true};
  }
  if(b.action==="ice"){
    await rate(db,"ice:"+d.slot,12,MIN,now);
    return turnServers(env);
  }
  throw safeErr("Operação inválida.",404);
}
export default {
  async fetch(req,env){
    const origin=req.headers.get("Origin");
    if(!origin||!allowedOrigins(env).includes(origin))return answer(null,{error:"Origem não autorizada."},403);
    if(new URL(req.url).pathname!=="/api")return answer(origin,{error:"Caminho inválido."},404);
    if(req.method==="OPTIONS")return answer(origin,null,204);
    if(req.method!=="POST")return answer(origin,{error:"Método inválido."},405);
    if(!env.DB)return answer(origin,{error:"Banco de dados não configurado."},503);
    try{
      const length=Number(req.headers.get("Content-Length")||0);
      if(length>40000)throw safeErr("Solicitação muito grande.",413);
      // Leitura limitada mesmo se o cliente não enviou Content-Length.
      if(!req.body)throw safeErr("Solicitação vazia.");
      const reader=req.body.getReader();let count=0;const chunks=[];
      for(;;){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>40000){await reader.cancel();throw safeErr("Solicitação muito grande.",413);}chunks.push(value);}
      const bytes=new Uint8Array(count);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
      let b;try{b=JSON.parse(new TextDecoder().decode(bytes));}catch{throw safeErr("Solicitação inválida.");}
      if(!b||typeof b!=="object"||Array.isArray(b))throw safeErr("Solicitação inválida.");
      const result=await action(req,env,b,Date.now());
      return answer(origin,result);
    }catch(e){return answer(origin,{error:e.status?e.message:"Não foi possível conectar. Verifique a configuração do servidor."},e.status||503);}
  },
  async scheduled(event,env,ctx){ctx.waitUntil(purge(env.DB,Date.now()));}
};
