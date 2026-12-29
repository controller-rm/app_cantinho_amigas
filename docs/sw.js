// Cada versão é instalada de forma completa e validada antes de assumir o controle.
const RELEASE="3.3.0";
const SCOPE=new URL(self.registration.scope);
const CACHE_PREFIX="cantinho-amigas-release:"+SCOPE.pathname+":";
const CACHE=CACHE_PREFIX+RELEASE;
const ASSET_FILES=["index.html","admin.html","style.css","common.js","app.js","sounds.js","updater.js","admin.js","config.js","manifest.webmanifest","icon-192.png","icon-512.png","icon-maskable.png"];
const assetURL=file=>new URL(file+(/\.(?:js|css)$/.test(file)?"?v="+RELEASE:""),SCOPE).href;
const assetByURL=new Map(ASSET_FILES.map(file=>[assetURL(file),file]));
const digestHex=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
async function fetchRelease(){
 const nonce=Date.now()+"-"+Math.random().toString(36).slice(2);
 const url=new URL("version.json",SCOPE);url.searchParams.set("check",nonce);
 const manifestResponse=await fetch(url.href,{cache:"no-store"});
 if(!manifestResponse.ok)throw Error("Manifesto de versão indisponível.");
 const manifest=await manifestResponse.json();
 if(manifest.version!==RELEASE||!manifest.files||ASSET_FILES.some(file=>!/^([0-9a-f]{64})$/.test(manifest.files[file]||"")))throw Error("Publicação ainda não está consistente.");
 // Validar todos os bytes antes de escrever qualquer arquivo no cache novo.
 const assets=await Promise.all(ASSET_FILES.map(async file=>{
  const key=assetURL(file),fresh=new URL(key);fresh.searchParams.set("__amigas_install",nonce);
  const res=await fetch(fresh.href,{cache:"no-store",credentials:"same-origin"});
  if(!res.ok||await digestHex(await res.clone().arrayBuffer())!==manifest.files[file])throw Error("Arquivo incompleto ou antigo: "+file);
  return {key,res};
 }));
 const cache=await caches.open(CACHE);
 for(const item of assets)await cache.put(item.key,item.res);
}
self.addEventListener("install",e=>e.waitUntil((async()=>{await fetchRelease();await self.skipWaiting();})()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
 // Apenas caches desta aplicação e deste escopo; jamais localStorage ou IndexedDB.
 for(const key of await caches.keys())if(key!==CACHE&&key.startsWith(CACHE_PREFIX))await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener("message",e=>{
 if(e.data?.type==="AMIGAS_GET_VERSION"){e.ports?.[0]?.postMessage({version:RELEASE});return;}
 if(e.data?.type==="AMIGAS_SKIP_WAITING")e.waitUntil(self.skipWaiting());
});
self.addEventListener("fetch",e=>{
 const req=e.request,url=new URL(req.url);
 if(req.method!=="GET"||url.origin!==SCOPE.origin||!url.pathname.startsWith(SCOPE.pathname))return;
 const path=url.pathname.slice(SCOPE.pathname.length);
 // A versão publicada nunca vem da cache — inclusive em caso de falta de internet.
 if(path==="version.json"){
  e.respondWith(fetch(req,{cache:"no-store"}).catch(()=>new Response(JSON.stringify({error:"Sem conexão"}),{status:503,headers:{"Content-Type":"application/json"}})));
  return;
 }
 let key=null;
 if(req.mode==="navigate"&&(path===""||path==="index.html"||path==="admin.html"))key=assetURL(path==="admin.html"?"admin.html":"index.html");
 else if(assetByURL.has(url.href))key=url.href;
 if(!key)return;
 e.respondWith((async()=>{
  const cache=await caches.open(CACHE),cached=await cache.match(key);
  if(cached)return cached;
  // Se o SO removeu o cache de assets, tente a rede; não escreva dados sem validação.
  return fetch(req,{cache:"no-store"}).catch(()=>new Response("Sem conexão. Abra o app com internet para atualizar.",{status:503}));
 })());
});
self.addEventListener("push",e=>e.waitUntil((async()=>{
 // O som do aviso push é determinado pelo sistema operacional. Não há toque nativo personalizado.
 const scope=self.registration.scope;const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
 for(const c of clients)if(c.url.startsWith(scope)&&!new URL(c.url).pathname.endsWith("admin.html"))c.postMessage({type:"inbox"});
 await self.registration.showNotification("Cantinho das Amigas",{body:"Você tem um convite ou mensagem. Toque para abrir.",icon:"./icon-192.png",badge:"./icon-192.png",tag:"amigas-inbox",renotify:true,data:{url:scope}});
})()));
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil((async()=>{const scope=self.registration.scope;for(const c of await self.clients.matchAll({type:"window",includeUncontrolled:true})){if(c.url.startsWith(scope)&&!new URL(c.url).pathname.endsWith("admin.html")){await c.focus();c.postMessage({type:"inbox"});return;}}await self.clients.openWindow(scope+"?inbox=1");})());});
