"use strict";
const assert=require("node:assert/strict");
const {chart,grade,points,nearest}=require("../src/chart.js");
const c=chart();
assert.equal(c.notes.length,46);
assert.equal(c.stages.length,4);
assert.ok(c.duration>50&&c.duration<65);
for(let i=0;i<c.cues.length;i++){
  const cue=c.cues[i];
  if(i>0)assert.ok(cue.time>c.cues[i-1].time);
  if(cue.type==="chu")assert.equal(c.notes[cue.noteId].time,cue.time);
}
for(let i=0;i<c.notes.length;i++){
  const n=c.notes[i];
  assert.equal(n.id,i);
  assert.equal(nearest(c.notes,n.time),n);
  assert.equal(grade(0,n.level),"perfect");
  assert.equal(grade(.101,n.level),"good");
  assert.equal(grade(.16,n.level),"miss");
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
console.log("PASS: 46 cues, 4 stages, time ordering, scoring, duplicate protection, early/late windows.");
