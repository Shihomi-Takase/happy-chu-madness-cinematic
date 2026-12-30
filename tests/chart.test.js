"use strict";
const assert=require("node:assert/strict");
const {chart,grade,points,nearest}=require("../src/chart.js");
const c=chart();
assert.equal(c.notes.length,46);
assert.equal(c.stages.length,4);
assert.ok(c.duration>60&&c.duration<80);
for(let i=0;i<c.cues.length;i++){
  const cue=c.cues[i];
  if(i>0)assert.ok(cue.time>c.cues[i-1].time);
  if(cue.type==="chu")assert.equal(c.notes[cue.noteId].time,cue.time);
}
for(let i=0;i<c.notes.length;i++){
  const n=c.notes[i];
  assert.equal(n.id,i);
  assert.equal(nearest(c.notes,n.time),n);
  assert.equal(grade(0,n),"perfect");
  assert.equal(grade(.101,n),"good");
  assert.equal(grade(.16,n),"miss");
  n.status="perfect";
}
assert.equal(nearest(c.notes,c.notes[0].time),null);
assert.equal(points("perfect",1),100);
assert.equal(points("perfect",999),200);
assert.equal(points("miss",0),-25);
const fresh=chart();
assert.equal(nearest(fresh.notes,0),null);
assert.equal(nearest(fresh.notes,fresh.notes[0].time-.1)?.id,0);
assert.ok(fresh.notes.every(n=>n.status==="pending"));
// The hard song: two lanes, 合いの手 on any button, holds as press/release pairs.
const sp=chart("space");
assert.ok(sp.duration>80&&sp.duration<95);
for(const k of "cdnse")assert.ok(sp.notes.some(n=>n.kind===k));
for(const [i,n] of sp.notes.entries()){
  if(i)assert.ok(n.time-sp.notes[i-1].time>.2);
  if(n.kind==="s")assert.equal(sp.notes[i+1].kind,"e");
  if(n.kind==="e"){n.status="perfect";continue}
  assert.equal(nearest(sp.notes,n.time,n.kind==="d"?"d":"c"),n);
  if(n.kind==="n")assert.equal(nearest(sp.notes,n.time,"d"),n);
  else assert.notEqual(nearest(sp.notes,n.time,n.kind==="d"?"c":"d"),n);
  n.status="perfect";
}
// Chill: two or three soft moves per bar, every off-beat on the swung grid.
const ch=chart("chill");
assert.ok(ch.duration>85&&ch.duration<105);
assert.ok(ch.notes.every(n=>"cse".includes(n.kind)));
for(const n of ch.notes){const b=(n.time-ch.stages[n.level].play)/ch.stages[n.level].beat,f=b-Math.floor(b+1e-6);assert.ok(Math.abs(f)<.01||Math.abs(f-2/3)<.01)}
// Every place that names the version must agree, or phones would keep the old copy.
const html=require("fs").readFileSync(require("path").join(__dirname,"../index.html"),"utf8"),v=require("fs").readFileSync(require("path").join(__dirname,"../version.txt"),"utf8").trim();
assert.ok(html.includes(`GAME_VERSION="${v}"`)&&html.includes(`</span> v${v}</footer>`));
for(const m of html.matchAll(/\?v=(\d+)"/g))assert.equal(m[1],v);
console.log("PASS: 46 cues, 4 stages, time ordering, scoring, duplicate protection, early/late windows.");
