// Gera o manifesto de integridade para publicação da interface, sem alterar a API.
// Uso: node backend/scripts/preparar-versao.mjs 3.3.0
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
const version=process.argv[2];
if(!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version||""))throw Error("Informe a versão (ex.: 3.3.0).");
const dir=new URL("../../docs/",import.meta.url);
const path=name=>new URL(name,dir);
for(const name of ["index.html","admin.html"]){
 let html=readFileSync(path(name),"utf8").replace(/(<meta name="amigas-version" content=")[^"]+(")/g,(_,a,b)=>a+version+b)
  .replace(/(id="app-version">)[^<]+/g,(_,a)=>a+version)
  .replace(/\?v=\d+\.\d+\.\d+/g,"?v="+version).replace(/\r\n/g,"\n");
 writeFileSync(path(name),html);
}
for(const [name,pattern] of [["sw.js",/const RELEASE="[^"]+"/],["updater.js",/const AMIGAS_APP_VERSION="[^"]+"/]]){
 const s=readFileSync(path(name),"utf8");if(!pattern.test(s))throw Error("Marcador de versão ausente: "+name);
 writeFileSync(path(name),s.replace(pattern,m=>m.replace(/"[^"]+"/,'"'+version+'"')).replace(/\r\n/g,"\n"));
}
const assets=["index.html","admin.html","style.css","common.js","app.js","sounds.js","updater.js","admin.js","config.js","manifest.webmanifest","icon-192.png","icon-512.png","icon-maskable.png"];
const files={};
for(const name of assets){
 if(/\.(html|js|css|webmanifest)$/.test(name)){const text=readFileSync(path(name),"utf8");if(text.includes("\r\n"))writeFileSync(path(name),text.replace(/\r\n/g,"\n"));}
 files[name]=createHash("sha256").update(readFileSync(path(name))).digest("hex");
}
writeFileSync(path("version.json"),JSON.stringify({version,files},null,2)+"\n");
console.log("Interface "+version+": manifesto gerado com "+assets.length+" arquivos validados.");
