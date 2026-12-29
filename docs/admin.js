"use strict";
let session=sessionStorage.getItem("amigas-v3-admin")||"",busy=false,lastRender="";
const adm=(action,data={})=>api("admin-"+action,data,session);
function signedIn(on){$("admin-login").hidden=on;$("admin-panel").hidden=!on;}
function forget(){session="";sessionStorage.removeItem("amigas-v3-admin");lastRender="";signedIn(false);}
async function refresh(){
 if(!session||busy)return;busy=true;
 try{
  const s=await adm("status");signedIn(true);showError("admin-error",null);
  const sig=JSON.stringify([s.profiles.map(({last_seen,...p})=>p),s.requests,s.openRooms,s.pushReady,s.hasTurn]);
  if(sig===lastRender)return;lastRender=sig;
  const profiles=$("profiles");profiles.replaceChildren();
  if(!s.profiles.length)profiles.append(el("p","small","Nenhum apelido cadastrado ainda."));
  for(const p of s.profiles){
   const row=el("div","v3-profile"),a=createAvatar(p.nickname,p.avatar),info=el("div","grow"),actions=el("div","v3-actions");
   info.append(el("strong","",p.nickname),el("p",p.linked&&p.enabled?"device-on small":"small",!p.enabled?"Acesso bloqueado":p.linked?"✓ Aparelho autorizado":"Aguardando primeiro acesso"));
   if(!p.enabled)actions.append(button("Liberar","secondary",()=>change("enable",{profile:p.id})));
   if(p.enabled&&p.linked)actions.append(button("Desvincular aparelho","ghost",async()=>{if(confirm("Desvincular o aparelho de "+p.nickname+" e encerrar suas conversas?"))await change("revoke",{profile:p.id});}));
   if(p.enabled)actions.append(button("Bloquear","ghost",async()=>{if(confirm("Bloquear "+p.nickname+"?"))await change("disable",{profile:p.id});}));
   actions.append(button("Renomear","secondary",async()=>{const n=prompt("Novo apelido",p.nickname);if(n?.trim())await change("rename",{profile:p.id,nickname:n});}),button("Excluir","ghost",async()=>{if(confirm("Excluir "+p.nickname+" e encerrar suas conversas?"))await change("delete",{profile:p.id});}));
   row.append(a,info,actions);profiles.append(row);
  }
  const requests=$("requests"),typed=Object.fromEntries(Array.from(requests.querySelectorAll("input[data-request]"),x=>[x.dataset.request,x.value]));
  requests.replaceChildren();
  if(!s.requests.length)requests.append(el("p","small","Nenhum pedido pendente. Os novos pedidos aparecem aqui automaticamente."));
  for(const r of s.requests){
   const card=el("div","v3-request");card.append(el("strong","",r.nickname+(r.replacement?" — novo aparelho":"")),el("p","small",r.replacement?"A aprovação desautoriza o aparelho anterior.":"Confira o código no aparelho da criança."));
   const form=el("form",""),label=el("label","","Código exibido na tela da criança"),input=el("input","");input.placeholder="Ex.: A1B2C3";input.maxLength=6;input.minLength=6;input.required=true;input.autocomplete="off";input.dataset.request=r.id;input.value=typed[r.id]||"";label.append(input);
   const approve=el("button","button primary","Autorizar");approve.type="submit";form.append(label,approve,button("Recusar","ghost",()=>change("reject",{request:r.id})));
   form.addEventListener("submit",async e=>{e.preventDefault();approve.disabled=true;try{await change("approve",{request:r.id,checkCode:input.value.trim()});}catch(e){toast(e.message);}finally{approve.disabled=false;}});card.append(form);requests.append(card);
  }
  $("system-status").textContent=(s.pushReady?"✓ Notificações configuradas. Cada aparelho deve permitir os avisos.":"Notificações fora do aplicativo ainda precisam ser configuradas no servidor.")+" • "+(s.hasTurn?"TURN configurado.":"Vídeo direto (STUN). Algumas redes podem precisar de TURN.")+" • "+s.openRooms+" conversa(s) aberta(s).";
 }catch(e){if(e.status===401)forget();showError("admin-error",e);}finally{busy=false;}
}
async function change(action,data={}){await adm(action,data);lastRender="";toast("Atualizado!");await refresh();}
$("admin-form").addEventListener("submit",async e=>{e.preventDefault();const btn=e.target.querySelector("button");btn.disabled=true;showError("admin-error",null);try{const r=await api("admin-login",{},$("admin-key").value);session=r.token;sessionStorage.setItem("amigas-v3-admin",session);$("admin-key").value="";await refresh();}catch(e){showError("admin-error",e);}finally{btn.disabled=false;}});
$("create-form").addEventListener("submit",async e=>{e.preventDefault();const btn=e.target.querySelector("button");btn.disabled=true;try{await change("create",{nickname:$("new-nickname").value});$("new-nickname").value="";}catch(e){toast(e.message);}finally{btn.disabled=false;}});
$("logout").onclick=async()=>{try{await adm("logout");}catch{}forget();};
$("refresh").onclick=()=>{lastRender="";refresh();};
$("close-all").onclick=async()=>{if(confirm("Encerrar todas as conversas e apagar as mensagens temporárias?"))try{await change("close-all");}catch(e){toast(e.message);}};
if(session)refresh();else signedIn(false);
setInterval(()=>{if(!document.hidden)refresh();},4000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});

if(typeof initAmigasUpdater==="function")initAmigasUpdater({canReload:()=>!busy});
