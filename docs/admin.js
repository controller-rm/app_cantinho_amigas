"use strict";
(() => {
const A=window.Amigas,{$}=A;let key=null, pending=null, busy=false;
const status=(msg)=>A.toast(msg);
function toggle(on){$("admin-login").hidden=on;$("admin-dashboard").hidden=!on;}
async function api(action,data={}){if(!key)throw Error("Entre no painel novamente.");return A.api(action,data,key);}
function display(s){
 for(const d of s.devices){const t=$("slot-"+d.slot+"-status");t.textContent=d.linked?"● Autorizado":d.enrollment_expires>Date.now()?"◷ Convite ativo":"○ Não autorizado";t.className=d.linked?"device-on":"";}
 $("room-admin-status").textContent=s.activeRoom?"Uma sala está aberta.":"Nenhuma sala aberta.";$("admin-close").disabled=!s.activeRoom;
 $("turn-status").textContent=s.hasTurn?"Credenciais TURN configuradas no servidor.":"Conexão direta (STUN); TURN não configurado.";
}
async function refresh(){const s=await api("admin-status");display(s);}
function logout(){key=null;pending=null;A.close("enrollment-dialog");A.close("confirm-dialog");$("admin-key").value="";toggle(false);}
function confirm(action,slot){
 pending={action,slot};
 $("confirm-title").textContent=action==="generate"?"Gerar novo acesso?":action==="revoke"?"Revogar este aparelho?":"Encerrar a sala?";
 $("confirm-text").textContent=action==="generate"?"O acesso anterior deste aparelho será invalidado e a sala atual será encerrada.":action==="revoke"?"O aparelho deixará de ter acesso, e a sala atual será encerrada.":"A sala será encerrada e as mensagens excluídas para as duas participantes.";
 A.show("confirm-dialog");
}
async function execute(){
 if(!pending||busy)return;busy=true;const p=pending;pending=null;A.close("confirm-dialog");
 try{
  if(p.action==="generate"){
    const out=await api("admin-new",{slot:p.slot});$("activation-raw").value=out.code;$("activation-link").value=A.base()+"#ativar="+out.code;
    $("enrollment-title").textContent="Ativar aparelho "+p.slot;$("enrollment-expiry").textContent="Válido até "+new Date(out.expires).toLocaleString("pt-BR")+". Uso único.";
    A.show("enrollment-dialog");
  }else if(p.action==="revoke"){await api("admin-revoke",{slot:p.slot});status("Acesso revogado.");}
  else{await api("admin-close");status("Sala encerrada.");}
  await refresh();
 }catch(e){if(e.status===401)logout();status(e.message);}finally{busy=false;}
}
$("admin-config").hidden=!!A.apiUrl();$("admin-form").addEventListener("submit",async e=>{
 e.preventDefault();const f=e.currentTarget;A.error(f,"");A.busy(f,true);key=$("admin-key").value.trim();
 try{await refresh();$("admin-key").value="";toggle(true);}catch(e){key=null;A.error(f,e.message);}finally{A.busy(f,false);}
});
$("enrollment-dialog").addEventListener("close",()=>{$("activation-link").value="";$("activation-raw").value="";});
document.addEventListener("click",async e=>{
 const b=e.target.closest("[data-action]");if(!b||b.disabled)return;
 try{
  switch(b.dataset.action){
   case "generate":case "revoke":confirm(b.dataset.action,Number(b.dataset.slot));break;
   case "admin-close":confirm("close");break;
   case "refresh":await refresh();status("Status atualizado.");break;
   case "logout":logout();break;
   case "confirm":await execute();break;
   case "copy-activation":await A.copy($("activation-link").value);status("Link de ativação copiado.");break;
   case "share-activation":if(await A.share($("activation-link").value,"Convite de ativação do Cantinho das Amigas. Uso único.")==="copied")status("Link copiado. Cole no WhatsApp.");break;
  }
 }catch(e){if(e.status===401)logout();status(e.message);}
});
window.addEventListener("pagehide",logout);
})();
