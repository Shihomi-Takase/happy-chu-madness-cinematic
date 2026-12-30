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
const ids=["scene","stage","best","soundBtn","levelTag","levelName","pauseBtn","callout","judgment","countdown","overlay","overlaySymbol","overlayTitle","overlayText","overlaySmall","startBtn","meter","markers","hitBtn","hitLabel","score","combo","perfect","progressText","progressBar","levels","live"];
const els=Object.fromEntries(ids.map(id=>[id,new Element()]));
for(let i=0;i<4;i++){const el=new Element();el.appendChild(new Element());els.levels.appendChild(el)}
// Optional native Canvas rendering for an artwork preview. The regression test also works without native canvas.
let native;
try{native=require("@napi-rs/canvas").createCanvas(840,464)}catch{}
const drawing=native?native.getContext("2d"):new Proxy({}, {get:(o,k)=>o[k]||(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
els.scene.getContext=()=>drawing;
let time=0,raf, storage={};
const window={HappyChart:require("../src/chart"),addEventListener(name,fn){this[name]=fn}};
const context=vm.createContext({
  window,document:{getElementById:id=>els[id],createElement:()=>new Element(),addEventListener(){},hidden:false},
  performance:{now:()=>time*1000},matchMedia:()=>({matches:false}),
  requestAnimationFrame:f=>raf=f,setInterval(){},setTimeout:f=>f(),
  localStorage:{getItem:k=>storage[k],setItem:(k,v)=>storage[k]=v},console,atob
});
vm.runInContext(fs.readFileSync(path.join(__dirname,"../src/game.js"),"utf8"),context);
function frame(t){time=t;raf()}
function tap(){els.hitBtn.listeners.pointerdown({button:0,preventDefault(){}})}
(async()=>{
 frame(0);
 assert.equal(els.stage.attributes["data-camera"],"intro");
 if(native&&process.env.PREVIEW_PATH)fs.writeFileSync(process.env.PREVIEW_PATH,native.toBuffer("image/png"));
 await els.soundBtn.listeners.click(); // mute, ensuring deterministic simulation
 await els.hitBtn.listeners.pointerdown({button:0,preventDefault(){}});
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
 frame(c.notes[0].time+.40);tap();
 assert.equal(els.score.textContent,"65");
 assert.ok(els.judgment.innerHTML.includes("ズコーッ"));
 if(native&&process.env.PREVIEW_DIR){frame(c.notes[0].time+.50);fs.writeFileSync(path.join(process.env.PREVIEW_DIR,"miss.png"),native.toBuffer("image/png"));}
 // Pause/resume must preserve the chart time.
 frame(4.3);els.pauseBtn.listeners.click();
 assert.equal(els.overlay.hidden,false);
 assert.equal(els.hitBtn.disabled,true);
 frame(4.3);assert.equal(els.stage.attributes["data-camera"],"play");
 time=8.3;await els.startBtn.listeners.click();
 const shift=4;
 frame(c.notes[1].time+shift);tap();
 assert.equal(els.perfect.textContent,2);
 // Skip third target and allow it to expire.
 frame(c.notes[2].time+c.notes[2].window+.01+shift);
 assert.ok(els.judgment.innerHTML.includes("ズコーッ"));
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
 console.log("PASS: complete run, successful timing, misses, pause/resume, high score, retry and Canvas draw.");
})().catch(e=>{console.error(e);process.exitCode=1});
