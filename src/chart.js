/* Original rhythm charts. Every timing is in seconds relative to the game clock. */
(function(root) {
  const levels = [
    {name:"NORMAL？", groups:[[.92],[.92],[.92],[.92],[.92],[.92],[.92],[.92]], gap:.95, window:.23},
    {name:"暴走するくちばし", groups:[[.65],[.65],[.65],[.65],[.65],[.65],[.65],[.65]], gap:.65, window:.21},
    {name:"変則宇宙電波", groups:[[.54],[.93],[.47],[.76],[.56,.47],[.87],[.48,.55],[.69]], gap:.72, window:.20},
    {name:"MADNESS MAX！", groups:[[.49,.35],[.78,.37,.35],[.48],[.61,.34,.34],[.43,.44],[.9,.38],[.45,.34,.40],[.52,.34,.34,.34]], gap:.66, window:.185}
  ];
  function chart() {
    let t=2.7, id=0;
    const notes=[], cues=[], stages=[];
    for (let i=0;i<levels.length;i++) {
      const level=levels[i];
      stages.push({index:i, start:t-.6, name:level.name});
      for (const group of level.groups) {
        cues.push({time:t,type:"happy",level:i});
        t+=group[0];
        for(let j=0;j<group.length;j++) {
          if(j>0)t+=group[j];
          const note={id:id++,time:t,level:i,window:level.window,status:"pending"};
          notes.push(note);cues.push({time:t,type:"chu",level:i,noteId:note.id});
        }
        t+=level.gap;
      }
      if(i!==levels.length-1)t+=1.4;
    }
    return {notes,cues,stages,duration:t+.45};
  }
  function grade(error, level) {
    const abs=Math.abs(error);
    const perfect=[.075,.070,.065,.058][level];
    const good=[.145,.135,.125,.110][level];
    return abs<=perfect?"perfect":abs<=good?"good":"miss";
  }
  function points(result,combo) {
    if(result==="perfect")return 100+Math.min(100,Math.max(0,combo-1)*5);
    if(result==="good")return 55+Math.min(50,Math.max(0,combo-1)*3);
    return -25;
  }
  function nearest(notes,t) {
    let best=null;
    for(const n of notes) {
      if(n.status!=="pending")continue;
      if(n.time-t>n.window)break;
      if(Math.abs(n.time-t) <= n.window && (!best||Math.abs(n.time-t)<Math.abs(best.time-t)))best=n;
    }
    return best;
  }
  const api={levels,chart,grade,points,nearest};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.HappyChart=api;
})(typeof window!=="undefined"?window:globalThis);
