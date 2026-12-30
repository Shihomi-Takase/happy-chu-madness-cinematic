/* Original rhythm charts, written in beats so every "チュッ！" lands on the music.
   tools/render-music.py reads this file to render the matching songs. */
(function(root) {
  // chu: beats after "ハッピー！" (which is always beat 0). len: beats until the next call.
  const bar=(...chu)=>({chu,len:4});
  const levels = [
    {name:"NORMAL？", bpm:126, window:.23, groups:Array.from({length:8},()=>bar(2))},
    {name:"暴走するくちばし", bpm:148, window:.21, groups:Array.from({length:8},()=>bar(2))},
    {name:"変則宇宙電波", bpm:148, window:.20, groups:[bar(2),bar(1.5),bar(2.5),bar(2),bar(1.5,2.5),bar(2.5),bar(1.5,3),bar(1.5)]},
    {name:"MADNESS MAX！", bpm:162, window:.18, groups:[bar(2,3),bar(1.5,2.5,3.5),bar(2),bar(1.5,2.5,3.5),bar(2,3),bar(1.5,3),bar(1.5,2.5,3.5),{chu:[2,3,4,5],len:8}]}
  ];
  const practiceLevels = [
    {name:"おてほん", bpm:112, window:.26, demo:true, groups:[bar(2),bar(2)]},
    {name:"きみの番！", bpm:112, window:.26, groups:[bar(2),bar(2),bar(2),bar(2)]}
  ];
  function build(list,introBeats,practice) {
    let t=0,id=0;
    const notes=[],cues=[],stages=[],sections=[],count=[];
    const section=(kind,level,beats)=>{const bpm=list[level].bpm;sections.push({kind,level,start:t,bpm,beats});return 60/bpm};
    const introBeat=section("intro",0,introBeats);
    for(let i=0;i<4;i++)count.push(t+(introBeats-4+i)*introBeat);
    t+=introBeats*introBeat;
    const introEnd=t;
    list.forEach((level,i)=>{
      const start=i?t:0;
      if(i){const b=section("fill",i,4);t+=4*b}
      stages.push({index:i,start,play:t,name:level.name,demo:!!level.demo});
      const total=level.groups.reduce((a,x)=>a+x.len,0), beat=section("stage",i,total);
      for(const group of level.groups) {
        cues.push({time:t,type:"happy",level:i});
        group.chu.forEach((b,j)=>{
          const note={id:id++,time:t+b*beat,level:i,window:level.window,status:"pending",demo:!!level.demo,suki:null};
          // Popo answers "すき" one beat later, only where it cannot cover the next call.
          if(j===group.chu.length-1&&group.len-b>=2)note.suki=note.time+beat;
          notes.push(note);cues.push({time:note.time,type:"chu",level:i,noteId:note.id});
        });
        t+=group.len*beat;
      }
    });
    t+=4*section("outro",list.length-1,4);
    return {notes,cues,stages,sections,count,introEnd,duration:t,practice:!!practice};
  }
  const chart=()=>build(levels,8,false);
  const practiceChart=()=>build(practiceLevels,4,true);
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
      if(n.status!=="pending"||n.demo)continue;
      if(n.time-t>n.window)break;
      if(Math.abs(n.time-t) <= n.window && (!best||Math.abs(n.time-t)<Math.abs(best.time-t)))best=n;
    }
    return best;
  }
  const api={levels,practiceLevels,chart,practiceChart,grade,points,nearest};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.HappyChart=api;
})(typeof window!=="undefined"?window:globalThis);
