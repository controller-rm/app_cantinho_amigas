"use strict";
(() => {
const A=window.Amigas, {$}=A;
let device=A.storageGet("device");
let session=A.storageGet("room");
if(!device||!A.hexValid(device.token)||![1,2].includes(device.slot)){device=null;session=null;}
if(session&&(!A.hexValid(session.room,32)||!A.hexValid(session.key)||session.slot!==device?.slot)){session=null;A.storageSet("room",null);}
let room=null, cursor=0, events=[], polling=false, syncTimer=null, installPrompt=null, page="home", pendingInvite=null, sending=false, online=false;
let pc=null, localStream=null, remoteStream=null, call=null, mic=true, cam=true, ringTimer=null, iceQueue=new Map();
const ready=()=>!!device&&!!A.apiUrl();
const other=()=>session?.role==="host"?room?.guest:room?.host;
const nick=()=>device?.nickname||"";
const txt=(id,value)=>{$(id).textContent=value;};
const show=(id,on=true)=>{$(id).hidden=!on;};
function setConn(on,msg){online=on;$("connection").classList.toggle("offline",!on);txt("connection-label",msg||(on?"Conectado":"Sem conexão"));}
function saveDevice(v){device=v;const ok=A.storageSet("device",v);renderHome();return ok;}
function saveRoom(v){session=v;A.storageSet("room",v);renderHome();}
function tshort(n){return new Date(n).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});}
function avatar(id,n){txt(id,(n||"♡").trim().slice(0,1).toUpperCase()||"♡");}
function renderHome(){
  $("welcome").replaceChildren(document.createTextNode(nick()?"Oi, "+nick()+"! ":"Oi! "),Object.assign(document.createElement("span"),{textContent:"✳"}));
  txt("profile-name",nick()||"Meu aparelho");txt("profile-status",device?"Aparelho "+device.slot+" autorizado":"Aguardando ativação");avatar("profile-avatar",nick());
  show("config-alert",!A.apiUrl());show("activate-alert",!!A.apiUrl()&&!device);show("active-room-card",!!session);
  txt("hero-create",session?"Abrir minha sala":device?"＋ Criar uma sala":"🔒 Ativar meu aparelho");
  txt("active-room-status",room?.approved?"Conversa disponível":"Aguardando amiga");
}
function navigate(target){
  if(target==="room"&&!session){if(!ensureDevice())return;openCreate();return;}
  page=target;show("home",target==="home");show("room",target==="room");
  document.querySelectorAll("[data-go]").forEach(x=>x.classList.toggle("active",x.dataset.go===target));
  if(target==="room"){renderRoom();scrollBottom();}else renderHome();
}
function showToast(text){A.toast(text);}
function ensureDevice(){if(!A.apiUrl()){showToast("Configure o servidor na área dos responsáveis.");return false;}if(!device){A.show("activate-dialog");return false;}return true;}
function openCreate(){if(session){navigate("room");return;}if(!ensureDevice())return;$("create-nickname").value=nick();A.error($("create-form"),"");A.show("create-dialog");}
function openJoin(raw){
  if(raw)$("room-invite").value=raw;
  if(!ensureDevice()){if(raw)pendingInvite=raw;return;}
  if(session){const parsed=A.readFragment(raw);if(parsed?.room===session.room){A.clearHash();navigate("room");return;}showToast("Já existe uma sala neste aparelho. Encerre-a primeiro.");return;}
  $("join-nickname").value=nick();A.error($("join-form"),"");A.show("join-dialog");
}
function inviteLink(){return session?.invite?A.base()+"#sala="+[session.room,session.invite,session.key].join("."):"";}
function openInvite(){const link=inviteLink();if(!link){showToast("Somente quem criou a sala pode enviar o convite.");return;}$("invite-output").value=link;A.show("invite-dialog");}
function resetRoom(msg){
  stopCall(false);A.close("invite-dialog");A.close("close-dialog");room=null;events=[];cursor=0;saveRoom(null);$("message-list").replaceChildren();$("message-input").value="";navigate("home");
  if(msg)showToast(msg);
}
async function revokeLocal(msg){resetRoom();saveDevice(null);A.storageSet("activation-attempt",null);if(msg)showToast(msg);}
async function deviceStatus(){if(!ready())return;try{const out=await A.api("device-status",{},device.token);if(out.slot!==device.slot)throw Object.assign(Error("Acesso revogado."),{status:401});setConn(true);}catch(e){if(e.status===401)await revokeLocal(e.message);else setConn(false);}}
function renderRoom(){
  if(!session)return;
  const approved=!!room?.approved, host=session.role==="host";
  const otherNickname=other()||"Sua amiga";
  txt("room-state",approved?"Privada · 2 participantes":"Privada · aguardando entrada");
  txt("other-name",otherNickname);avatar("other-avatar",otherNickname);
  $("other-dot").classList.toggle("online",!!room?.otherOnline);
  txt("other-state",room?.otherOnline?"Online":approved?"Offline":"Aguardando entrada");
  txt("me-name",nick()||"Você");avatar("me-avatar",nick());txt("guest-name",otherNickname);avatar("guest-avatar",otherNickname);
  txt("guest-info",approved?"Participante autorizada":room?.guest?"Aguardando aprovação":"Aguardando convite");
  show("details-invite",host&&!approved);show("wait-invite",host&&!room?.guest);
  show("wait-view",!approved&&!(host&&room?.guest));
  txt("wait-title",host?"Sua sala está pronta!":"Aguardando aprovação");
  txt("wait-text",host?"Compartilhe o convite com sua amiga.":"Sua amiga precisa confirmar sua entrada.");
  show("approval-view",host&&!!room?.guest&&!approved);
  txt("pending-name",(room?.guest||"Sua amiga")+" está pedindo para entrar.");avatar("pending-avatar",room?.guest);
  show("empty-view",approved&&events.filter(e=>e.kind==="message").length===0);show("message-list",approved);
  $("message-input").disabled=!approved||sending;$("emoji-toggle").disabled=!approved;$("send-button").disabled=!approved||sending||!$("message-input").value.trim();
  $("start-call").disabled=!approved||!room?.otherOnline||!!call;
  txt("expiry-time",room?.expires?"Válida até "+new Date(room.expires).toLocaleString("pt-BR"):"");
}
function scrollBottom(){const el=$("messages");el.scrollTop=el.scrollHeight;}
function appendMessage(msg){const mine=msg.sender===device?.slot;const row=document.createElement("div");row.className="message-row "+(mine?"mine":"theirs");const bubble=document.createElement("div");bubble.className="message-bubble";const p=document.createElement("p");p.textContent=msg.text;const when=document.createElement("small");when.textContent=tshort(msg.created_at)+(mine?" ✓":"");bubble.append(p,when);row.append(bubble);$("message-list").append(row);}
async function sync(){
  if(!session||!ready()||polling)return;
  polling=true;const s=session, dev=device;
  try{
    const response=await A.api("poll",{room:s.room,cursor},dev.token);
    if(session?.room!==s.room||device?.token!==dev.token)return;
    session.role=response.role;room=response.room;setConn(true);
    if(call?.mode==="active"&&!room.otherOnline){stopCall(true);showToast("Sua amiga ficou offline. A chamada foi encerrada.");}
    let changed=false;
    for(const item of response.events){
      cursor=Math.max(cursor,item.id);
      try{
        const clear=await A.open(s.key,item.body,s.room+"|"+item.sender+"|"+item.kind);
        if(session?.room!==s.room)break;
        if(item.kind==="message"&&typeof clear.text==="string"&&!events.some(x=>x.id===item.id)){
          const message={...item,text:clear.text.slice(0,1000)};events.push(message);appendMessage(message);changed=true;
        }else if(item.kind==="signal"&&item.sender!==dev.slot&&Date.now()-item.created_at<90000)await handleSignal(clear);
      }catch{ /* Cifra inválida ou sinal antigo: não exibir conteúdo. */ }
    }
    renderRoom();renderHome();if(changed)scrollBottom();
    if(response.events.length===150)queueMicrotask(()=>sync());
  }catch(e){if(session?.room!==s.room)return;if(e.status===401){await revokeLocal(e.message);}else if(e.status===410||e.status===403){resetRoom(e.message);}else{setConn(false);}}
  finally{polling=false;}
}
async function sendEvent(kind,payload){
  if(!session||!device||!room?.approved)throw Error("A sala precisa estar aprovada.");
  const s=session,d=device;
  const body=await A.seal(s.key,payload,s.room+"|"+d.slot+"|"+kind);
  await A.api("send",{room:s.room,kind,body},d.token);
}
async function roomOp(action,extras={}){
  if(!session||!device)throw Error("Sala indisponível.");
  return A.api(action,{room:session.room,...extras},device.token);
}
function beginRoom(s){
  cursor=0;events=[];room=null;$("message-list").replaceChildren();saveRoom({...s,slot:device.slot});navigate("room");sync();
}
async function activate(e){
  e.preventDefault();const f=e.currentTarget;A.error(f,"");
  const parsed=A.readFragment($("activation-code").value);
  const nickname=$("activate-nickname").value.trim();
  if(!parsed||parsed.type!=="activate"||!nickname){A.error(f,"Informe seu apelido e o convite de ativação.");return;}
  if(device){A.error(f,"Este aparelho já está autorizado.");return;}
  const stored=A.storageGet("activation-attempt");
  const token=stored?.token&&A.hexValid(stored.token)?stored.token:A.rand();
  A.storageSet("activation-attempt",{token});
  A.busy(f,true);
  try{const out=await A.api("enroll",{code:parsed.code,token});if(!saveDevice({slot:out.slot,token,nickname})){showToast("Não foi possível salvar o acesso. Ative pelo navegador normal ou peça novo convite.");}A.storageSet("activation-attempt",null);A.close("activate-dialog");A.clearHash();setConn(true);showToast("Aparelho autorizado!");if(pendingInvite){const val=pendingInvite;pendingInvite=null;openJoin(val);}}
  catch(err){A.error(f,err.message);}
  finally{A.busy(f,false);}
}
async function create(e){
  e.preventDefault();if(!ensureDevice())return;const f=e.currentTarget;A.error(f,"");A.busy(f,true);
  try{
    const nickname=$("create-nickname").value.trim();if(!nickname)throw Error("Escolha um apelido.");
    const invitation=A.rand(),key=A.rand();
    const out=await A.api("create",{nickname,invite:invitation},device.token);
    saveDevice({...device,nickname});beginRoom({room:out.id,key,invite:invitation,role:"host"});room={host:nickname,guest:null,approved:false,expires:out.expires,otherOnline:false};renderRoom();A.close("create-dialog");openInvite();
  }catch(err){A.error(f,err.message);if(err.status===401)await revokeLocal(err.message);}
  finally{A.busy(f,false);}
}
async function join(e){
  e.preventDefault();if(!ensureDevice())return;const f=e.currentTarget;A.error(f,"");A.busy(f,true);
  try{
    const val=A.readFragment($("room-invite").value),nickname=$("join-nickname").value.trim();
    if(!val||val.type!=="room"||!nickname)throw Error("Informe seu apelido e o convite de sala.");
    if(session)throw Error("Encerre a sala atual antes de entrar em outra.");
    await A.api("join",{room:val.room,invite:val.invite,nickname},device.token);
    saveDevice({...device,nickname});beginRoom({room:val.room,key:val.key,role:"guest"});A.clearHash();A.close("join-dialog");showToast("Pedido de entrada enviado!");
  }catch(err){A.error(f,err.message);if(err.status===401)await revokeLocal(err.message);}
  finally{A.busy(f,false);}
}
async function message(e){
  e.preventDefault();const input=$("message-input"),v=input.value.trim();
  if(!v||sending||!room?.approved)return;sending=true;renderRoom();
  try{await sendEvent("message",{text:v});input.value="";show("emoji-picker",false);await sync();}
  catch(err){showToast(err.message);}
  finally{sending=false;renderRoom();input.focus();}
}
async function approve(){try{await roomOp("approve");await sync();showToast("Entrada aprovada!");}catch(e){showToast(e.message);}}
async function reject(){
  try{const invitation=A.rand(),key=A.rand();await roomOp("reject",{invite:invitation});saveRoom({...session,invite:invitation,key});cursor=0;events=[];await sync();showToast("Entrada recusada. Um novo convite foi criado.");}
  catch(e){showToast(e.message);}
}
function closeConfirm(){const pending=session?.role==="guest"&&!room?.approved;txt("close-title",pending?"Cancelar sua entrada?":"Encerrar a sala?");txt("close-text",pending?"Seu pedido será cancelado, mas a sala da amiga continuará aberta.":"As duas sairão da sala e as mensagens serão excluídas.");A.show("close-dialog");}
async function closeRoom(){try{const out=await roomOp("close");resetRoom(out.withdrawn?"Pedido cancelado.":"Sala encerrada. Histórico excluído.");}catch(e){if(e.status===410)resetRoom(e.message);else showToast(e.message);}}
async function install(){if(installPrompt){try{await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;}catch{A.show("install-dialog");}}else A.show("install-dialog");}

