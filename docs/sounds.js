"use strict";
// Efeitos de interface originais, curtos e suaves, gerados pelo Web Audio.
// Não há arquivos externos, música, microfone ou upload de áudio.
const AMIGAS_SOUND_PREF="amigas-v3-alert-sound";
const SOUND_PATTERNS=Object.freeze({
 sent:[[0,780,.095,.105]],
 received:[[0,640,.13,.115],[.16,930,.16,.105]],
 invite:[[0,550,.14,.11],[.18,820,.19,.11]],
 incoming:[[0,620,.25,.125],[.30,830,.27,.12],[.64,620,.25,.105]],
 outgoing:[[0,440,.34,.075],[.43,440,.34,.075]]
});
class AmigasSounds{
 constructor({onChange=()=>{},visible=()=>!document.hidden,now=()=>Date.now(),timer=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id)}={}){
  this.onChange=onChange;this.visible=visible;this.now=now;this.timer=timer;this.cancel=cancel;
  this.context=null;this.ring=null;this.ringTimer=null;this.ringNodes=new Set();this.effectNodes=new Set();this.unlocking=null;
  this.Audio=window.AudioContext||window.webkitAudioContext||null;
  this.enabled=true;try{this.enabled=localStorage.getItem(AMIGAS_SOUND_PREF)!=="off";}catch{}
 }
 status(){return !this.Audio?"unsupported":!this.enabled?"muted":this.context?.state==="running"?"ready":"locked";}
 ready(){return this.status()==="ready"&&this.visible();}
 async unlock(){
  if(!this.Audio||!this.enabled||!this.visible())return false;
  if(this.unlocking)return this.unlocking;
  try{
   if(!this.context||this.context.state==="closed"){
    this.context=new this.Audio();
    this.context.onstatechange=()=>{this.onChange(this.status());this.sync();};
   }
   if(this.context.state==="running"){this.onChange(this.status());this.sync();return true;}
   // Chamar resume ainda no gesto do usuário (antes de qualquer espera).
   const pending=this.context.resume();
   this.unlocking=Promise.resolve(pending).then(()=>this.status()==="ready",()=>false).finally(()=>{this.unlocking=null;this.onChange(this.status());this.sync();});
   return this.unlocking;
  }catch{this.onChange(this.status());return false;}
 }
 setEnabled(on){
  this.enabled=!!on;try{localStorage.setItem(AMIGAS_SOUND_PREF,this.enabled?"on":"off");}catch{}
  if(!on){this.stopRingOutput();this.stopNodes(this.effectNodes);}
  this.onChange(this.status());this.sync();
 }
 stopNodes(nodes){
  for(const x of nodes){try{x.osc.stop();}catch{}try{x.osc.disconnect();x.gain.disconnect();}catch{}}
  nodes.clear();
 }
 toneSequence(pattern,ring=false){
  if(!this.ready()||!SOUND_PATTERNS[pattern])return false;
  const ctx=this.context,nodes=ring?this.ringNodes:this.effectNodes,t0=ctx.currentTime+.012;
  try{
   for(const [delay,hz,duration,level] of SOUND_PATTERNS[pattern]){
    const osc=ctx.createOscillator(),gain=ctx.createGain(),t=t0+delay;
    osc.type="sine";osc.frequency.setValueAtTime(hz,t);
    gain.gain.setValueAtTime(.0001,t);gain.gain.linearRampToValueAtTime(level,t+.025);
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(gain);gain.connect(ctx.destination);
    const node={osc,gain};nodes.add(node);
    osc.onended=()=>{nodes.delete(node);try{osc.disconnect();gain.disconnect();}catch{}};
    osc.start(t);osc.stop(t+duration+.025);
   }
   return true;
  }catch{this.stopNodes(nodes);return false;}
 }
 play(pattern){
  if(this.ring&&this.ring.expires>this.now())return false;
  this.stopNodes(this.effectNodes);return this.toneSequence(pattern);
 }
 setRing(target){
  const next=target&&["incoming","outgoing"].includes(target.mode)&&target.expires>this.now()?target:null;
  const changed=!next||!this.ring||this.ring.key!==next.key||this.ring.mode!==next.mode;
  if(changed)this.stopRingOutput();
  this.ring=next;
  if(this.ring)this.stopNodes(this.effectNodes);
  this.sync();
 }
 stopRingOutput(){
  if(this.ringTimer!==null){this.cancel(this.ringTimer);this.ringTimer=null;}
  this.stopNodes(this.ringNodes);
 }
 suspendOutput(){this.stopRingOutput();this.stopNodes(this.effectNodes);}
 sync(){
  if(!this.ring||this.ring.expires<=this.now()||!this.ready()){this.stopRingOutput();return;}
  if(this.ringTimer!==null)return;
  const cycle=()=>{
   this.ringTimer=null;
   if(!this.ring||this.ring.expires<=this.now()||!this.ready()){this.stopRingOutput();return;}
   this.toneSequence(this.ring.mode,true);
   this.ringTimer=this.timer(cycle,Math.min(this.ring.mode==="incoming"?2850:2900,Math.max(1,this.ring.expires-this.now())));
  };
  cycle();
 }
}
// Monitora somente metadados dos eventos. O primeiro estado é uma linha de base;
// nunca reproduz alertas de todas as mensagens antigas ao reabrir o app.
class AmigasAlertTracker{
 constructor(){this.reset();}
 reset(){this.initial=false;this.rooms=new Map();}
 update(snapshot){
  const next=new Map();let message=false,invite=false;
  for(const r of snapshot.rooms||[]){
   const last=Number.isSafeInteger(r.latest_incoming_id)?r.latest_incoming_id:0;
   const pendingChat=r.status==="pending"&&r.to_id===snapshot.profile.id&&r.invite_kind==="chat";
   const prev=this.rooms.get(r.id);
   if(this.initial&&last>0&&last>(prev?.last||0))message=true;
   if(this.initial&&pendingChat&&!prev?.pendingChat)invite=true;
   next.set(r.id,{last,pendingChat});
  }
  this.rooms=next;this.initial=true;
  return message?"received":invite?"invite":null;
 }
}
function chooseCallRing({incoming,call,pendingIncoming,pendingOutgoing,now=Date.now()}){
 if(incoming&&incoming.created+65000>now)return {mode:"incoming",key:"offer:"+incoming.id,expires:incoming.created+65000};
 if(call){return call.ringing&&call.ringExpires>now?{mode:"outgoing",key:"offer:"+call.id,expires:call.ringExpires}:null;}
 if(pendingIncoming&&pendingIncoming.expires>now)return {mode:"incoming",key:"invite:"+pendingIncoming.id,expires:pendingIncoming.expires};
 if(pendingOutgoing&&pendingOutgoing.expires>now)return {mode:"outgoing",key:"invite:"+pendingOutgoing.id,expires:pendingOutgoing.expires};
 return null;
}
