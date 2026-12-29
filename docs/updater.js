"use strict";
// Versão da interface (independente da versão da API).
const AMIGAS_APP_VERSION="3.3.0";
const APP_UPDATE_TIMEOUT=25000;
let amigasRegistrationPromise=null,amigasUpdaterInitialized=false;
function semverParts(value){
 if(typeof value!=="string"||!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(value))return null;
 return value.split(".").map(Number);
}
function compareAppVersions(a,b){
 const aa=semverParts(a),bb=semverParts(b);if(!aa||!bb)throw Error("Versão inválida.");
 for(let i=0;i<3;i++)if(aa[i]!==bb[i])return Math.sign(aa[i]-bb[i]);
 return 0;
}
function deadlinePromise(p,ms,message="A conexão demorou demais. Tente novamente."){
 let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));
}
function registerAmigasWorker(){
 if(!("serviceWorker" in navigator))return Promise.reject(Error("Este navegador não oferece atualização instalada."));
 if(amigasRegistrationPromise)return amigasRegistrationPromise;
 // URL estável e sem consultar o cache HTTP do script do worker. A mesma
 // inscrição Web Push e o mesmo escopo são mantidos.
 amigasRegistrationPromise=navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"})
  .catch(e=>{amigasRegistrationPromise=null;throw e;});
 return amigasRegistrationPromise;
}
async function fetchPublishedVersion(){
 const url=new URL("./version.json",location.href);url.searchParams.set("check",Date.now()+"-"+Math.random().toString(36).slice(2));
 const abort=new AbortController();let timer;
 try{
  timer=setTimeout(()=>abort.abort(),10000);
  const res=await fetch(url.href,{cache:"no-store",signal:abort.signal,credentials:"same-origin"});
  if(!res.ok)throw Error("Não foi possível consultar a versão publicada.");
  const data=await res.json();if(!semverParts(data.version))throw Error("Versão publicada inválida.");
  return data.version;
 }finally{clearTimeout(timer);}
}
function workerVersion(worker,ms=850){
 if(!worker||typeof MessageChannel!=="function")return Promise.resolve(null);
 return new Promise(resolve=>{
  const channel=new MessageChannel();let ended=false,timer;
  const finish=value=>{if(ended)return;ended=true;clearTimeout(timer);channel.port1.onmessage=null;channel.port1.close();resolve(value);};
  timer=setTimeout(()=>finish(null),ms);
  channel.port1.onmessage=e=>finish(semverParts(e.data?.version)?e.data.version:null);
  try{worker.postMessage({type:"AMIGAS_GET_VERSION"},[channel.port2]);}catch{finish(null);}
 });
}
async function waitForPublishedWorker(reg,target,{limit=APP_UPDATE_TIMEOUT,now=()=>Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms)),readVersion=workerVersion}={}){
 const end=now()+limit;
 do{
  // Apenas o worker ativo e já instalado pode liberar a navegação.
  const active=reg.active;
  if(active&&active.state==="activated"&&await readVersion(active)===target)return true;
  if(reg.waiting){
   const v=await readVersion(reg.waiting);
   if(v===target)try{reg.waiting.postMessage({type:"AMIGAS_SKIP_WAITING"});}catch{}
  }
  if(now()>=end)return false;await pause(400);
 }while(now()<end);
 return false;
}
function freshNavigation(target){
 // Não limpar localStorage/IndexedDB, nem remover a inscrição do PWA.
 // Query exclusiva para impedir reaproveitamento da navegação pela cache HTTP.
 const url=new URL(location.href);
 url.searchParams.set("__amigas_atualizada",target);url.searchParams.set("__amigas_reload",String(Date.now()));
 location.replace(url.href);
}
function initAmigasUpdater({canReload=()=>!["call-dialog","incoming","video-invite-dialog"].some(id=>document.getElementById(id)?.open)}={}){
 const button=document.getElementById("update-app"),status=document.getElementById("update-status"),label=document.getElementById("app-version");
 if(amigasUpdaterInitialized||!button||!status||!label)return;amigasUpdaterInitialized=true;
 const installed=AMIGAS_APP_VERSION;label.textContent=installed;
 let checking=false,updating=false,lastCheck=0,published=null;
 const setStatus=(text,state="")=>{status.textContent=text;status.dataset.state=state;};
 function showLatest(v){
  published=v;
  if(compareAppVersions(v,installed)>0){setStatus("Nova versão "+v+" disponível!","available");button.textContent="Atualizar agora";return;}
  if(compareAppVersions(v,installed)<0){setStatus("A publicação está propagando. Tente novamente em instantes.","available");button.textContent="Verificar versão";return;}
  setStatus("Você está na versão mais recente.","ok");button.textContent="Atualizar aplicativo";
 }
 const initialURL=new URL(location.href),requested=initialURL.searchParams.get("__amigas_atualizada");
 if(requested){
  if(requested===installed)setStatus("Atualização concluída!","ok");
  else setStatus("A versão ainda não mudou. Tente atualizar novamente.","available");
  initialURL.searchParams.delete("__amigas_atualizada");initialURL.searchParams.delete("__amigas_reload");
  try{history.replaceState(history.state,"",initialURL.href);}catch{}
 }
 async function check(force=false){
  if(checking||updating||document.hidden||(!force&&Date.now()-lastCheck<60000))return;
  checking=true;lastCheck=Date.now();
  try{const v=await fetchPublishedVersion();if(!updating)showLatest(v);}
  catch{if(!updating)setStatus("Conecte-se à internet para verificar.","");}
  finally{checking=false;}
 }
 button.addEventListener("click",async()=>{
  if(updating)return;
  if(!canReload()){setStatus("Encerre a chamada ou aguarde a operação para atualizar.","available");return;}
  updating=true;button.disabled=true;button.textContent="Verificando…";setStatus("Buscando a versão publicada…");
  try{
   const target=await fetchPublishedVersion();published=target;
   const comparison=compareAppVersions(target,installed);
   if(comparison<0)throw Error("A publicação ainda está propagando. Tente novamente em instantes.");
   if(!("serviceWorker" in navigator)){
    if(comparison===0){showLatest(target);return;}
    if(!canReload())throw Error("Encerre a chamada antes de atualizar.");
    setStatus("Recarregando a nova versão…");freshNavigation(target);return;
   }
   setStatus("Preparando os arquivos da versão "+target+"…");
   button.textContent="Atualizando…";
   const reg=await deadlinePromise(registerAmigasWorker(),12000,"Não foi possível iniciar a atualização. Tente novamente.");
   // Mesmo na versão atual, corrige uma inscrição antiga (por exemplo, após a
   // primeira navegação da V3.2 para V3.3).
   if(reg.active?.state==="activated"&&await workerVersion(reg.active)===target&&comparison===0){
    showLatest(target);return;
   }
   await deadlinePromise(reg.update(),12000,"A atualização não respondeu. Tente novamente.");
   if(!await waitForPublishedWorker(reg,target))throw Error("Os arquivos ainda estão sendo publicados. Aguarde um pouco e tente novamente.");
   if(!canReload())throw Error("Nova versão pronta. Encerre a chamada e toque em Atualizar novamente.");
   setStatus("Nova versão pronta. Abrindo…","ok");
   freshNavigation(target);
  }catch(e){
   setStatus(e.name==="AbortError"?"Sem resposta da internet. Tente novamente.":(e.message||"Não foi possível atualizar. Tente novamente."),"available");
  }finally{
   updating=false;button.disabled=false;
   button.textContent=published&&compareAppVersions(published,installed)>0?"Atualizar agora":"Atualizar aplicativo";
  }
 });
 // O aviso não força recarga nem interrompe chamadas. A criança/responsável escolhe a hora.
 if(!requested)check(true);else setTimeout(()=>check(false),8000);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)check();});
 window.addEventListener("online",()=>check(true));
 setInterval(()=>check(),180000);
 // No painel administrativo o mesmo controle pode instalar/verificar o worker.
 registerAmigasWorker().catch(()=>{});
}

// Fallback caso a página tenha carregado um script de interface anterior durante a primeira publicação.
window.addEventListener("DOMContentLoaded",()=>initAmigasUpdater());
