"use strict";
const STORAGE="amigas-v3-device";
let device=null,state=null,activeRoom=null,signalCursor=0,messageCursor=0,refreshing=false,msgBusy=false,lastHome="",lastPending="",autoCall=null,call=null,incoming=null,installPrompt=null,swReg=null;
const roomKeys=new Map(),earlyCandidates=new Map();
let selectedAvatar=null,avatarSaving=false,chatIdentity="",emojiStart=0,emojiEnd=0;
let pendingVideoRoom=null,pendingVideoBusy=false;
const pendingActions=new Set(),alertTracker=new AmigasAlertTracker();
const sounds=new AmigasSounds({onChange:()=>renderSoundUI()});
try{device=JSON.parse(localStorage.getItem(STORAGE)||"null");if(device&&(!device.token||!device.privateKey))device=null;}catch{}
const auth=(action,data={})=>api(action,data,device?.token||"");
function save(){localStorage.setItem(STORAGE,JSON.stringify(device));}
function view(id){for(const x of ["login","pending","home","chat-view"])$(x).hidden=x!==id;if($("app-update"))$("app-update").hidden=id==="chat-view";renderSoundUI();}
function renderSoundUI(){
 const status=sounds.status(),authorized=!!device?.profile,ready=status==="ready",muted=status==="muted";
 $("sound-toggle").hidden=!authorized||status==="unsupported";
 $("sound-toggle").setAttribute("aria-pressed",String(!muted));
 $("sound-toggle").setAttribute("aria-label",ready?"Desativar sons do aplicativo":muted?"Ativar sons do aplicativo":"Liberar sons do aplicativo");
 $("sound-toggle").textContent=(muted?"🔇 ": "🔊 ")+(ready?"Som":muted?"Mudo":"Ativar som");
 $("sound-help").hidden=!authorized||status!=="locked";
 for(const id of ["sound-invite-toggle","sound-offer-toggle"]){const b=$(id);b.hidden=status==="unsupported";b.textContent=ready?"🔇 Silenciar sons":muted?"🔊 Reativar sons":"🔊 Ativar som";}
}
async function toggleSound(){
 if(sounds.status()==="ready"){sounds.setEnabled(false);toast("Sons do aplicativo desativados.");return;}
 if(sounds.status()==="unsupported"){toast("Este navegador não oferece som de avisos dentro do aplicativo.");return;}
 sounds.setEnabled(true);
 const ok=await sounds.unlock();syncCallAlerts();
 if(ok){if(!sounds.ring)sounds.play("received");toast("Sons ativados!");}else toast("Toque novamente em Ativar som para liberar o áudio.");
}
for(const id of ["sound-toggle","sound-enable","sound-invite-toggle","sound-offer-toggle"])$(id).onclick=toggleSound;
// Outras interações também podem liberar o áudio; nunca inicia áudio ao carregar a página.
function unlockOnGesture(e){
 if(!device?.profile&&$("login").hidden)return;
 if(e.target?.closest?.("#sound-toggle, #sound-enable, #sound-invite-toggle, #sound-offer-toggle"))return;
 if(sounds.enabled&&sounds.status()==="locked")sounds.unlock().then(()=>syncCallAlerts());
}
document.addEventListener("click",unlockOnGesture,true);
document.addEventListener("keydown",unlockOnGesture,true);
function pendingVideo(){
 return state?.rooms.find(r=>r.status==="pending"&&r.invite_kind==="video"&&r.to_id===state.profile.id&&r.expires>Date.now()&&!pendingActions.has(r.id))||null;
}
function closeVideoInvite(){
 pendingVideoRoom=null;if($("video-invite-dialog").open)$("video-invite-dialog").close();
}
function syncCallAlerts(){
 if(!device?.profile||document.hidden){sounds.setRing(null);return;}
 if(incoming&&Date.now()-incoming.created>=65000){incoming=null;if($("incoming").open)$("incoming").close();}
 const invite=!call&&!incoming?pendingVideo():null;
 if(invite&&!pendingVideoBusy){
  if(pendingVideoRoom!==invite.id){
   closeVideoInvite();pendingVideoRoom=invite.id;showError("video-invite-error",null);
   paintAvatar($("video-invite-avatar"),invite.other_name,invite.other_avatar);
   $("video-invite-title").textContent=invite.other_name+" está chamando!";
   if($("avatar-dialog").open)$("avatar-dialog").close();
   if(!$("video-invite-dialog").open)$("video-invite-dialog").showModal();
  }
 }else if(!pendingVideoBusy)closeVideoInvite();
 const outgoing=autoCall?getRoom(autoCall):null;
 sounds.setRing(chooseCallRing({incoming,call,pendingIncoming:invite,pendingOutgoing:outgoing?.status==="pending"&&!pendingActions.has(outgoing.id)?outgoing:null}));
}
async function answerVideoInvite(accept){
 const id=pendingVideoRoom;if(!id||pendingVideoBusy)return;
 pendingVideoBusy=true;pendingActions.add(id);
 $("video-invite-accept").disabled=true;$("video-invite-decline").disabled=true;
 closeVideoInvite();syncCallAlerts();
 try{if(accept)await acceptRoom(id);else await closeRoom(id);}
 catch(e){pendingActions.delete(id);handleError(e);}
 finally{pendingVideoBusy=false;$("video-invite-accept").disabled=false;$("video-invite-decline").disabled=false;syncCallAlerts();}
}
$("video-invite-accept").onclick=()=>answerVideoInvite(true);
$("video-invite-decline").onclick=()=>answerVideoInvite(false);
$("video-invite-dialog").addEventListener("cancel",e=>{e.preventDefault();answerVideoInvite(false);});
function net(online,msg){$("network").className="connection"+(online?"":" offline");$("network").textContent=msg||(online?"● Conectado":"Sem conexão");}
function getRoom(id){return state?.rooms.find(r=>r.id===id);}
function reset(message){endCall(false);clearIncoming();closeVideoInvite();pendingActions.clear();alertTracker.reset();if($("avatar-dialog").open)$("avatar-dialog").close();closeEmojiPanel();chatIdentity="";device=null;state=null;activeRoom=null;signalCursor=0;messageCursor=0;roomKeys.clear();earlyCandidates.clear();autoCall=null;lastHome="";lastPending="";localStorage.removeItem(STORAGE);sounds.setRing(null);sounds.suspendOutput();view("login");net(true);if(message)showError("login-error",message);}
function pendingView(){view("pending");$("check-code").textContent=device.checkCode;}
async function pollPending(){if(!device?.request||device.profile)return;if(Date.now()>=device.expires){reset("O pedido expirou. Confira seu apelido com o responsável e tente novamente.");return;}try{const current=device;const p=await auth("request-status",{request:current.request});if(device!==current)return;if(p.status==="approved"){device.profile=p.profile;delete device.request;save();view("home");await refresh();toast("Prontinho! Seu cantinho está liberado.");}else if(p.status==="rejected"||p.status==="expired")reset("O pedido não foi autorizado. Peça ajuda ao responsável.");else{pendingView();net(true);}}catch(e){net(false);}}
$("login-form").addEventListener("submit",async e=>{e.preventDefault();const b=e.target.querySelector("button");b.disabled=true;showError("login-error",null);try{if(!window.isSecureContext||!crypto.subtle)throw Error("Abra o link HTTPS do aplicativo.");const ident=await makeIdentity();const r=await api("request-access",{nickname:$("nickname").value,...{token:ident.token,publicKey:ident.publicKey}});device={...ident,...r};save();pendingView();net(true);}catch(e){showError("login-error",e);}finally{b.disabled=false;}});
$("cancel-pending").onclick=()=>reset();
$("exit").onclick=async()=>{if(confirm("Sair deste aparelho? Para entrar novamente, um responsável precisará autorizar o aparelho.")){try{await auth("push-remove");const sub=await swReg?.pushManager?.getSubscription();await sub?.unsubscribe();}catch{}reset();}};
function handleError(e){if(e.status===401){reset(e.message);return;}if(e.status===410&&activeRoom){closeEmojiPanel();activeRoom=null;endCall(false);view("home");lastHome="";}toast(e.message);}
// Avatar pessoal: seleção voluntária, sem foto nem novo cadastro.
function openAvatarPicker(){
 if(!device?.profile||!state)return;
 if(call||incoming)return;
 selectedAvatar=state.profile.avatar??null;showError("avatar-error",null);
 renderAvatarOptions();if(!$("avatar-dialog").open)$("avatar-dialog").showModal();
}
function renderAvatarOptions(){
 const grid=$("avatar-grid");
 if(!grid.childElementCount){
  for(const a of AVATARS){
   const btn=el("button","avatar-option");btn.type="button";btn.dataset.avatar=String(a.id);
   btn.setAttribute("aria-label",a.name);
   btn.append(createAvatar(a.name,a.id,"avatar avatar-option-icon"),el("span","avatar-option-name",a.name));
   btn.onclick=()=>{selectedAvatar=a.id;renderAvatarOptions();};
   grid.append(btn);
  }
 }
 for(const btn of grid.children){
  const selected=Number(btn.dataset.avatar)===selectedAvatar;btn.classList.toggle("selected",selected);
  btn.setAttribute("aria-pressed",String(selected));btn.disabled=avatarSaving;
 }
 $("avatar-save").disabled=avatarSaving||!avatarData(selectedAvatar);
}
$("avatar-edit").onclick=openAvatarPicker;
$("avatar-choose").onclick=openAvatarPicker;
$("avatar-close").onclick=()=>{if(!avatarSaving)$("avatar-dialog").close();};
$("avatar-dialog").addEventListener("cancel",e=>{if(avatarSaving)e.preventDefault();});
$("avatar-save").onclick=async()=>{
 if(avatarSaving||!avatarData(selectedAvatar))return;
 avatarSaving=true;renderAvatarOptions();showError("avatar-error",null);
 try{
  const r=await auth("set-avatar",{avatar:selectedAvatar});
  if(!device?.profile)return;
  device.profile.avatar=r.avatar;save();
  if(state?.profile)state.profile.avatar=r.avatar;lastHome="";renderHome();
  if($("avatar-dialog").open)$("avatar-dialog").close();
  toast("Seu novo avatar está pronto! 💜");
  await refresh(true);
 }catch(e){if(e.status===401)handleError(e);else showError("avatar-error",e);}
 finally{avatarSaving=false;renderAvatarOptions();}
};
function renderHome(){
 if(!state)return;const signature=JSON.stringify([state.profile,state.contacts,state.rooms.map(r=>[r.id,r.status,r.unread,r.other_online,r.other_name,r.other_avatar,r.invite_kind,r.from_id])]);if(signature===lastHome)return;lastHome=signature;
 $("my-name").textContent=state.profile.nickname;paintAvatar($("my-avatar"),state.profile.nickname,state.profile.avatar);$("avatar-invite").hidden=!!avatarData(state.profile.avatar);$("avatar-edit-label").textContent=avatarData(state.profile.avatar)?"Trocar avatar":"Meu avatar";
 const invites=$("invite-list");invites.replaceChildren();const incomingRooms=state.rooms.filter(r=>r.status==="pending"&&r.to_id===state.profile.id);
 $("invitations").hidden=!incomingRooms.length;
 for(const r of incomingRooms){const row=el("div","v3-card v3-contact"),info=el("div","grow"),actions=el("div","v3-actions");info.append(el("strong","",r.other_name),el("p","small",r.invite_kind==="video"?"Quer falar com você por vídeo!":"Quer conversar com você!"));actions.append(button("Agora não","ghost",()=>closeRoom(r.id)),button("Aceitar","primary",()=>acceptRoom(r.id)));row.append(createAvatar(r.other_name,r.other_avatar,"avatar pink"),info,actions);invites.append(row);}
 const list=$("contacts");list.replaceChildren();$("contact-empty").hidden=!!state.contacts.length;
 for(const c of state.contacts){const r=state.rooms.find(r=>r.other_id===c.id),row=el("div","v3-card v3-contact"),info=el("div","grow"),actions=el("div","v3-actions"),name=el("strong","",c.nickname);if(r?.unread)name.append(el("span","v3-unread",String(r.unread)));
 const status=!c.linked?"Aguardando autorização":r?.status==="pending"?(r.to_id===state.profile.id?"Quer conversar com você":"Aguardando sua amiguinha aceitar…"):c.online?"● Online agora":"○ Offline";
 info.append(name,el("p",c.online?"small device-on":"small",status));row.append(createAvatar(c.nickname,c.avatar),info);
 if(r?.status==="pending"){if(r.from_id===state.profile.id)actions.append(button("Cancelar","ghost",()=>closeRoom(r.id)));else actions.append(button("Aceitar","primary",()=>acceptRoom(r.id)));}
 else actions.append(button("💬 Mensagem","secondary",()=>invite(c.id,"chat"),!c.linked),button("📹 Vídeo","primary",()=>invite(c.id,"video"),!c.linked));
 row.append(actions);list.append(row);}
}
async function invite(contact,kind){
 const r=await auth("invite",{contact,kind});if(kind==="video"&&r.status==="pending"&&!r.incoming)autoCall=r.room;else if(kind==="chat"&&r.status==="pending"&&!r.incoming)sounds.play("sent");
 await refresh(true);
 if(r.status==="open"){openChat(r.room);if(kind==="video")await startCall(r.room);}
 else if(r.incoming){toast("Sua amiguinha já enviou um convite. Toque em Aceitar.");}else toast("Convite enviado! Aguarde sua amiguinha aceitar.");
}
async function acceptRoom(id){const r=getRoom(id);pendingActions.add(id);if(pendingVideoRoom===id)closeVideoInvite();syncCallAlerts();
 try{await auth("accept",{room:id});await refresh(true);openChat(id);if(r?.invite_kind==="video")toast("Convite aceito! Aguarde o início da chamada.");}
 catch(e){pendingActions.delete(id);syncCallAlerts();throw e;}
}
async function closeRoom(id){pendingActions.add(id);if(pendingVideoRoom===id)closeVideoInvite();syncCallAlerts();
 try{await auth("close",{room:id});if(autoCall===id)autoCall=null;if(call?.room===id)endCall(false);if(activeRoom===id){closeEmojiPanel();activeRoom=null;view("home");}await refresh(true);}
 catch(e){pendingActions.delete(id);syncCallAlerts();throw e;}
}
function syncChatIdentity(r){
 if(!r||!state)return;
 $("chat-status").textContent=r.other_online?"Online agora":"Offline";
 const identity=JSON.stringify([r.id,r.other_name,r.other_avatar,state.profile.nickname,state.profile.avatar]);
 if(identity===chatIdentity)return;chatIdentity=identity;
 $("chat-name").textContent=r.other_name;paintAvatar($("chat-avatar"),r.other_name,r.other_avatar);
 for(const row of $("message-list").children){
  const mine=row.classList.contains("mine"),who=mine?state.profile:{nickname:r.other_name,avatar:r.other_avatar};
  paintAvatar(row.querySelector(".message-avatar"),who.nickname,who.avatar);
  row.querySelector(".message-name").textContent=mine?"Você · "+who.nickname:who.nickname;
 }
}
function openChat(id){
 const r=getRoom(id);if(!r||r.status!=="open")return;
 if(activeRoom!==id){activeRoom=id;messageCursor=0;chatIdentity="";$("message-list").replaceChildren();$("empty-chat").hidden=false;$("message").value="";closeEmojiPanel();}
 view("chat-view");syncChatIdentity(r);pollMessages();
}
$("back").onclick=()=>{closeEmojiPanel();activeRoom=null;view("home");lastHome="";renderHome();};
$("close-room").onclick=async()=>{if(activeRoom&&confirm("Encerrar esta conversa? As mensagens serão apagadas."))try{await closeRoom(activeRoom);}catch(e){handleError(e);}};
async function keyFor(id){const r=getRoom(id);if(!r?.other_key||!device?.privateKey)throw Error("A conversa não está disponível.");if(!roomKeys.has(id))roomKeys.set(id,roomKey(device.privateKey,r.other_key,id));return roomKeys.get(id);}
async function send(id,kind,value,notify=false){const key=await keyFor(id);const body=await encrypt(key,id,device.profile.id,kind,value);return auth("send",{room:id,kind,body,notify});}
// Cada mensagem mostra seu remetente explicitamente, não depende apenas da cor.
function emojiOnly(text){
 const hasEmoji=/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text);
 const without=text.replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\s]/gu,"");
 return hasEmoji&&!without;
}
function messageRow(e,text,r){
 const mine=e.sender_id===state.profile.id,who=mine?state.profile:{nickname:r.other_name,avatar:r.other_avatar};
 const row=el("div","message-row"+(mine?" mine":"")),bubble=el("div","message-bubble");
 const name=el("strong","message-name",mine?"Você · "+who.nickname:who.nickname);
 const body=el("p","message-text"+(emojiOnly(text)?" message-emoji-only":""),text);
 const time=el("small","message-time",new Date(e.created_at).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}));
 bubble.append(name,body,time);
 row.append(createAvatar(who.nickname,who.avatar,"avatar message-avatar "+(mine?"purple":"pink")),bubble);
 return row;
}
function nearBottom(box){return box.scrollHeight-box.clientHeight-box.scrollTop<120;}
function scrollMessages(){const box=$("messages");box.scrollTop=box.scrollHeight;}
async function pollMessages(){const id=activeRoom;if(!id||msgBusy||document.hidden)return;msgBusy=true;
 try{
  const r=await auth("messages",{room:id,cursor:messageCursor});if(activeRoom!==id)return;
  const box=$("messages");let shouldScroll=nearBottom(box)||!messageCursor;
  for(const e of r.events){
   if(activeRoom!==id)return;
   const val=await decrypt(await keyFor(id),id,e.sender_id,"message",e.body).catch(()=>null);
   if(activeRoom!==id)return;messageCursor=Math.max(messageCursor,e.id);
   if(!val||typeof val.text!=="string"||!getRoom(id)||!state)continue;
   if(e.sender_id===device.profile.id)shouldScroll=true;
   $("message-list").append(messageRow(e,val.text,getRoom(id)));$("empty-chat").hidden=true;
  }
  if(r.events.length&&shouldScroll)scrollMessages();
 }catch(e){handleError(e);}finally{msgBusy=false;}
}
// Emojis sem depender do teclado do aparelho; inserir na posição do cursor.
const EMOJI_GROUPS=[
 ["Carinhas",["😊","😂","😍","🥰","😄","😁","😉","😇","😎","🤩","😋","😜","🤗","😮","😢","😴"]],
 ["Carinho",["💜","💖","❤️","💛","💙","💚","💕","😘","🫶","🌸","🌈","✨"]],
 ["Diversão",["🎉","🎂","🎁","🎈","🎀","⭐","👑","🪄","🎨","🎮","⚽","🎵"]],
 ["Bichinhos e delícias",["🐱","🐶","🦄","🐰","🦊","🐼","🦋","🍓","🍦","🍕","🍩","🧁"]],
 ["Gestos",["👋","👍","👏","🙌","✌️","🤝","💪","👌"]]
];
function buildEmojiGrid(){
 const grid=$("emoji-grid");if(grid.childElementCount)return;
 for(const [title,items] of EMOJI_GROUPS){
  grid.append(el("h3","emoji-category",title));
  const group=el("div","emoji-buttons");
  for(const icon of items){
   const btn=el("button","emoji-option",icon);btn.type="button";btn.setAttribute("aria-label","Inserir "+icon);
   btn.onclick=()=>insertEmoji(icon);group.append(btn);
  }
  grid.append(group);
 }
}
function rememberEmojiSelection(){const input=$("message");emojiStart=input.selectionStart??input.value.length;emojiEnd=input.selectionEnd??emojiStart;}
function insertEmoji(icon){
 const input=$("message");
 const start=Math.min(emojiStart,input.value.length),end=Math.min(Math.max(start,emojiEnd),input.value.length);
 if(input.value.length-(end-start)+icon.length>input.maxLength){toast("Sua mensagem está muito comprida.");return;}
 input.setRangeText(icon,start,end,"end");emojiStart=emojiEnd=start+icon.length;
}
function closeEmojiPanel(){$("emoji-panel").hidden=true;$("emoji-toggle").setAttribute("aria-expanded","false");}
$("emoji-toggle").onclick=()=>{
 if(!$("emoji-panel").hidden){closeEmojiPanel();return;}
 rememberEmojiSelection();const atBottom=nearBottom($("messages"));
 $("message").blur();buildEmojiGrid();$("emoji-panel").hidden=false;$("emoji-toggle").setAttribute("aria-expanded","true");
 if(atBottom)requestAnimationFrame(scrollMessages);
};
$("emoji-close").onclick=closeEmojiPanel;
$("message").addEventListener("focus",()=>closeEmojiPanel());
$("composer").onsubmit=async e=>{
 e.preventDefault();const id=activeRoom,input=$("message"),text=input.value.trim(),b=e.target.querySelector('[type="submit"]');
 if(!id||!text)return;b.disabled=true;
 try{await send(id,"message",{text});if(!call&&!incoming)sounds.play("sent");if(activeRoom===id){input.value="";emojiStart=emojiEnd=0;closeEmojiPanel();await pollMessages();}}
 catch(e){handleError(e);}finally{b.disabled=false;}
};
async function refresh(force=false){
 if(!device?.profile)return;if(refreshing){if(force){await new Promise(r=>setTimeout(r,300));return refresh(force);}return;}refreshing=true;
 try{
  const s=await auth("state",{signalCursor});if(!device?.profile)return;state=s;device.profile=s.profile;net(true);showError("home-error",null);renderHome();
  for(const id of pendingActions)if(!s.rooms.some(r=>r.id===id&&r.status==="pending"))pendingActions.delete(id);
  const eventSound=alertTracker.update(s);
  if(activeRoom){const r=getRoom(activeRoom);if(!r){closeEmojiPanel();activeRoom=null;view("home");toast("A conversa foi encerrada.");}else{syncChatIdentity(r);}}
  if(call&&!getRoom(call.room))endCall(false);
  if(incoming&&!getRoom(incoming.room))clearIncoming();
  for(const e of s.signals){signalCursor=Math.max(signalCursor,e.id);try{const data=await decrypt(await keyFor(e.room_id),e.room_id,e.sender_id,"signal",e.body);await handleSignal(e.room_id,data,e.created_at);}catch{}}
  if(autoCall){const r=getRoom(autoCall);if(!r){autoCall=null;}else if(r.status==="open"&&!call&&!incoming){const id=autoCall;autoCall=null;openChat(id);startCall(id).catch(handleError);}}
  syncCallAlerts();
  if(eventSound&&!call&&!incoming)sounds.play(eventSound);
  if(activeRoom)pollMessages();
 }catch(e){net(false);if(e.status===401)reset(e.message);else if(!state)showError("home-error",e);}
 finally{refreshing=false;}
}
// Cada parte de uma chamada é vinculada a um identificador aleatório.
const signal=(id,data,notify=false)=>send(id,"signal",data,notify);
async function prepareCall(room,callId){
 if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error("Este navegador não permite videochamadas. Abra o aplicativo em HTTPS.");
 if(call||incoming)throw Error("Já existe uma chamada ou convite em andamento.");
 const c={room,id:callId,pc:null,stream:null,queued:earlyCandidates.get(callId)||[],outbox:[],ready:false,ending:false,timer:null,ringing:false,ringExpires:0};earlyCandidates.delete(callId);call=c;syncCallAlerts();
 $("call-name").textContent=getRoom(room)?.other_name||"Amiguinha";paintAvatar($("call-avatar"),getRoom(room)?.other_name,getRoom(room)?.other_avatar);$("call-status").textContent="Preparando câmera…";$("call-warning").textContent="";$("call-placeholder").hidden=false;$("remote-video").srcObject=null;$("local-video").srcObject=null;for(const n of ["mic","camera"]){$(n).classList.remove("muted");$(n).setAttribute("aria-pressed","false");}if(!$("call-dialog").open)$("call-dialog").showModal();
 try{
  c.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user"},audio:true});if(call!==c){c.stream.getTracks().forEach(t=>t.stop());throw Error("Chamada encerrada.");}$("local-video").srcObject=c.stream;
  const ice=await auth("ice",{room});if(call!==c)throw Error("Chamada encerrada.");$("call-warning").textContent=ice.relay?"":"Se não conectar, tente outra rede Wi-Fi. Algumas redes precisam de TURN.";
  const pc=new RTCPeerConnection({iceServers:ice.iceServers});c.pc=pc;c.stream.getTracks().forEach(t=>pc.addTrack(t,c.stream));pc.ontrack=e=>{if(call!==c)return;$("remote-video").srcObject=e.streams[0]||new MediaStream([e.track]);$("remote-video").play().catch(()=>{});$("call-placeholder").hidden=true;};
  pc.onicecandidate=e=>{if(!e.candidate||call!==c)return;const data={type:"ice",callId:c.id,candidate:e.candidate.toJSON()};if(!c.ready)c.outbox.push(data);else signal(room,data).catch(()=>{});};
  pc.onconnectionstatechange=()=>{if(call!==c)return;const st=pc.connectionState;if(st==="connected"){clearTimeout(c.timer);c.ringing=false;syncCallAlerts();$("call-status").textContent="Em chamada";}else if(st==="failed"){toast("Não foi possível conectar a chamada. Tente outra rede.");endCall(true);}else if(st==="disconnected")$("call-status").textContent="Reconectando…";};
  c.timer=setTimeout(()=>{if(call===c&&pc.connectionState!=="connected"){toast("A chamada não conectou a tempo.");endCall(true);}},65000);
  return c;
 }catch(e){if(call===c)endCall(false);throw Error(e.name==="NotAllowedError"?"Permita o uso da câmera e do microfone para fazer a chamada.":e.message||"Não foi possível ligar a câmera.");}
}
async function flushOut(c){c.ready=true;for(const d of c.outbox.splice(0))await signal(c.room,d).catch(()=>{});}
async function flushIn(c){if(!c.pc?.remoteDescription)return;for(const d of c.queued.splice(0))await c.pc.addIceCandidate(d).catch(()=>{});}
async function startCall(room){const c=await prepareCall(room,randomHex(16));try{await c.pc.setLocalDescription(await c.pc.createOffer());if(call!==c)return;c.ringing=true;c.ringExpires=Date.now()+65000;$("call-status").textContent="Chamando…";syncCallAlerts();await signal(room,{type:"offer",callId:c.id,sdp:c.pc.localDescription.toJSON()},true);if(call!==c)return;await flushOut(c);}catch(e){endCall(false);throw e;}}
function clearIncoming(){incoming=null;if($("incoming").open)$("incoming").close();syncCallAlerts();}
async function handleSignal(room,d,created){
 if(!d||!/^[a-f0-9]{32}$/.test(d.callId||""))return;
 if(d.type==="offer"){
  if(Date.now()-created>65000)return;
  if(call||incoming){await signal(room,{type:"busy",callId:d.callId}).catch(()=>{});return;}
  incoming={room,id:d.callId,sdp:d.sdp,created};closeVideoInvite();if($("avatar-dialog").open)$("avatar-dialog").close();paintAvatar($("incoming-avatar"),getRoom(room)?.other_name,getRoom(room)?.other_avatar);$("incoming-title").textContent=(getRoom(room)?.other_name||"Sua amiguinha")+" está chamando!";$("incoming").showModal();syncCallAlerts();setTimeout(()=>{if(incoming?.id===d.callId)clearIncoming();},Math.max(0,65000-(Date.now()-created)));
 }else if(d.type==="ice"&&d.candidate){
  if(call?.id===d.callId&&call.room===room){call.queued.push(d.candidate);await flushIn(call);}else if(incoming?.id===d.callId||!call){if(!earlyCandidates.has(d.callId)){if(earlyCandidates.size>=12)earlyCandidates.delete(earlyCandidates.keys().next().value);earlyCandidates.set(d.callId,[]);setTimeout(()=>earlyCandidates.delete(d.callId),90000);}const q=earlyCandidates.get(d.callId);if(q.length<100)q.push(d.candidate);}
 }else if(d.type==="answer"&&call?.id===d.callId&&call.room===room&&call.pc){call.ringing=false;syncCallAlerts();await call.pc.setRemoteDescription(d.sdp);await flushIn(call);$("call-status").textContent="Conectando…";}
 else if(["bye","busy","decline"].includes(d.type)){
  if(incoming?.id===d.callId&&incoming.room===room)clearIncoming();
  if(call?.id===d.callId&&call.room===room){endCall(false);toast(d.type==="busy"?"Sua amiga está ocupada.":d.type==="decline"?"Sua amiga não pôde atender.":"Chamada encerrada.");}
 }
}
$("accept-call").onclick=async()=>{const i=incoming;if(!i)return;clearIncoming();openChat(i.room);try{const c=await prepareCall(i.room,i.id);await c.pc.setRemoteDescription(i.sdp);await flushIn(c);await c.pc.setLocalDescription(await c.pc.createAnswer());await signal(i.room,{type:"answer",callId:c.id,sdp:c.pc.localDescription.toJSON()});$("call-status").textContent="Conectando…";await flushOut(c);}catch(e){endCall(false);signal(i.room,{type:"decline",callId:i.id}).catch(()=>{});handleError(e);}};
$("decline-call").onclick=()=>{const i=incoming;clearIncoming();if(i)signal(i.room,{type:"decline",callId:i.id}).catch(()=>{});};
function endCall(notify=true){const c=call;call=null;if(!c){syncCallAlerts();return;}clearTimeout(c.timer);c.pc?.close();c.stream?.getTracks().forEach(t=>t.stop());$("local-video").srcObject=null;$("remote-video").srcObject=null;if($("call-dialog").open)$("call-dialog").close();syncCallAlerts();if(notify)signal(c.room,{type:"bye",callId:c.id}).catch(()=>{});}
$("hangup").onclick=()=>endCall(true);$("video").onclick=()=>{if(activeRoom)startCall(activeRoom).catch(handleError);};
for(const [id,kind] of [["mic","audio"],["camera","video"]])$(id).onclick=()=>{const tracks=call?.stream?.getTracks().filter(t=>t.kind===kind);if(!tracks?.length)return;const on=!tracks[0].enabled;tracks.forEach(t=>t.enabled=on);$(id).classList.toggle("muted",!on);$(id).setAttribute("aria-pressed",String(!on));};
$("incoming").addEventListener("cancel",e=>{e.preventDefault();$("decline-call").click();});$("call-dialog").addEventListener("cancel",e=>{e.preventDefault();endCall(true);});
async function setupSW(){if(!("serviceWorker" in navigator))return;try{const r=await (typeof registerAmigasWorker==="function"?registerAmigasWorker():navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"}));swReg=r;navigator.serviceWorker.addEventListener("message",e=>{if(e.data?.type==="inbox"&&!document.hidden)refresh();});}catch{}}
async function pushStatus(){if(!device?.profile)return;const enabled="Notification" in window&&"PushManager" in window&&!!swReg;if(!enabled){$("push-description").textContent="Para receber avisos fora do app, instale-o na tela inicial em um navegador compatível.";$("enable-push").disabled=true;return;}if(Notification.permission==="denied"){$("push-description").textContent="Avisos bloqueados. Permita nas configurações do navegador.";$("enable-push").disabled=true;}else{const sub=await swReg.pushManager.getSubscription().catch(()=>null);$("enable-push").disabled=false;$("enable-push").textContent=sub&&Notification.permission==="granted"?"Reativar":"Ativar";$("push-description").textContent=sub&&Notification.permission==="granted"?"Avisos permitidos neste aparelho.":"Ative os avisos de convites e mensagens.";}}
$("enable-push").onclick=async()=>{const btn=$("enable-push");btn.disabled=true;try{if(!swReg)throw Error("Instale e abra o aplicativo primeiro.");const perm=await Notification.requestPermission();if(perm!=="granted")throw Error("Permita notificações para receber avisos.");const cfg=await auth("push-config");if(!cfg.enabled)throw Error("O responsável ainda precisa configurar as notificações no servidor.");let sub=await swReg.pushManager.getSubscription();if(sub){const a=sub.options.applicationServerKey;if(!a||b64(a)!==cfg.publicKey){await sub.unsubscribe();sub=null;}}if(!sub)sub=await swReg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:un64(cfg.publicKey)});await auth("push-register",{endpoint:sub.endpoint});toast("Notificações ativadas!");}catch(e){toast(e.message);}finally{btn.disabled=false;pushStatus();}};
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("install").hidden=false;});$("install").onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$("install").hidden=true;}};
window.addEventListener("pagehide",()=>{sounds.setRing(null);sounds.suspendOutput();if(call){call.stream?.getTracks().forEach(t=>t.stop());call.pc?.close();}});
document.addEventListener("visibilitychange",()=>{if(document.hidden){sounds.setRing(null);sounds.suspendOutput();return;}if(device?.profile){if(sounds.context&&sounds.enabled)sounds.unlock();refresh();}else pollPending();});
const swReady=setupSW();let ticking=false;
async function tick(){if(ticking||document.hidden)return;ticking=true;try{if(device?.profile){await refresh();if(!lastPending){lastPending="yes";await swReady;await pushStatus();}}else{lastPending="";await pollPending();}}finally{ticking=false;}}
if(device?.profile)view("home");else if(device?.request)pendingView();else view("login");tick();setInterval(tick,2500);

if(typeof initAmigasUpdater==="function")initAmigasUpdater({canReload:()=>!call&&!incoming&&!autoCall&&!pendingVideoRoom&&!pendingVideoBusy&&!avatarSaving&&!$("call-dialog").open&&!$("incoming").open});
