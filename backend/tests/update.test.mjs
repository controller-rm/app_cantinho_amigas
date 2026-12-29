import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import vm from "node:vm";
const docs=new URL("../../docs/",import.meta.url),scope="https://controller-rm.github.io/app_cantinho_amigas/";
const read=name=>readFileSync(new URL(name,docs));
const manifest=JSON.parse(read("version.json").toString()),current=manifest.version;
const nextParts=current.split(".").map(Number);nextParts[2]++;const next=nextParts.join(".");
function updaterFixture({hidden=true,remote=next,currentWorker=current,allowReload=true}={}){
 const nodes=new Map(),listeners=new Map(),replacements=[];
 const node=id=>{if(!nodes.has(id))nodes.set(id,{textContent:"",dataset:{},disabled:false,addEventListener(t,f){listeners.set(id+":"+t,f);}});return nodes.get(id);};
 const reg={active:{state:"activated",postMessage(data,ports){ports[0].postMessage({version:currentWorker});}},async update(){currentWorker=remote;return this;}};
 const c=vm.createContext({URL,Date,Math,AbortController,MessageChannel,setTimeout,clearTimeout,setInterval(){},console,
  navigator:{serviceWorker:{register:async()=>reg}},window:{addEventListener(){}},document:{hidden,getElementById:node,addEventListener(){}},history:{state:null,replaceState(){}},location:{href:scope,replace:url=>replacements.push(url)},
  fetch:async()=>new Response(JSON.stringify({version:remote}),{status:200,headers:{"Content-Type":"application/json"}})
 });
 vm.runInContext(read("updater.js").toString()+"\n globalThis.exports={compareAppVersions,waitForPublishedWorker,fetchPublishedVersion,initAmigasUpdater};",c);
 return {...c.exports,reg,node,listeners,replacements,init:()=>c.exports.initAmigasUpdater({canReload:()=>allowReload})};
}
test("comparação numérica de versões e validação de formato",()=>{
 const {compareAppVersions:c}=updaterFixture();assert.equal(c("3.10.0","3.9.9"),1);assert.equal(c("3.3.0","3.3.0"),0);assert.equal(c("3.2.9","3.3.0"),-1);assert.throws(()=>c("invalida","3.3.0"));
});
test("aguarda versão correta ativa e não recarrega se instalação incompleta",async()=>{
 const {waitForPublishedWorker:wait}=updaterFixture(),reg={active:{state:"activated",version:"3.3.0"},waiting:null};
 let t=0;const opts={now:()=>t,limit:1000,readVersion:async w=>w.version,pause:async ms=>{t+=ms;if(t>=400)reg.active={state:"activated",version:"3.4.0"};}};
 assert.equal(await wait(reg,"3.4.0",opts),true);
 t=0;reg.active={state:"activating",version:"3.5.0"};assert.equal(await wait(reg,"3.5.0",{...opts,pause:async ms=>{t+=ms;}}),false);
});
test("botão atualiza o worker e recarrega no mesmo escopo com versão alvo",async()=>{
 const f=updaterFixture();f.init();await f.listeners.get("update-app:click")();
 assert.equal(f.replacements.length,1);const url=new URL(f.replacements[0]);assert.equal(url.origin,new URL(scope).origin);assert.equal(url.pathname,new URL(scope).pathname);assert.equal(url.searchParams.get("__amigas_atualizada"),next);
});
test("botão não recarrega durante chamada nem se já está atualizado",async()=>{
 const blocked=updaterFixture({allowReload:false});blocked.init();await blocked.listeners.get("update-app:click")();assert.equal(blocked.replacements.length,0);assert.match(blocked.node("update-status").textContent,/Encerre a chamada/);
 const same=updaterFixture({remote:current,currentWorker:current});same.init();await same.listeners.get("update-app:click")();assert.equal(same.replacements.length,0);assert.match(same.node("update-status").textContent,/mais recente/);
});
test("manifesto contém hashes dos arquivos publicados e versão consistente",()=>{
 assert.match(manifest.version,/^\d+\.\d+\.\d+$/);
 for(const [name,hash] of Object.entries(manifest.files))assert.equal(createHash("sha256").update(read(name)).digest("hex"),hash,name);
 assert.equal(Object.keys(manifest.files).length,13);
 for(const name of ["index.html","admin.html"])assert.ok(read(name).toString().includes('name="amigas-version" content="'+current+'"'));
 assert.ok(read("sw.js").toString().includes('const RELEASE="'+current+'"'));
 assert.ok(read("updater.js").toString().includes('const AMIGAS_APP_VERSION="'+current+'"'));
});
function workerFixture({badFile=null,badManifest=false,offline=false}={}){
 const listeners=new Map(),cached=new Map();let skips=0,puts=0,claims=0;
 const store={match:async key=>cached.get(typeof key==="string"?key:key.url)?.clone(),put:async(key,res)=>{puts++;cached.set(key,res.clone());}};
 const self={registration:{scope},skipWaiting:async()=>{skips++;},clients:{claim:async()=>{claims++;}},addEventListener:(type,fn)=>listeners.set(type,fn)};
 const c=vm.createContext({self,URL,Map,Date,Math,crypto,Uint8Array,Response,Request,console,
  caches:{open:async()=>store,keys:async()=>[],delete:async()=>true},
  fetch:async target=>{
   if(offline)throw Error("offline");const url=new URL(typeof target==="string"?target:target.url),file=url.pathname.slice(new URL(scope).pathname.length);
   if(file==="version.json")return new Response(JSON.stringify(badManifest?{...manifest,version:"3.2.0"}:manifest));
   return new Response(file===badFile?"arquivo antigo":read(file));
  }});
 vm.runInContext(read("sw.js").toString(),c);
 const trigger=async type=>{let result;listeners.get(type)({waitUntil:p=>result=p});return result;};
 return {listeners,cached,trigger,puts:()=>puts,skips:()=>skips,claims:()=>claims};
}
test("service worker instala os 13 arquivos válidos e ativa somente após verificação",async()=>{
 const f=workerFixture();await f.trigger("install");assert.equal(f.puts(),13);assert.equal(f.skips(),1);await f.trigger("activate");assert.equal(f.claims(),1);
 // Navegação do app ou painel usa o shell correspondente; consulta versão separadamente.
 let response;f.listeners.get("fetch")({request:{method:"GET",mode:"navigate",url:scope+"admin.html?__amigas_reload=1"},respondWith:p=>response=p});
 assert.match(await (await response).text(),/Área dos responsáveis/);
 f.listeners.get("fetch")({request:{method:"GET",mode:"navigate",url:scope+"?__amigas_reload=1"},respondWith:p=>response=p});
 assert.match(await (await response).text(),/Oi, amiguinha/);
});
test("arquivos antigos/misturados ou manifesto atrasado não substituem a versão instalada",async()=>{
 const f=workerFixture({badFile:"app.js"});await assert.rejects(f.trigger("install"),/Arquivo incompleto ou antigo/);assert.equal(f.puts(),0);assert.equal(f.skips(),0);
 const g=workerFixture({badManifest:true});await assert.rejects(g.trigger("install"),/Publicação ainda não está consistente/);assert.equal(g.puts(),0);
});
test("consulta de versão sem internet retorna erro e não uma versão falsa de cache",async()=>{
 const f=workerFixture({offline:true});let response;
 f.listeners.get("fetch")({request:{method:"GET",url:scope+"version.json?check=1"},respondWith:p=>response=p});
 assert.equal((await response).status,503);assert.equal(f.puts(),0);
});
