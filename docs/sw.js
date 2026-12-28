const scope = new URL(self.registration.scope);
const VERSION = "amigas-v2.0.0";
const CACHE = VERSION + ":" + scope.pathname;
const assets = ["./","./index.html","./style.css","./config.js","./common.js","./app.js","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-maskable.png","./admin.html","./admin.js"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("amigas-")&&k.endsWith(":"+scope.pathname)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// Apenas arquivos estáticos do próprio aplicativo; nenhuma mensagem, token, API ou mídia é armazenada.
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);if(e.request.method!=="GET"||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
  const key=u.pathname.slice(scope.pathname.length);if(!assets.includes("./"+key))return;
  e.respondWith(fetch(e.request,{cache:"no-cache"}).then(r=>{if(r.ok){const copy=r.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(e.request,copy)));}return r;}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||new Response("Sem conexão com a internet.",{status:503}))));
});
