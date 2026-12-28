"use strict";
const $=id=>document.getElementById(id);
const encoder=new TextEncoder(),decoder=new TextDecoder();
const b64=a=>{let s="";for(const n of new Uint8Array(a))s+=String.fromCharCode(n);return btoa(s).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");};
const un64=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const randomHex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,"0")).join("");
async function api(action,data={},token=""){
 const base=window.AMIGAS_CONFIG?.apiBase;if(!base)throw Error("Servidor não configurado.");
 let res;try{res=await fetch(base.replace(/\/$/,"")+"/api",{method:"POST",headers:{"Content-Type":"application/json",...(token?{"Authorization":"Bearer "+token}:{})},body:JSON.stringify({action,...data}),cache:"no-store",signal:AbortSignal.timeout?AbortSignal.timeout(15000):undefined});}catch{throw Error("Não foi possível conectar. Confira a internet.");}
 let out;try{out=await res.json();}catch{throw Error("Servidor indisponível.");}if(!res.ok)throw Object.assign(Error(out.error||"Não foi possível concluir."),{status:res.status});return out;
}
let toastTimer;
function toast(msg){const el=$("toast");el.textContent=msg;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4500);}
function el(tag,cls,text){const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x;}
function button(text,cls,fn,disabled=false){const x=el("button","button "+cls,text);x.type="button";x.disabled=disabled;x.addEventListener("click",async()=>{if(x.disabled)return;x.disabled=true;try{await fn();}catch(e){toast(e.message);}finally{x.disabled=disabled;}});return x;}
function initials(n){return Array.from(n||"♡")[0].toLocaleUpperCase("pt-BR");}
function showError(id,e){const x=$(id);x.textContent=e?.message||String(e||"");x.hidden=!e;}
async function makeIdentity(){const keys=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);return {token:randomHex(32),privateKey:await crypto.subtle.exportKey("jwk",keys.privateKey),publicKey:b64(await crypto.subtle.exportKey("raw",keys.publicKey))};}
async function roomKey(privateJwk,publicRaw,room){const priv=await crypto.subtle.importKey("jwk",privateJwk,{name:"ECDH",namedCurve:"P-256"},false,["deriveBits"]);const pub=await crypto.subtle.importKey("raw",un64(publicRaw),{name:"ECDH",namedCurve:"P-256"},false,[]);const bits=await crypto.subtle.deriveBits({name:"ECDH",public:pub},priv,256);const base=await crypto.subtle.importKey("raw",bits,"HKDF",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:encoder.encode(room),info:encoder.encode("cantinho-amigas-v3-room")},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);}
async function encrypt(key,room,sender,kind,value){const iv=crypto.getRandomValues(new Uint8Array(12));return b64(iv)+"."+b64(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(room+"|"+sender+"|"+kind)},key,encoder.encode(JSON.stringify(value))));}
async function decrypt(key,room,sender,kind,body){const [iv,ct]=body.split(".");return JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:un64(iv),additionalData:encoder.encode(room+"|"+sender+"|"+kind)},key,un64(ct))));}
