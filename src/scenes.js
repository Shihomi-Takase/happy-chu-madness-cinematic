/* Little wordless cartoons between stages. Each song tells its own short story in five shots:
   opening, three interludes, and an ending that depends on how the kisses went.
   draw(id, u, s, wall): u = 0..1 through the shot, s = seconds since it began. */
window.HappyScenes=tools=>{
  "use strict";
  const {g,W,H,INK,bird,alien,ellipse,path,line,star,heart,shock,roundRect,reduce}=tools;
  const PINK="#ff2ba7",CYAN="#00e6f3",YEL="#ffeb00",LIME="#b8ff00",ORANGE="#ff8a00",SKIN="#fff9e9";
  const clamp=x=>Math.max(0,Math.min(1,x)), mix=(a,b,k)=>a+(b-a)*k;
  const seg=(u,a,b)=>clamp((u-a)/(b-a)), ease=k=>k*k*(3-2*k), out=k=>1-Math.pow(1-k,3);
  const back=k=>1+2.7*Math.pow(k-1,3)+1.7*Math.pow(k-1,2);
  const tr=(x,y,s,a,fn,flip=false)=>{g.save();g.translate(x,y);g.rotate(a);g.scale(flip?-s:s,s);fn();g.restore()};
  // Actors stand on their feet at (x, y).
  const pipi=(x,y,s,a=0,mood="normal",flip=false,mouth="idle")=>tr(x,y,s,a,()=>bird(0,-108,1,0,mouth,mood),flip);
  const popo=(x,y,s,a=0,mood="normal",flip=false)=>tr(x,y,s,a,()=>alien(0,-112,1,0,mood),flip);
  const step=(s,rate=9)=>reduce?[0,0]:[-Math.abs(Math.sin(s*rate))*16,Math.sin(s*rate)*.1];
  function sky(top,bottom){
    const f=g.createLinearGradient(0,0,0,H);f.addColorStop(0,top);f.addColorStop(1,bottom);g.fillStyle=f;g.fillRect(0,0,W,H);
  }
  function stars(wall,n=46,drift=0,dy=0){
    for(let i=0;i<n;i++){const x=((i*197.3+drift*(1+i%3*.6))%W+W)%W,y=((i*113.7+dy*(1+i%3*.5))%(H-40)+H-40)%(H-40);
      if(i%9===0)star(x,y,9+i%3*2,["#fff",YEL,CYAN][i%3],INK,.2);
      else{g.globalAlpha=.55+.45*Math.sin(wall*1.7+i*2.1);g.fillStyle="#fff";g.beginPath();g.arc(x,y,1.4+i%3*.7,0,7);g.fill();g.globalAlpha=1}}
  }
  function ground(y,color,dots,shift=0){
    ellipse(420,y+560,1050,560,color,INK,5);
    for(let i=0;i<9;i++){const x=((i*131+shift)%1000+1000)%1000-80;ellipse(x,y+34+Math.pow((x-420)/420,2)*40+(i%3)*14,20-i%3*5,6,dots,INK,2)}
  }
  function bubble(x,y,k,fn,left=false){
    if(k<=0)return;tr(x,y,back(clamp(k)),0,()=>{
      ellipse(left?-34:34,46,8,7,SKIN,INK,3);ellipse(left?-24:24,33,12,9,SKIN,INK,3);ellipse(0,0,56,36,SKIN,INK,4);fn()});
  }
  const bang=()=>{g.fillStyle=INK;roundRect(-6,-22,12,26,5,PINK,INK,3);ellipse(0,14,7,7,PINK,INK,3)};
  const dots=wall=>()=>{for(let i=0;i<3;i++)ellipse(-20+i*20,Math.sin(wall*4+i)*3,6,6,INK,null)};
  function rising(x,y,s,n=6,spread=70,size=.8){
    for(let i=0;i<n;i++){const k=((s*.42+i/n)%1);g.globalAlpha=1-k;heart(x+Math.sin(i*2.4+s)*spread,y-k*190,size*(.6+k*.7),[PINK,CYAN,YEL,LIME][i%4],Math.sin(s*2+i)*.3)}g.globalAlpha=1;
  }
  function flower(x,y,s,a){tr(x,y,s,a,()=>{line(p=>{p.moveTo(0,0);p.quadraticCurveTo(8,34,0,66)},INK,10);line(p=>{p.moveTo(0,0);p.quadraticCurveTo(8,34,0,66)},LIME,5);for(let i=0;i<6;i++)ellipse(Math.cos(i*1.047)*17,Math.sin(i*1.047)*17,12,12,PINK,INK,3);ellipse(0,0,11,11,YEL,INK,3)})}
  function mug(x,y,s,wall){tr(x,y,s,0,()=>{line(p=>{p.arc(25,2,12,-1.4,1.4)},INK,9);line(p=>{p.arc(25,2,12,-1.4,1.4)},SKIN,4);roundRect(-22,-20,44,44,9,SKIN,INK,4);ellipse(0,-18,20,6,"#7a3b1d",INK,3);heart(0,8,.55,PINK);
    for(const i of [-1,1])line(p=>{for(let k=0;k<=8;k++){const yy=-32-k*6,xx=i*8+Math.sin(k*.8+wall*3+i)*5;k?p.lineTo(xx,yy):p.moveTo(xx,yy)}},"#ffffffaa",4)})}
  function ufo(x,y,s,a,wall){tr(x,y,s,a,()=>{tr(0,-36,.82,0,()=>bird(0,-10,1,0,"idle","normal"));g.save();g.globalAlpha=.25;ellipse(0,-78,112,104,CYAN,null);g.restore();line(p=>p.arc(0,-62,112,Math.PI,0),"#dffcff",6);
    ellipse(0,26,168,44,"#8f48ff",INK,6);ellipse(0,12,122,24,"#c9a6ff",INK,4);for(let i=0;i<5;i++)ellipse(-112+i*56,34,12,10,(Math.floor(wall*3)+i)%2?YEL:PINK,INK,3)})}
  function rocket(x,y,s,a,wall,mood){tr(x,y,s,a,()=>{
    const f=reduce?1:1+Math.sin(wall*40)*.12;path(p=>{p.moveTo(-34,128);p.quadraticCurveTo(-46,190*f,0,240*f);p.quadraticCurveTo(46,190*f,34,128);p.closePath()},ORANGE,INK,5);path(p=>{p.moveTo(-17,128);p.quadraticCurveTo(-20,165,0,195*f);p.quadraticCurveTo(20,165,17,128);p.closePath()},YEL,null);
    for(const d of [-1,1])path(p=>{p.moveTo(d*66,40);p.quadraticCurveTo(d*128,80,d*116,142);p.lineTo(d*54,118);p.closePath()},PINK,INK,5);
    path(p=>{p.moveTo(0,-206);p.bezierCurveTo(96,-130,92,40,58,130);p.lineTo(-58,130);p.bezierCurveTo(-92,40,-96,-130,0,-206);p.closePath()},SKIN,INK,6);
    path(p=>{p.moveTo(0,-206);p.quadraticCurveTo(52,-164,67,-112);p.quadraticCurveTo(0,-90,-67,-112);p.quadraticCurveTo(-52,-164,0,-206);p.closePath()},PINK,INK,5);
    for(const [yy,fn] of [[-52,()=>alien(0,6,.36,0,mood)],[50,()=>bird(-3,8,.36,0,"idle",mood==="love"?"kiss":"normal")]]){g.save();ellipse(0,yy,46,42,"#1d2a99",INK,6);g.beginPath();g.ellipse(0,yy,43,39,0,0,7);g.clip();g.translate(0,yy);fn();g.restore();ellipse(0,yy,46,42,null,INK,6)}})}
  function train(x,y,s,wall,riders=true){tr(x,y,s,0,()=>{
    for(let c=2;c>=0;c--){const cx=-c*232,b=reduce?0:Math.sin(wall*9+c)*3;
      if(c)line(p=>{p.moveTo(cx+98,6);p.lineTo(cx+136,6)},INK,12);
      roundRect(cx-104,-78+b,208,106,c?18:30,[PINK,"#00b9d6","#8f48ff"][c],INK,6);roundRect(cx-104,2+b,208,12,0,YEL,INK,3);
      for(let i=0;i<(c?3:2);i++){roundRect(cx-84+i*60,-58+b,46,42,10,"#fff6b8",INK,4)}
      if(c===1&&riders){g.save();g.beginPath();g.rect(cx-84,-58+b,166,42);g.clip();bird(cx-52,-16+b,.33,0,"idle","normal");alien(cx+22,-16+b,.33,0,"normal");g.restore()}
      for(const w of [-62,62]){ellipse(cx+w,36,20,20,INK,INK,3);star(cx+w,36,15,YEL,INK,reduce?0:wall*7)}}
    path(p=>{p.moveTo(66,-78);p.lineTo(66,-112);p.lineTo(94,-112);p.lineTo(90,-78);p.closePath()},INK,INK,3);ellipse(100,-26,13,13,YEL,INK,4);
    if(!reduce)for(let i=0;i<5;i++){const k=(wall*.8+i/5)%1;g.globalAlpha=1-k;heart(80-k*190,-124-k*44,.6+k,"#ffd3f0");g.globalAlpha=1}})}
  function rail(y,shift){for(const d of [0,20])line(p=>{p.moveTo(0,y+d);p.lineTo(W,y+d)},d?CYAN:"#fff",5);for(let i=0;i<16;i++){const x=((i*60-shift)%960+960)%960-60;line(p=>{p.moveTo(x,y-5);p.lineTo(x-10,y+27)},"#9db4ff",6)}}
  function moon(x,y,r,color="#fff1a8"){ellipse(x,y,r*1.5,r*1.5,"#ffffff14",null);ellipse(x,y,r,r,color,INK,5);for(const [a,b,q] of [[-.4,-.3,.2],[.35,.1,.26],[-.15,.5,.15]])ellipse(x+a*r,y+b*r,q*r,q*r*.8,"#e8c76a",INK,2.5)}
  const zzz=(x,y,s)=>{for(let i=0;i<3;i++){const k=((s*.35+i/3)%1);g.globalAlpha=1-k;tr(x+k*50+Math.sin(k*7)*9,y-k*100,.5+k*.8,.1,()=>{line(p=>{p.moveTo(-12,-12);p.lineTo(12,-12);p.lineTo(-12,12);p.lineTo(12,12)},INK,11);line(p=>{p.moveTo(-12,-12);p.lineTo(12,-12);p.lineTo(-12,12);p.lineTo(12,12)},"#fff",5)})}g.globalAlpha=1};
  function blanket(x,y,w){path(p=>{p.moveTo(x-w,y);p.quadraticCurveTo(x-w*.9,y-92,x-w*.3,y-86);p.quadraticCurveTo(x,y-66,x+w*.3,y-88);p.quadraticCurveTo(x+w*.92,y-92,x+w,y);p.quadraticCurveTo(x,y+24,x-w,y);p.closePath()},"#ff8ac8",INK,5);for(let i=0;i<5;i++)heart(x-w*.68+i*w*.34,y-28+(i%2)*13,.6,i%2?YEL:"#fff",.2)}

  const S={
    // --- ハッピー☆マッドネス: love at first sight, and everything that follows
    happy0(u,s,w){
      sky("#5b14dd","#ff5cc0");stars(w);ground(352,LIME,"#6718b9");
      const k=out(seg(u,0,.5)),x=mix(-190,240,k),y=205+Math.sin(s*3)*9;
      popo(630,392+(reduce?0:-Math.abs(Math.sin(s*5))*8),.86,Math.sin(s*2.5)*.05,u>.72?"yikes":"normal");flower(536,336,.7,-.3+Math.sin(s*2.5)*.1);
      ufo(x,y,.92,mix(.2,0,k)+Math.sin(s*2.4)*.04,w);
      bubble(x+128,78,seg(u,.52,.62),u<.76?bang:()=>heart(0,8,1.25+Math.sin(s*9)*.12));
    },
    happy1(u,s,w){
      sky("#7429ef","#ff9ed8");stars(w);ground(352,LIME,"#6718b9");
      const run=seg(u,0,.42),fall=seg(u,.42,.54),[dy,da]=step(s,13),x=mix(-90,215,run)+out(fall)*70;
      popo(655,392,.86,0,u>.8?"love":u>.44?"yikes":"normal");
      if(fall<=0)pipi(x,392+dy,.86,da+.12);else pipi(x+30,mix(392,340,fall),.86,mix(.1,1.5,out(fall)),"dizzy");
      const f=seg(u,.45,.78);if(f<=0)flower(x+92,300+dy,.95,.35+da);else flower(mix(x+92,652,f),mix(300,196,f)-Math.sin(f*Math.PI)*170,.95,f*Math.PI*2+mix(.35,.15,f));
      if(fall>0&&fall<1)shock(x+130,376,48*Math.sin(fall*Math.PI)+8,YEL,.2);
      if(u>.8)rising(655,200,s,6);
    },
    happy2(u,s,w){
      // he returns a dropped flower; she returns the favour, rather too generously
      const turn=u>.52,q=turn?seg(u,.55,1):seg(u,0,.48),dir=turn?-1:1,shift=s*300*-dir;
      sky("#d91c9b","#ffb14a");stars(w,30,shift*.2);ground(352,CYAN,"#6718b9",shift);
      const lead=turn?mix(1000,-200,q):mix(-60,1050,q),gap=turn?250:205,[a,b]=step(s,14),[c,d]=step(s+.12,14);
      if(turn){pipi(lead,392+a,.84,b-.1,"dizzy",true);popo(lead+gap,392+c,.84,d-.12);for(let i=0;i<9;i++)flower(lead+gap-96+(i%3)*30,210+c+Math.floor(i/3)*30,.95,-.5+(i%3)*.4)}
      else{popo(lead,392+a,.84,b+.1,"normal",true);pipi(lead-gap,392+c,.84,d+.14,"normal",false,"happy");flower(lead-gap+100,292+c,.95,.4+d)}
      for(let i=0;i<4;i++){const k=(s*3+i/4)%1;g.globalAlpha=1-k;ellipse(lead-dir*(gap+100+k*80),384-k*26,12+k*16,9+k*10,"#fff",INK,3);g.globalAlpha=1}
    },
    happy3(u,s,w){
      const lift=Math.pow(seg(u,.18,1),2);
      sky("#23118b",lift>.5?"#4823cf":"#ff5cc0");stars(w,54,0,lift*900);if(lift<.6)ground(352+lift*800,LIME,"#6718b9");
      const shake=reduce||u>.4?0:Math.sin(s*60)*4;
      for(let i=0;i<9;i++){const k=((s*1.4+i/9)%1);if(lift<.5)ellipse(420+(i-4)*(26+k*52),398+lift*500-k*28,24+k*34,20+k*22,i%2?"#fff":"#ffd3f0",INK,4)}
      rocket(420+shake,mix(262,150,lift)+Math.sin(s*4)*6*lift,.94,Math.sin(s*3)*.05*lift,w,u>.5?"love":"yikes");
      if(lift>.25)for(let i=0;i<7;i++){const k=(s*.7+i/7)%1;g.globalAlpha=1-k;heart(420+Math.sin(i*3+s)*70*k,360+k*170,.8+k*.5,[PINK,YEL,CYAN][i%3]);g.globalAlpha=1}
    },
    happyGood(u,s,w){
      // one small peck, one very large reaction
      sky("#1c0b5e","#7429ef");stars(w,60);ground(372,"#fff1a8","#e8c76a");
      const k=ease(seg(u,.1,.34)),hit=u>.36,fly=seg(u,.38,.78),h=Math.sin(fly*Math.PI);
      pipi(mix(210,318,k),412,.82,hit?0:.12*k,hit?(u>.8?"kiss":"normal"):"normal",false,k>.7&&u<.42?"chu":"happy");
      const x=mix(640,508,k)+fly*70,y=412-h*330;
      if(fly>0&&fly<1)for(let i=1;i<6;i++)ellipse(x,y+i*34,9,5,"#fff",INK,3);
      popo(x,y,.82*(u>.78?1+Math.sin(Math.min(1,(u-.78)*8)*Math.PI)*.06:1),fly*Math.PI*4,hit?"love":"normal");
      if(hit&&u<.46)shock(424,306,44,YEL,.2,10);
      if(u>.8){flag(700,372,s);bubble(430,110,seg(u,.8,.88),()=>{for(let i=0;i<3;i++)star(-26+i*26,0,14,YEL,INK,s*2+i,5)})}
    },
    happyBad(u,s,w){
      sky("#3213a3","#d91c9b");stars(w);ground(352,LIME,"#6718b9");
      const k=ease(seg(u,.2,.55));
      pipi(345,338,.84,-1.42,"dizzy");for(let i=0;i<4;i++)star(250+Math.cos(s*3+i*1.57)*62,276+Math.sin(s*3+i*1.57)*18,11,YEL);
      popo(mix(760,520,k)+(k<1?0:0),392+(k<1?step(s,10)[0]:0),.84,k<1?step(s,10)[1]:-.1+Math.sin(s*5)*.05);
      bubble(610,150,seg(u,.6,.72),dots(w),true);
    },
    // --- 銀河デコチュー特急: a night train to the end of the galaxy
    space0(u,s,w){
      const k=out(seg(u,.12,.7));sky("#0b0f45","#5a1ab8");stars(w,60,-s*30);rail(330,s*20);
      train(mix(1650,560,k),296,.98,w,false);roundRect(-20,372,W+40,120,0,"#2a2f7f",INK,5);for(let i=0;i<14;i++)roundRect(i*66-20,372,33,14,0,YEL,INK,3);
      const hop=u>.55?step(s,11)[0]*2:0;pipi(150,440+hop,.72,0,"normal",false,u>.55?"happy":"idle");popo(330,440+(hop?step(s+.15,11)[0]*2:0),.72,0,u>.55?"love":"normal");
    },
    space1(u,s,w){
      // inside the carriage: he goes for a kiss, she goes for the view
      sky("#2a1a6b","#12083a");g.save();for(const x of [225,615]){g.save();g.beginPath();g.roundRect(x-170,48,340,226,34);g.clip();sky("#04114a","#8a1f9c");stars(w,60,-s*420);
        const p=mix(980,-220,seg(u,.12,.95));ellipse(p,150,150,34,LIME,INK,5,-.25);ellipse(p,146,78,74,PINK,INK,6);line(q=>q.ellipse(p,150,150,34,-.25,.3,2.84),LIME,12);g.restore();line(q=>q.roundRect(x-170,48,340,226,34),INK,16);line(q=>q.roundRect(x-170,48,340,226,34),YEL,7)}g.restore();
      roundRect(-20,392,W+40,100,0,PINK,INK,6);
      const go=ease(seg(u,.35,.52))*(1-ease(seg(u,.72,.86))),b=reduce?0:Math.sin(s*12)*3;
      popo(600+go*120,452+b,1.12,go*.34,u>.3&&u<.75?"love":"normal",u>.28&&u<.8);pipi(262+go*105,452-b,1.12,go*.3,go>.3?"kiss":u>.8?"dizzy":"normal",false,go>.3?"chu":"idle");
      if(u>.3&&u<.75)bubble(700,96,seg(u,.3,.4),bang,true);if(u>.84)bubble(330,96,seg(u,.84,.92),dots(w),true);
    },
    space2(u,s,w){
      sky("#021c33","#430636");stars(w,50,s*60);
      const cx=470,cy=226;for(let i=9;i>0;i--)ellipse(cx,cy,i*42,i*24,i%2?"#7a0b55":"#1d2a99",INK,3,s*(reduce?0:.9)+i*.35);ellipse(cx,cy,46,30,"#05010f",ORANGE,6);
      const k=Math.pow(seg(u,.05,.62),1.3),a=-2.9+k*8.4,r=1-k;
      if(k<1)tr(cx+Math.cos(a)*r*430,cy+Math.sin(a)*r*220,.18+r*.62,a+1.5,()=>train(120,0,1,w));
      const pop=out(seg(u,.68,.86));if(pop>0){shock(cx,cy,170*pop,YEL,s*.5,14);pipi(mix(cx,265,pop),mix(cy,425,pop),.95*pop+.05,-pop*.25+Math.sin(s*7)*.06,"dizzy");popo(mix(cx,620,pop),mix(cy,415,pop),.95*pop+.05,pop*.25-Math.sin(s*7)*.06,"yikes")}
    },
    space3(u,s,w){
      sky("#23074f","#b81487");stars(w,60,s*14,s*-10);
      const k=ease(seg(u,.05,.6)),a=reduce?0:s*.5,r=mix(290,175,k);
      ellipse(420,232,50+u*150,50+u*150,"#ffffff22",null);ellipse(420,232,24+u*84,24+u*84,"#ffeb0044",null);
      const x=Math.cos(a)*r,y=Math.sin(a)*r*.4;
      pipi(420-x,232-y+76,.7,-.35+Math.sin(s*1.6)*.3,"normal",x<0,"happy");popo(420+x,232+y+76,.7,.35-Math.sin(s*1.4)*.3,"normal");
      if(k>.6)for(let i=0;i<9;i++)star(420+Math.cos(i*.7+s*.6)*(210+i%3*40),232+Math.sin(i*.7+s*.6)*(120+i%3*22),12,[YEL,CYAN,"#fff"][i%3],INK,s+i,4);
    },
    spaceGood(u,s,w){
      // end of the line: a victory dance on the roof
      const k=out(seg(u,0,.4));sky("#140a4d","#7a0b55");stars(w,60,-s*50);
      for(let i=0;i<50;i++){const a=i/50*Math.PI*2,q=1+.28*Math.cos(a*5+Math.PI);star(420+Math.sin(a)*250*q*k,175-Math.cos(a)*135*q*k,i%3?8:14,["#fff",YEL,PINK,CYAN][i%4],INK,s+i,4)}
      rail(438,s*260);train(650,410,1.02,w,false);
      const hop=q=>reduce?0:-Math.abs(Math.sin(s*7+q))*34,tilt=reduce?0:Math.sin(s*7)*.22;
      pipi(300,326+hop(0),.66,tilt,"normal",false,"happy");popo(545,326+hop(1.5),.66,-tilt);
      for(let i=0;i<14;i++){const q=(s*.5+i/14)%1;g.save();g.translate((i*67+40)%W,q*H);g.rotate(s*4+i);roundRect(-9,-4,18,8,2,[PINK,CYAN,YEL,LIME][i%4],INK,2);g.restore()}
    },
    spaceBad(u,s,w){
      sky("#0b0f45","#3b0f7a");stars(w,60);rail(330,0);const k=Math.pow(seg(u,0,.5),1.6);train(mix(520,1650,k),296,.98,w,false);
      roundRect(-20,372,W+40,120,0,"#2a2f7f",INK,5);for(let i=0;i<14;i++)roundRect(i*66-20,372,33,14,0,YEL,INK,3);
      const run=seg(u,.05,.42);pipi(mix(40,400,run),440+(run<1?step(s,14)[0]:0),.74,run<1?.16:0,run<1?"normal":"dizzy",false,"happy");
      const c=ease(seg(u,.55,.78));popo(mix(-90,226,c),440+(c<1&&c>0?step(s,9)[0]:0),.74);bubble(330,168,seg(u,.8,.9),()=>{tr(24,2,.14,0,()=>train(40,0,1,w,false))},true);
    },
    // --- よふかし銀河ラジオ: two people who cannot sleep
    chill0(u,s,w){
      sky("#171a4f","#4a4390");stars(w,60);moon(690,104,50);ground(372,"#8d86c9","#6a62a8");
      popo(545,410,.8,.03+Math.sin(s*1.1)*.03,u>.7?"normal":"sleepy");
      radio(660,398,.9,w);const k=ease(seg(u,.1,.85)),x=mix(120,300,k)+Math.sin(s*1.3)*16,y=mix(60,410,k),a=Math.sin(s*1.3)*.12*(1-k);
      tr(x,y,.8,a,()=>{line(p=>{p.moveTo(74,-60);p.lineTo(74,-330)},INK,9);path(p=>{p.moveTo(-60,-318);p.quadraticCurveTo(74,-450,208,-318);p.quadraticCurveTo(164,-344,119,-318);p.quadraticCurveTo(74,-344,29,-318);p.quadraticCurveTo(-16,-344,-60,-318);p.closePath()},"#ff8ac8",INK,5);bird(0,-108,1,0,"idle","normal")});
      bubble(520,150,seg(u,.72,.82),bang,true);
    },
    chill1(u,s,w){
      sky("#232363","#6a5aa8");stars(w,60);moon(650,96,44);ground(372,"#8d86c9","#6a62a8");
      const k=ease(seg(u,.35,.5))*(1-ease(seg(u,.62,.75))),sip=seg(u,.78,.88);
      pipi(285,412+Math.sin(s*2)*3,.86,.03+k*.05,sip>0?"sleepy":"normal");popo(565,412-Math.sin(s*2)*3,.86,-.03-k*.05,sip>0?"kiss":"normal");
      const low=ease(seg(u,.86,.9))*62;mug(385+k*22,322-k*22+low,.95,w);mug(465-k*22,322-k*22+low,.95,w);if(k>.85)star(425,270,24,YEL,INK,s,5);if(u>.88){moustache(372,326,.85);moustache(572,342,1.1)}
    },
    chill2(u,s,w){
      sky("#1b1550","#8a5aa8");stars(w,70);ground(372,"#9a86c9","#7462a8");
      for(const [a,b,y,z] of [[.12,.4,50,1],[.44,.66,96,.7],[.56,.86,30,.85]]){const k=seg(u,a,b);if(k>0&&k<1){const x=mix(900,-120,k),yy=y+k*190;g.save();g.globalAlpha=Math.sin(k*Math.PI);path(p=>{p.moveTo(x,yy);p.lineTo(x+260*z,yy-62*z);p.lineTo(x+6,yy-16);p.closePath()},"#fff6b8",null);star(x,yy,26*z,YEL,INK,s*3,5);g.restore()}}
      const up=-.2*ease(seg(u,.08,.25));pipi(310,412,.86,up,u>.62?"kiss":"normal",false,u<.6?"happy":"chu");popo(540,412,.86,-up,u>.62?"kiss":"normal");
      bubble(300,120,seg(u,.7,.8),()=>donut(0,0,1));bubble(560,120,seg(u,.78,.88),()=>{donut(-15,2,.8);donut(16,2,.8)},true);
    },
    chill3(u,s,w){
      // two alien caterpillars, one bubble each
      sky("#2a2163","#c9729b");stars(w,40);moon(150,mix(150,250,u),42);ground(372,"#b392c4","#8a6aa8");
      const b=reduce?0:Math.sin(s*1.9),pop=u>.84;
      pipi(255,418+b*3,.86,-.05,pop?"dizzy":"sleepy");bag(255,430,CYAN);popo(590,418-b*3,.86,.05,"sleepy");bag(590,430,YEL);
      if(!pop){ellipse(352+20+u*30,300,20+u*34+b*5,18+u*32+b*5,"#c9f6ffcc",INK,4);ellipse(362+u*34,288-u*10,6,5,"#fff",null)}
      else if(u<.93)shock(395,296,62,"#fff",.2,9);
      ellipse(566,346,9+b*3+8,8+b*3+8,"#c9f6ffcc",INK,4);zzz(690,240,s);
    },
    chillGood(u,s,w){
      // nobody slept, so: radio calisthenics, led by a very cool sun
      const k=ease(seg(u,0,.35));sky(k>.5?"#6a7fd6":"#4a4390","#ffc08a");
      g.save();g.globalAlpha=k;for(let i=0;i<14;i++){const a=i*.449+s*.05;path(p=>{p.moveTo(420,372);p.lineTo(420+Math.cos(a)*900,372+Math.sin(a)*900);p.lineTo(420+Math.cos(a+.2)*900,372+Math.sin(a+.2)*900);p.closePath()},"#ffe9a855",null)}g.restore();
      const beat=reduce?0:Math.sin(s*4.6),sy=mix(520,190,k)+beat*6;
      ellipse(420,sy,112,112,"#ffd34a",INK,5);roundRect(340,sy-32,68,38,12,INK,INK,3);roundRect(432,sy-32,68,38,12,INK,INK,3);line(p=>{p.moveTo(404,sy-24);p.lineTo(436,sy-24)},INK,8);line(p=>{p.moveTo(354,sy-22);p.lineTo(372,sy-22);p.moveTo(446,sy-22);p.lineTo(464,sy-22)},"#fff",5);line(p=>{p.moveTo(384,sy+34);p.quadraticCurveTo(422,sy+62,458,sy+26)},INK,6);
      ground(372,"#e8a4b8","#c97a9b");radio(410,400,1,w);
      const jump=u>.6?-Math.abs(beat)*46:0,lean=u>.6?0:beat*.34;
      pipi(190,418+jump,.86,lean,"normal",false,"happy");popo(640,418+jump,.86,lean,u>.6?"normal":"kiss");
    },
    chillBad(u,s,w){
      sky("#2a2163","#8a5aa8");stars(w,60);moon(680,100,46);ground(372,"#9a86c9","#7462a8");
      pipi(330,352,.86,-1.4,"sleepy");zzz(200,250,s);const k=ease(seg(u,.3,.65));tr(0,mix(-330,0,out(k)),1,0,()=>blanket(258,418,170));
      popo(560,412,.86,-.05+Math.sin(s*1.4)*.03,k>.9?"kiss":"normal");radio(715,404,.85,w);
    }
  };
  const donut=(x,y,s)=>tr(x,y,s,0,()=>{ellipse(0,0,25,23,PINK,INK,4);ellipse(0,0,8,7,SKIN,INK,3);for(let i=0;i<6;i++)ellipse(Math.cos(i*1.05)*16,Math.sin(i*1.05)*15,2.6,2.6,[YEL,CYAN,"#fff"][i%3],null)});
  const moustache=(x,y,s)=>tr(x,y,s,0,()=>path(p=>{p.moveTo(0,-4);p.quadraticCurveTo(18,-14,34,2);p.quadraticCurveTo(16,12,0,5);p.quadraticCurveTo(-16,12,-34,2);p.quadraticCurveTo(-18,-14,0,-4);p.closePath()},"#7a3b1d",INK,3));
  function flag(x,y,s){line(p=>{p.moveTo(x,y+10);p.lineTo(x,y-170)},INK,8);path(p=>{p.moveTo(x+4,y-168);p.quadraticCurveTo(x+40,y-184+Math.sin(s*5)*9,x+92,y-160);p.lineTo(x+92,y-104);p.quadraticCurveTo(x+40,y-124+Math.sin(s*5)*9,x+4,y-108);p.closePath()},LIME,INK,4);star(x+48,y-138,20,PINK,INK,.1,5)}
  // a sleeping bag zipped up to the chin
  function bag(x,y,color){path(p=>{p.moveTo(x-92,y+30);p.quadraticCurveTo(x-112,y-92,x-60,y-88);p.quadraticCurveTo(x,y-66,x+60,y-88);p.quadraticCurveTo(x+112,y-92,x+92,y+30);p.closePath()},color,INK,5);line(p=>{p.moveTo(x,y-74);p.lineTo(x,y+30)},INK,8);line(p=>{p.moveTo(x,y-70);p.lineTo(x,y+30)},"#fff",3);for(const d of [-54,54])star(x+d,y-34,15,"#fff",INK,.2,5)}
  function radio(x,y,s,w){tr(x,y,s,0,()=>{line(p=>{p.moveTo(30,-58);p.lineTo(62,-108)},INK,6);ellipse(63,-110,6,6,PINK,INK,3);roundRect(-52,-60,104,62,12,"#ff9ed8",INK,5);ellipse(-22,-29,20,20,SKIN,INK,4);ellipse(-22,-29,8+(reduce?0:Math.sin(w*6)*2),8,INK,null);roundRect(8,-46,34,12,4,YEL,INK,3);ellipse(18,-18,6,6,CYAN,INK,3);ellipse(36,-18,6,6,LIME,INK,3)});
    for(let i=0;i<3;i++){const k=(w*.3+i/3)%1;g.globalAlpha=Math.sin(k*Math.PI);tr(x+30+Math.sin(k*6+i)*24,y-80-k*130,.8,.15,()=>{ellipse(-6,10,8,6,"#fff",INK,3);line(p=>{p.moveTo(1,8);p.lineTo(1,-16);p.lineTo(12,-10)},"#fff",4)});g.globalAlpha=1}}
  function draw(id,u,s,wall){
    g.save();g.beginPath();g.rect(0,0,W,H);g.clip();S[id](clamp(u),s,wall);
    // cinema bars
    const b=26*Math.min(1,s*5);g.fillStyle="#12051f";g.fillRect(0,0,W,b);g.fillRect(0,H-b,W,b);g.restore();
  }
  return {draw,ids:Object.keys(S)};
};
