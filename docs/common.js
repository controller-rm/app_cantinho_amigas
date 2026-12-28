"use strict";
window.Amigas = (() => {
  const $ = (id) => document.getElementById(id);
  const rand=(n=32)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,"0")).join("");
  const storagePrefix="amigas-v2:"+location.pathname.replace(/(?:index|admin)\.html$/,"").replace(/\/$/,"")+":";
  function storageGet(k){try{return JSON.parse(localStorage.getItem(storagePrefix+k)||"null");}catch{return null;}}
  function storageSet(k,v){try{if(v===null)localStorage.removeItem(storagePrefix+k);else localStorage.setItem(storagePrefix+k,JSON.stringify(v));return true;}catch{return false;}}
  const hexValid=(s,n=64)=>typeof s==="string"&&s.length===n&&/^[a-f0-9]+$/.test(s);
  const from64=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")+"=".repeat((4-s.length%4)%4)),x=>x.charCodeAt(0));
  function to64(arr){let out="";for(let j=0;j<arr.length;j+=8192)out+=String.fromCharCode(...arr.subarray(j,j+8192));return btoa(out).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");}
  async function key(k){return crypto.subtle.importKey("raw",new Uint8Array(k.match(/../g).map(x=>parseInt(x,16))),"AES-GCM",false,["encrypt","decrypt"]);}
  async function seal(k,payload,context){const iv=crypto.getRandomValues(new Uint8Array(12));const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode(context)},await key(k),new TextEncoder().encode(JSON.stringify(payload)));return to64(iv)+"."+to64(new Uint8Array(encrypted));}
  async function open(k,value,context){const [iv,ct]=value.split(".");const result=await crypto.subtle.decrypt({name:"AES-GCM",iv:from64(iv),additionalData:new TextEncoder().encode(context)},await key(k),from64(ct));return JSON.parse(new TextDecoder().decode(result));}
  function apiUrl(){
    try{const u=new URL(window.AMIGAS_CONFIG?.apiBase||"");if(u.protocol!=="https:"&&!["localhost","127.0.0.1"].includes(u.hostname))return null;return u.href.replace(/\/$/,"")+"/api";}catch{return null;}
  }
  async function api(action,data={},token=null){
    const url=apiUrl();if(!url)throw Error("Servidor não configurado. Peça ajuda ao responsável.");
    const headers={"Content-Type":"application/json"};if(token)headers.Authorization="Bearer "+token;
    const ctrl=new AbortController();const timeout=setTimeout(()=>ctrl.abort(),12000);let res;try{res=await fetch(url,{method:"POST",headers,body:JSON.stringify({action,...data}),cache:"no-store",credentials:"omit",signal:ctrl.signal});}catch{throw Error("Sem conexão com o servidor. Verifique a internet e a configuração.");}finally{clearTimeout(timeout);}
    let obj;try{obj=await res.json();}catch{throw Error("Resposta inválida do servidor.");}
    if(!res.ok){const e=Error(obj.error||"Não foi possível concluir.");e.status=res.status;throw e;}return obj;
  }
  function base(){return new URL("./",location.href).href;}
  function readFragment(raw){
    let s=String(raw||"").trim();if(s.includes("#"))s=s.split("#").at(-1);
    if(s.startsWith("ativar="))s=s.slice(7);
    if(hexValid(s))return {type:"activate",code:s};
    if(s.startsWith("sala="))s=s.slice(5);
    const p=s.split(".");if(p.length===3&&hexValid(p[0],32)&&hexValid(p[1])&&hexValid(p[2]))return {type:"room",room:p[0],invite:p[1],key:p[2]};
    return null;
  }
  function clearHash(){if(location.hash)history.replaceState(null,"",location.pathname+location.search);}
  async function copy(value){if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);return;}throw Error("Selecione o link e copie manualmente.");}
  async function share(value, text){if(navigator.share){try{await navigator.share({title:"Cantinho das Amigas",text,url:value});return "shared";}catch(e){if(e.name==="AbortError")return "cancelled";}}await copy(value);return "copied";}
  function error(form,msg){const el=form.querySelector(".form-error");el.hidden=!msg;el.textContent=msg||"";}
  function busy(form,on){for(const el of form.querySelectorAll("button,input,textarea"))el.disabled=on;}
  function show(id){const d=$(id);if(d&&!d.open)d.showModal();}
  function close(id){const d=$(id);if(d?.open)d.close();}
  let toastTimer;
  function toast(text){const el=$("toast");el.textContent=text;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.hidden=true;},4200);}
  document.addEventListener("click",e=>{const b=e.target.closest("[data-dismiss]");if(b)b.closest("dialog")?.close();});
  return {$,rand,storageGet,storageSet,hexValid,seal,open,api,apiUrl,base,readFragment,clearHash,copy,share,error,busy,show,close,toast};
})();
