(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const {chart,grade,points,nearest}=window.HappyChart;
  const canvas=$("scene"), g=canvas.getContext("2d");
  const W=840,H=464, INK="#190829", BLUE="#00e6f3", YELLOW="#ffeb00", PINK="#ff2ba7";
  const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
  const BEST={happy:"happy-chu-madness-best-v1",space:"happy-chu-space-best-v1", chill:"happy-chu-chill-best-v1"}, CALIB="happy-chu-offset-v1";
  const FEVER=15, REWIND=1.5;
  let selected="happy", data=chart(selected), state="idle", score=0, combo=0, bestCombo=0, perfect=0, good=0, misses=0, extras=0;
  let activeLevel=0, nextAudio=0, offset=0, anchor=0, audioCtx=null, buffers={}, activeSources=new Set(), soundOn=true;
  let lastEffect=null, lastNori=-Infinity, lastCue={type:"idle",time:-Infinity}, lastPress={c:-Infinity,d:-Infinity}, startBusy=false, startNo=0;
  let master=null, musicBus=null, voiceVol=null, musicVol=null, dry=null, wet=null, graph=null, music=null, ctxZero=null, opened=false, primary=null, secondary=null, tertiary=null;
  let holding=null, bubble=null, deltas=[], crashCount=0, lastIeh=-Infinity, finalMood="normal", endedAt=0;
  const load=k=>{try{return Number(localStorage.getItem(k))||0}catch{return 0}};
  const store=(k,v)=>{try{localStorage.setItem(k,String(v))}catch{}};
  let calib=Math.max(-.3,Math.min(.3,load(CALIB)));   // seconds this player's setup runs late
  const saved=(k,d)=>{const v=localStorageGet(k);return v===null?d:Math.max(0,Math.min(1.6,Number(v)||0))};
  function localStorageGet(k){try{const v=localStorage.getItem(k);return v===undefined?null:v}catch{return null}}
  const volume={music:saved("happy-chu-vol-music-v1",1),voice:saved("happy-chu-vol-voice-v1",.65)};
  const best={happy:load(BEST.happy),space:load(BEST.space),chill:load(BEST.chill)};
  const songKey=()=>data.song.next||data.song.id;
  function saveHigh(){const k=data.song.id,record=score>best[k];if(record){best[k]=score;store(BEST[k],score)}showBest();return record}
  function showBest(){$("best").textContent=best[selected].toLocaleString("ja-JP");for(const k in best)$("best-"+k).textContent=best[k]?"BEST "+best[k].toLocaleString("ja-JP"):"まだ記録なし"}
  function clock(){return performance.now()/1000}
  function position(){return state==="running"?clock()-anchor:offset}
  function updateStats(){
    $("score").textContent=score.toLocaleString("ja-JP");
    $("combo").innerHTML=combo+"<span> HIT</span>";
    $("perfect").textContent=perfect;
    const n=perfect+good+misses,total=data.notes.filter(x=>!x.demo).length;
    $("progressText").textContent=n+" / "+total;
    $("progressBar").style.width=(n/total*100)+"%";
    $("stage").setAttribute("data-fever",combo>=FEVER?"on":"off");
  }
  function updateStage(index){
    activeLevel=index;const stage=data.stages[index];
    $("levelTag").textContent="STAGE "+String(index+1).padStart(2,"0");
    $("levelName").textContent=stage.name;$("guide").textContent=stage.guide||"";
    if(data.practice){$("levelTag").textContent="れんしゅう";return}
    $("stage").setAttribute("data-level",String(index+1));
    [...$("levels").children].forEach((el,i)=>{el.classList.toggle("active",i===index);el.classList.toggle("done",i<index);if(el.children[1])el.children[1].textContent=data.stages[i].name;el.lastElementChild.textContent=i===index?"●":i<index?"✓":"○"});
  }
  function setMode(m){$("app").setAttribute("data-mode",m);$("app").setAttribute("data-song",songKey())}
  function overlay(title,text,button,small,symbol="✦",main=()=>start(),alt=null,altFn=null,third=null,thirdFn=null){
    primary=main;secondary=altFn;tertiary=thirdFn;
    $("altBtn").hidden=!alt;if(alt)$("altBtn").textContent=alt;$("fixBtn").hidden=!third;if(third)$("fixBtn").textContent=third;
    $("overlayTitle").textContent=title;$("overlayText").innerHTML=text;$("startBtn").innerHTML=button+' <span>▶</span>';
    $("overlaySmall").textContent=small;$("overlaySymbol").textContent=symbol;$("overlay").hidden=false;
  }
  function selectSong(id){
    if(state!=="idle"||startBusy)return;selected=id;reset(id);setMode("idle");showBest();file(data.song.file);
    for(const k in best)$("song-"+k).setAttribute("aria-pressed",String(k===id));
    $("practiceBtn").innerHTML="はじめてなら <b>れんしゅう</b>（"+({space:35,chill:30}[id]||20)+"秒）";
    showCalib();
  }
  function showCalib(){$("calibBtn").hidden=!calib;$("calibBtn").textContent="ズレ補正 "+(calib>0?"+":"")+Math.round(calib*1000)+"ms ・ タップで解除"}
  // ---- Audio. Songs start with a click (see tools/render-music.py): finding it after decoding
  // cancels the MP3 encoder delay, which differs between browsers.
  const LEAD=.2, TITLE_LOOP=64*60/124;
  const files={};
  const file=name=>files[name]||(files[name]=typeof fetch!=="function"?Promise.resolve(null):fetch("assets/music/"+name+".mp3?v=5").then(r=>{if(!r.ok)throw r.status;return r.arrayBuffer()}).catch(()=>null));
  file("title");
  const songs={};
  function loadSong(name){
    if(name!=="title")for(const k in songs)if(k!==name&&k!=="title"){delete songs[k];delete files[k]}   // a decoded song is ~30 MB
    return songs[name]||(songs[name]=(async()=>{
      const bytes=await file(name);if(!bytes){delete files[name];delete songs[name];return null}
      const buffer=await new Promise((ok,no)=>{const p=audioCtx.decodeAudioData(bytes,ok,no);if(p&&p.catch)p.catch(no)});
      const d=buffer.getChannelData(0),n=Math.min(d.length,Math.floor(buffer.sampleRate*.27));let peak=0,at=0;
      for(let i=0;i<n;i++)if(Math.abs(d[i])>peak){peak=Math.abs(d[i]);at=i}
      return {buffer,zero:at/buffer.sampleRate+LEAD};
    })().catch(()=>null).then(v=>{if(!v){delete songs[name];delete files[name]}return v}));
  }
  // A fresh chain for every play. Filters and compressors keep internal state; if that ever goes bad
  // (seen on iOS as "no sound after one play"), it must not survive into the next song.
  // "Under water" is a cross-fade to a fixed low-pass path, never a swept filter.
  function buildGraph(){
    if(graph)for(const n of graph)try{n.disconnect()}catch{}
    const gain=v=>{const n=audioCtx.createGain();n.gain.value=v;return n};
    master=gain(soundOn?1:0);musicBus=gain(1);dry=gain(1);wet=gain(0);musicVol=gain(volume.music);voiceVol=gain(volume.voice);
    const low=audioCtx.createBiquadFilter();low.type="lowpass";low.frequency.value=420;
    const limiter=audioCtx.createDynamicsCompressor();limiter.threshold.value=-4;limiter.knee.value=4;limiter.ratio.value=12;limiter.attack.value=.002;limiter.release.value=.1;
    const out=gain(.9);
    musicBus.connect(dry).connect(musicVol);musicBus.connect(low).connect(wet).connect(musicVol);musicVol.connect(master);voiceVol.connect(master);
    master.connect(limiter).connect(out).connect(audioCtx.destination);
    graph=[master,musicBus,dry,wet,low,musicVol,voiceVol,limiter,out];
  }
  let live=false;   // did the last check see the audio clock move?
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  // iOS can hand back a context that says "running" while its clock stands still. Only a moving clock counts.
  async function alive(){
    if(!audioCtx||audioCtx.state!=="running")return false;
    const from=audioCtx.currentTime;for(let i=0;i<10;i++){await wait(25);if(!audioCtx||audioCtx.state!=="running")return false;if(audioCtx.currentTime>from)return true}
    return false;
  }
  // Watched all the time, so a tap already knows whether the context is dead and can replace it
  // synchronously: iOS only lets a new one start inside the tap itself.
  let stalled=false,lastTick=-1,still=0;
  setInterval(()=>{
    if(!audioCtx||document.hidden){lastTick=-1;still=0;return}
    const now=audioCtx.currentTime;
    if(audioCtx.state==="running"&&now!==lastTick){still=0;stalled=false}else if(++still>=3)stalled=true;
    lastTick=now;
  },200);
  function dropContext(){const old=audioCtx;audioCtx=null;graph=null;music=null;activeSources.clear();stalled=false;still=0;lastTick=-1;try{if(old)old.close().catch(()=>{})}catch{}}
  let ensuring=null;
  const ensureAudio=()=>ensuring||(ensuring=openAudio().finally(()=>{ensuring=null}));
  async function openAudio(){
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
    live=false;if(stalled)dropContext();
    for(let attempt=0;attempt<2;attempt++){
      try{
        if(!audioCtx||audioCtx.state==="closed"){audioCtx=new AC({latencyHint:"interactive"});graph=null;music=null;activeSources.clear();buildGraph()}
        if(audioCtx.state!=="running")await Promise.race([audioCtx.resume().catch(()=>{}),wait(1000)]);
        live=await alive();if(live)break;
      }catch{}
      if(attempt===0)dropContext();   // start over with a new one
    }
    if(!audioCtx||buffers.happy)return;
    try{
      const decode=async name=>{
        const s=atob(window.CUE_VOICES[name]);const a=new Uint8Array(s.length);
        for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);
        return await new Promise((ok,no)=>{const p=audioCtx.decodeAudioData(a.buffer,ok,no);if(p&&p.catch)p.catch(no)});
      };
      const names=Object.keys(window.CUE_VOICES),all=await Promise.all(names.map(decode));buffers=Object.fromEntries(names.map((n,i)=>[n,all[i]]));
    }catch{ /* The visual rhythm remains playable without audio. */ }
  }
  const audible=()=>audioCtx&&audioCtx.state==="running";
  function latency(){return Math.min(.25,audioCtx.outputLatency||audioCtx.baseLatency||0)}
  function stopMusic(fade=.06,at=0){
    if(!music)return;const {source,gain}=music,t=Math.max(at,audioCtx.currentTime);music=null;
    try{gain.gain.setValueAtTime(gain.gain.value,t);gain.gain.linearRampToValueAtTime(0,t+fade);source.stop(t+fade+.02)}catch{}
  }
  function playSong(song,when,offset,level,loop=false){
    stopMusic(.06,when);
    const source=audioCtx.createBufferSource(),gain=audioCtx.createGain();
    source.buffer=song.buffer;if(loop){source.loop=true;source.loopStart=song.zero;source.loopEnd=song.zero+TITLE_LOOP}
    gain.gain.value=level;source.connect(gain).connect(musicBus);source.start(when,song.zero+offset);
    music={source,gain};
  }
  async function titleMusic(delay=0){
    if(!audioCtx)return;const due=audioCtx.currentTime+delay,song=await loadSong("title");
    if(!song||state==="running"||state==="paused"||startBusy)return;
    playSong(song,Math.max(due,audioCtx.currentTime+.03),0,1,true);
  }
  // time is on the chart; the clip starts early by its own attack time so the syllable is on the beat.
  function voice(name,when,level,rate=1,from=0,len=undefined){
    if(!audible()||!buffers[name])return;
    const source=audioCtx.createBufferSource(),gain=audioCtx.createGain();
    source.buffer=buffers[name];gain.gain.value=level;source.playbackRate.value=rate;source.connect(gain).connect(voiceVol);
    activeSources.add(source);source.onended=()=>{activeSources.delete(source);try{source.disconnect();gain.disconnect()}catch{}};
    const at=Math.max(audioCtx.currentTime,when-(from?0:window.VOICE_LEAD[name])/rate);
    if(len)source.start(at,from,len);else source.start(at,from);
  }
  function playCue(cue){
    if(ctxZero===null||cue.type==="hold")return;
    const at=ctxZero+cue.time,calm=songKey()==="chill",soft=calm?.72:1,slow=calm?.94:1;   // hushed voices late at night
    if(cue.type==="happy"){   // ハッ on the beat, ピー exactly on the half beat, at any tempo
      const [end,pi]=window.HAPPY_SPLIT;voice("happy",at,soft,slow,0,end);voice("happy",at+cue.beat*cue.half,soft,slow,pi);
    }else voice(cue.type,at,cue.type==="hai"?.6:soft,cue.kind==="d"?1.2:slow);
  }
  // Feedback right under the finger. Perfect = deep smack + bell, good = plain smack, miss = buzz.
  function fx(type){
    if(!audible())return;
    const t=audioCtx.currentTime;
    const tone=(wave,f0,f1,len,vol,at=0)=>{
      const osc=audioCtx.createOscillator(),gain=audioCtx.createGain(),s=t+at;osc.type=wave;
      osc.frequency.setValueAtTime(f0,s);osc.frequency.exponentialRampToValueAtTime(f1,s+len*.8);
      gain.gain.setValueAtTime(.0001,s);gain.gain.exponentialRampToValueAtTime(vol,s+.004);gain.gain.exponentialRampToValueAtTime(.0001,s+len);
      osc.connect(gain).connect(voiceVol);osc.start(s);osc.stop(s+len+.01);
      activeSources.add(osc);osc.onended=()=>{activeSources.delete(osc);try{osc.disconnect();gain.disconnect()}catch{}};
    };
    if(type==="miss")tone("sawtooth",300,38,.28,.3);
    else if(type==="nori")tone("square",1300,700,.05,.16);
    else{tone("sine",330,70,.12,.75);tone("square",2400,900,.025,.22);if(type==="perfect"){tone("triangle",2093,2090,.3,.2,.01);tone("triangle",3136,3130,.36,.13,.03)}}
  }
  // ヌイー！: a run of little bells on top of the song (pentatonic, so it fits every chord).
  function jingle(){
    if(!audible())return;const t=audioCtx.currentTime,up=songKey()==="space"?[1397,1661,1865,2093,2489,2794]:songKey()==="chill"?[1109,1245,1397,1661,1865,2217]:[1568,1760,2093,2349,2637,3136];
    up.forEach((f,i)=>{const o=audioCtx.createOscillator(),g=audioCtx.createGain(),s=t+.05+i*.045;o.type="triangle";o.frequency.value=f;g.gain.setValueAtTime(.0001,s);g.gain.exponentialRampToValueAtTime(.12,s+.005);g.gain.exponentialRampToValueAtTime(.0001,s+.25);o.connect(g).connect(voiceVol);o.start(s);o.stop(s+.27);activeSources.add(o);o.onended=()=>activeSources.delete(o)});
  }
  // A clear mistake makes the whole song sound as if it went under water for a moment.
  function dunk(){
    if(!audible()||!dry)return;const t=audioCtx.currentTime;
    for(const [node,during,after] of [[dry,.12,1],[wet,1,0]]){const g=node.gain;g.cancelScheduledValues(t);g.setTargetAtTime(during,t,.008);g.setTargetAtTime(after,t+.17,.06)}
  }
  function stopAudio(){for(const source of activeSources){try{source.stop()}catch{}}activeSources.clear();stopMusic()}
  function setSound(on){soundOn=on;$("soundBtn").setAttribute("aria-pressed",String(on));$("soundBtn").setAttribute("aria-label",on?"音声をオフにする":"音声をオンにする");$("soundBtn").innerHTML=on?"♫ <span>ON</span>":"♪ <span>OFF</span>";if(master)master.gain.value=on?1:0}
  function reset(id){
    data=chart(id);score=combo=bestCombo=perfect=good=misses=extras=0;offset=0;nextAudio=0;holding=null;bubble=null;deltas=[];
    lastEffect=null;lastNori=-Infinity;lastCue={type:"idle",time:-Infinity};lastPress={c:-Infinity,d:-Infinity};lastIeh=-Infinity;
    $("judgment").className="judgment";stopUntil=joyAt=punchAt=-Infinity;partyAt=null;party.length=0;updateStats();updateStage(0);
  }
  const buttonText=()=>songKey()==="space"?"ほっぺ<small>F / ←</small>":"チュッ！<small>タップ / SPACE</small>";
  async function start(id,silent=false){
    if(startBusy)return;startBusy=true;
    const mine=startNo+1;try{await begin(id,silent)}finally{if(startNo===mine)startBusy=false}
  }
  function trouble(title,text,wasPaused,id){
    const target=wasPaused?undefined:id;if(!wasPaused)state="finished";$("hitBtn").disabled=true;
    overlay(title,text,"もう一度ためす","","♫",()=>start(target),"音なしで遊ぶ",()=>start(target,true));
  }
  async function begin(id,silent){
    const no=++startNo;   // "やめる" while loading cancels this start
    const wasPaused=state==="paused"&&!id;id=id||data.song.id;
    openSplash(false);
    if(!silent)await ensureAudio();
    if(no!==startNo)return;
    let song=null;
    if(!silent&&(window.AudioContext||window.webkitAudioContext)&&!(audible()&&live)){
      trouble("音が出せません","iPhoneの音が止まっているみたい。<br>もう一度タップで直ることが多いよ。",wasPaused,id);return;
    }
    if(audible()){
      $("hitLabel").innerHTML="よみこみ中…";
      const name=window.HappyChart.songs[id].file;
      song=await Promise.race([loadSong(name),new Promise(r=>setTimeout(()=>r(null),20000))]);
      if(no!==startNo)return;
      if(!song&&!silent&&location.protocol!=="file:"){trouble("音楽を読みこめませんでした","電波のよい所でもう一度ためしてみてね。",wasPaused,id);return}
    }
    stopAudio();if(audioCtx)buildGraph();
    stopUntil=joyAt=punchAt=-Infinity;partyAt=null;bubble=null;lastEffect=null;lastNori=-Infinity;
    if(wasPaused)offset=Math.max(0,offset-REWIND);   // a run-up, so nobody restarts into a miss
    else{state="starting";reset(id)}
    nextAudio=data.cues.findIndex(c=>c.time>=offset-.001);
    if(nextAudio===-1)nextAudio=data.cues.length;
    if(audible()&&!silent){
      // Everything on screen follows the moment the sound is actually heard.
      const when=audioCtx.currentTime+.08;ctxZero=when-offset;
      if(song)playSong(song,when,offset,1);
      anchor=clock()+.08+latency()-offset;
    }else{ctxZero=null;anchor=clock()-offset}
    state="running";setMode(data.practice?"practice":"play");if(window.innerWidth<=650)window.scrollTo(0,0);
    $("overlay").hidden=true;$("pauseBtn").disabled=false;$("hitBtn").disabled=$("decoBtn").disabled=false;$("hitBtn").classList.remove("ready");$("hitLabel").innerHTML=buttonText();
    $("hitBtn").focus({preventScroll:true});if(document.hidden)pause("別の画面を開いたため、一時停止しました。");
  }
  function toTitle(){
    startNo++;startBusy=false;
    stopAudio();state="idle";selectSong(selected);
    for(const id of ["overlay","guide","countdown","bubble"])$(id).hidden=true;
    $("pauseBtn").disabled=true;$("callout").textContent="ハッピー…？";$("callout").className="callout idle";
    $("hitBtn").disabled=false;$("hitBtn").classList.add("ready");$("hitLabel").innerHTML="スタート！<small>タップ / SPACE</small>";
    meter(-99);titleMusic(.1);
  }
  // Browsers only allow sound after a tap, so the page opens with one.
  async function openSplash(withMusic=true){
    if(opened)return;opened=true;$("splash").hidden=true;
    if(!withMusic)return;
    await ensureAudio();
    if(audible()&&state==="idle"){voice("happy",audioCtx.currentTime+.06,1);voice("chu",audioCtx.currentTime+.06+120/124,1)}
    titleMusic(.06);
  }
  function pause(reason=""){
    if(state!=="running")return;
    offset=position();state="paused";stopAudio();
    if(holding){const e=holding.end;holding=null;if(e.status==="pending"){e.status="good";good++;updateStats()}}
    $("countdown").hidden=true;$("pauseBtn").disabled=true;$("hitBtn").disabled=$("decoBtn").disabled=true;
    overlay("一時停止",reason||"ゆっくりひと休み。","再開する","少し前から始まるよ","Ⅱ",()=>start(),"やめる",toTitle);
  }
  function finish(){
    if(state!=="running")return;
    offset=position();state="finished";endedAt=clock();holding=null;$("guide").hidden=true;$("bubble").hidden=true;titleMusic(1.7);
    $("hitBtn").disabled=$("decoBtn").disabled=true;$("pauseBtn").disabled=true;$("countdown").hidden=true;
    const total=data.notes.filter(n=>!n.demo).length, success=perfect+good, accuracy=Math.round(100*success/total);
    if(data.practice){
      const ok=accuracy>=70,again=data.song.id;finalMood=ok?"kiss":"normal";
      overlay(ok?"カンペキ！":"あとちょっと！",total+"回中 <strong>"+success+"回</strong> 成功！"+(ok?"":"<br>声と同時に押すのがコツ"),"本番スタート","",ok?"♥":"✦",()=>start(data.song.next),"もう一度れんしゅう",()=>start(again));
      return;
    }
    const record=saveHigh(), rank=accuracy>=95&&extras<=2?"S":accuracy>=80?"A":accuracy>=60?"B":"C";
    finalMood=rank==="S"||rank==="A"?"kiss":rank==="C"?"yikes":"normal";
    // If this player is consistently early or late, the setup is usually to blame (Bluetooth etc.).
    const sorted=[...deltas].sort((a,b)=>a-b),mid=sorted.length>=12?sorted[sorted.length>>1]:0,off=Math.abs(mid)>=.025;
    const early=deltas.filter(d=>d<-.02).length,late=deltas.filter(d=>d>.02).length;
    overlay("ランク "+rank+"！",(record?'<em class="record">NEW RECORD!</em><br>':"")+'<strong style="font-size:1.35em">SCORE '+score.toLocaleString("ja-JP")+'</strong><br>成功 '+success+' / '+total+'　・　最大コンボ '+bestCombo+'<br>PERFECT '+perfect+'　GOOD '+good+'　MISS '+(misses+extras)+'<br><span class="tendency">はやめ '+early+'　／　おそめ '+late+'</span>','もう一度遊ぶ','ベストスコア '+best[data.song.id].toLocaleString("ja-JP"),rank==="S"?"♥":"✦",()=>start(data.song.id),"曲をえらぶ",toTitle,
      off?"いつも"+(mid>0?"おそめ":"はやめ")+" → "+Math.round(Math.abs(mid)*1000)+"ms 補正する":null,()=>{calib=Math.max(-.3,Math.min(.3,calib+mid));store(CALIB,calib);$("fixBtn").textContent="補正しました ✓";tertiary=null});
    $("live").textContent="ゲーム終了。スコア "+score+"、ランク "+rank;
  }
  // ---- Judgement
  const ms=d=>Math.round(Math.abs(d)*1000)+"ms";
  // Hit stop: the picture freezes on the exact moment of contact while the song keeps going.
  let stopUntil=-Infinity, stopWall=0, stopLen=0, punchAt=-Infinity, punchKind="", joyAt=-Infinity, partyAt=null;
  function impact(t,kind,lane){
    stopLen=reduce?0:{perfect:.1,good:.05,nori:.03,miss:.07}[kind];stopUntil=t+stopLen;stopWall=performance.now()/1000;punchAt=t;punchKind=kind;
    const el=$("stage");el.classList.remove("hit-perfect","hit-good");
    if(kind==="perfect"||kind==="good"){void el.offsetWidth;el.classList.add("hit-"+kind)}
    const ring=document.createElement("i");ring.className="ring "+kind;$(BTN[lane]).appendChild(ring);setTimeout(()=>ring.remove(),450);
    if(kind==="perfect"&&typeof navigator!=="undefined"&&navigator.vibrate)navigator.vibrate(18);
  }
  const party=[];
  // ヌイー！ throws hearts, stars and confetti over the whole page.
  function celebrate(t){
    joyAt=t;jingle();if(reduce)return;
    const c=$("party"),box=$("stage").getBoundingClientRect?$("stage").getBoundingClientRect():null;if(!box||!c.getContext)return;
    const x=box.left+box.width*.72,y=box.top+box.height*.5,k=Math.min(1.5,Math.max(.8,box.width/520)),n=songKey()!=="happy"?20:combo>=FEVER?46:32;
    for(let i=0;i<n;i++){const a=-Math.PI/2+(i/n-.5)*Math.PI*1.9,v=(240+Math.random()*520)*k;party.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-120*k,s:(8+Math.random()*13)*k,r:Math.random()*6,w:(Math.random()-.5)*9,c:JOY[i%JOY.length],k:i%3,b:performance.now()/1000,l:.95+Math.random()*.5})}
    if(party.length>180)party.splice(0,party.length-180);
  }
  const JOY=["#ff2ba7","#ffeb00","#00efff","#b8ff00","#ff8a00","#ffffff"];
  let partyClock=0;
  function paintParty(){
    const c=$("party");if(!c.getContext)return;const now=performance.now()/1000,dt=Math.min(.04,now-partyClock);partyClock=now;
    if(!party.length){if(c.width!==1){c.width=c.height=1}return}
    if(c.width!==window.innerWidth||c.height!==window.innerHeight){c.width=window.innerWidth;c.height=window.innerHeight}
    const q=c.getContext("2d");q.clearRect(0,0,c.width,c.height);q.lineJoin="round";
    for(let i=party.length-1;i>=0;i--){const p=party[i],age=now-p.b;if(age>p.l){party.splice(i,1);continue}
      p.vy+=720*dt;p.vx*=1-dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.r+=p.w*dt;
      q.save();q.globalAlpha=Math.min(1,(p.l-age)*4);q.translate(p.x,p.y);q.rotate(p.k===2?p.r:Math.sin(p.r)*.5);q.fillStyle=p.c;q.strokeStyle=INK;q.lineWidth=2;q.beginPath();
      if(p.k===0){const s=p.s/14;q.moveTo(0,10*s);q.bezierCurveTo(-26*s,-9*s,-13*s,-24*s,0,-11*s);q.bezierCurveTo(13*s,-24*s,26*s,-9*s,0,10*s)}
      else if(p.k===1)for(let j=0;j<10;j++){const a=j*Math.PI/5,rr=j%2?p.s*.45:p.s;q.lineTo(Math.cos(a)*rr,Math.sin(a)*rr)}
      else q.rect(-p.s*.6,-p.s*.25,p.s*1.2,p.s*.5);
      q.closePath();q.fill();q.stroke();q.restore()}
  }
  function flash(cls,html,live){
    const el=$("judgment");el.className="judgment "+cls;el.innerHTML=html;void el.offsetWidth;el.classList.add("show");$("live").textContent=live;
  }
  function tick(result,delta){   // where on the meter this press really was
    const el=document.createElement("i");el.className="tick "+result;el.style.left=Math.max(1,Math.min(99,GOAL-delta*SPAN/AHEAD))+"%";
    $("markers").appendChild(el);setTimeout(()=>el.remove(),700);
  }
  const popo=(html,cls,at,len)=>{bubble={html,cls,at,len}};
  const NUI="<ruby>ヌイー！<rt>好き</rt></ruby>";
  const PLACES={saturn:"土星に激突",sun:"太陽に激突",screen:"画面に激突",ground:"地面にめりこみ",mouth:"口のなかに突入"};
  function wreck(t,why,delta,note){
    const early=why==="early"||why==="free",list=why==="wrong"?["mouth","screen"]:early?["saturn","screen","sun"]:["ground","mouth","screen"];
    const place=list[crashCount++%list.length];
    lastEffect={type:"crash",time:t,place};
    const title={early:"はやすぎ！",late:"おそすぎ！",wrong:"そこじゃない！",free:"空振り！",let:"離すの早い！"}[why];
    const pts=data.practice?"":" "+(why==="free"?-35:-25);
    flash("miss bad",title+"<small>"+PLACES[place]+pts+(delta!==null&&why!=="wrong"?" ・ "+ms(delta):"")+"</small>",title);
    if(t-lastIeh>.28){lastIeh=t;if(audible())voice("ieh",audioCtx.currentTime+.05,.95)}
    popo("イ<i>゛</i>エ<i>゛</i>ッ！","bad",t+.04,.6);fx("miss");dunk();
    const s=$("stage");s.classList.remove("shake");void s.offsetWidth;s.classList.add("shake");
    if(typeof navigator!=="undefined"&&navigator.vibrate)navigator.vibrate([40,30,60]);
  }
  function resolve(note,result,t,delta=null,why=null,lane="c"){
    if(note.status!=="pending")return;
    note.status=result;
    if(result==="perfect"){perfect++;combo++}else if(result==="good"){good++;combo++}else{misses++;combo=0}
    bestCombo=Math.max(bestCombo,combo);
    const p=data.practice?0:points(result,combo);score+=p;
    if(delta!==null&&why!=="wrong"&&note.kind!=="e"){deltas.push(delta);tick(result,delta)}
    if(result==="miss"){
      if(note.kind==="s"){const e=data.notes[note.id+1];e.status="miss";misses++}   // no hold, no release
      if(note.kind==="e")holding=null;
      if(why)wreck(t,why,delta,note);
      else{lastEffect={type:"sleep",time:t};flash("miss","スルー…<small>"+(note.kind==="e"?"離しそこねた":"おくれた")+(p?" "+p:"")+"</small>","スルー")}
    }else if(note.kind==="n"){
      lastNori=t;fx("nori");impact(t,"nori",lane);flash("good nori","ハイ！","ハイ！");
    }else if(note.kind==="s"){
      holding={end:data.notes[note.id+1],from:t};flash("good nori","ビヨヨヨ…","チャージ中");fx("nori");impact(t,"nori",lane);
    }else{
      const big=note.kind==="e";
      impact(t,result,note.kind==="d"?"d":"c");lastEffect={type:result,time:t+stopLen,at:note.kind==="d"?"d":"c",big};fx(result);
      const label=result==="perfect"?(songKey()==="chill"?(big?"ポヨヨ〜ン":"ポヨチュッ"):big?"チュポーンッ!!":"狂チュッ!!"):"GOOD";
      const how=Math.abs(delta)<.013?"ぴったり":(delta<0?"はやい ":"おそい ")+ms(delta);
      flash(result+(note.kind==="d"?" low":""),label+"<small>"+(data.practice?"":(result==="perfect"?"PERFECT ":"")+"+"+p+" ・ ")+how+"</small>",label);
      if(result==="perfect"){
        const at=note.nui===null?t+.16:Math.max(t,note.nui);popo(NUI,"love",at,.75);partyAt=at;
        if(note.nui!==null&&ctxZero!==null)voice("nui",Math.max(audioCtx.currentTime,ctxZero+note.nui),.62,note.nuiRate);
      }
    }
    if(combo===FEVER)flash("perfect","FEVER!!<small>"+FEVER+" COMBO</small>","フィーバー");
    updateStats();
  }
  function expire(t){
    for(const n of data.notes){
      if(n.status!=="pending"||n.demo)continue;
      if(n.time+n.window<t)resolve(n,"miss",t);
      else break;
    }
  }
  const BTN={c:"hitBtn",d:"decoBtn"};
  function dent(lane,ms=95){$(BTN[lane]).classList.add("pressed");setTimeout(()=>{if(!(holding&&lane==="c"))$(BTN[lane]).classList.remove("pressed")},ms)}
  // The demo rounds of the practice press the buttons by themselves.
  function autoplay(t){
    for(const n of data.notes){
      if(n.time>t)break;if(!n.demo||n.status!=="pending")continue;
      n.status="perfect";
      if(n.kind==="n"){lastNori=t;dent("c",120);flash("good nori","ハイ！","ハイ！")}
      else if(n.kind==="s"){holding={end:data.notes[n.id+1],from:t};dent("c",1);flash("good nori","押しっぱなし…","")}
      else{if(n.kind==="e"){holding=null;$("hitBtn").classList.remove("pressed")}else dent(n.kind,260);lastEffect={type:"perfect",time:t,at:n.kind==="d"?"d":"c",big:n.kind==="e"};flash(n.kind==="d"?"perfect low":"perfect","いま！<small>"+(n.kind==="e"?"チュッ！で離す":"チュッ！で押す")+"</small>","いま")}
    }
  }
  function playable(t){return state==="running"&&t>=data.introEnd-.05&&!data.stages[activeLevel].demo&&t>=data.stages[activeLevel].play-.3&&t<data.outro+.2}
  function hit(lane="c"){
    const t=position();if(!playable(t)||t-lastPress[lane]<.065)return;
    const j=t-calib;lastPress[lane]=t;expire(j);dent(lane);
    const n=nearest(data.notes,j,lane);
    if(n){const d=j-n.time,result=grade(d,n);resolve(n,result,t,d,result==="miss"?(d<0?"early":"late"):null,lane);return}
    const other=nearest(data.notes,j);
    if(other){resolve(other,"miss",t,j-other.time,"wrong");return}
    extras++;combo=0;if(!data.practice)score-=35;wreck(t,"free",null);updateStats();
  }
  function release(lane="c"){
    if(lane!=="c"||!holding||state!=="running"||data.stages[activeLevel].demo)return;
    $("hitBtn").classList.remove("pressed");
    const e=holding.end,t=position(),d=t-calib-e.time;holding=null;
    if(e.status!=="pending")return;
    const result=Math.abs(d)<=e.window?grade(d,e):"miss";
    resolve(e,result,t,d,result==="miss"?(d<0?"let":"late"):null);
  }
  $("startBtn").addEventListener("click",()=>primary?primary():start());
  $("altBtn").addEventListener("click",()=>{if(secondary)return secondary()});
  $("fixBtn").addEventListener("click",()=>{if(tertiary)return tertiary()});
  $("calibBtn").addEventListener("click",()=>{calib=0;store(CALIB,0);showCalib()});
  $("practiceBtn").addEventListener("click",()=>{if(state==="idle")return start(window.HappyChart.songs[selected].practice)});
  for(const k in best)$("song-"+k).addEventListener("click",()=>selectSong(k));
  for(const k of ["music","voice"]){
    const el=$("vol-"+k),base=k==="music"?1:.65;el.value=String(Math.round(volume[k]/base*50));
    el.addEventListener("input",()=>{volume[k]=Number(el.value)/50*base;store("happy-chu-vol-"+k+"-v1",volume[k]);const n=k==="music"?musicVol:voiceVol;if(n)n.gain.value=volume[k]});
    el.addEventListener("change",()=>{if(k==="voice"&&audible()){const t=audioCtx.currentTime;voice("happy",t+.05,1);voice("chu",t+.65,1)}});
  }
  $("splash").addEventListener("click",()=>openSplash());
  $("pauseBtn").addEventListener("click",()=>pause());
  $("soundBtn").addEventListener("click",async()=>{
    setSound(!soundOn);await ensureAudio();
  });
  for(const lane of ["c","d"]){
    const el=$(BTN[lane]);
    el.addEventListener("pointerdown",e=>{if(e.button!==0||state==="idle")return;e.preventDefault();if(el.setPointerCapture)try{el.setPointerCapture(e.pointerId)}catch{}hit(lane)});
    for(const type of ["pointerup","pointercancel"])el.addEventListener(type,()=>release(lane));
    el.addEventListener("contextmenu",e=>e.preventDefault());
  }
  // Starting waits for the click: iOS does not unlock sound on pointerdown.
  $("hitBtn").addEventListener("click",()=>{if(state==="idle")return start(selected)});
  const laneOf=e=>songKey()!=="space"?(e.code==="Space"||["KeyF","KeyJ","ArrowLeft","ArrowRight"].includes(e.code)?"c":null):["Space","KeyF","KeyD","ArrowLeft"].includes(e.code)?"c":["KeyJ","KeyK","ArrowRight"].includes(e.code)?"d":null;
  window.addEventListener("keydown",e=>{
    if(state==="running"){
      const lane=laneOf(e);
      if(lane){e.preventDefault();if(!e.repeat)hit(lane)}
      else if(e.code==="Escape"){e.preventDefault();pause()}
    }else if(e.code==="Space"&&e.target.tagName!=="BUTTON"&&!e.repeat){
      e.preventDefault();if(!opened)openSplash();else if(state==="idle")start(selected);else if(primary)primary();
    }
  });
  window.addEventListener("keyup",e=>{const lane=laneOf(e);if(state==="running"&&lane){e.preventDefault();release(lane)}});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){pause("別の画面を開いたため、一時停止しました。");if(audioCtx)audioCtx.suspend().catch(()=>{})}
    else if(audioCtx)audioCtx.resume().catch(()=>{});
  });
  // iOS sometimes needs another tap to bring the sound back after a call or an app switch.
  document.addEventListener("click",()=>{if(audioCtx&&!document.hidden&&(stalled||audioCtx.state!=="running")&&state!=="running"&&!startBusy)(async()=>{const old=audioCtx;await ensureAudio();if(audioCtx!==old&&state!=="running"&&state!=="paused")titleMusic(.05)})()});
  function scheduler(){
    if(state!=="running")return;
    const t=position();
    while(nextAudio<data.cues.length&&data.cues[nextAudio].time<t+.4){
      const c=data.cues[nextAudio++];
      if(c.time>=t-.04)playCue(c);
    }
  }
  setInterval(scheduler,24);
  // Keep the picture locked to the sound card, and never let a song run on in silence.
  let drift=0,seen=-1,seenAt=0;
  function guard(t){
    if(ctxZero===null||!audioCtx)return;
    if(audioCtx.state!=="running"){if(++drift>30){drift=0;pause("音が止まったので、一時停止しました。")}return}
    if(audioCtx.currentTime!==seen){seen=audioCtx.currentTime;seenAt=clock()}
    else if(clock()-seenAt>.08){if(clock()-seenAt>.5){seenAt=clock();stalled=true;pause("音が止まったので、一時停止しました。")}return}
    const heard=audioCtx.currentTime-ctxZero-latency(),d=t-heard;
    if(Math.abs(d)<.045){drift=0;return}
    if(++drift>12){if(Math.abs(d)>.6)pause("音が止まったので、一時停止しました。");else anchor+=d;drift=0}
  }
  function roundRect(x,y,w,h,r,fill,stroke=INK,sw=3){
    g.beginPath();g.roundRect(x,y,w,h,r);if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=sw;g.stroke()}
  }
  function ellipse(x,y,rx,ry,fill,stroke=INK,sw=4,rotation=0){
    g.beginPath();g.ellipse(x,y,rx,ry,rotation,0,Math.PI*2);if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=sw;g.stroke()}
  }
  function path(points,fill,stroke=INK,sw=4){
    g.beginPath();points(g);if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=sw;g.lineJoin="round";g.lineCap="round";g.stroke()}
  }
  function line(points,color=INK,sw=4){
    path(points,null,color,sw)
  }
  function star(x,y,r,fill=YELLOW,stroke=INK,rotation=0,points=4){
    path(p=>{for(let i=0;i<points*2;i++){const a=rotation-Math.PI/2+i*Math.PI/points,rad=i%2?r*.38:r;
      i?p.lineTo(x+Math.cos(a)*rad,y+Math.sin(a)*rad):p.moveTo(x+Math.cos(a)*rad,y+Math.sin(a)*rad)}p.closePath()},fill,stroke,2.2)
  }
  function heart(x,y,s,fill=PINK,rot=0){
    g.save();g.translate(x,y);g.rotate(rot);g.scale(s,s);
    path(p=>{p.moveTo(0,7);p.bezierCurveTo(-26,-11,-14,-28,0,-14);p.bezierCurveTo(14,-28,26,-11,0,7);p.closePath()},fill,INK,2.5/s);
    g.restore();
  }
  // Wobbly, oversized pop-comic pupils. Each iris has a different shape.
  function crazyEye(x,y,rx,ry,dx=3,kind="round",angle=0){
    g.save();g.translate(x,y);g.rotate(angle);
    ellipse(0,0,rx+4,ry+4,"#16072b",INK,4);
    ellipse(0,0,rx,ry,"#fffef2",INK,2.5);
    const iy=Math.sin(performance.now()/620+x)*ry*.10;
    ellipse(dx,iy,rx*.51,ry*.62,kind==="pink"?"#ff20a2":kind==="lime"?"#b7ff00":"#7241ff",INK,2.5);
    ellipse(dx+1,iy+1,rx*.23,ry*.34,INK,null);
    ellipse(dx-3,iy-6,rx*.15,ry*.14,"#fff",null);
    ellipse(dx+6,iy+5,rx*.08,ry*.09,"#fff",null);
    if(kind==="pink"){line(p=>{p.moveTo(-rx+4,-ry*.43);p.lineTo(-rx*.47,-ry*.2);p.moveTo(rx-2,ry*.4);p.lineTo(rx*.52,ry*.32)},"#ff456d",1.5)}
    g.restore();
  }
  function spiral(x,y,r,color="#ff20a2",turns=2.3,sw=4){
    line(p=>{for(let i=0;i<=64;i++){const q=i/64,a=q*turns*2*Math.PI,rr=r*q;i?p.lineTo(x+Math.cos(a)*rr,y+Math.sin(a)*rr):p.moveTo(x,y)}},color,sw);
  }
  function shock(x,y,r,color=YELLOW,rot=0,count=11){
    path(p=>{for(let i=0;i<count*2;i++){
      const a=rot+i*Math.PI/count,rad=i%2?r*.55:r*(.9+(i%3)*.08);
      i?p.lineTo(x+Math.cos(a)*rad,y+Math.sin(a)*rad):p.moveTo(x+Math.cos(a)*rad,y+Math.sin(a)*rad)
    }p.closePath()},color,INK,4);
  }
  function tooth(x,y,w,h,angle=0){
    g.save();g.translate(x,y);g.rotate(angle);
    path(p=>{p.moveTo(-w/2,0);p.quadraticCurveTo(0,-2,w/2,0);p.lineTo(w*.24,h);p.quadraticCurveTo(0,h+4,-w*.25,h);p.closePath()},"#fffef0",INK,1.8);
    g.restore();
  }
  function back(t){
    const palettes=[
      ["#7429ef","#5017be","#4d11a9","#b8ff00"],
      ["#5b14dd","#3213a3","#761cff","#b8ff00"],
      ["#d91c9b","#a4149e","#7817cf","#adff00"],
      ["#4823cf","#9915b9","#23118b","#b8ff00"]
    ];
    const deep=[["#141a6b","#0b0f45","#1d2a99","#00e7f0"],["#3b0f7a","#23074f","#5a1ab8","#b8ff00"],["#04304f","#021c33","#075078","#ff8a00"],["#7a0b55","#430636","#b81487","#00e7f0"]];
    const dusk=[["#262a66","#22265e","#2c3074","#8d86c9","#6f66ad"],["#3a3278","#352d70","#433a88","#a08cd0","#7d6ab4"],["#5a3f86","#523a7e","#664a94","#c49ad0","#a0729f"],["#a8688f","#9d6088","#bb7a98","#f3bda0","#d98a9c"]],calm=songKey()==="chill";
    const [bg,ray1,ray2,ground,soil="#ff38a4"]=(calm?dusk:songKey()==="space"?deep:palettes)[activeLevel%4];
    const spin=fever()&&!reduce?t*.35:0,joy=state==="running"?position()-joyAt:9,rainbow=joy>=0&&joy<.7;
    g.clearRect(0,0,W,H);g.fillStyle=bg;g.fillRect(0,0,W,H);
    // A deliberately off-centre comic explosion; stable colours, no rapid flashing.
    g.save();
    const centerX=closeUp()?492:420,centerY=closeUp()?269:220;
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12+.02+spin,b=a+Math.PI/24;
      path(p=>{p.moveTo(centerX,centerY);p.lineTo(centerX+Math.cos(a)*1100,centerY+Math.sin(a)*1100);p.lineTo(centerX+Math.cos(b)*1100,centerY+Math.sin(b)*1100);p.closePath()},i%2?ray1:ray2,null,0);
    }
    if(rainbow){g.globalAlpha=Math.min(1,joy*12)*(1-joy/.7)*.9;for(let i=0;i<24;i+=2){const a=i*Math.PI/12+.02+spin+joy*.5,b=a+Math.PI/12;path(p=>{p.moveTo(centerX,centerY);p.lineTo(centerX+Math.cos(a)*1100,centerY+Math.sin(a)*1100);p.lineTo(centerX+Math.cos(b)*1100,centerY+Math.sin(b)*1100);p.closePath()},JOY[(i/2)%5],null,0)}}
    g.globalAlpha=.26;g.fillStyle="#14052d";
    for(let x=11;x<W;x+=22)for(let y=10;y<350;y+=22){g.beginPath();g.arc(x,y,2.3,0,Math.PI*2);g.fill()}
    g.restore();
    // Multi-eyed Saturn, acid moon, and crooked space lightning.
    g.save();g.translate(106,86);g.rotate(-.35);
    ellipse(0,0,60,21,"#b8ff00",INK,4);
    ellipse(0,-6,38,35,"#ff3ba8",INK,4);
    crazyEye(0,-8,20,21,3,"lime",-.2);
    path(p=>{p.moveTo(-58,-3);p.bezierCurveTo(-19,17,30,17,58,-4);p.bezierCurveTo(66,20,-53,34,-61,7);p.closePath()},"#b8ff00",INK,3);
    line(p=>{p.moveTo(-47,9);p.quadraticCurveTo(0,26,43,11)},"#ffef00",3);
    g.restore();
    g.save();g.translate(730,81);g.rotate(.15);
    shock(0,0,53,"#ffed00",.12,13);ellipse(0,0,31,31,"#ff7d00",INK,3);
    crazyEye(-4,0,19,23,-4,"pink",.2);g.restore();
    const shift=reduce?0:Math.sin(t*1.4)*4;
    for(const [x,y,r,c] of [[45,162,12,"#00edff"],[194,42,9,"#ffef00"],[626,40,13,"#b8ff00"],[791,176,11,"#ff3aa8"],[44,288,13,"#ffed00"],[758,267,10,"#00e9ff"],[384,52,8,"#ffeff7"],[320,31,7,"#b8ff00"],[459,128,7,"#ffef00"]])star(x,y+shift,r,c,INK,.15,4);
    if(!calm)for(const [x,y,rot] of [[155,167,-.18],[690,191,.5],[399,319,1.35],[91,331,.25],[785,329,.6]]){
      g.save();g.translate(x,y);g.rotate(rot);
      path(p=>{p.moveTo(-15,-20);p.lineTo(10,-20);p.lineTo(1,-2);p.lineTo(19,-2);p.lineTo(-15,21);p.lineTo(-5,4);p.lineTo(-19,4);p.closePath()},"#ffef00",INK,2.7);g.restore();
    }
    path(p=>{p.moveTo(0,372);p.quadraticCurveTo(160,330,313,360);p.quadraticCurveTo(521,392,840,351);p.lineTo(840,H);p.lineTo(0,H);p.closePath()},ground,INK,4.5);
    path(p=>{p.moveTo(0,413);p.quadraticCurveTo(255,378,407,408);p.quadraticCurveTo(672,437,840,398);p.lineTo(840,H);p.lineTo(0,H);p.closePath()},soil,INK,4);
    // Graphic polka-dot terrain and sludgy cartoon craters.
    for(const [x,y,r] of [[40,423,18],[138,391,11],[720,415,20],[801,381,11],[408,440,12],[310,419,9]]) {
      ellipse(x,y,r,r*.33,"#6718b9",INK,2);
      ellipse(x-4,y-1,r*.43,r*.12,"#faeaff",null);
    }
    line(p=>{p.moveTo(20,386);p.quadraticCurveTo(78,373,114,374)},"#fffef2",5);
    line(p=>{p.moveTo(650,391);p.quadraticCurveTo(696,386,733,388)},"#fffef2",5);
  }
  function bird(x,y,scale=1,angle=0,mouth="idle",emotion="normal"){
    g.save();g.translate(x,y);g.rotate(angle);g.scale(scale,scale);
    // Uneven, fleshy antenna and an eyeball on a flexible stalk.
    path(p=>{p.moveTo(-38,-91);p.bezierCurveTo(-67,-108,-40,-132,-55,-147);p.lineTo(-43,-150);p.bezierCurveTo(-25,-135,-46,-111,-20,-96);p.closePath()},"#9872ff",INK,4);
    crazyEye(-50,-151,13,15,1,"pink",-.35);
    path(p=>{p.moveTo(21,-89);p.bezierCurveTo(17,-115,45,-125,40,-148);p.lineTo(51,-149);p.bezierCurveTo(62,-123,33,-107,41,-91);p.closePath()},"#00eaff",INK,4);
    shock(46,-151,14,"#ffed00",.4,6);
    // Three little claw feet and balloon-like suit.
    for(const [xx,yy,r] of [[-47,98,-.3],[-3,105,0],[41,99,.25]]){
      g.save();g.translate(xx,yy);g.rotate(r);
      path(p=>{p.moveTo(-28,0);p.quadraticCurveTo(-15,-15,0,-10);p.quadraticCurveTo(15,-12,25,-4);p.quadraticCurveTo(34,8,9,12);p.quadraticCurveTo(4,19,-3,10);p.quadraticCurveTo(-13,17,-17,8);p.quadraticCurveTo(-25,14,-28,0);p.closePath()},"#ff8700",INK,3.5);
      g.restore();
    }
    ellipse(0,57,68,53,"#8f48ff",INK,5);
    ellipse(-61,51,26,28,"#00cbe8",INK,4,-.4);
    ellipse(-55,55,10,7,"#19fff6",null);
    roundRect(-31,34,64,50,16,"#ff23ae",INK,4);
    // Checkerboard chest plate and little heart gauge.
    for(let i=0;i<3;i++)for(let j=0;j<2;j++)if((i+j)%2===0)g.fillStyle="#fff",g.fillRect(-20+i*13,44+j*12,13,12);
    ellipse(26,62,12,13,"#ffed00",INK,3);
    heart(26,65,.43,"#ff2aa4",0);
    // The bird head: uneven cheek and mutant feathers, heavy cel-shaded contour.
    path(p=>{p.moveTo(-74,-70);p.quadraticCurveTo(-105,-70,-109,-103);p.quadraticCurveTo(-89,-88,-74,-94);p.quadraticCurveTo(-94,-126,-61,-115);p.quadraticCurveTo(-44,-98,-32,-105);p.quadraticCurveTo(-37,-132,-12,-120);p.quadraticCurveTo(13,-106,27,-101);p.quadraticCurveTo(76,-109,94,-58);p.quadraticCurveTo(110,-15,92,10);p.quadraticCurveTo(82,38,47,47);p.quadraticCurveTo(11,63,-24,48);p.quadraticCurveTo(-72,65,-95,20);p.quadraticCurveTo(-123,-35,-74,-70);p.closePath()},BLUE,INK,6);
    path(p=>{p.moveTo(-91,-39);p.quadraticCurveTo(-95,18,-56,28);p.quadraticCurveTo(-35,40,0,36);p.quadraticCurveTo(54,57,86,12);p.quadraticCurveTo(77,45,47,47);p.quadraticCurveTo(12,61,-24,47);p.quadraticCurveTo(-71,64,-93,20);p.quadraticCurveTo(-109,-10,-91,-39);p.closePath()},"#00a0cd",null,0);
    line(p=>{p.moveTo(-80,-46);p.quadraticCurveTo(-69,-70,-49,-73)},"#bbffff",7);
    // Big asymmetrical bulging eyes; pupils pull toward the kiss target.
    if(emotion==="dizzy"){
      ellipse(-5,-37,31,37,"#fffef2",INK,4,-.2);
      ellipse(54,-24,23,30,"#fffef2",INK,4,.16);
      spiral(-5,-37,21,"#ff24a4",2.2,4);spiral(54,-24,15,"#7243ff",2.2,3.5);
    }else if(emotion==="sleepy"){
      ellipse(-5,-37,31,35,"#00c4dd",INK,3,-.2);ellipse(53,-24,23,26,"#00c4dd",INK,3,.2);
      line(p=>{p.moveTo(-26,-34);p.quadraticCurveTo(-5,-18,16,-34);p.moveTo(37,-22);p.quadraticCurveTo(53,-9,70,-22)},INK,5);
    }else if(emotion==="kiss"){
      ellipse(-5,-37,31,35,"#00eaff",INK,3,-.2);
      ellipse(53,-24,23,26,"#00eaff",INK,3,.2);
      line(p=>{p.moveTo(-25,-35);p.lineTo(-5,-46);p.lineTo(15,-33);p.moveTo(36,-22);p.lineTo(53,-33);p.lineTo(69,-20)},INK,5);
    }else{
      crazyEye(-6,-38,30,36,8,"pink",-.18);
      crazyEye(55,-27,21,27,4,"lime",.17);
      line(p=>{p.moveTo(-37,-81);p.lineTo(-24,-87);p.lineTo(-10,-81);p.moveTo(40,-63);p.lineTo(55,-72);p.lineTo(69,-65)},INK,4.5)
    }
    ellipse(-57,5,23,14,"#ff2d9f",INK,2.5,-.15);
    for(let i=0;i<3;i++)ellipse(-70+i*10,4+i%2*3,2.1,2.5,INK,null);
    // Two-piece duck beak. A goofy tooth and tongue when yelling HAPPY.
    if(mouth==="happy"||emotion==="dizzy"){
      path(p=>{p.moveTo(67,-19);p.quadraticCurveTo(109,-31,126,-4);p.quadraticCurveTo(125,30,87,36);p.quadraticCurveTo(57,28,58,8);p.closePath()},"#ff9400",INK,4.8);
      ellipse(89,6,26,20,"#2b063f",INK,2.5);
      ellipse(94,19,17,10,"#ff30ab",INK,2.2,-.1);
      tooth(78,-9,12,13,.14);tooth(96,-10,10,10,-.13);
    }else if(mouth==="chu"||emotion==="kiss"){
      path(p=>{p.moveTo(64,-19);p.quadraticCurveTo(91,-24,119,-11);p.quadraticCurveTo(137,-4,119,5);p.quadraticCurveTo(91,12,65,7);p.quadraticCurveTo(55,-7,64,-19);p.closePath()},"#ff8a00",INK,5);
      ellipse(119,-3,8,10,"#ff39ad",INK,2.5);
      line(p=>{p.moveTo(101,-4);p.lineTo(112,-3)},INK,2.7)
    }else{
      path(p=>{p.moveTo(65,-22);p.quadraticCurveTo(94,-28,128,-6);p.quadraticCurveTo(113,12,68,11);p.quadraticCurveTo(56,-7,65,-22);p.closePath()},"#ff9d00",INK,5);
      line(p=>{p.moveTo(66,-1);p.quadraticCurveTo(92,9,121,-5)},INK,3.5);
      ellipse(84,-13,4,2.8,INK,null);tooth(95,2,11,8,-.12)
    }
    g.restore();
  }
  function alien(x,y,scale=1,angle=0,emotion="normal"){
    g.save();g.translate(x,y);g.rotate(angle);g.scale(scale,scale);
    // Four short, floppy noodle tentacles instead of ordinary legs.
    for(const [xx,dir] of [[-48,-1],[-18,-1],[20,1],[52,1]]){
      path(p=>{p.moveTo(xx-10,78);p.quadraticCurveTo(xx-16,100,xx+dir*10,103);p.quadraticCurveTo(xx+dir*32,96,xx+dir*25,112);p.quadraticCurveTo(xx+dir*15,125,xx+dir*1,113);p.quadraticCurveTo(xx-12,111,xx+6,79);p.closePath()},"#ff9f00",INK,3.6);
      ellipse(xx+dir*9,104,4.5,3.3,"#ff4cae",INK,1.6)
    }
    ellipse(0,56,64,46,"#ff33ad",INK,5);
    // Fat yellow side arms with purple suction dots.
    path(p=>{p.moveTo(45,27);p.quadraticCurveTo(86,20,83,55);p.quadraticCurveTo(92,75,72,81);p.quadraticCurveTo(51,82,47,66);p.closePath()},YELLOW,INK,4);
    for(let i=0;i<3;i++)ellipse(68,49+i*10,5,4,"#8c3cff",INK,1.6);
    roundRect(-29,36,56,45,15,"#ffeb00",INK,3);
    heart(0,65,.66,"#8d32ff",-.13);
    // Eye stalks bend in opposite directions.
    path(p=>{p.moveTo(-43,-80);p.bezierCurveTo(-50,-110,-78,-110,-80,-139);p.lineTo(-65,-143);p.bezierCurveTo(-61,-117,-38,-117,-27,-87);p.closePath()},"#ff9a00",INK,4);
    crazyEye(-73,-143,16,17,-3,"lime",-.24);
    path(p=>{p.moveTo(35,-83);p.quadraticCurveTo(69,-111,65,-144);p.lineTo(79,-145);p.quadraticCurveTo(88,-110,53,-77);p.closePath()},"#ff9a00",INK,4);
    shock(72,-148,18,"#ff28a9",.15,7);ellipse(72,-148,7,7,"#00e7e9",INK,2.5)
    // Lemon-shaped melting head.
    path(p=>{p.moveTo(-94,-52);p.quadraticCurveTo(-107,-83,-77,-91);p.quadraticCurveTo(-51,-103,-29,-97);p.quadraticCurveTo(1,-120,23,-103);p.quadraticCurveTo(66,-111,87,-78);p.quadraticCurveTo(118,-65,99,-33);p.quadraticCurveTo(122,-11,95,16);p.quadraticCurveTo(84,43,61,44);p.quadraticCurveTo(45,59,21,49);p.quadraticCurveTo(3,67,-17,51);p.quadraticCurveTo(-43,69,-65,46);p.quadraticCurveTo(-99,42,-99,9);p.quadraticCurveTo(-121,-15,-94,-52);p.closePath()},YELLOW,INK,6);
    path(p=>{p.moveTo(-95,9);p.quadraticCurveTo(-72,36,-43,40);p.quadraticCurveTo(-1,32,20,41);p.quadraticCurveTo(61,41,97,8);p.quadraticCurveTo(79,42,60,44);p.quadraticCurveTo(44,59,21,49);p.quadraticCurveTo(3,67,-17,51);p.quadraticCurveTo(-43,69,-65,46);p.quadraticCurveTo(-99,42,-96,10);p.closePath()},"#ffb100",null,0);
    for(const [xx,yy,r] of [[-41,-80,4],[44,-79,5],[76,-56,5],[17,-88,3],[-78,-50,4]])ellipse(xx,yy,r,r*.8,"#ffad00",null);
    // Two huge pin-dot eyes and a tiny third one peering from above.
    if(emotion==="dizzy"){
      ellipse(-36,-27,25,31,"#fff",INK,4,-.17);ellipse(30,-28,29,36,"#fff",INK,4,.18);
      spiral(-36,-27,17,"#ff27a8",2.1,3.6);spiral(30,-28,21,"#7f38ff",2.1,4);
    }else if(emotion==="love"){
      const b=1+Math.sin(performance.now()/70)*.09;heart(-37,-20,1.75*b,"#ff2ba7",-.12);heart(33,-18,2.1*b,"#ff2ba7",.12);ellipse(-46,-38,5,4,"#fff",null);ellipse(20,-40,6,5,"#fff",null);
    }else if(emotion==="yikes"){
      ellipse(-37,-32,28,38,"#fff",INK,4.5,-.1);ellipse(32,-34,33,43,"#fff",INK,4.5,.1);
      ellipse(-37,-30,4.5,5,INK,null);ellipse(32,-32,5,5.5,INK,null);
      line(p=>{p.moveTo(-68,-76);p.lineTo(-24,-88);p.moveTo(16,-92);p.lineTo(66,-80)},INK,6);
      for(const [xx,yy] of [[-88,-24],[86,-50],[92,-14]])path(p=>{p.moveTo(xx,yy-12);p.quadraticCurveTo(xx+9,yy+3,xx,yy+6);p.quadraticCurveTo(xx-9,yy+3,xx,yy-12);p.closePath()},"#7ff4ff",INK,2);
    }else if(emotion==="sleepy"){
      line(p=>{p.moveTo(-56,-32);p.quadraticCurveTo(-36,-16,-16,-32);p.moveTo(8,-32);p.quadraticCurveTo(30,-14,52,-32)},INK,5)
    }else if(emotion==="kiss"){
      line(p=>{p.moveTo(-55,-26);p.lineTo(-36,-42);p.lineTo(-17,-27);p.moveTo(7,-27);p.lineTo(30,-45);p.lineTo(51,-28)},INK,5)
    }else{
      crazyEye(-35,-30,23,30,-5,"lime",-.15);
      crazyEye(29,-29,29,36,-8,"pink",.17);
    }
    crazyEye(-3,-75,12,12,-2,"pink",-.15);
    // A literal bullseye cheek is the target; tiny squiggle marks around it.
    ellipse(-64,7,26,19,"#ff45aa",INK,3.1,-.12);
    ellipse(-64,7,16,11,"#ffb1e2",INK,2.4,-.12);
    heart(-63,11,.43,"#ff2b91",-.15);
    ellipse(63,7,19,13,"#ff4ca8",INK,2.5,.15);
    for(let i=0;i<3;i++)line(p=>{p.moveTo(55+i*8,3);p.lineTo(51+i*8,10)},INK,1.9)
    // Crooked, toothy grin. Cute, but deeply strange.
    if(emotion==="kiss"||emotion==="love"){
      path(p=>{p.moveTo(-24,4);p.quadraticCurveTo(0,15,26,1);p.quadraticCurveTo(31,40,1,40);p.quadraticCurveTo(-23,37,-24,4);p.closePath()},"#35034e",INK,3.8);
      ellipse(2,30,15,10,"#ff39ab",INK,2);
      tooth(-11,9,12,9);tooth(12,8,12,9);
    }else if(emotion==="yikes"){
      path(p=>{p.moveTo(-40,8);for(const [xx,yy] of [[-26,2],[-13,9],[0,1],[13,9],[26,1],[40,8],[36,30],[24,39],[12,32],[0,41],[-12,32],[-24,39],[-36,30]])p.lineTo(xx,yy);p.closePath()},"#35034e",INK,4.5);
      for(const xx of [-24,-8,8,24]){tooth(xx,7,11,8);tooth(xx,34,11,-7)}
    }else if(emotion==="sleepy"){
      ellipse(2,22,9,8,"#35034e",INK,3.5)
    }else if(emotion==="dizzy"){
      ellipse(0,22,21,17,"#3a0643",INK,4,.16);ellipse(4,30,11,7,"#ff3ea9",null);
      tooth(-7,11,12,10,.05)
    }else{
      path(p=>{p.moveTo(-27,4);p.quadraticCurveTo(-1,19,28,2);p.quadraticCurveTo(30,33,5,35);p.quadraticCurveTo(-21,39,-27,4);p.closePath()},"#2e073b",INK,4);
      tooth(-13,10,12,12,.12);tooth(2,13,12,11,-.05);tooth(17,9,10,11,-.2);ellipse(6,28,11,5,"#ff3ead",null);
    }
    g.restore();
  }
  function burst(x,y,dt,success){
    const a=Math.max(0,1-dt/.85);if(a<=0)return;
    g.save();g.globalAlpha=a;
    // Thick ink action lines, multicolour confetti and exaggerated comic impact.
    const colors=["#ff2ca7","#00efff","#ffff00","#b7ff00","#ff8000","#a464ff"];
    for(let i=0;i<12;i++){
      const ang=(i*30-138)*Math.PI/180,dist=34+dt*(reduce?28:235)+(i%3)*19;
      const px=x+Math.cos(ang)*dist,py=y+Math.sin(ang)*dist;
      if(i%3===0&&success)heart(px,py,.55+(i%4)*.12,colors[i%6],ang*.34);
      else if(i%3===1)shock(px,py,10+(i%3)*5,colors[i%6],ang,6);
      else{
        line(p=>{p.moveTo(x+Math.cos(ang)*(dist-16),y+Math.sin(ang)*(dist-16));p.lineTo(px,py)},colors[i%6],5);
        star(px,py,9+(i%4)*3,colors[i%6],INK,ang,4);
      }
    }
    if(!success){
      shock(x,y,58,"#ffef00",-.15,12);
      shock(x,y,33,"#ff39a9",.2,9);
      line(p=>{p.moveTo(x-9,y-16);p.bezierCurveTo(x-20,y-29,x+5,y-35,x+4,y-18);p.quadraticCurveTo(x+4,y-9,x-5,y-6);p.lineTo(x-5,y+3);p.moveTo(x+16,y-21);p.lineTo(x+16,y+2)},INK,5);
      ellipse(x-5,y+12,3.3,3.3,INK,null);ellipse(x+16,y+12,3.3,3.3,INK,null);
    }else{
      shock(x,y,41,"#ffef00",.3,12);
      heart(x,y+5,1.14,"#ff29a5",-.12);
    }
    g.restore();
  }
  // Three-quarter rear view, drawn specifically for the close-range gameplay camera.
  function birdRear(x,y,scale=1,angle=0,mouth="idle",emotion="normal"){
    g.save();g.translate(x,y);g.rotate(angle);g.scale(scale,scale);
    // Shoulder and a little space-suit backpack in the extreme foreground.
    ellipse(-20,100,95,60,"#8c42f7",INK,5.5);
    path(p=>{p.moveTo(42,63);p.quadraticCurveTo(82,46,99,76);p.quadraticCurveTo(118,98,88,107);p.quadraticCurveTo(62,110,42,94);p.closePath()},"#00c5df",INK,4.5);
    for(let i=0;i<3;i++)ellipse(85+i*5,86+i*5,4.5,3.7,"#ff2ca7",INK,1.7);
    path(p=>{p.moveTo(-94,55);p.quadraticCurveTo(-122,62,-121,100);p.lineTo(-109,139);p.lineTo(-17,145);p.quadraticCurveTo(-3,117,-19,76);p.quadraticCurveTo(-47,50,-94,55);p.closePath()},"#ff2ba7",INK,5);
    roundRect(-102,70,54,34,12,"#ffeb00",INK,3.3);
    for(let i=0;i<3;i++)for(let j=0;j<2;j++)if((i+j)%2===0){g.fillStyle=INK;g.fillRect(-96+i*14,76+j*10,14,10)}
    // Stalk seen from behind: one eyeball, one star, still recognizably Pipi.
    path(p=>{p.moveTo(-57,-80);p.bezierCurveTo(-82,-102,-53,-133,-71,-150);p.lineTo(-58,-155);p.bezierCurveTo(-37,-132,-64,-108,-39,-87);p.closePath()},"#9365ff",INK,4.5);
    crazyEye(-66,-154,14,15,3,"pink",-.20);
    path(p=>{p.moveTo(31,-92);p.bezierCurveTo(23,-115,59,-123,57,-148);p.lineTo(70,-147);p.bezierCurveTo(76,-123,44,-109,49,-90);p.closePath()},"#00eaff",INK,4);
    shock(63,-151,15,"#ffeb00",.23,7);
    // Distinctive spiky bird feathers, drawn from the nape.
    path(p=>{p.moveTo(-116,-28);p.quadraticCurveTo(-136,-44,-143,-66);p.quadraticCurveTo(-125,-58,-109,-60);p.quadraticCurveTo(-134,-84,-128,-103);p.quadraticCurveTo(-112,-90,-94,-94);p.quadraticCurveTo(-106,-125,-77,-119);p.quadraticCurveTo(-58,-115,-47,-101);p.quadraticCurveTo(-40,-133,-15,-119);p.quadraticCurveTo(0,-111,16,-105);p.quadraticCurveTo(68,-116,93,-80);p.quadraticCurveTo(127,-54,114,-13);p.quadraticCurveTo(127,17,104,38);p.quadraticCurveTo(98,64,64,71);p.quadraticCurveTo(38,85,12,71);p.quadraticCurveTo(-18,84,-46,71);p.quadraticCurveTo(-99,78,-121,37);p.quadraticCurveTo(-136,5,-116,-28);p.closePath()},BLUE,INK,6);
    // Broad rear-head shadow and off-centre highlight emphasize the perspective.
    path(p=>{p.moveTo(-117,-23);p.quadraticCurveTo(-113,25,-73,43);p.quadraticCurveTo(-24,67,12,49);p.quadraticCurveTo(63,68,109,36);p.quadraticCurveTo(95,64,64,71);p.quadraticCurveTo(38,85,12,71);p.quadraticCurveTo(-18,84,-46,71);p.quadraticCurveTo(-99,78,-121,37);p.quadraticCurveTo(-136,5,-117,-23);p.closePath()},"#009cc8",null);
    line(p=>{p.moveTo(-92,-57);p.quadraticCurveTo(-70,-85,-33,-89);p.moveTo(-10,-90);p.quadraticCurveTo(12,-94,32,-87)},"#b9ffff",7);
    // Strange little nape freckles and soft purple alien spots.
    for(const [xx,yy,rx,ry] of [[-69,4,13,10],[-42,22,8,7],[-75,30,5,4],[-53,-9,4,4],[-30,39,11,5]]){
      ellipse(xx,yy,rx,ry,"#02b0cd",INK,1.7,-.20);
    }
    path(p=>{p.moveTo(-13,55);p.quadraticCurveTo(4,43,20,54);p.quadraticCurveTo(36,68,51,57);p.quadraticCurveTo(35,79,14,71);p.quadraticCurveTo(1,80,-13,55);p.closePath()},"#9361ef",INK,2.5);
    // Only the far edge of one bulging eye and the cheek are visible!
    if(emotion==="dizzy"){
      ellipse(99,-38,16,28,"#fffef2",INK,3.9,.16);spiral(102,-38,13,"#ff20a2",2.1,3.5);
    }else if(emotion==="kiss"){
      ellipse(100,-36,15,24,"#00e6f3",INK,3.6,.12);
      line(p=>{p.moveTo(91,-35);p.quadraticCurveTo(101,-48,111,-33)},INK,4);
    }else{
      crazyEye(100,-39,14,25,4,"lime",.15);
      line(p=>{p.moveTo(89,-66);p.lineTo(100,-74);p.lineTo(110,-65)},INK,4);
    }
    ellipse(99,-1,15,9,"#ff44af",INK,2.2);
    // Beak protrudes sideways from this angle, lining up with Popo's target cheek.
    if(mouth==="happy"||emotion==="dizzy"){
      path(p=>{p.moveTo(106,-21);p.quadraticCurveTo(138,-30,152,-5);p.quadraticCurveTo(154,27,120,32);p.quadraticCurveTo(103,24,101,4);p.closePath()},"#ff9000",INK,4.7);
      ellipse(127,7,19,18,"#2a073a",INK,2.5);
      ellipse(131,17,13,9,"#ff2ba7",INK,2);tooth(120,-7,10,13,.12);
    }else if(mouth==="chu"||emotion==="kiss"){
      path(p=>{p.moveTo(104,-20);p.quadraticCurveTo(126,-26,146,-10);p.quadraticCurveTo(157,-4,146,4);p.quadraticCurveTo(127,12,105,8);p.quadraticCurveTo(97,-5,104,-20);p.closePath()},"#ff9000",INK,4.6);
      ellipse(147,-3,7,10,"#ff2ba7",INK,2.4);
      line(p=>{p.moveTo(131,-4);p.lineTo(140,-3)},INK,2.5);
    }else{
      path(p=>{p.moveTo(104,-21);p.quadraticCurveTo(128,-28,149,-6);p.quadraticCurveTo(138,11,105,9);p.quadraticCurveTo(97,-5,104,-21);p.closePath()},"#ff9000",INK,4.6);
      line(p=>{p.moveTo(107,-1);p.quadraticCurveTo(126,6,144,-5)},INK,2.7);
      ellipse(122,-13,3.2,2.5,INK,null);
    }
    g.restore();
  }
  function project(x,y,s,a,lx,ly){
    return {x:x+s*(Math.cos(a)*lx-Math.sin(a)*ly),y:y+s*(Math.sin(a)*lx+Math.cos(a)*ly)};
  }
  function targetMarks(x,y,r,emphasis){
    // Three targeting brackets track the cheek without crossing the nearby big eye.
    g.save();g.translate(x,y);
    const inset=r+(emphasis?8:11),insetY=r*.76+(emphasis?6:8);
    for(const [dx,dy] of [[-1,-1],[-1,1],[1,1]]){
      const a=dx*inset,b=dy*insetY,short=11;
      line(p=>{p.moveTo(a-dx*short,b);p.lineTo(a,b);p.lineTo(a,b-dy*short)},INK,7);
      line(p=>{p.moveTo(a-dx*short,b);p.lineTo(a,b);p.lineTo(a,b-dy*short)},emphasis?"#ffed00":"#fffef4",3.5);
    }
    g.restore();
  }
  const fever=()=>state==="running"&&combo>=FEVER;
  const closeUp=()=>(state==="running"||state==="paused")&&position()>=data.introEnd-.5;
  function beatBounce(t){
    let bpm=124,from=0;
    if(state==="running"){t=position();for(const s of data.sections)if(t>=s.start){bpm=s.bpm;from=s.start}}
    return reduce?0:Math.pow(1-(((t-from)*bpm/60)%1+1)%1,2);
  }
  const SPOT={c:[-64,7],d:[-3,-75]};
  // Pipi launches out of the close-up and ends up somewhere he really should not be.
  function crash(place,dt,wall){
    const u=1-Math.pow(1-Math.min(1,dt/.17),2),stuck=dt>=.17,wob=stuck?Math.sin(dt*55)*.12*Math.max(0,1-dt/.6):0;
    const to={saturn:[180,120,.82,2.5],sun:[640,130,.82,-2.4],ground:[330,430,1.25,Math.PI-.12],screen:[400,250,3.1,.16],mouth:[545,330,1.05,1.3]}[place];
    const x=130+(to[0]-130)*u,y=300+(to[1]-300)*u-Math.sin(u*Math.PI)*50,s=1.6+(to[2]-1.6)*u,a=to[3]*u+wob;
    if(place==="mouth"&&stuck){   // swallowed up to the feet
      ellipse(625,322,96,78+Math.sin(dt*30)*5,"#35034e",INK,8);ellipse(630,362,54,26,"#ff3ead",INK,3);
      for(const k of [-58,-20,20,58])tooth(625+k,252+Math.abs(k)*.22,28,24);
      g.save();g.translate(560,330);g.rotate(1.25+wob*2);
      ellipse(0,0,52,42,"#8f48ff",INK,5);
      for(const [xx,rr] of [[-22,-.2],[22,.2]]){g.save();g.translate(xx,52+Math.sin(dt*40+xx)*7);g.rotate(rr);roundRect(-7,-28,14,34,6,"#ff8700",INK,4);ellipse(0,10,24,11,"#ff8700",INK,4);g.restore()}
      g.restore();
    }else{
      if(stuck&&place!=="screen"&&place!=="mouth"){const [cx,cy]={saturn:[112,84],sun:[722,88],ground:[330,425]}[place];shock(cx,cy,105+Math.sin(dt*30)*8,"#ffef00",.2,13);shock(cx,cy,66,"#ff39a9",-.2,10)}
      bird(x,y,s,a,"idle","dizzy");
    }
    if(stuck){
      const [cx,cy]={saturn:[118,90],sun:[715,96],ground:[330,408],screen:[455,250],mouth:[560,300]}[place],q=dt-.17;
      if(place==="screen"){
        g.save();g.lineCap="round";
        for(let i=0;i<11;i++){const an=i*.571+.2,r1=70+(i%3)*30,r2=250+(i%4)*70;
          line(p=>{p.moveTo(cx+Math.cos(an)*18,cy+Math.sin(an)*18);p.lineTo(cx+Math.cos(an+.12)*r1,cy+Math.sin(an+.12)*r1);p.lineTo(cx+Math.cos(an-.05)*r2,cy+Math.sin(an-.05)*r2)},"#ffffffee",3.5)}
        for(const rr of [62,128])line(p=>{for(let i=0;i<=11;i++){const an=i*.571+.26,r=rr*(i%2?1:.82);i?p.lineTo(cx+Math.cos(an)*r,cy+Math.sin(an)*r):p.moveTo(cx+Math.cos(an)*r,cy+Math.sin(an)*r)}},"#ffffffcc",2.5);
        g.restore();
      }else for(let i=0;i<5;i++){const an=wall*5+i*1.257;star(cx+Math.cos(an)*96,cy+Math.sin(an)*44,15,["#ffeb00","#00efff","#fff"][i%3],INK,an,5)}
      if(place==="ground")for(let i=0;i<7;i++)ellipse(cx+(i-3)*(24+q*110),cy-Math.sin(Math.min(1,q*2.4)*Math.PI)*(40+i%3*22),13-i%3*2,9,"#ff38a4",INK,3);
    }
  }
  const scenes=window.HappyScenes?window.HappyScenes({g,W,H,INK,bird,alien,ellipse,path,line,star,heart,shock,roundRect,reduce}):null;
  // The cartoons fill the gaps in the chart and always hand the stage back 1.5 beats before the next call.
  function shot(t){
    if(!scenes||data.practice||state==="idle"||state==="starting")return null;
    const id=data.song.id,ending=()=>{const all=perfect+good+misses;return id+(all&&(perfect+good)/all>=.8?"Good":"Bad")};
    if(state==="finished")return {id:ending(),u:1,s:t-data.outro+clock()-endedAt,edge:1};
    if(t>=data.outro+.35)return {id:ending(),u:(t-data.outro-.35)/(data.duration-data.outro-.35),s:t-data.outro-.35,edge:Math.min(1,(t-data.outro-.35)/.3)};
    if(t<data.introEnd){const to=data.introEnd-.5;return t<to?{id:id+0,u:t/to,s:t,edge:Math.min(1,(to-t)/.25)}:null}
    for(let i=1;i<data.stages.length;i++){const q=data.stages[i],from=q.start+.15,to=q.play-1.5*q.beat;if(t>=from&&t<to)return {id:id+i,u:(t-from)/(to-from),s:t-from,edge:Math.min(1,(t-from)/.25,(to-t)/.25)}}
    return null;
  }
  // Drawn through a round iris, like the end of an old cartoon.
  function paint(t,wall){
    const c=shot(t);if(!c||c.edge<1)stagePaint(t,wall);if(!c)return;
    if(state==="finished"&&lastCamera!=="intro"){$("stage").setAttribute("data-camera","intro");lastCamera="intro"}
    if(c.edge<1){g.save();g.beginPath();g.arc(W/2,H/2,Math.max(1,c.edge*490),0,Math.PI*2);g.clip()}
    scenes.draw(c.id,c.u,c.s,wall);
    if(c.edge<1){g.restore();g.lineWidth=12;g.strokeStyle=INK;g.beginPath();g.arc(W/2,H/2,Math.max(1,c.edge*490),0,Math.PI*2);g.stroke()}
  }
  let lastCamera="", openedAt=performance.now()/1000;
  let contact={x:460,y:280};
  // White-hot contact burst drawn over the frozen picture.
  function punch(dt){
    if(punchKind!=="perfect"&&punchKind!=="good")return;
    const k=dt/.24,big=punchKind==="perfect",{x,y}=contact;g.save();
    if(big&&dt<.05&&!reduce){g.globalAlpha=.55*(1-dt/.05);g.fillStyle="#fff";g.fillRect(0,0,W,H)}
    g.globalAlpha=1-k;g.lineCap="round";
    for(let i=0;i<(big?16:9);i++){const a=i*Math.PI*2/(big?16:9)+.2,r1=52+k*(big?230:120),r2=r1+(big?120:46)*(1-k)*(i%2?1:.6);
      for(const [c,w] of [[INK,big?17:11],[big?"#fff":"#b8ff00",big?9:5]]){g.strokeStyle=c;g.lineWidth=w*(1-k*.6);g.beginPath();g.moveTo(x+Math.cos(a)*r1,y+Math.sin(a)*r1);g.lineTo(x+Math.cos(a)*r2,y+Math.sin(a)*r2);g.stroke()}}
    g.lineWidth=(big?20:9)*(1-k);g.strokeStyle=big?"#ffeb00":"#b8ff00";g.beginPath();g.arc(x,y,40+k*(big?190:90),0,Math.PI*2);g.stroke();g.restore();
  }
  function stagePaint(t,wall){
    const sway=reduce?0:Math.sin(wall*3.1)*4, hop=beatBounce(wall)*9;
    const gameplay=closeUp(), cam=gameplay?"play":"intro";
    if(lastCamera!==cam){$("stage").setAttribute("data-camera",cam);lastCamera=cam}
    back(wall);
    if(!gameplay){
      // A face-first opening/ending shot: upper bodies are deliberately cropped.
      const mood=state==="finished"?finalMood:"normal";
      // Every so often he tries his luck, she ducks, and then she gets him back.
      const q=state==="idle"&&!reduce?(wall-openedAt)%13:0,bump=(a,b,c,d)=>{const k=Math.max(0,Math.min(1,(q-a)/(b-a),(d-q)/(d-c)));return k*k*(3-2*k)};
      const lean=bump(5,5.7,6.5,7.1),duck=bump(5.4,5.75,6.6,7.3),pay=bump(8.4,8.8,9.7,10.3);
      bird(187+lean*250-pay*24,309+sway-hop,1.62,-.035+lean*.22-pay*.12,lean>.3?"chu":"idle",lean>.3?"kiss":q>6.9&&q<8.2||pay>.6?"dizzy":mood==="yikes"?"dizzy":mood);
      alien(654+duck*96-pay*220,308-sway*.65-hop+duck*150,1.61,.018+duck*.2-pay*.2,pay>.3?"kiss":duck>.4?"yikes":mood);
      if(pay>.9){burst(330,300,q-8.75,true);return}
      if(lean>.05||duck>.05||pay>.05)return;
      const y=226+sway;shock(420,y,44+hop,"#ffef00",.2,11);heart(420,y+8,1.05+hop*.03,"#ff24ac",-.12);
      star(375,y-43,11,"#ff69ee",INK,.2,4);star(461,y+43,11,"#00efff",INK,.2,4);
      return;
    }
    if(fever()&&!reduce)for(let i=0;i<9;i++){const k=(wall*.45+i/9)%1;heart(60+i*92+Math.sin(wall*2+i)*18,H+30-k*(H+70),.7+(i%3)*.25,["#ff2ca7","#00efff","#b7ff00"][i%3],Math.sin(wall*3+i)*.3)}
    // Over Pipi's shoulder: Popo's face is enlarged and placed near the center.
    let bx=108,by=285+sway*.55-hop*.7,ax=621,ay=267-sway*.40-hop*.5;
    let ba=-.018,aa=.015,bscale=1.94,ascale=2.04,be="normal",ae="normal",mouth="idle",away=false;const joy=t-joyAt,happy=joy>=0&&joy<.75;
    const cueAge=t-lastCue.time, call=["happy","odeko","charge"].includes(lastCue.type);
    if(call&&cueAge<.35){mouth="happy";by-=4;ba=reduce?0:-.035;bscale=1.98}
    if(lastCue.type==="chu"&&cueAge<.23)mouth="chu";
    const nori=t-lastNori;
    if(nori>=0&&nori<.2){const k=Math.sin(nori/.2*Math.PI);by-=26*k;ay-=14*k;ba-=.06*k;mouth="happy"}
    const event=lastEffect,dt=event?t-event.time:99;let hitAt=null;
    if(holding){
      // Charging: he pulls himself back like a slingshot, rattling and throwing sparks.
      const e=holding.end,k=Math.max(0,Math.min(1,(t-holding.from)/(e.time-holding.from)));
      bx-=26+64*k-(reduce?0:Math.sin(wall*70)*5*k);by+=16*k;ba-=.16*k;be=k>.6?"dizzy":"normal";ae=k>.75?"yikes":"normal";
    }else if(event&&dt>=0&&dt<.68){
      const move=reduce?(dt<.15?0.92:0):event.type==="sleep"||event.type==="crash"?Math.max(0,dt<.11?dt/.11:1-(dt-.11)/.57):Math.max(0,1-Math.pow(dt/.5,1.6));
      if(event.type==="crash"){away=true;ae="yikes";aa=reduce?0:Math.sin(dt*42)*.05*(1-dt/.68)}
      else if(event.type==="sleep"){be="dizzy";ba=.72*move;const tip=project(bx,by,bscale,ba,145,-3);bx+=(400-tip.x)*move;by+=(435-tip.y)*move}
      else{
        const spot=SPOT[event.at];
        be="kiss";mouth="chu";ae="kiss";ax+=5*move;aa=.065*move;bscale=1.94*(1+.025*move);ba=(event.at==="d"?-.2:.03)*move;
        const target=project(ax,ay,ascale,aa,spot[0],spot[1]),tip=project(bx,by,bscale,ba,147,-3);
        bx+=(target.x-tip.x)*move;by+=(target.y-tip.y)*move;hitAt=target;contact=target;
      }
    }
    // Popo goes behind Pipi in depth; the cropped shoulder is always in the foreground.
    if(happy&&!holding){   // Popo is over the moon
      const k=Math.max(0,Math.sin(Math.min(1,joy/.5)*Math.PI));ay-=reduce?0:30*k;aa+=reduce?0:Math.sin(joy*22)*.07*(1-joy/.75);ascale*=1+.05*k;ae="love";
      for(let i=0;i<10;i++){const a=i*.628+wall*1.6;heart(ax+Math.cos(a)*(235+joy*90),ay+Math.sin(a)*(190+joy*60),1.5-joy,JOY[i%5],Math.sin(a)*.3)}
    }
    alien(ax,ay,ascale,aa,ae);
    if(away){crash(event.place,dt,wall);return}
    if(hitAt&&!reduce&&dt<.24){
      g.save();g.globalAlpha=.12;
      birdRear(bx-36,by+8,bscale,ba,mouth,be);
      birdRear(bx-70,by+14,bscale,ba,mouth,be);
      g.restore();
    }
    birdRear(bx,by,bscale,ba,mouth,be);
    if(holding){
      const k=Math.max(0,Math.min(1,(t-holding.from)/(holding.end.time-holding.from)));
      for(let i=0;i<3+Math.floor(k*4);i++){const a=i*1.1+Math.floor(wall*9)*.7,x=bx+Math.cos(a)*(205+i%2*30),y=by-20+Math.sin(a)*170;
        path(p=>{p.moveTo(x-12,y-18);p.lineTo(x+9,y-18);p.lineTo(x+1,y-2);p.lineTo(x+15,y-2);p.lineTo(x-11,y+19);p.lineTo(x-3,y+4);p.lineTo(x-15,y+4);p.closePath()},i%2?"#fff":"#ffef00",INK,3)}
    }
    if(nori>=0&&nori<.3)for(let i=0;i<5;i++)star(190+i*58,110-nori*170+(i%2)*26,15-i%2*4,["#ffeb00","#fff","#00efff"][i%3],INK,nori*6+i,4);
    if(hitAt){burst(hitAt.x,hitAt.y,dt+.05,true);if(event.big)for(let i=0;i<8;i++){const an=i*Math.PI/4+dt;heart(hitAt.x+Math.cos(an)*(60+dt*260),hitAt.y+Math.sin(an)*(60+dt*200),1.3*(1-dt),"#ff2ca7",an)}}
    if(!hitAt){
      // Aim at whatever comes next, so the forehead can be seen coming.
      let next=null;for(const n of data.notes)if(n.status==="pending"&&n.kind!=="n"&&n.time>t-.1){next=n;break}
      const at=next&&next.kind==="d"&&next.time-t<1.4?"d":"c",p=project(ax,ay,ascale,aa,SPOT[at][0],SPOT[at][1]);
      targetMarks(p.x,p.y,ascale*(at==="d"?21:24),(lastCue.type==="chu"&&cueAge<.19)||at==="d");
      if(holding){const k=Math.min(1,(t-holding.from)/(holding.end.time-holding.from));g.save();g.lineWidth=11;g.lineCap="round";g.strokeStyle=INK;g.beginPath();g.arc(p.x,p.y,68,-Math.PI/2,Math.PI*1.5);g.stroke();g.lineWidth=7;g.strokeStyle=k>.97?"#b8ff00":"#ff2ba7";g.beginPath();g.arc(p.x,p.y,68,-Math.PI/2,-Math.PI/2+Math.PI*2*k);g.stroke();g.restore()}
    }
  }
  const markerMap=new Map(), GOAL=21, SPAN=74, AHEAD=1.7;
  const ICON={happy:["ハ","cue"],odeko:["デ","cue deco"],charge:["チ","cue"],c:["♥",""],d:["★","deco"],n:["✦","nori"],s:["♥","hold"],e:["離","hold"]};
  function meter(t){
    const keep=new Set(),x=time=>GOAL+(time-t)*SPAN/AHEAD;
    const place=(key,make)=>{keep.add(key);let el=markerMap.get(key);if(!el){el=make();$("markers").appendChild(el);markerMap.set(key,el)}return el};
    for(const c of data.cues){
      const note=c.noteId===undefined?null:data.notes[c.noteId];
      if(c.kind==="s"){
        const end=data.notes[c.noteId+1];
        if(end.status==="pending"&&c.time<t+AHEAD&&end.time>t-.1){
          const bar=place("bar"+c.noteId,()=>{const el=document.createElement("span");el.className="hold-bar";return el});
          const a=Math.max(note.status==="pending"?0:GOAL,x(c.time));bar.style.left=a+"%";bar.style.width=Math.max(0,Math.min(100,x(end.time))-a)+"%";
        }
      }
      if(c.time<t-.32)continue;
      if(c.time>t+AHEAD)break;
      if(note&&note.status!=="pending")continue;
      const [text,cls]=ICON[note?note.kind:c.type];
      const el=place(c.type+(c.noteId??"")+":"+c.time,()=>{const m=document.createElement("span");m.className="marker "+cls;m.textContent=text;return m});
      el.style.left=x(c.time)+"%";
    }
    for(const [k,el] of markerMap){if(!keep.has(k)){el.remove();markerMap.delete(k)}}
  }
  const CALL={happy:["ハッピー！","happy",.43],odeko:["おでこ！","deco",.43],charge:["チャージ！","happy",.4],hai:["ハイ！","happy",.16],hold:["ビヨヨヨ…","chu",.3],chu:["チュッ！","chu",.27]};
  function frame(){
    requestAnimationFrame(frame);   // first, so one drawing error can never stop the game
    const t=position();
    if(state==="running"){
      let stage=0;
      for(let i=1;i<data.stages.length;i++)if(t>=data.stages[i].start)stage=i;
      if(stage!==activeLevel)updateStage(stage);
      guard(t);expire(t-calib);scheduler();if(data.practice)autoplay(t);
      // Cues use the same audio clock as the voice, the moving markers and the input judgment.
      let latest=null;
      for(const c of data.cues){if(c.time>t)break;latest=c}
      if(latest&&latest!==lastCue)lastCue=latest;
      const cueAge=t-lastCue.time,callout=$("callout"),st=data.stages[activeLevel],say=CALL[lastCue.type];
      if(holding){callout.textContent="ビヨヨヨ…";callout.className="callout chu"}
      else if(say&&cueAge<say[2]){callout.textContent=say[0];callout.className="callout "+say[1]}
      else{callout.textContent=t<data.introEnd?"準備…":t<st.play?(data.practice?(st.demo?"おてほん！":"きみの番！"):"STAGE "+(activeLevel+1)+"！"):t>data.outro+.35&&!data.practice?"おしまい":"♡ … ♡";callout.className="callout idle"}
      $("guide").hidden=!st.guide||!(data.practice||t<st.play);
      const count=$("countdown");
      let beat=-1;for(let i=0;i<4;i++)if(t>=data.count[i])beat=i;
      if(t<data.introEnd&&beat>=0){count.hidden=false;count.textContent=["3","2","1","GO!"][beat]}else count.hidden=true;
      if(partyAt!==null&&t>=partyAt){partyAt=null;celebrate(t)}
      const b=$("bubble"),on=bubble&&t>=bubble.at&&t<bubble.at+bubble.len;
      if(on&&b.hidden){b.innerHTML=bubble.html;b.className="bubble "+bubble.cls}
      b.hidden=!on;
      meter(t);
      if(t>=data.duration)finish();
    }
    const frozen=state==="running"&&t<stopUntil;
    paint(frozen?lastEffect&&lastEffect.time>=stopUntil-.001?lastEffect.time:stopUntil-stopLen:t,frozen?stopWall:performance.now()/1000);
    if(state==="running"&&t>=punchAt&&t-punchAt<.24)punch(t-punchAt);
    paintParty();
  }
  updateStats();updateStage(0);selectSong("happy");requestAnimationFrame(frame);
})();
