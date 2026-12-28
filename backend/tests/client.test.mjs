import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {webcrypto} from "node:crypto";
const filename=new URL("../../docs/common.js",import.meta.url);
const browserURL=new URL("https://responsavel.github.io/cantinho-das-amigas/index.html");
const store=new Map(),window={AMIGAS_CONFIG:{apiBase:"https://api.example.com"}};
const sandbox={
 window,location:browserURL,URL,crypto:webcrypto,TextEncoder,TextDecoder,btoa,atob,setTimeout,clearTimeout,AbortController,
 localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
 document:{addEventListener(){},getElementById(){return null;}}
};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync(filename,"utf8"),sandbox);
const A=window.Amigas;
test("convites preservam subpasta GitHub Pages e chaves aleatórias",()=>{
 assert.equal(A.base(),"https://responsavel.github.io/cantinho-das-amigas/");
 assert.equal(A.apiUrl(),"https://api.example.com/api");
 const code=A.rand(),room=A.rand(16),invite=A.rand(),key=A.rand();
 assert.equal(A.readFragment(A.base()+"#ativar="+code).code,code);
 const value=A.readFragment(A.base()+"#sala="+room+"."+invite+"."+key);
 assert.equal(value.room,room);assert.equal(value.key,key);assert.equal(value.invite,invite);
 assert.equal(A.readFragment("random"),null);
 assert(A.storageSet("device",{slot:1}));assert.equal(A.storageGet("device").slot,1);
});
test("cifragem AES-GCM no cliente, chaves erradas e adulteração são rejeitadas",async()=>{
 const k=A.rand(),context="sala|1|message",message={text:"Oi, amiga! 💜"};
 const cipher=await A.seal(k,message,context);
 const cipher2=await A.seal(k,message,context);
 assert.notEqual(cipher,cipher2);
 assert(!cipher.includes(message.text));
 assert.equal((await A.open(k,cipher,context)).text,message.text);
 await assert.rejects(A.open(A.rand(),cipher,context));
 await assert.rejects(A.open(k,cipher,"sala|2|message"));
});
