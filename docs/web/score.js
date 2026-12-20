// MusicGenia. Síntesis instrumental en memoria, mono a 24 kHz. Acentos en segundos.
(() => {
  'use strict';
  const R=24000, sine=new Float32Array(65536), step=65536/R;
  for(let i=0;i<65536;i++) sine[i]=Math.sin(i*Math.PI/32768);
  const sin=p=>sine[p&65535], hz=n=>440*2**((n-69)/12);
  const track={
    // Tempo, tónicas, progresión, voz principal, llamadas y respuestas.
    car:[120,[33,35,38,40],[0,5,2,6],'glass',[
      [0,7,.7,.75,9,.33,1.5,11,.85,2.75,8,.35,3.25,9,.45],
      [0,7,1.15,1.5,6,.45,2.25,4,.48,3,7,.6]]],
    travel:[96,[36,38,39,41],[0,4,5,3],'wood',[
      [0,4,.48,.75,5,.3,1,7,.68,2,9,.46,2.75,8,.22,3,7,.63],
      [.5,4,.37,1,8,.95,2.5,7,.3,3,5,.31,3.5,4,.36]]],
    sport:[144,[34,36,38,40],[0,6,5,6],'horn',[
      [0,7,.43,.75,7,.24,1.5,9,.37,2,4,.28,2.75,6,.26,3,7,.36],
      [0,11,.8,1.5,9,.43,2.5,7,.25,3.25,6,.46]]],
    radio:[120,[36,38,40,41],[0,5,3,4],'keys',[
      [.25,4,.38,.75,7,.3,1.5,8,.33,1.875,9,.64,3,7,.44,3.75,5,.22],
      [0,4,.55,1,2,.25,1.5,4,.3,2.25,5,.36,3,7,.59]]],
    trailer:[80,[33,36,38,40],[0,5,3,6],'bow',[
      [0,7,1.22,1.5,8,.36,2,9,1.7],[0,4,.82,1,7,1.7,3,6,.69]]]
  };
  window.webScore=function(style,duration,energy,seed,variation=0,shots=[]) {
    if(!Object.hasOwn(track,style)) style='car';
    const n=Math.round(Number(duration)*R);
    if(!Number.isSafeInteger(n)||n<0) throw RangeError('Duración no válida');
    const mix=new Float32Array(n);
    if(n<3) return mix;
    const air=new Float32Array(n), lead=new Float32Array(n), cache=new Map();
    const e=Number.isFinite(+energy)?Math.max(0,Math.min(1,+energy)):.7, v=variation&3;
    let s=(Number(seed)|0)^0xa09d51a3;
    function rand(){
      s=(s+0x6d2b79f5)|0;
      let a=Math.imul(s^(s>>>15),1|s);
      a^=a+Math.imul(a^(a>>>7),61|a);
      return ((a^(a>>>14))>>>0)/4294967296;
    }
    const noise=()=>2*rand()-1;
    const [tempo,roots,progress,voice,phrases]=track[style];
    const car=style==='car', travel=style==='travel', radio=style==='radio';
    const sport=style==='sport', epic=style==='trailer';
    const key=roots[Math.floor(4*rand())], high=key<=35?24:12;
    const scale=travel||radio?[0,2,4,5,7,9,11]:[0,2,3,5,7,8,10];
    const pitch=d=>key+12*Math.floor(d/7)+scale[(d+70)%7];
    const turn=(Math.floor(3*rand())-1)*2;
    const count=duration*tempo/60,bars=Math.max(0,Math.floor((count-1.6)/4));
    const end=bars*4, tail=Math.max(2,Math.min(4,Math.round(count-end))), beat=n/(end+tail);
    function add(buf,a,b,g){
      const start=Math.round(b*beat), len=Math.min(n-start,a.length);
      for(let j=Math.max(0,-start);j<len;j++) buf[start+j]+=a[j]*g;
    }
    function sound(kind,note,width){
      const id=kind+'_'+note+'_'+width;
      if(cache.has(id)) return cache.get(id);
      const gate=width*beat;
      const [rise,release,decay]={
        sub:[.004,.045,.15],bow:[.175,.55,.09],horn:[.023,.134,.69],
        glass:[.003,.53,1.9],nylon:[.002,.22,3.15],wood:[.001,.33,3.65],
        keys:[.004,.32,2.3],pluck:[.001,.15,5.25]
      }[kind];
      const len=Math.max(2,Math.round(gate+R*release)),a=new Float32Array(len);
      const inc=hz(note)*step,atk=1/Math.max(1,Math.min(gate*.35,rise*R));
      const sustain=Math.exp(-decay/R),fade=sustain*Math.exp(-6/(R*release));
      const dim=Math.exp(-12/R),pick=Math.exp(-80/R);
      let p=0, gain=1,f=1,r=1;
      for(let i=0;i<len;i++,p+=inc){
        let x;
        switch(kind){
          case 'sub':
            x=sin(p+f*3300*sin(p))+.31*sin(2*p)+.14*sin(3*p)+.08*f*sin(5*p);
            x=x/(.88+.34*Math.abs(x));break;
          case 'bow': {
            const q=p+1400*sin(i*1.98)+550*sin(i*13.47);
            x=.48*sin(q)+.3*sin(q*1.004+8000)+.29*sin(q*.996-3500)+.24*sin(q*2.004)
              +.16*sin(q*2.993)+.105*sin(q*4.01)+.071*sin(q*5.995)+.044*sin(q*8.01);
            break;
          }
          case 'horn':
            x=sin(p)+.53*sin(2.003*p)+.27*sin(3*p)+.2*sin(4.01*p)+.1*sin(6.008*p);
            x=x/(.71+.45*Math.abs(x));break;
          case 'nylon':
            x=.65*sin(p)+.41*sin(2.0002*p)+.21*sin(3.001*p)+.09*sin(4.002*p)
              +f*(.16*sin(5.004*p)+.12*sin(7.009*p)+.18*r*noise());break;
          case 'wood':
            x=.82*sin(p+5900*f*sin(3.98*p))+.34*f*sin(4.012*p)+.14*f*f*sin(8.41*p);break;
          case 'keys':
            x=.76*sin(p+13400*f*sin(1.002*p))+.21*sin(2.004*p)+.092*f*sin(6.94*p);break;
          case 'glass':
            x=.75*sin(p+12000*f*sin(2.011*p))+.22*sin(2.001*p)+.17*sin(3.013*p)
              +.11*f*sin(5.01*p)+.07*f*sin(7.97*p);break;
          default:
            x=.83*sin(p)+f*(.44*sin(2*p)+.21*sin(3*p)+.15*sin(4.01*p)+.12*sin(5*p));
        }
        a[i]=x*gain*Math.min(1,i*atk,(len-i)/90);
        gain*=i<gate?sustain:fade; f*=dim; r*=pick;
      }
      cache.set(id,a); return a;
    }
    const play=(name,note,at,width,level,bus=air)=>add(bus,sound(name,note,width),at,level);
    // Percusión por membranas, ruido filtrado y parciales metálicos.
    function kit(name,sec,decay,base=0){
      const a=new Float32Array(Math.round(sec*R)),fall=Math.exp(-decay/R);
      const sweep=Math.exp(-65/R);
      let gain=1,env=1,p=0,low=0,prev=0;
      for(let j=0;j<a.length;j++){
        const w=noise(); low+=.35*(w-low); const hp=w-prev; prev=w;
        p+=step*(base+(name==='kick'?125:51)*env);
        let x;
        if(name==='kick') x=sin(p)+.27*env*sin(p*2)+.32*hp*env*env*env;
        else if(name==='tom') x=sin(p)+.52*sin(1.494*p)+.23*sin(2.331*p)+.6*low*env;
        else if(name==='snare') x=.53*sin(p)+.23*sin(1.7*p)+.48*hp+.72*low;
        else if(name==='rim') x=sin(p)+.58*sin(p*2.18)+.21*hp;
        else x=.58*hp+.13*sin(11841*j)+.12*sin(15305*j)+.08*sin(19804*j);
        a[j]=x*gain*Math.min(1,j/(name==='wash'?230:14),(a.length-j)/80);
        gain*=fall; env*=sweep;
      }
      return a;
    }
    const kick=kit('kick',.49,travel||radio?14:11,hz(key));
    const snare=kit('snare',.37,19,sport?165:travel?234:188);
    const rim=kit('rim',.159,69,830), hat=kit('hat',.145,48), open=kit('open',.42,14);
    const tom=kit('tom',epic?1.32:.56,epic?4.7:10,epic?58:86);
    const wash=kit('wash',1.55,3.6), rise=wash.slice().reverse();
    const perc=(a,b,g)=>add(mix,a,b,g);
    function pad(d,b,final=false){
      const notes=[d,d+2,d+4,d+(d===0?8:7)].map(x=>{
        let p=pitch(x);while(p<49)p+=12;while(p>65)p-=12;return p;
      }).sort((a,b)=>a-b);
      if(notes[1]-notes[0]<2) {notes[1]+=12;notes.sort((a,b)=>a-b);}
      notes.forEach((p,k)=>play('bow',p,b+.011*k,final?tail*.56:3.88,
        final?.097:epic?.085:radio?.041:.067));
      return notes;
    }
    function strum(type,ch,b,width,vol) {
      ch.forEach((p,j)=>play(type,p,b+j*(travel?.019:.009),width,vol*(.89+.19*rand())));
    }
    for(let i=0;i<bars;i++){
      const b=4*i,last=i===bars-1,odd=i%2,rest=i%8===4&&!last;
      const d=last&&i?(travel||radio?4:6):progress[i%4];
      const low=pitch(d)>44?pitch(d)-12:pitch(d),ch=pad(d,b);
      const g=(.64+.4*e)*(rest?.72:i===0?.88:1);
      if(i%4===0)perc(wash,b,.137*g);
      if(i&&i%4===0)perc(rise,b-rise.length/beat,.108);
      const kicks=rest?[0]:epic?[0,2.75]:travel?[0,1.5,odd?2.5:2]:radio?[0,1,2,3]:
        sport?[0,.75,1.5,2.5,3.25]:odd?[0,1.5,2,3.5]:[0,.75,2,2.75];
      for(const q of kicks)perc(kick,b+q,(q?.56:.69)*g);
      if(!rest){
        for(const q of sport||epic?[2]:[1,3]){
          perc(snare,b+q,(sport?.55:travel?.23:.38)*g);
          perc(snare,b+q+.026,.152*g);
          if(travel||radio)perc(rim,b+q,.148*g);
        }
        if(epic)for(const q of [0,1.5,2.75,3.5])perc(tom,b+q,(q?.32:.54)*g);
        else for(let j=0;j<8;j++){
          if(j%2||e>.32)perc(j===5&&odd?open:hat,b+.5*j+.005*rand(),g*(j%2?.185:.111));
          if((travel||radio||sport)&&e>.29)perc(hat,b+.5*j+.252,g*(.06+.05*rand()));
        }
        if(travel)for(const q of [.75,2.75,3.5])perc(rim,b+q,.109*g);
        if(sport&&odd)for(const q of [1.25,1.375,3.625,3.75,3.875])perc(hat,b+q,.134*g);
      }
      const line=rest||epic?[0,0,2.8]:travel?[0,0,1.23,1.5,7,.38,2,0,.62,2.75,12,.43,3.5,7,.29]:
        radio?[0,0,.46,.75,12,.16,1,7,.18,1.5,0,.39,2,0,.24,2.5,7,.21,2.875,12,.25,3.5,7,.3]:
        [0,0,.64,.75,12,.34,1.5,0,.39,2,0,.61,2.75,12,.32,3.5,7,.31];
      for(let j=0;j<line.length;j+=3){
        const [q,h,w]=line.slice(j,j+3);
        play('sub',low+h,b+q,w,(h?.207:.26)*g,mix);
        if(!travel&&!epic)play('pluck',low+h+12,b+q,w,.085*g);
      }
      if(rest)strum('glass',ch,b,1.75,.081);
      else if(travel||radio){
        for(const q of travel?[0,.97,1.5,2.5,3.25,3.52]:[0,.5,1.25,1.75,2.5,3.5])
          strum(travel?'nylon':'keys',ch,b+q,travel?.51:.32,(travel?.139:.11)*g);
        for(let j=0;j<4;j++)play('nylon',ch[(j+1)%4]+12,b+j+.5,.28,.105*g);
      }else if(sport){
        for(const q of [0,.75,1.5,2.75,3.25])strum('horn',ch.slice(0,3),b+q,.32,.115*g);
      }else{
        const arp=odd?[3,1,2,0,1,3,2,1]:[0,2,1,3,2,0,3,1];
        for(let j=0;j<8;j++){
          play('pluck',ch[arp[j]]+(car?12:0),b+j*.5,.34,.126*g);
          if(epic)play('bow',low+(j%2?19:12),b+j*.5,.32,.133*g);
        }
        if(car)strum('keys',ch,b,1.27,.09);
        if(epic)perc(rise,b+4-rise.length/beat,.088*g);
      }
      const phrase=phrases[odd];
      if(i%4!==3||last)for(let j=0;j<phrase.length;j+=3){
        const q=phrase[j],w=phrase[j+2];
        if(last&&q>=2.68||rest&&j%2)continue;
        let deg=phrase[j+1]+(j===6?turn:0);
        if(w>.47&&ch.some(p=>[1,11].includes((pitch(deg)-p+120)%12))){
          deg=[deg,deg-1,deg+1,deg-2,deg+2].find(x=>[0,2,4].includes((x-d+14)%7))??deg;
        }
        const p=pitch(deg)+high, vol=(sport||epic?.171:radio?.2:.248)*(.91+.14*rand());
        play(voice,p,b+q,w,vol,lead);
        play(epic||radio?'glass':'pluck',p+12,b+q+.014,w*.86,vol*.43,lead);
        if(travel||epic)play(travel?'nylon':'glass',p,b+q,w,vol*.45,lead);
      }
    }
    if(bars){
      const answer=[[-.75,4,-.39,6],[-1,9,-.63,8,-.27,6],[-.62,4],[-1,4,-.75,6,-.5,8,-.25,9]][v];
      for(let j=0;j<answer.length;j+=2)play(voice,pitch(answer[j+1])+high,end+answer[j],.23,.177,lead);
      perc(rise,end-rise.length/beat,v===2?.055:.115);
      if(v!==2)for(let j=0;j<(v===3?6:2);j++)perc(tom,end-.36-j*.25,.27-j*.024);
    }
    const sign=key+high+12, final=pad(0,end,true);
    perc(kick,end,v===2?.39:.67);perc(wash,end,.184);
    play('sub',key,end,tail*.62,.226,mix);
    play(voice,sign,end,tail*.58,.225,lead);
    play('glass',sign+12,end,tail*.47,.112,lead);
    strum(travel||radio?'nylon':'keys',final,end,tail*.55,.124);
    if(v===1)for(let j=1;j<=2;j++)play('glass',sign+(j===1?7:12),end+tail*.175*j,tail*.29,.158,lead);
    if(v===2)strum('nylon',final,end+tail*.18,tail*.38,.116);
    if(v===3){perc(tom,end,.42);play('horn',sign-12,end,tail*.51,.147,lead);}
    for(const cue of shots||[]){
      const sec=Number(typeof cue==='object'?cue?.time??cue?.start??cue?.at:cue);
      if(!(sec>=0&&sec<duration))continue;
      const b=sec*R/beat;
      perc(tom,b,.35);perc(wash,b,.088);play('glass',sign,b,.29,.15,lead);
    }
    // Eco de corchea con puntillo, difusión por tres líneas de retardo
    // amortiguadas y filtro subsónico. El último acorde cae dentro de la toma.
    const delay=Math.max(1,Math.round(.75*beat)),tailLen=Math.max(2,Math.min(.47*R,n*.15));
    const ir=new Float32Array(1793), verb=epic?.41:.275;
    let x1=0,x2=0,x3=0,dc=0,sq=0;
    for(let i=0;i<n;i++){
      const l=lead[i]+(i>=delay?lead[i-delay]*.211:0)+(i>=2*delay?lead[i-2*delay]*.083:0);
      const dry=air[i]+l;
      x1+=.65*(ir[i%431]-x1);
      x2+=.58*(ir[431+i%607]-x2);
      x3+=.57*(ir[1038+i%755]-x3);
      ir[i%431]=dry*.46+x2*.72;
      ir[431+i%607]=dry*.44-x3*.69;
      ir[1038+i%755]=dry*.41+x1*.73;
      const x=dry+mix[i]+verb*(x1+x2+x3);
      dc+=.005*(x-dc);
      const sample=(x-dc)*Math.min(1,i/41,(n-1-i)/tailLen);
      mix[i]=sample;sq+=sample*sample;
    }
    const gain=.125/Math.sqrt(Math.max(1e-12,sq/n));
    for(let i=0;i<n;i++){
      const x=mix[i]*gain, a=Math.abs(x);
      mix[i]=a<.61?x:Math.sign(x)*(.89-.0784/(a-.33));
    }
    return mix;
  };
})();