// Videochamada direta WebRTC. Câmera e microfone somente após ação da participante.
function displayCall(){
  if(!call)return;
  const incoming=call.mode==="incoming",active=call.mode==="active";
  show("incoming-panel",incoming);show("video-panel",!incoming);show("remote-placeholder",!remoteStream);
  avatar("incoming-avatar",other());avatar("call-avatar",other());txt("incoming-name",(other()||"Sua amiga")+" está ligando!");txt("call-name",other()||"Sua amiga");
  txt("call-status",active?"Em chamada":incoming?"Chamada recebida":call.mode==="calling"?"Chamando...":"Conectando...");
  txt("call-message",call.mode==="calling"?"Aguardando sua amiga atender...":"Conectando o vídeo...");
  show("camera-off",!cam);$("microphone-toggle").classList.toggle("muted",!mic);$("camera-toggle").classList.toggle("muted",!cam);
  $("microphone-toggle").setAttribute("aria-pressed",String(!mic));$("camera-toggle").setAttribute("aria-pressed",String(!cam));
  A.show("video-dialog");renderRoom();
}
function startRing(id){clearTimeout(ringTimer);ringTimer=setTimeout(()=>{if(call?.id===id&&call.mode!=="active"){stopCall(true);showToast("A chamada não foi conectada. Tente novamente.");}},65000);}
function stopMedia(){
  clearTimeout(ringTimer);
  if(pc){pc.onconnectionstatechange=null;pc.oniceconnectionstatechange=null;pc.onicecandidate=null;pc.ontrack=null;pc.close();pc=null;}
  localStream?.getTracks().forEach(t=>t.stop());
  remoteStream?.getTracks().forEach(t=>t.stop());
  localStream=null;remoteStream=null;$("local-video").srcObject=null;$("remote-video").srcObject=null;mic=true;cam=true;iceQueue.clear();show("call-warning",false);
}
async function stopCall(notify=true){
  const id=call?.id;call=null;stopMedia();A.close("video-dialog");renderRoom();
  if(id&&notify){try{await sendEvent("signal",{type:"end",id});}catch{}}
}
async function addIce(id,p){const list=iceQueue.get(id)||[];iceQueue.delete(id);for(const item of list){try{await p.addIceCandidate(item);}catch{}}}
function queueIce(id,candidate){if(!iceQueue.has(id)){if(iceQueue.size>=8)iceQueue.delete(iceQueue.keys().next().value);iceQueue.set(id,[]);}const list=iceQueue.get(id);if(list.length<100)list.push(candidate);}
async function makePeer(id){
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error("Use Chrome ou Safari atualizado, em HTTPS, e permita câmera e microfone.");
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:640},height:{ideal:480}},audio:true});
  if(call?.id!==id){stream.getTracks().forEach(t=>t.stop());throw Error("Chamada encerrada.");}
  localStream=stream;$("local-video").srcObject=stream;$("local-video").play().catch(()=>{});
  let ice;
  try{ice=await roomOp("ice");}catch{ice={iceServers:[{urls:"stun:stun.cloudflare.com:3478"},{urls:"stun:stun.l.google.com:19302"}],relay:false};}
  if(call?.id!==id){stream.getTracks().forEach(t=>t.stop());throw Error("Chamada encerrada.");}
  if(ice.warning){txt("call-warning",ice.warning);show("call-warning");}
  const p=new RTCPeerConnection({iceServers:ice.iceServers});
  pc=p;stream.getTracks().forEach(t=>p.addTrack(t,stream));
  p.onicecandidate=e=>{if(e.candidate&&call?.id===id)sendEvent("signal",{type:"ice",id,candidate:e.candidate.toJSON()}).catch(()=>{});};
  p.ontrack=e=>{if(pc!==p)return;remoteStream=e.streams[0]||new MediaStream([e.track]);$("remote-video").srcObject=remoteStream;displayCall();$("remote-video").play().catch(()=>{txt("call-warning","Toque no vídeo para ativar a reprodução de áudio.");show("call-warning");});};
  const state=()=>{if(pc!==p||call?.id!==id)return;if(p.connectionState==="connected"||["connected","completed"].includes(p.iceConnectionState)){clearTimeout(ringTimer);call.mode="active";displayCall();}if(p.connectionState==="failed"||p.iceConnectionState==="failed"){stopCall(true);showToast("Não foi possível conectar nessa rede. Pode ser necessário configurar TURN.");}};
  p.onconnectionstatechange=state;p.oniceconnectionstatechange=state;return p;
}
async function startCall(){
  if(call||!room?.approved||!room.otherOnline)return;
  const id=A.rand(16);call={id,mode:"calling"};displayCall();startRing(id);
  try{const p=await makePeer(id);const offer=await p.createOffer();await p.setLocalDescription(offer);if(call?.id!==id)return;await sendEvent("signal",{type:"offer",id,offer:p.localDescription.toJSON()});}
  catch(e){if(call?.id===id){stopCall(false);showToast(e.name==="NotAllowedError"?"Permita o acesso à câmera e ao microfone.":e.message);}}
}
async function acceptCall(){
  if(call?.mode!=="incoming")return;const {id,offer}=call;call.mode="connecting";displayCall();startRing(id);
  try{const p=await makePeer(id);await p.setRemoteDescription(offer);await addIce(id,p);const answer=await p.createAnswer();await p.setLocalDescription(answer);if(call?.id!==id)return;await sendEvent("signal",{type:"answer",id,answer:p.localDescription.toJSON()});}
  catch(e){if(call?.id===id){stopCall(true);showToast(e.name==="NotAllowedError"?"Permita o acesso à câmera e ao microfone.":e.message);}}
}
async function handleSignal(v){
  if(!v||!A.hexValid(v.id,32))return;
  if(v.type==="offer"&&v.offer?.type==="offer"){
    if(call){
      if(call.id===v.id)return;
      // Desempate de chamadas simultâneas: apenas o slot 1 mantém a chamada de saída.
      if(call.mode==="calling"&&device.slot===2){await stopCall(false);}
      else{await sendEvent("signal",{type:"end",id:v.id});return;}
    }
    call={id:v.id,mode:"incoming",offer:v.offer};displayCall();startRing(v.id);return;
  }
  if(v.type==="ice"&&v.candidate){
    if(pc&&call?.id===v.id&&pc.remoteDescription){try{await pc.addIceCandidate(v.candidate);}catch{}}
    else queueIce(v.id,v.candidate);return;
  }
  if(call?.id!==v.id)return;
  if(v.type==="answer"&&v.answer?.type==="answer"&&pc?.signalingState==="have-local-offer"){
    await pc.setRemoteDescription(v.answer);await addIce(v.id,pc);if(call?.mode!=="active"){call.mode="connecting";displayCall();}return;
  }
  if(v.type==="end"){stopCall(false);showToast("Chamada encerrada.");}
}
function toggleMic(){if(!localStream)return;mic=!mic;localStream.getAudioTracks().forEach(t=>t.enabled=mic);displayCall();}
function toggleCamera(){if(!localStream)return;cam=!cam;localStream.getVideoTracks().forEach(t=>t.enabled=cam);displayCall();}
function handleHash(){
  if(!location.hash)return;
  const raw=location.hash.slice(1),value=A.readFragment(raw);
  if(!value){showToast("Convite inválido.");return;}
  // Retira os segredos do endereço após ler o fragmento.
  A.clearHash();
  if(value.type==="activate"){
    if(device){showToast("Este aparelho já está autorizado.");return;}
    $("activation-code").value=value.code;$("activate-nickname").value="";A.show("activate-dialog");
  }else openJoin(raw);
}
function setup(){
  const emojis=["💜","😊","😂","✨","🌸","🫶","🎉","🌈","🥰","👋"];
  for(const emoji of emojis){const b=document.createElement("button");b.type="button";b.textContent=emoji;b.addEventListener("click",()=>{$("message-input").value=($("message-input").value+emoji).slice(0,1000);renderRoom();$("message-input").focus();});$("emoji-picker").append(b);}
  document.addEventListener("click",async e=>{
    const go=e.target.closest("[data-go]");if(go){navigate(go.dataset.go);return;}
    const b=e.target.closest("[data-action]");if(!b||b.disabled)return;
    try{
      switch(b.dataset.action){
        case "create":openCreate();break;
        case "activate":A.show("activate-dialog");break;
        case "join":openJoin();break;
        case "invite":openInvite();break;
        case "install":await install();break;
        case "help":A.show("help-dialog");break;
        case "close":closeConfirm();break;
        case "close-confirm":await closeRoom();break;
        case "approve":await approve();break;
        case "reject":await reject();break;
        case "copy-invite":await A.copy(inviteLink());showToast("Convite copiado.");break;
        case "share-invite":if(await A.share(inviteLink(),"Vem conversar comigo!")==="copied")showToast("Convite copiado. Cole no WhatsApp.");break;
        case "emoji":show("emoji-picker",$("emoji-picker").hidden);break;
        case "call":await startCall();break;
        case "hangup":await stopCall(true);break;
        case "accept-call":await acceptCall();break;
        case "toggle-mic":toggleMic();break;
        case "toggle-camera":toggleCamera();break;
      }
    }catch(err){showToast(err.message);}
  });
  $("quick-hi").addEventListener("click",()=>{$("message-input").value="Oi, amiga! 💜";renderRoom();$("message-input").focus();});
  $("message-input").addEventListener("input",renderRoom);
  $("activate-form").addEventListener("submit",activate);$("create-form").addEventListener("submit",create);$("join-form").addEventListener("submit",join);$("message-form").addEventListener("submit",message);
  $("video-dialog").addEventListener("cancel",e=>{e.preventDefault();stopCall(true);});
  $("remote-video").addEventListener("click",()=>$("remote-video").play().then(()=>show("call-warning",false)).catch(()=>{}));
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;});
  window.addEventListener("offline",()=>setConn(false));window.addEventListener("online",()=>{deviceStatus();sync();});
  window.addEventListener("hashchange",handleHash);
  window.addEventListener("pagehide",()=>{stopCall(false);});
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){deviceStatus();sync();}else if(call){stopCall(true);}});
  if("serviceWorker" in navigator&&location.protocol!=="file:")navigator.serviceWorker.register("./sw.js").catch(()=>{});
  renderHome();
  if(!A.apiUrl())setConn(false,"Servidor não configurado");else if(!device)setConn(false,"Aguardando ativação");else deviceStatus();
  if(session&&ready()){navigate("room");sync();}
  handleHash();
  syncTimer=setInterval(()=>{if(session&&ready()&&document.visibilityState==="visible")sync();},2500);
  setInterval(()=>{if(ready()&&!session&&document.visibilityState==="visible")deviceStatus();},20000);
}
setup();
})();
