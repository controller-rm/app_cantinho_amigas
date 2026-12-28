import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const src=readFileSync(new URL("../../docs/common.js",import.meta.url),"utf8");
test("ECDH/HKDF/AES-GCM: chaves compartilhadas, adulteração, sala e remetente diferentes",async()=>{
 const c=vm.createContext({TextEncoder,TextDecoder,crypto,btoa,atob,Uint8Array,console});
 vm.runInContext(src+"\n;globalThis.exports={makeIdentity,roomKey,encrypt,decrypt};",c);
 const {makeIdentity,roomKey,encrypt,decrypt}=c.exports;
 const a=await makeIdentity(),b=await makeIdentity(),z=await makeIdentity();
 const room="room-a",ka=await roomKey(a.privateKey,b.publicKey,room),kb=await roomKey(b.privateKey,a.publicKey,room),kz=await roomKey(z.privateKey,a.publicKey,room);
 const cipher=await encrypt(ka,room,"a","message",{text:"Olá 💜"});
 assert.equal((await decrypt(kb,room,"a","message",cipher)).text,"Olá 💜");
 await assert.rejects(decrypt(kz,room,"a","message",cipher));await assert.rejects(decrypt(kb,room,"b","message",cipher));await assert.rejects(decrypt(kb,room,"a","signal",cipher));await assert.rejects(decrypt(kb,"other","a","message",cipher));
});
