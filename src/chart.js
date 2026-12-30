/* Original rhythm charts, written in beats so every move lands on the music.
   tools/render-music.py reads this file to render the matching songs. */
(function(root) {
  // One group = one call ("ハッピー！" etc. on beat 0) and the moves that follow, "len" beats long.
  // Moves: "2c" cheek kiss on beat 2 / "2d" forehead (デコ) kiss / ".5n" 合いの手, any button / "1-3h" hold from 1, release on 3.
  const G=(call,moves,len=4)=>({call,moves,len});
  const H=(m,len)=>G("happy",m,len), D=(m,len)=>G("odeko",m,len), T=(m,len)=>G("charge",m,len);
  const times=(n,m)=>Array.from({length:n},()=>H(m));
  const songs = {
    happy: {
      id:"happy", title:"ハッピー☆マッドネス", stars:2, file:"game", practice:"practiceHappy", intro:8, fill:8, outro:8,
      levels:[
        {name:"NORMAL？", bpm:126, window:.23, perfect:.075, good:.145, groups:times(8,"2c")},
        {name:"暴走するくちばし", bpm:148, window:.21, perfect:.070, good:.135, groups:times(8,"2c")},
        {name:"変則宇宙電波", bpm:148, window:.20, perfect:.065, good:.125, groups:["2c","1.5c","2.5c","2c","1.5c 2.5c","2.5c","1.5c 3c","1.5c"].map(m=>H(m))},
        {name:"MADNESS MAX！", bpm:162, window:.18, perfect:.058, good:.110, groups:[..."2c 3c|1.5c 2.5c 3.5c|2c|1.5c 2.5c 3.5c|2c 3c|1.5c 3c|1.5c 2.5c 3.5c".split("|").map(m=>H(m)),H("2c 3c 4c 5c",8)]}
      ]
    },
    space: {
      id:"space", title:"銀河デコチュー特急", stars:5, file:"space", practice:"practiceSpace", intro:16, fill:8, outro:8,
      levels:[
        {name:"ほっぺ と おでこ", hint:"「おでこ！」と言ったら 黄色いボタン", bpm:138, window:.15, perfect:.055, good:.105, groups:[
          H("2c 3c"),D("2d 3d"),H("1.5c 2.5c 3c"),D("1.5d 3d"),H("2c 2.5c 3c"),D("1.5d 2.25d 3d"),H("1.5c 2.25c 3c"),D("2d 2.5d 3.25d")]},
        {name:"合いの手ラッシュ", hint:"NEW！「ハイ！ハイ！」は どっちのボタンでもOK", bpm:138, window:.15, perfect:.055, good:.105, groups:[
          H(".5n 1n 2c"),H(".5n 1n 2c 3c"),D(".5n 1n 2d 2.75d"),H(".5n 1n 1.5n 2.5c"),D(".75n 1.5n 2.25d 3d"),H(".5n 1n 2c 2.5c 3c"),D(".6667n 1.3333n 2d 2.6667d 3.3333d"),H(".5n 1n 1.5n 2c 2.5c 3.25c")]},
        {name:"無重力チャージ", hint:"NEW！「チャージ！」は ピンク長押し → チュッ！で離す", bpm:138, window:.15, perfect:.055, good:.105, groups:[
          T("1-3h"),T("1-2.5h"),H("1.5c 2.25c 3c"),T("1-3h"),D(".5n 1n 2d 3d"),T("1-2.5h 3.25c"),T("1-3.5h"),D("1.5d 2.25d 3d")]},
        {name:"ビッグバン・チュッ", hint:"ぜんぶ まざるよ！ メーターの色を見て！", bpm:138, window:.14, perfect:.055, good:.100, groups:[
          H(".5n 1n 2c 2.5c 3c"),D(".5n 1n 2d 2.5d 3d"),H("1.5c 2.25c 3c"),T("1-2.5h 3.25d"),
          H(".6667n 1.3333n 2c 2.6667d 3.3333c"),D(".5n 1n 1.5d 2.25d 3d"),T("1-3h"),H(".5n 1n 1.5n 2c 2.5c 3c 3.5c"),
          D(".75n 1.5d 2.25c 3d"),H(".5n 1n 2c 2.5d 3c"),T("1-2.25h 3d"),D("1.5d 2d 2.5d 3.25c"),
          H(".5n 1n 2c 2.75d 3.25c"),T("1-2.5h 3c 3.5d"),H(".5n 1n 1.5n 2c 2.5d 3c 3.5d 4c 4.75d 5.5c 6.25d 7c",8)]}
      ]
    },
    // Chill: swung eighths (the off-beat sits at 2/3), wide windows, long slow kisses.
    chill: {
      id:"chill", title:"よふかし銀河ラジオ", stars:1, file:"chill", practice:"practiceChill", intro:8, fill:8, outro:8, half:2/3,
      levels:[
        {name:"ひとりの月", groups:times(4,"2c")},
        {name:"ココアふたつ", hint:"「チャージ！」は長押し → チュッ！で そっと離す", groups:[H("2c"),H("2c 3c"),T("1-3h"),H("2c"),H("2c 3c"),T("1-3h"),H("2c 2.6667c"),T("1-3h")]},
        {name:"ながれ星", groups:[H("2c 3c"),H("1.6667c 3c"),T("1-3h"),H("2c 2.6667c"),H("2c 3c"),T("1-2.6667h"),H("1.6667c 3c"),T("1-3h")]},
        {name:"よあけのラジオ体操", hint:"さいごは なが〜い チャージ！ 指がつらないように", groups:[H("2c 3c"),T("1-3h"),H("1.6667c 3c"),T("1-6h",8)]}
      ].map(l=>({bpm:88, window:.25, perfect:.085, good:.16, ...l}))
    },
    practiceChill: {
      id:"practiceChill", next:"chill", file:"practice3", practiceMode:true, intro:4, half:2/3, levels:[
        {name:"①チュッ", demo:true, guide:"みててね。「チュッ！」の声で押すよ", groups:times(1,"2c")},
        {name:"①チュッ", guide:"きみの番。声と同時に押そう", groups:times(2,"2c")},
        {name:"②長押し", demo:true, guide:"「チャージ！」は押しっぱなし → 「チュッ！」で離す", groups:[T("1-3h")]},
        {name:"②長押し", guide:"きみの番。押しっぱなし → そっと離す", groups:[T("1-3h"),T("1-3h")]}
      ].map(l=>({bpm:88, window:.27, perfect:.09, good:.17, ...l}))
    },
    practiceHappy: {
      id:"practiceHappy", next:"happy", file:"practice", practiceMode:true, intro:4, levels:[
        {name:"おてほん", demo:true, guide:"みててね！「チュッ！」の声で押すよ", groups:times(2,"2c")},
        {name:"きみの番！", guide:"「チュッ！」の声と同時に押そう", groups:times(4,"2c")}
      ].map(l=>({bpm:112, window:.26, perfect:.075, good:.145, ...l}))
    },
    practiceSpace: {
      id:"practiceSpace", next:"space", file:"practice2", practiceMode:true, intro:4, levels:[
        {name:"①おでこ", demo:true, guide:"「おでこ！」のときは 黄色いボタン", groups:[D("2d")]},
        {name:"①おでこ", guide:"きみの番！ 黄色いボタンで チュッ！", groups:[D("2d"),H("2c"),D("2d")]},
        {name:"②合いの手", demo:true, guide:"「ハイ！」は どっちのボタンでもOK", groups:[H(".5n 1n 2c")]},
        {name:"②合いの手", guide:"きみの番！ ハイ！ハイ！ チュッ！", groups:[H(".5n 1n 2c"),D(".5n 1n 2d")]},
        {name:"③チャージ", demo:true, guide:"ピンクを押しっぱなし → 「チュッ！」で離す", groups:[T("1-3h")]},
        {name:"③チャージ", guide:"きみの番！ 押しっぱなし → 離す！", groups:[T("1-3h"),T("1-3h")]}
      ].map(l=>({bpm:116, window:.24, perfect:.075, good:.145, ...l}))
    }
  };
  // kind: c / d = kisses, n = 合いの手, s = start of a hold (press), e = end of it (release)
  function parse(moves) {
    const out=[];
    for(const m of moves.split(" ")) {
      const kind=m.slice(-1),at=m.slice(0,-1).split("-").map(Number);
      if(kind==="h")out.push({beat:at[0],kind:"s"},{beat:at[1],kind:"e"});
      else out.push({beat:at[0],kind});
    }
    return out;
  }
  function build(song) {
    let t=0,id=0;
    const list=song.levels,notes=[],cues=[],stages=[],sections=[],count=[];
    const section=(kind,level,beats)=>{const bpm=list[level].bpm;sections.push({kind,level,start:t,bpm,beats});return 60/bpm};
    const introBeat=section("intro",0,song.intro);
    for(let i=0;i<4;i++)count.push(t+(song.intro-4+i)*introBeat);
    t+=song.intro*introBeat;
    const introEnd=t;
    list.forEach((level,i)=>{
      const start=i?t:0;
      const gap=song.fill||4;if(i)t+=gap*section("fill",i,gap);
      stages.push({index:i,start,play:t,beat:60/level.bpm,name:level.name,demo:!!level.demo,guide:level.guide||level.hint});
      const beat=section("stage",i,level.groups.reduce((a,x)=>a+x.len,0));
      for(const group of level.groups) {
        cues.push({time:t,type:group.call,level:i,beat,half:song.half||.5});
        const moves=parse(group.moves);
        moves.forEach((m,j)=>{
          const note={id:id++,time:t+m.beat*beat,level:i,kind:m.kind,window:level.window,perfect:level.perfect,good:level.good,status:"pending",demo:!!level.demo,nui:null};
          // Popo's "ヌイー！" answers the last kiss of a call, if there is room before the next call.
          const room=group.len-m.beat;
          if(j===moves.length-1&&room>=1){note.nui=note.time+(room>=1.5?Math.min(1,room/2):.25)*beat;note.nuiRate=room>=1.5?1:1.25}
          notes.push(note);
          cues.push({time:note.time,type:m.kind==="n"?"hai":m.kind==="s"?"hold":"chu",level:i,noteId:note.id,kind:m.kind});
        });
        t+=group.len*beat;
      }
    });
    const outro=t,tail=song.outro||4;t+=tail*section("outro",list.length-1,tail);
    return {outro,song,notes,cues,stages,sections,count,introEnd,duration:t,practice:!!song.practiceMode};
  }
  const chart=(id="happy")=>build(songs[id]);
  function grade(error,note) {
    const abs=Math.abs(error);
    return abs<=note.perfect?"perfect":abs<=note.good?"good":"miss";
  }
  function points(result,combo) {
    if(result==="perfect")return 100+Math.min(100,Math.max(0,combo-1)*5);
    if(result==="good")return 55+Math.min(50,Math.max(0,combo-1)*3);
    return -25;
  }
  // The pending press closest to t. lane "c" is the pink button, "d" the yellow one.
  const fits=(note,lane)=>!lane||note.kind==="n"||(lane==="d")===(note.kind==="d");
  function nearest(notes,t,lane=null) {
    let best=null;
    for(const n of notes) {
      if(n.status!=="pending"||n.demo||n.kind==="e")continue;
      if(n.time-t>n.window)break;
      if(fits(n,lane)&&Math.abs(n.time-t)<=n.window&&(!best||Math.abs(n.time-t)<Math.abs(best.time-t)))best=n;
    }
    return best;
  }
  const api={songs,chart,grade,points,nearest};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.HappyChart=api;
})(typeof window!=="undefined"?window:globalThis);
