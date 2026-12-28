// Executar dentro de backend, após wrangler deploy. A chave não é gravada em arquivo.
import { generateKeyPairSync } from "node:crypto";
import { spawnSync } from "node:child_process";
const win=process.platform==="win32";
const run=(args,options={})=>spawnSync(win?"npx.cmd":"npx",["--yes","wrangler@4",...args],{encoding:"utf8",shell:win,...options});
const list=run(["secret","list"]);
if(list.status!==0){console.error("Não foi possível consultar os secrets. Confira o login e execute novamente.");process.exit(1);}
if((list.stdout||"").includes("PUSH_PRIVATE_JWK")){console.log("Notificações já configuradas. Nenhuma chave foi alterada.");process.exit(0);}
const {privateKey}=generateKeyPairSync("ec",{namedCurve:"prime256v1"});
const jwk=JSON.stringify(privateKey.export({format:"jwk"}));
const r=run(["secret","put","PUSH_PRIVATE_JWK"],{input:jwk+"\n"});
if(r.status!==0){console.error("Não foi possível configurar a chave. Confira o login do Wrangler e tente novamente. Nenhuma chave foi exibida.");process.exit(1);}
console.log("✓ Chave de notificações configurada no Cloudflare. Nenhum segredo foi salvo no PC ou no Git.");
