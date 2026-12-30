(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const {chart,practiceChart,grade,points,nearest}=window.HappyChart;
  const canvas=$("scene"), g=canvas.getContext("2d");
  const W=840,H=464, INK="#190829", BLUE="#00e6f3", YELLOW="#ffeb00", PINK="#ff2ba7";
  const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let data=chart(), mode="main", state="idle", score=0, combo=0, bestCombo=0, perfect=0, good=0, misses=0, extras=0;
  let activeLevel=0, nextAudio=0, offset=0, anchor=0, audioCtx=null, buffers={}, activeSources=new Set(), soundOn=true;
  let master=null, musicBus=null, music=null, ctxZero=null, opened=false, sukiAt=-Infinity, primary=null, secondary=null;
  let lastEffect=null, lastCue={type:"idle",time:-Infinity}, pauseReason="", high=loadHigh(), lastPress=-Infinity, startBusy=false;
  function loadHigh(){try{return Number(localStorage.getItem("happy-chu-madness-best-v1"))||0}catch{return 0}}
  function saveHigh(){if(score>high){high=score;try{localStorage.setItem("happy-chu-madness-best-v1",String(high))}catch{}}$("best").textContent=high.toLocaleString("ja-JP")}
  function clock(){return performance.now()/1000}
  function position(){return state==="running"?clock()-anchor:offset}
  function updateStats(){
    $("score").textContent=score.toLocaleString("ja-JP");
    $("combo").innerHTML=combo+"<span> HIT</span>";
    $("perfect").textContent=perfect;
    const n=perfect+good+misses;
    const total=data.notes.filter(x=>!x.demo).length;
    $("progressText").textContent=n+" / "+total;
    $("progressBar").style.width=(n/total*100)+"%";
  }
  function updateStage(index){
    activeLevel=index;
    $("levelTag").textContent="STAGE "+String(index+1).padStart(2,"0");
    $("levelName").textContent=data.stages[index].name;
    if(data.practice){$("levelTag").textContent="れんしゅう";$("guide").textContent=data.stages[index].demo?"みててね！「チュッ！」の声で押すよ":"きみの番！「チュッ！」の声と同時に押そう";return}
    $("stage").setAttribute("data-level",String(index+1));
    [...$("levels").children].forEach((el,i)=>{el.classList.toggle("active",i===index);el.classList.toggle("done",i<index);el.lastElementChild.textContent=i===index?"●":i<index?"✓":"○"});
  }
  function setMode(m){$("app").setAttribute("data-mode",m)}
  function overlay(title,text,button,small,symbol="✦",main=()=>start("main"),alt=null,altFn=null){
    primary=main;secondary=altFn;$("altBtn").hidden=!alt;if(alt)$("altBtn").textContent=alt;
    $("overlayTitle").textContent=title;$("overlayText").innerHTML=text;$("startBtn").innerHTML=button+' <span>▶</span>';
    $("overlaySmall").textContent=small;$("overlaySymbol").textContent=symbol;$("overlay").hidden=false;
  }
  // ---- Audio. Songs start with a click (see tools/render-music.py): finding it after decoding
  // cancels the MP3 encoder delay, which differs between browsers.
  const LEAD=.2, TITLE_LOOP=64*60/124, VOICE_RATE=[1,1.03,1,1.05];
  const files={};
  if(typeof fetch==="function")for(const name of ["title","game","practice"])files[name]=fetch("assets/music/"+name+".mp3?v=2").then(r=>{if(!r.ok)throw r.status;return r.arrayBuffer()}).catch(()=>null);
  const songs={};
  function loadSong(name){
    return songs[name]||(songs[name]=(async()=>{
      const bytes=await files[name];if(!bytes)return null;
      const buffer=await new Promise((ok,no)=>{const p=audioCtx.decodeAudioData(bytes,ok,no);if(p&&p.catch)p.catch(no)});
      const d=buffer.getChannelData(0),n=Math.min(d.length,Math.floor(buffer.sampleRate*.27));let peak=0,at=0;
      for(let i=0;i<n;i++)if(Math.abs(d[i])>peak){peak=Math.abs(d[i]);at=i}
      return {buffer,zero:at/buffer.sampleRate+LEAD};
    })().catch(()=>null));
  }
  async function ensureAudio(){
    if(!audioCtx){
      const AC=window.AudioContext||window.webkitAudioContext;
      if(!AC)return;
      try{audioCtx=new AC({latencyHint:"interactive"})}catch{return}
      const limiter=audioCtx.createDynamicsCompressor();limiter.threshold.value=-8;limiter.ratio.value=8;limiter.attack.value=.003;limiter.release.value=.12;
      master=audioCtx.createGain();master.gain.value=soundOn?.85:0;master.connect(limiter).connect(audioCtx.destination);
    }
    try{
      await Promise.race([audioCtx.resume(),new Promise(r=>setTimeout(r,800))]);
      if(!buffers.happy){
        const decode=async name=>{
          const s=atob(window.CUE_VOICES[name]);const a=new Uint8Array(s.length);
          for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);
          return await audioCtx.decodeAudioData(a.buffer);
        };
        const [happy,chu,suki]=await Promise.all([decode("happy"),decode("chu"),decode("suki")]);buffers={happy,chu,suki};
      }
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
    gain.gain.value=level;source.connect(gain).connect(master);source.start(when,song.zero+offset);
    music={source,gain};
  }
  async function titleMusic(delay=0){
    if(!audioCtx)return;const due=audioCtx.currentTime+delay,song=await loadSong("title");
    if(!song||state==="running"||state==="paused"||startBusy)return;
    playSong(song,Math.max(due,audioCtx.currentTime+.03),0,.42,true);
  }
  // time is on the chart; the clip starts early by its own attack time so the syllable is on the beat.
  function voice(name,when,level,rate=1){
    if(!audible()||!buffers[name])return;
    const source=audioCtx.createBufferSource(),gain=audioCtx.createGain();
    source.buffer=buffers[name];gain.gain.value=level;source.playbackRate.value=rate;source.connect(gain).connect(master);
    activeSources.add(source);source.onended=()=>{activeSources.delete(source);try{source.disconnect();gain.disconnect()}catch{}};
    source.start(Math.max(audioCtx.currentTime,when-(name==="suki"?.07:window.VOICE_LEAD[name])/rate));
  }
  function playCue(cue){
    if(ctxZero!==null)voice(cue.type,ctxZero+cue.time,1,data.practice?1:VOICE_RATE[cue.level]);
  }
  // Short non-musical game feedback effects, kept quiet so the cue voice remains clear.
  function fx(type){
    if(!audible())return;
    const t=audioCtx.currentTime, osc=audioCtx.createOscillator(), gain=audioCtx.createGain();
    osc.type=type==="miss"?"sawtooth":"triangle";
    osc.frequency.setValueAtTime(type==="miss"?230:590,t);
    osc.frequency.exponentialRampToValueAtTime(type==="miss"?45:type==="perfect"?1550:980,t+.11);
    gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.04,t+.012);gain.gain.exponentialRampToValueAtTime(.0001,t+.15);
    osc.connect(gain).connect(master);osc.start(t);osc.stop(t+.16);
    activeSources.add(osc);osc.onended=()=>{activeSources.delete(osc);try{osc.disconnect();gain.disconnect()}catch{}};
  }
  function stopAudio(){for(const source of activeSources){try{source.stop()}catch{}}activeSources.clear();stopMusic()}
  function setSound(on){soundOn=on;$("soundBtn").setAttribute("aria-pressed",String(on));$("soundBtn").setAttribute("aria-label",on?"音声をオフにする":"音声をオンにする");$("soundBtn").innerHTML=on?"♫ <span>ON</span>":"♪ <span>OFF</span>";if(master)master.gain.value=on?.85:0}
  function reset(){
    data=mode==="practice"?practiceChart():chart();sukiAt=-Infinity;score=combo=bestCombo=perfect=good=misses=extras=0;offset=0;nextAudio=0;
    lastEffect=null;lastCue={type:"idle",time:-Infinity};lastPress=-Infinity;
    $("judgment").className="judgment";updateStats();updateStage(0);
  }
  async function start(next=mode){
    if(startBusy)return;startBusy=true;
    const wasPaused=state==="paused";
    openSplash(false);
    await ensureAudio();
    let song=null;
    if(audible()){
      $("hitLabel").innerHTML="よみこみ中…";
      song=await Promise.race([loadSong(next==="practice"?"practice":"game"),new Promise(r=>setTimeout(()=>r(null),8000))]);
    }
    stopAudio();
    if(!wasPaused){mode=next;state="starting";reset()}
    nextAudio=data.cues.findIndex(c=>c.time>=offset-.001);
    if(nextAudio===-1)nextAudio=data.cues.length;
    if(audible()){
      // Everything on screen follows the moment the sound is actually heard.
      const when=audioCtx.currentTime+.08;ctxZero=when-offset;
      if(song)playSong(song,when,offset,.36);
      anchor=clock()+.08+latency()-offset;
    }else{ctxZero=null;anchor=clock()-offset}
    state="running";setMode(data.practice?"practice":"play");if(window.innerWidth<=650)window.scrollTo(0,0);$("guide").hidden=!data.practice;
    $("overlay").hidden=true;$("pauseBtn").disabled=false;$("hitBtn").disabled=false;$("hitBtn").classList.remove("ready");$("hitLabel").innerHTML="チュッ！<small>タップ / SPACE</small>";
    $("hitBtn").focus({preventScroll:true});startBusy=false;
  }
  function toTitle(){
    stopAudio();mode="main";state="idle";reset();setMode("idle");
    $("overlay").hidden=true;$("guide").hidden=true;$("countdown").hidden=true;$("suki").hidden=true;$("pauseBtn").disabled=true;
    $("callout").textContent="ハッピー…？";$("callout").className="callout idle";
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
    offset=position();state="paused";stopAudio();pauseReason=reason;
    $("countdown").hidden=true;$("pauseBtn").disabled=true;$("hitBtn").disabled=true;
    overlay("一時停止",reason||"ゆっくりひと休み。","再開する","続きから遊べます","Ⅱ",()=>start(),"やめる",toTitle);
  }
  function finish(){
    if(state!=="running")return;
    offset=position();state="finished";$("guide").hidden=true;$("suki").hidden=true;titleMusic(1.7);
    $("hitBtn").disabled=true;$("pauseBtn").disabled=true;$("countdown").hidden=true;
    const success=perfect+good;
    if(data.practice){
      overlay(success>=3?"カンペキ！":"あとちょっと！","4回中 <strong>"+success+"回</strong> 成功！"+(success>=3?"":"<br>「チュッ！」と同時に押すのがコツ"),"本番スタート","",success>=3?"♥":"✦",()=>start("main"),"もう一度れんしゅう",()=>start("practice"));
      return;
    }
    saveHigh();const accuracy=Math.round(100*success/data.notes.length);
    const rank=accuracy>=95&&extras<=2?"S":accuracy>=80?"A":accuracy>=60?"B":"C";
    overlay("ランク "+rank+"！",'<strong style="font-size:1.35em">SCORE '+score.toLocaleString("ja-JP")+'</strong><br>成功 '+success+' / '+data.notes.length+'　・　最大コンボ '+bestCombo+'<br>PERFECT '+perfect+'　GOOD '+good+'　MISS '+(misses+extras),'もう一度遊ぶ','ベストスコア '+high.toLocaleString("ja-JP"),rank==="S"?"♥":"✦",()=>start("main"),"タイトルへ",toTitle);
    $("live").textContent="ゲーム終了。スコア "+score+"、ランク "+rank;
  }
  function showJudgment(result, delta, p, free=false){
    const label=result==="perfect"?"狂チュッ!!":result==="good"?"GOOD!":data.practice?"おしい！":"ズコーッ！";
    const noteText=free?"空振り":delta==null?"おくれた！":Math.abs(delta)<.013?"ぴったり":delta<0?"はやい "+Math.round(-delta*1000)+"ms":"おそい "+Math.round(delta*1000)+"ms";
    const el=$("judgment");el.className="judgment "+result;el.innerHTML=label+"<small>"+(data.practice?noteText:(result==="perfect"?"PERFECT ":"")+(p>0?"+":"")+p+" ・ "+noteText)+"</small>";
    void el.offsetWidth;el.classList.add("show");$("live").textContent=data.practice?label:label+" "+(p>0?"+":"")+p+"点";
  }
  function resolve(note,result,t,delta=null){
    if(note.status!=="pending")return;
    note.status=result;
    if(result==="perfect"){perfect++;combo++}else if(result==="good"){good++;combo++}else{misses++;combo=0}
    bestCombo=Math.max(bestCombo,combo);
    const p=data.practice?0:points(result,combo);score+=p;
    // Popo is only the backing voice: now and then, and quietly.
    if(result!=="miss"&&note.suki!==null&&combo%4===0){sukiAt=note.suki;if(ctxZero!==null)voice("suki",ctxZero+note.suki,.3)}
    lastEffect={type:result,time:t,variant:delta===null?2:delta<0?0:1};
    showJudgment(result,delta,p);fx(result);updateStats();
  }
  function expire(t){
    for(const n of data.notes){
      if(n.status!=="pending"||n.demo)continue;
      if(n.time+n.window<t)resolve(n,"miss",t);
      else break;
    }
  }
  function press(ms=95){$("hitBtn").classList.add("pressed");setTimeout(()=>$("hitBtn").classList.remove("pressed"),ms)}
  // The demo round of the practice presses the button by itself.
  function autoplay(t){
    for(const n of data.notes){if(n.time>t)break;if(n.demo&&n.status==="pending"){n.status="perfect";lastEffect={type:"perfect",time:t,variant:0};press(260);
      const el=$("judgment");el.className="judgment perfect";el.innerHTML="いま！<small>チュッ！で押す</small>";void el.offsetWidth;el.classList.add("show");}}
  }
  function hit(){
    if(state!=="running")return;
    const t=position();if(t<data.introEnd-.05||t-lastPress<.065||data.stages[activeLevel].demo)return;
    lastPress=t;expire(t);
    press();
    const n=nearest(data.notes,t);
    if(n){resolve(n,grade(t-n.time,n.level),t,t-n.time)}
    else if(data.practice){showJudgment("miss",null,0,true)}
    else {extras++;combo=0;score-=35;lastEffect={type:"miss",time:t,variant:0};showJudgment("miss",null,-35,true);fx("miss");updateStats()}
  }
  $("startBtn").addEventListener("click",()=>primary?primary():start("main"));
  $("altBtn").addEventListener("click",()=>{if(secondary)return secondary()});
  $("practiceBtn").addEventListener("click",()=>{if(state==="idle")return start("practice")});
  $("splash").addEventListener("click",()=>openSplash());
  $("pauseBtn").addEventListener("click",()=>pause());
  $("soundBtn").addEventListener("click",async()=>{
    setSound(!soundOn);await ensureAudio();
  });
  $("hitBtn").addEventListener("pointerdown",e=>{if(e.button===0){e.preventDefault();if(state==="idle")return;hit()}});
  // Starting waits for the click: iOS does not unlock sound on pointerdown.
  $("hitBtn").addEventListener("click",e=>{if(state==="idle")return start("main");if(e.detail===0)hit()});
  window.addEventListener("keydown",e=>{
    if(e.code==="Space"||e.key===" "){
      if(state==="running"){e.preventDefault();if(!e.repeat)hit();}
      else if(e.target.tagName!=="BUTTON"&&!e.repeat){e.preventDefault();if(!opened)openSplash();else if(state==="idle")start("main");else if(primary)primary()}
    }else if(e.code==="Escape"&&state==="running"){e.preventDefault();pause()}
  });
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){pause("別の画面を開いたため、一時停止しました。");if(audioCtx)audioCtx.suspend().catch(()=>{})}
    else if(audioCtx)audioCtx.resume().catch(()=>{});
  });
  // iOS sometimes needs another tap to bring the sound back after a call or an app switch.
  document.addEventListener("click",()=>{if(audioCtx&&!document.hidden&&audioCtx.state!=="running"&&state!=="running")audioCtx.resume().catch(()=>{})});
  function scheduler(){
    if(state!=="running")return;
    const t=position();
    while(nextAudio<data.cues.length&&data.cues[nextAudio].time<t+.4){
      const c=data.cues[nextAudio++];
      if(c.time>=t-.04)playCue(c);
    }
  }
  setInterval(scheduler,24);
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
    const [bg,ray1,ray2,ground]=palettes[activeLevel];
    g.clearRect(0,0,W,H);g.fillStyle=bg;g.fillRect(0,0,W,H);
    // A deliberately off-centre comic explosion; stable colours, no rapid flashing.
    g.save();
    const centerX=(state==="running"||state==="paused")&&position()>=data.introEnd-.5?492:420,centerY=(state==="running"||state==="paused")&&position()>=data.introEnd-.5?269:220;
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12+.02,b=a+Math.PI/24;
      path(p=>{p.moveTo(centerX,centerY);p.lineTo(centerX+Math.cos(a)*1100,centerY+Math.sin(a)*1100);p.lineTo(centerX+Math.cos(b)*1100,centerY+Math.sin(b)*1100);p.closePath()},i%2?ray1:ray2,null,0);
    }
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
    for(const [x,y,rot] of [[155,167,-.18],[690,191,.5],[399,319,1.35],[91,331,.25],[785,329,.6]]){
      g.save();g.translate(x,y);g.rotate(rot);
      path(p=>{p.moveTo(-15,-20);p.lineTo(10,-20);p.lineTo(1,-2);p.lineTo(19,-2);p.lineTo(-15,21);p.lineTo(-5,4);p.lineTo(-19,4);p.closePath()},"#ffef00",INK,2.7);g.restore();
    }
    path(p=>{p.moveTo(0,372);p.quadraticCurveTo(160,330,313,360);p.quadraticCurveTo(521,392,840,351);p.lineTo(840,H);p.lineTo(0,H);p.closePath()},ground,INK,4.5);
    path(p=>{p.moveTo(0,413);p.quadraticCurveTo(255,378,407,408);p.quadraticCurveTo(672,437,840,398);p.lineTo(840,H);p.lineTo(0,H);p.closePath()},"#ff38a4",INK,4);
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
    if(emotion==="kiss"){
      path(p=>{p.moveTo(-24,4);p.quadraticCurveTo(0,15,26,1);p.quadraticCurveTo(31,40,1,40);p.quadraticCurveTo(-23,37,-24,4);p.closePath()},"#35034e",INK,3.8);
      ellipse(2,30,15,10,"#ff39ab",INK,2);
      tooth(-11,9,12,9);tooth(12,8,12,9);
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
  let lastCamera="";
  function paint(t){
    const wall=performance.now()/1000, sway=reduce?0:Math.sin(wall*3.1)*4;
    const gameplay=(state==="running"||state==="paused")&&t>=data.introEnd-.5;
    const cam=gameplay?"play":"intro";
    if(lastCamera!==cam){$("stage").setAttribute("data-camera",cam);lastCamera=cam}
    back(wall);
    if(!gameplay){
      // A face-first opening/ending shot: upper bodies are deliberately cropped.
      bird(187,309+sway,1.62,-.035,"idle","normal");
      alien(654,308-sway*.65,1.61,.018,"normal");
      const y=226+sway;shock(420,y,44,"#ffef00",.2,11);heart(420,y+8,1.05,"#ff24ac",-.12);
      star(375,y-43,11,"#ff69ee",INK,.2,4);star(461,y+43,11,"#00efff",INK,.2,4);
      return;
    }
    // Over Pipi's shoulder: Popo's cheek is enlarged and placed near the center.
    let bx=108,by=285+sway*.55,ax=621,ay=267-sway*.40;
    let ba=-.018,aa=.015,bscale=1.94,ascale=2.04,be="normal",ae="normal",mouth="idle";
    const cueAge=t-lastCue.time;
    if(lastCue.type==="happy"&&cueAge<.35){mouth="happy";by-=4;ba=reduce?0:-.035;bscale=1.98}
    if(lastCue.type==="chu"&&cueAge<.23)mouth="chu";
    const event=lastEffect,dt=event?t-event.time:99;let impact=null;
    if(event&&dt>=0&&dt<.68){
      const move=reduce?(dt<.15?0.92:0):Math.max(0,dt<.11?dt/.11:1-(dt-.11)/.57);
      const success=event.type==="perfect"||event.type==="good";
      let target;
      if(success){
        be="kiss";mouth="chu";ae="kiss";ax+=5*move;aa=.065*move;bscale=1.94*(1+.025*move);ba=.03*move;
        target=project(ax,ay,ascale,aa,-64,7);
      }else{
        be="dizzy";ae=event.variant===2?"normal":"dizzy";
        if(event.variant===0){aa=.10*move;ba=-.28*move;target=project(ax,ay,ascale,aa,-61,-61)}
        else if(event.variant===1){aa=-.08*move;ba=.32*move;target=project(ax,ay,ascale,aa,-65,45)}
        else {ba=.72*move;target={x:400,y:435}}
      }
      // Aim the side-on beak at the actual transformed cheek/head/neck location.
      const tip=project(bx,by,bscale,ba,success?147:145,-3);
      bx+=(target.x-tip.x)*move;by+=(target.y-tip.y)*move;
      impact={x:target.x,y:target.y,success};
    }
    // Popo goes behind Pipi in depth; the cropped shoulder is always in the foreground.
    alien(ax,ay,ascale,aa,ae);
    if(impact&&!reduce&&dt<.24){
      g.save();g.globalAlpha=.12;
      birdRear(bx-36,by+8,bscale,ba,mouth,be);
      birdRear(bx-70,by+14,bscale,ba,mouth,be);
      g.restore();
    }
    birdRear(bx,by,bscale,ba,mouth,be);
    if(impact&&dt>.065)burst(impact.x,impact.y,dt,impact.success);
    if(!impact){
      const cheek=project(ax,ay,ascale,aa,-64,7);
      targetMarks(cheek.x,cheek.y,ascale*24,lastCue.type==="chu"&&cueAge<.19);
    }
  }
  const markerMap=new Map();
  function meter(t){
    const keep=new Set(),lookahead=1.7,goal=21,span=74;
    for(const c of data.cues){
      if(c.time<t-.32)continue;
      if(c.time>t+lookahead)break;
      if(c.type==="chu"&&data.notes[c.noteId].status!=="pending")continue;
      const key=c.type+":"+c.time;keep.add(key);
      let el=markerMap.get(key);
      if(!el){el=document.createElement("span");el.className="marker"+(c.type==="happy"?" cue":"");el.textContent=c.type==="happy"?"ハ":"♥";$("markers").appendChild(el);markerMap.set(key,el)}
      el.style.left=(goal+(c.time-t)*span/lookahead)+"%";
    }
    for(const [k,el] of markerMap){if(!keep.has(k)){el.remove();markerMap.delete(k)}}
  }
  function frame(){
    const t=position();
    if(state==="running"){
      let stage=0;
      for(let i=1;i<data.stages.length;i++)if(t>=data.stages[i].start)stage=i;
      if(stage!==activeLevel)updateStage(stage);
      expire(t);scheduler();if(data.practice)autoplay(t);
      // Cues use the same audio clock as the voice, the moving markers and the input judgment.
      let latest=null;
      for(const c of data.cues){if(c.time>t)break;latest=c}
      if(latest&&latest.time!==lastCue.time){lastCue=latest}
      const cueAge=t-lastCue.time;
      const call=$("callout");
      if(cueAge<(lastCue.type==="happy"?.43:.27)){
        call.textContent=lastCue.type==="happy"?"ハッピー！":"チュッ！";
        call.className="callout "+lastCue.type;
      }else {const st=data.stages[activeLevel];call.textContent=t<data.introEnd?"準備…":t<st.play?(data.practice?"つぎは きみの番！":"STAGE "+(activeLevel+1)+"！"):"♡ … ♡";call.className="callout idle"}
      const count=$("countdown");
      let beat=-1;for(let i=0;i<4;i++)if(t>=data.count[i])beat=i;
      if(t<data.introEnd&&beat>=0){count.hidden=false;count.textContent=["3","2","1","GO!"][beat]}else count.hidden=true;
      $("suki").hidden=!(t>=sukiAt&&t<sukiAt+.5);
      meter(t);
      if(t>=data.duration)finish();
    }
    paint(t);requestAnimationFrame(frame);
  }
  $("best").textContent=high.toLocaleString("ja-JP");updateStats();updateStage(0);setMode("idle");requestAnimationFrame(frame);
})();
