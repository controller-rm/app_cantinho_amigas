import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const src=readFileSync(new URL("../../docs/sounds.js",import.meta.url),"utf8");
function fixture(){
 let time=1000,visible=true,counter=0;
 const timers=new Map(),storage=new Map(),oscillators=[];
 const param=()=>({setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}});
 class AudioMock{
  constructor(){this.state="suspended";this.currentTime=1;this.destination={};}
  async resume(){this.state="running";this.onstatechange?.();}
  createGain(){return {gain:param(),connect(){},disconnect(){}};}
  createOscillator(){const o={frequency:param(),starts:0,stops:0,connect(){},disconnect(){},start(){this.starts++;},stop(){this.stops++;}};oscillators.push(o);return o;}
 }
 const c=vm.createContext({window:{AudioContext:AudioMock},document:{hidden:false},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},setTimeout,clearTimeout,Date});
 vm.runInContext(src+"\n globalThis.exports={AmigasSounds,AmigasAlertTracker,chooseCallRing};",c);
 const sound=new c.exports.AmigasSounds({visible:()=>visible,now:()=>time,timer:(fn,ms)=>{const id=++counter;timers.set(id,{fn,at:time+ms});return id;},cancel:id=>timers.delete(id)});
 function advance(ms){const end=time+ms;while(true){const next=[...timers.entries()].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>end)break;time=next[1].at;timers.delete(next[0]);next[1].fn();}time=end;}
 return {...c.exports,sound,timers,oscillators,storage,advance,setVisible:v=>visible=v,now:()=>time};
}
test("som só toca após liberação, e a preferência mudo é persistida",async()=>{
 const {sound,oscillators,storage}=fixture();assert.equal(sound.status(),"locked");assert.equal(sound.play("sent"),false);assert.equal(oscillators.length,0);
 await sound.unlock();assert.equal(sound.status(),"ready");assert.equal(sound.play("sent"),true);assert.equal(oscillators.length,1);
 assert.equal(sound.play("received"),true);assert.equal(oscillators.length,3);
 sound.setEnabled(false);assert.equal(sound.status(),"muted");assert.equal(sound.play("received"),false);assert.equal(storage.get("amigas-v3-alert-sound"),"off");
 sound.setEnabled(true);assert.equal(storage.get("amigas-v3-alert-sound"),"on");
});
test("toque repete sem duplicar timer, para ao atender, silenciar, fechar ou expirar",async()=>{
 const {sound,timers,oscillators,advance,setVisible,now}=fixture();await sound.unlock();
 const ring={mode:"incoming",key:"invite:a",expires:now()+7000};sound.setRing(ring);
 const first=oscillators.length;assert.equal(first,3);assert.equal(timers.size,1);
 sound.setRing({...ring});assert.equal(oscillators.length,first);assert.equal(timers.size,1);
 advance(3000);assert.ok(oscillators.length>first);assert.equal(timers.size,1);
 sound.setRing(null);assert.equal(timers.size,0);const after=oscillators.length;advance(6000);assert.equal(oscillators.length,after);
 sound.setRing({mode:"outgoing",key:"b",expires:now()+2000});assert.equal(timers.size,1);advance(2500);assert.equal(timers.size,0);
 sound.setRing({mode:"incoming",key:"c",expires:now()+6000});sound.setEnabled(false);assert.equal(timers.size,0);
 sound.setEnabled(true);assert.equal(timers.size,1);setVisible(false);sound.suspendOutput();assert.equal(timers.size,0);advance(3000);assert.equal(timers.size,0);
});
test("mensagens e convites tocam uma única vez por atualização, sem reler histórico",()=>{
 const {AmigasAlertTracker}=fixture(),tracker=new AmigasAlertTracker();
 const room=(n,unread=0)=>({id:"r",status:"open",latest_incoming_id:n,unread});
 const snapshot=(...rooms)=>({profile:{id:"a"},rooms});
 assert.equal(tracker.update(snapshot(room(99,2))),null);
 assert.equal(tracker.update(snapshot(room(99,0))),null);
 assert.equal(tracker.update(snapshot(room(100,0))),"received");assert.equal(tracker.update(snapshot(room(100,1))),null);
 const invite={id:"b",status:"pending",invite_kind:"chat",to_id:"a"};
 assert.equal(tracker.update(snapshot(room(100),invite)),"invite");assert.equal(tracker.update(snapshot(room(100),invite)),null);
 tracker.reset();assert.equal(tracker.update(snapshot(room(200))),null);
});
test("seleção do toque separa convite de vídeo, oferta e espera e termina após resposta",()=>{
 const {chooseCallRing}=fixture(),now=1000,pendingIncoming={id:"in",expires:8000},pendingOutgoing={id:"out",expires:8000};
 assert.equal(chooseCallRing({pendingIncoming,pendingOutgoing,now}).mode,"incoming");
 assert.equal(chooseCallRing({pendingOutgoing,now}).mode,"outgoing");
 assert.equal(chooseCallRing({incoming:{id:"offer",created:1000},now}).key,"offer:offer");
 assert.equal(chooseCallRing({call:{id:"call",ringing:true,ringExpires:8000},now}).mode,"outgoing");
 assert.equal(chooseCallRing({call:{id:"call",ringing:false,ringExpires:8000},pendingIncoming,now}),null);
 assert.equal(chooseCallRing({pendingIncoming,pendingOutgoing,now:9000}),null);
});
