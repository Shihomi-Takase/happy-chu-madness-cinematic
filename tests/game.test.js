"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const {chart}=require("../src/chart");
class Element{
  constructor(){this.attributes={};this.children=[];this.listeners={};this.style={};this.className="";this.innerHTML="";this.textContent="";this.hidden=false;this.disabled=false;this.offsetWidth=100;this.tagName="DIV";this.classList={toggle:()=>{},add:()=>{},remove:()=>{}};}
  appendChild(el){this.children.push(el);el.parent=this}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
  addEventListener(name,fn){this.listeners[name]=fn}
  setAttribute(k,v){this.attributes[k]=v}
  focus(){}
  get lastElementChild(){return this.children.at(-1)}
}
const ids=["scene","stage","best","soundBtn","levelTag","levelName","pauseBtn","callout","judgment","countdown","overlay","overlaySymbol","overlayTitle","overlayText","overlaySmall","startBtn","meter","markers","hitBtn","hitLabel","score","combo","perfect","progressText","progressBar","levels","live","app","splash","practiceBtn","altBtn","guide","bubble","fixBtn","calibBtn","decoBtn","song-happy","song-space","song-chill","best-chill","best-happy","best-space","party","vol-music","vol-voice"];
const els=Object.fromEntries(ids.map(id=>[id,new Element()]));
for(let i=0;i<4;i++){const el=new Element();el.appendChild(new Element());els.levels.appendChild(el)}
// Optional native Canvas rendering for an artwork preview. The regression test also works without native canvas.
let native;
try{native=require("@napi-rs/canvas").createCanvas(840,464)}catch{}
const drawing=native?native.getContext("2d"):new Proxy({createLinearGradient:()=>({addColorStop(){}})}, {get:(o,k)=>o[k]||(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
els.scene.getContext=()=>drawing;
let time=0,raf, storage={};
const window={HappyChart:require("../src/chart"),addEventListener(name,fn){this[name]=fn}};
const context=vm.createContext({
  window,document:{getElementById:id=>els[id],createElement:()=>new Element(),addEventListener(){},hidden:false},location:{protocol:"http:"},
  performance:{now:()=>time*1000},matchMedia:()=>({matches:false}),
  requestAnimationFrame:f=>raf=f,setInterval(){},setTimeout:()=>{},
  localStorage:{getItem:k=>storage[k],setItem:(k,v)=>storage[k]=v},console,atob
});
vm.runInContext(fs.readFileSync(path.join(__dirname,"../src/scenes.js"),"utf8"),context);
vm.runInContext(fs.readFileSync(path.join(__dirname,"../src/game.js"),"utf8"),context);
function frame(t){time=t;raf()}
function tap(){els.hitBtn.listeners.pointerdown({button:0,preventDefault(){}})}
(async()=>{
 frame(0);
 assert.equal(els.stage.attributes["data-camera"],"intro");
 if(native&&process.env.PREVIEW_PATH)fs.writeFileSync(process.env.PREVIEW_PATH,native.toBuffer("image/png"));
 await els.soundBtn.listeners.click(); // mute, ensuring deterministic simulation
 await els.splash.listeners.click();
 assert.equal(els.splash.hidden,true);
 await els.hitBtn.listeners.click({detail:1});
 await Promise.resolve();
 assert.equal(els.overlay.hidden,true);
 assert.equal(els.hitBtn.disabled,false);
 frame(1.0);
 assert.equal(els.stage.attributes["data-camera"],"intro");
 const c=chart();
 if(native&&process.env.PREVIEW_DIR){frame(c.notes[0].time-.30);fs.writeFileSync(path.join(process.env.PREVIEW_DIR,"gameplay.png"),native.toBuffer("image/png"));}
 frame(c.notes[0].time);
 assert.equal(els.stage.attributes["data-camera"],"play");
 tap();
 assert.equal(els.score.textContent,"100");
 assert.equal(els.perfect.textContent,1);
 // Double hit cannot count a second perfect.
 frame(c.notes[0].time+.02);tap();
 assert.equal(els.score.textContent,"100");
 if(native&&process.env.PREVIEW_DIR){frame(c.notes[0].time+.11);fs.writeFileSync(path.join(process.env.PREVIEW_DIR,"success.png"),native.toBuffer("image/png"));}
 // Intentional stray press loses points.
 frame(c.notes[0].time+.30);tap();
 assert.equal(els.score.textContent,"65");
 assert.ok(els.judgment.innerHTML.includes("空振り"));
 if(native&&process.env.PREVIEW_DIR){frame(c.notes[0].time+.40);fs.writeFileSync(path.join(process.env.PREVIEW_DIR,"miss.png"),native.toBuffer("image/png"));}
 // Pause/resume must preserve the chart time.
 const mid=c.notes[0].time+.6;frame(mid);els.pauseBtn.listeners.click();
 assert.equal(els.overlay.hidden,false);
 assert.equal(els.hitBtn.disabled,true);
 frame(mid);assert.equal(els.stage.attributes["data-camera"],"play");
 time=mid+4;await els.startBtn.listeners.click();
 const shift=4+1.5; // resuming gives a 1.5 s run-up
 frame(c.notes[1].time+shift);tap();
 assert.equal(els.perfect.textContent,2);
 // Pausing right after a hit rewinds past it; drawing must survive that.
 // Skip third target and allow it to expire.
 frame(c.notes[2].time+c.notes[2].window+.01+shift);
 assert.ok(els.judgment.innerHTML.includes("スルー"));
 for(const n of c.notes.slice(3)){frame(n.time+shift);tap();frame(n.time+.10+shift)}
 frame(c.duration+.01+shift);
 assert.equal(els.overlay.hidden,false);
 assert.equal(els.progressText.textContent,"46 / 46");
 assert.equal(els.perfect.textContent,45);
 assert.ok(els.overlayTitle.textContent.includes("ランク"));
 assert.equal(els.stage.attributes["data-camera"],"intro");
 assert.ok(Number(storage["happy-chu-madness-best-v1"])>0);
 await els.startBtn.listeners.click();
 assert.equal(els.score.textContent,"0");
 assert.equal(els.perfect.textContent,0);
 assert.equal(els.progressText.textContent,"0 / 46");
 // Practice: two demo kisses play themselves, four count, nothing is scored or saved.
 const before=storage["happy-chu-madness-best-v1"];
 els.pauseBtn.listeners.click();await els.altBtn.listeners.click();
 assert.equal(els.app.attributes["data-mode"],"idle");
 await els.practiceBtn.listeners.click();const t0=time,p=chart("practiceHappy");
 for(const n of p.notes){frame(t0+n.time);if(!n.demo)tap();frame(t0+n.time+.1)}
 frame(t0+p.duration+.01);
 assert.ok(els.overlayText.innerHTML.includes("4回</strong> 成功"));
 assert.equal(els.score.textContent,"0");assert.equal(storage["happy-chu-madness-best-v1"],before);
 await els.startBtn.listeners.click();assert.equal(els.progressText.textContent,"0 / 46");
 // Hard song: forehead button, holds, wrong button, early release.
 els.pauseBtn.listeners.click();els.altBtn.listeners.click();els["song-space"].listeners.click();
 assert.equal(els.app.attributes["data-song"],"space");
 const deco=()=>els.decoBtn.listeners.pointerdown({button:0,preventDefault(){}}),up=()=>els.hitBtn.listeners.pointerup();
 const play=n=>n.kind==="d"?deco():n.kind==="e"?up():tap();
 const run=async(bad)=>{const s0=time,sc=chart("space");let i=0;for(const n of sc.notes){const act=bad[i++];if(act==="skip")continue;frame(s0+n.time+(act==="late"?.12:0));(act==="wrong"?(n.kind==="d"?tap:deco):()=>play(n))()}frame(s0+sc.duration+.01);return sc.notes.length};
 await els.hitBtn.listeners.click({detail:1});let total=await run({});
 assert.equal(els.perfect.textContent,total);assert.ok(els.overlayTitle.textContent.includes("S"));
 await els.startBtn.listeners.click();await run({0:"wrong",1:"late"});
 assert.equal(els.perfect.textContent,total-2);assert.ok(els.overlayText.innerHTML.includes("MISS 2"));
 assert.ok(Number(storage["happy-chu-space-best-v1"])>0);
 await els.startBtn.listeners.click();const s1=time,sc=chart("space"),h=sc.notes.find(n=>n.kind==="s");
 for(const n of sc.notes){if(n===h)break;frame(s1+n.time);play(n)}
 frame(s1+h.time);tap();frame(s1+h.time+.3);up();
 assert.ok(els.judgment.innerHTML.includes("離すの早い"));
 // Chill song: play it all, painting every frame, so each cartoon of the story is drawn once.
 els.altBtn.listeners.click();els.pauseBtn.listeners.click();els.altBtn.listeners.click();els["song-chill"].listeners.click();
 await els.hitBtn.listeners.click({detail:1});
 {const s0=time,cc=chart("chill");let i=0;for(let x=0;x<cc.duration+.05;x+=1/30){while(i<cc.notes.length&&cc.notes[i].time<=x){frame(s0+cc.notes[i].time);const n=cc.notes[i++];n.kind==="e"?up():tap()}frame(s0+x)}
 assert.equal(els.perfect.textContent,cc.notes.length);assert.ok(Number(storage["happy-chu-chill-best-v1"])>0);for(let k=0;k<30;k++)frame(time+.05)}
 els.altBtn.listeners.click();els["song-happy"].listeners.click();await els.hitBtn.listeners.click({detail:1});
 // Pause right after a kiss: the rewind goes back before the hit, and drawing must survive it.
 els.altBtn.listeners.click();els.pauseBtn.listeners.click();els.altBtn.listeners.click();els["song-happy"].listeners.click();
 await els.hitBtn.listeners.click({detail:1});const s2=time,hc=chart();
 frame(s2+hc.notes[0].time);tap();frame(s2+hc.notes[0].time+.1);els.pauseBtn.listeners.click();await els.startBtn.listeners.click();
 const s3=time;for(let i=0;i<120;i++)frame(s3+i/60);
 console.log("PASS: practice, complete run, successful timing, misses, pause/resume, high score, retry and Canvas draw.");
})().catch(e=>{console.error(e);process.exitCode=1});
