// Teste de lógica e estrutura DOM sem browser. Não representa teste de renderização visual.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
function fixture(){
 class Node{
  constructor(tag="div"){this.tagName=tag;this.className="";this.children=[];this.dataset={};this.attrs={};this.hidden=false;this.textContent="";this.value="";this.selectionStart=0;this.selectionEnd=0;this.maxLength=1000;this.style={setProperty(){},removeProperty(){}};}
  get childElementCount(){return this.children.length;}
  get classList(){const self=this;return {contains:x=>self.className.split(/\s+/).includes(x),toggle(x,on){const a=new Set(self.className.split(/\s+/).filter(Boolean));if(on===undefined)on=!a.has(x);if(on)a.add(x);else a.delete(x);self.className=[...a].join(" ");return on;},remove(x){self.className=self.className.split(/\s+/).filter(v=>v!==x).join(" ");}};}
  setAttribute(k,v){this.attrs[k]=String(v);}
  removeAttribute(k){delete this.attrs[k];}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  showModal(){this.open=true;}
  close(){this.open=false;}
  blur(){}
  addEventListener(){}
  setRangeText(text,start,end){this.value=this.value.slice(0,start)+text+this.value.slice(end);this.selectionStart=this.selectionEnd=start+text.length;}
 }
 const nodes=new Map();const $=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
 const c=vm.createContext({document:{getElementById:$,createElement:t=>new Node(t),addEventListener(){},hidden:true},window:{addEventListener(){}},location:{href:"https://controller-rm.github.io/app_cantinho_amigas/"},URL,history:{replaceState(){}},navigator:{},localStorage:{getItem(){return null;},setItem(){},removeItem(){}},TextEncoder,TextDecoder,crypto,btoa,atob,Uint8Array,console,setTimeout(){},clearTimeout(){},setInterval(){},requestAnimationFrame(){}});
 const read=p=>readFileSync(new URL("../../docs/"+p,import.meta.url),"utf8");
 vm.runInContext(read("common.js")+"\n"+read("sounds.js")+"\n"+read("updater.js")+"\n"+read("app.js")+"\nglobalThis.exports={AVATARS,avatarData,createAvatar,renderAvatarOptions,messageRow,emojiOnly,buildEmojiGrid,insertEmoji,rememberEmojiSelection,setState:s=>{state=s;},selectAvatar:id=>{selectedAvatar=id;},syncCallAlerts,setDevice:d=>{device=d;},sounds};",c);
 return {...c.exports,$,document:c.document};
}
test("20 avatares distintos com opções selecionáveis e fallback",()=>{
 const {AVATARS,avatarData,createAvatar,renderAvatarOptions,selectAvatar,$}=fixture();
 assert.equal(AVATARS.length,20);assert.equal(new Set(AVATARS.map(x=>x.emoji)).size,20);
 assert.equal(avatarData(0),null);assert.equal(avatarData(21),null);
 assert.equal(createAvatar("Lili",null).textContent,"L");assert.equal(createAvatar("Lili",1).textContent,"🦊");
 selectAvatar(4);renderAvatarOptions();assert.equal($("avatar-grid").children.length,20);assert.equal($("avatar-grid").children[3].attrs["aria-pressed"],"true");assert.equal($("avatar-save").disabled,false);
});
test("mensagens mostram nome, avatar, remetente, emoji ampliado e texto literal",()=>{
 const {setState,messageRow,emojiOnly}=fixture();setState({profile:{id:"a",nickname:"Lili",avatar:4}});const room={other_name:"Bia",other_avatar:2};
 const a=messageRow({sender_id:"a",created_at:1},"Oi! 💜",room),b=messageRow({sender_id:"b",created_at:1},"😍😍",room);
 assert.equal(a.classList.contains("mine"),true);assert.equal(b.classList.contains("mine"),false);
 assert.equal(a.children[0].textContent,"🦄");assert.equal(b.children[0].textContent,"🐱");
 assert.equal(a.children[1].children[0].textContent,"Você · Lili");assert.equal(b.children[1].children[0].textContent,"Bia");
 assert.equal(b.children[1].children[1].classList.contains("message-emoji-only"),true);
 assert.equal(emojiOnly("❤️ 🦄"),true);assert.equal(emojiOnly("Oi 🦄"),false);assert.equal(emojiOnly("!!!"),false);
 assert.equal(messageRow({sender_id:"a",created_at:1},"<script>",room).children[1].children[1].textContent,"<script>");
});
test("painel de emojis oferece 60 opções e insere no cursor sem ultrapassar limite",()=>{
 const {buildEmojiGrid,insertEmoji,rememberEmojiSelection,$}=fixture();buildEmojiGrid();
 const groups=$("emoji-grid").children.filter(n=>n.className==="emoji-buttons");assert.equal(groups.flatMap(g=>g.children).length,60);
 const input=$("message");input.value="Oi Bia";input.selectionStart=input.selectionEnd=2;rememberEmojiSelection();insertEmoji("💜");assert.equal(input.value,"Oi💜 Bia");insertEmoji("😊");assert.equal(input.value,"Oi💜😊 Bia");
 input.value="x".repeat(1000);input.selectionStart=input.selectionEnd=1000;rememberEmojiSelection();insertEmoji("🎉");assert.equal(input.value.length,1000);
});
test("convite de vídeo abre aviso de chamada e mantém toque até convite desaparecer",()=>{
 const {setDevice,setState,syncCallAlerts,sounds,$,document}=fixture();document.hidden=false;setDevice({profile:{id:"a"}});
 const r={id:"r",status:"pending",invite_kind:"video",to_id:"a",other_name:"Bia",other_avatar:2,expires:Date.now()+30000};
 setState({profile:{id:"a"},rooms:[r]});syncCallAlerts();
 assert.equal($("video-invite-dialog").open,true);assert.equal($("video-invite-title").textContent,"Bia está chamando!");
 assert.equal(sounds.ring.key,"invite:r");
 setState({profile:{id:"a"},rooms:[{...r,status:"open"}]});syncCallAlerts();
 assert.equal($("video-invite-dialog").open,false);assert.equal(sounds.ring,null);
});
