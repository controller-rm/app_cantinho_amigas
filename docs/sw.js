const CACHE="cantinho-amigas-v3.2.0";
const ASSETS=["./","./index.html","./admin.html","./style.css?v=3.2","./common.js?v=3.2","./app.js?v=3.2","./sounds.js?v=3.2","./admin.js?v=3.2","./config.js?v=3.2","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-maskable.png"];
self.addEventListener("install",e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(ASSETS);await self.skipWaiting();})()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==CACHE&&/cantinho|amigas/i.test(k))await caches.delete(k);await self.clients.claim();})()));
self.addEventListener("fetch",e=>{const req=e.request,url=new URL(req.url);if(req.method!=="GET"||url.origin!==location.origin||!url.pathname.startsWith(new URL(self.registration.scope).pathname))return;e.respondWith((async()=>{try{const res=await fetch(req,{cache:"no-store"});if(res.ok){const c=await caches.open(CACHE);await c.put(req,res.clone());}return res;}catch{const c=await caches.open(CACHE);return await c.match(req,{ignoreSearch:true})||(req.mode==="navigate"?await c.match("./index.html"):null)||new Response("Sem conexão",{status:503});}})());});
self.addEventListener("push",e=>e.waitUntil((async()=>{
 // O som do aviso push é determinado pelo sistema operacional. Não há toque nativo personalizado.
 const scope=self.registration.scope;const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
 for(const c of clients)if(c.url.startsWith(scope)&&!new URL(c.url).pathname.endsWith("admin.html"))c.postMessage({type:"inbox"});
 await self.registration.showNotification("Cantinho das Amigas",{body:"Você tem um convite ou mensagem. Toque para abrir.",icon:"./icon-192.png",badge:"./icon-192.png",tag:"amigas-inbox",renotify:true,data:{url:scope}});
})()));
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil((async()=>{const scope=self.registration.scope;for(const c of await self.clients.matchAll({type:"window",includeUncontrolled:true})){if(c.url.startsWith(scope)&&!new URL(c.url).pathname.endsWith("admin.html")){await c.focus();c.postMessage({type:"inbox"});return;}}await self.clients.openWindow(scope+"?inbox=1");})());});
