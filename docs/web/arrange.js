// Director de clips. El análisis se expresa en tiempo del montaje y la
// secuencia resultante en tiempo del fragmento. Cada decisión usa fotogramas.
(() => {
  'use strict';
  const FPS=25,HOP=48000/FPS,cache=new WeakMap();
  const bound=(x,a,b)=>Math.max(a,Math.min(b,x));
  const unit=x=>bound(x,0,1);
  const finite=(x,fallback)=>Number.isFinite(x)?x:fallback;
  const frame=t=>Math.round(t*FPS);
  const duration=v=>Math.max(0,finite(v.state?.duration,finite(v.duration,v.stems?.[0]?.[0]?.length/48000||0)));

  // La semilla cambia el fraseo, no las posiciones de los ataques detectados.
  function variation(seed,index){
    let x=Math.imul(seed+1,0x9e3779b1)^Math.imul(index+1,0x85ebca6b);
    x=Math.imul(x^(x>>>16),0x7feb352d);
    x=Math.imul(x^(x>>>15),0x846ca68b);
    return ((x^(x>>>16))>>>0)/2147483648-1
  }

  function analysis(version){
    const state=version.state||{},pads=state.padHits,words=state.caption?.subtitles?.items;
    const previous=cache.get(version);
    if(previous&&previous.stems===version.stems&&previous.words===words&&previous.pads===pads)return previous;
    const length=duration(version),n=Math.ceil(length*FPS);
    const locked=new Uint8Array(n+1),voice=new Uint8Array(n+1);
    const pad=new Float32Array(n+1);
    const channels=version.stems?.[1];
    if(channels?.[0]?.length){
      const [left,right=left]=channels,energy=new Float32Array(n);
      let peak=0;
      for(let j=0;j<n;j++){
        let value=0;
        const stop=Math.min((j+1)*HOP,left.length,right.length);
        for(let i=j*HOP;i<stop;i+=4)value+=left[i]*left[i]+right[i]*right[i];
        peak=Math.max(peak,energy[j]=Math.sqrt(value/(HOP/2)))
      }
      const floor=Math.max(.0015,Math.min(.016,.11*peak));
      for(let j=0;j<n;j++)if(energy[j]>floor)voice[j]=1;
      // No confundir un hueco de una o dos sílabas con una pausa de locución.
      for(let j=1;j<n;j++){
        if((voice[j-1]||voice[j-2])&&(voice[j]||voice[j+1]))locked[j]=1
      }
    }
    for(const cue of words||[]){
      if(!Number.isFinite(cue.start)||!Number.isFinite(cue.end)||cue.end<=cue.start)continue;
      locked.fill(1,bound(Math.floor(cue.start*FPS)+1,0,n),bound(Math.ceil(cue.end*FPS),0,n))
    }
    for(const h of pads||[]){
      const i=frame(h.time);
      if(!Number.isFinite(i)||i<0||i>n)continue;
      if(h.kind==='pause')locked.fill(2,i,Math.min(n,i+12));
      else if(h.kind==='end'){pad[i]=1;locked.fill(2,i+1)}
      else if(h.kind==='hit'||h.kind==='rise')pad[i]=1
    }
    const meta={length,locked,voice,pad,stems:version.stems,pads,words,
      read:window.Highlights.envelope(version)};
    cache.set(version,meta);
    return meta
  }

  function grid(version,meta){
    if(meta.beats)return meta.beats;
    const track=meta.stems?.[0],state=version.state||{};
    const found=track&&typeof StudioWeb!=='undefined'&&StudioWeb.pulse?StudioWeb.pulse(track):null;
    let times=found?.beats||[];
    if(!times.length&&state.tempo>=60&&state.tempo<=180){
      times=[];
      for(let t=(state.offsetFrames||0)/FPS;t<meta.length;t+=60/state.tempo)times.push(t)
    }
    return meta.beats=times
  }

  // El ataque se mide en la mezcla que se oye. La fuerza de graves y agudos
  // distingue un golpe de bajo de la aparición de un sonido sostenido.
  function feature(meta,t){
    const i=frame(t),x=meta.read(t),prev=meta.read(Math.max(0,t-.12));
    const bass=unit(x.bass-prev.bass),rise=unit(x.level-prev.level);
    const arrival=unit(x.high-prev.high);
    const strength=unit(Math.max(x.hit,.65*rise+.28*bass+.16*arrival,meta.pad[i]||0));
    const voiceEdge=!!(meta.voice[i-1]&&!meta.voice[i]&&!meta.locked[i]);
    return {strength,bass,level:x.level,hit:x.hit,rise,arrival,voiceEdge,
      locked:meta.locked[i]||0,manual:!!meta.pad[i],beat:0,shot:false}
  }

  function markers(version,meta,start,n){
    const list=Array.from({length:n},(_,i)=>feature(meta,start+i/FPS));
    for(const t of version.shots||[]){
      const i=frame(t-start);
      if(Number.isFinite(t)&&i>=0&&i<n)list[i].shot=true
    }
    const pulses=grid(version,meta),bar=[0,0,0,0],beats=[];
    for(let k=0;k<pulses.length;k++){
      const at=frame(pulses[k]-start);
      if(at<0||at>=n)continue;
      let i=at;
      for(let j=Math.max(0,at-1);j<=Math.min(at+1,n-1);j++){
        if(list[j].strength>list[i].strength+.10)i=j
      }
      bar[k%4]+=list[i].strength+.25*list[i].bass;
      beats.push({i,phase:k%4})
    }
    const max=Math.max(...bar),first=bar[0]>=.9*max?0:bar.indexOf(max);
    for(const beat of beats){
      const x=list[beat.i];
      if(x.strength>.08||x.level>.045)x.beat=beat.phase===first?1:.52
    }
    const quiet=list.map(x=>x.level<.022&&x.strength<.12);
    let rest=0;
    for(let i=0;i<n;i++){
      const x=list[i];
      x.rest=quiet[i];
      x.returning=x.strength>.3&&rest>=12;
      rest=quiet[i]?rest+1:0;
      const attack=Math.max(0,x.strength-.34*(list[i-1]?.strength||0));
      x.weight=unit(.53*attack+.12*x.bass+.035*x.arrival+.17*x.beat+.24*x.shot+
        .18*x.voiceEdge+.13*x.returning+.20*x.manual)
    }
    return list
  }

  function describe(x,i,count){
    if(!i)return x.strength>.5?'Entrada con golpe':'Apertura';
    if(i===count-1)return x.strength>.6?'Golpe de cierre':x.shot?'Plano final':'Cierre';
    if(x.manual)return 'Acento del montaje';
    if(x.returning)return 'Regresa el sonido';
    if(x.voiceEdge)return 'Pausa de voz';
    if(x.shot)return x.strength>.45?'Corte con golpe':'Cambio de plano';
    if(x.beat===1&&x.strength>.34)return 'Inicio de compás';
    if(x.bass>.32&&x.strength>.45)return 'Golpe de bajo';
    if(x.hit>.48)return 'Acento musical';
    if(x.rise>.32)return 'Subida de energía';
    if(x.beat)return 'Pulso musical';
    return 'Transición'
  }

  // Duraciones deseadas: entrada legible, un tramo central con más movimiento
  // y algo de aire al final. Las variantes alternan planos largos y cortos.
  function phrasing(n,count,seed){
    const spans=[];
    for(let k=0;k<count;k++){
      const first=k===0,last=k===count-1;
      const base=first?1.08:last?1.19:1.04-.30*k/count;
      const swing=seed?1+.24*((k+seed)%2?1:-1)+.19*variation(seed,k):1;
      spans.push(base*swing)
    }
    const total=spans.reduce((a,b)=>a+b,0);
    return spans.map(x=>x*n/total)
  }

  // Buscar la secuencia completa por programación dinámica. Así una ráfaga de
  // golpes no consume todos los cortes ni deja un último plano de dos frames.
  function sequence(list,count,gap,seed,relax,original){
    const n=list.length,average=n/count,desired=phrasing(n,count,seed);
    const path=[],limit=Math.max(gap,Math.ceil(average*2.35));
    let last=new Float64Array(n+1).fill(-Infinity),target=0;
    last[0]=0;
    for(let k=1;k<=count;k++){
      const costs=new Float64Array(n+1).fill(-Infinity);
      const link=new Int32Array(n+1).fill(-1);
      const length=desired[k-1],final=k===count;
      target+=length;
      const earliest=final?n:k*gap,latest=n-(count-k)*gap;
      for(let i=earliest;i<=latest;i++){
        const x=list[i];
        let value=0;
        if(!final){
          if(!relax&&(x.locked||x.rest))continue;
          const jitter=seed?.16*variation(seed,Math.floor(i/5)+37*k):0;
          value=x.weight+.085*x.beat+.06*x.level+jitter-
            .26*((i-target)/average)**2-1.6*x.locked-(x.rest?.9:0);
          // Replantear uno de cada tres cortes en una variación, sin mover
          // artificialmente los ataques unos pocos milisegundos.
          if(original&&(k-1)%3===(seed-1)%Math.min(3,count-1)){
            const shift=i-frame(original[k].at);
            if(Math.abs(shift)<6)value-=1.15;
            else if(shift*(seed%2?-1:1)<0)value-=.4
          }
          if(k===count-1)value+=.12*x.strength+.08*x.manual
        }
        const from=Math.max((k-1)*gap,i-limit),to=k===1?0:i-gap;
        for(let prev=from;prev<=to;prev++){
          if(last[prev]===-Infinity)continue;
          const ratio=(i-prev-length)/average;
          const score=last[prev]+value-.77*ratio*ratio;
          if(score>costs[i]){costs[i]=score;link[i]=prev}
        }
      }
      last=costs;path.push(link)
    }
    if(last[n]===-Infinity)return null;
    const points=new Array(count);
    for(let i=n,k=count-1;k>=0;k--){
      i=path[k][i];
      const x=list[i];
      points[k]={at:i/FPS,reason:describe(x,k,count),weight:x.weight}
    }
    return points
  }

  function plan(version,{start=0,duration:seconds,pace='beat',seed=0}={}){
    const meta=analysis(version);
    start=bound(finite(start,0),0,meta.length);
    const available=meta.length-start;
    seconds=bound(finite(seconds,available),0,available);
    const n=Math.floor(seconds*FPS+1e-7);
    if(n<=0)return [];
    if(n===1)return [{at:0,reason:'Apertura',weight:0}];
    const slow=pace==='slow',fast=pace==='fast';
    const gap=Math.min(Math.floor(n/2),slow?30:fast?14:21);
    const base=seconds<=15?2+seconds/3:7+(seconds-15)/9;
    const count=bound(Math.round(base*(slow?.65:fast?1.5:1)),2,Math.min(12,Math.floor(n/gap)));
    const list=markers(version,meta,start,n);
    const variant=Math.max(0,Math.trunc(finite(seed,0)));
    // Preferir menos escenas antes de dividir una frase. Si todo el vídeo
    // es locución o silencio, mantener solo una transición visual prudente.
    for(let k=count;k>=2;k--){
      const base=sequence(list,k,gap,0,false);
      if(base)return variant?sequence(list,k,gap,variant,false,base):base
    }
    return sequence(list,2,gap,variant,true)
  }

  function nearest(version,time,lo=0,hi=duration(version)){
    const meta=analysis(version);
    const low=bound(finite(lo,0),0,meta.length),high=bound(finite(hi,meta.length),low,meta.length);
    const t=bound(finite(time,low),low,high);
    const a=Math.ceil(low*FPS-1e-7),b=Math.floor(high*FPS+1e-7);
    if(a>b)return t;
    const id=bound(frame(t),a,b);
    let best=id,score=.16;
    // El imán manual no busca fuera de los 400 ms próximos al cursor.
    for(let i=Math.max(a,id-10);i<=Math.min(b,id+10);i++){
      const x=feature(meta,i/FPS);
      if(x.locked||x.strength<.24)continue;
      const distance=Math.abs(i/FPS-t);
      if(distance>.400001)continue;
      const value=.70*x.hit+.30*x.strength+.13*x.bass+.68*x.manual-1.7*distance;
      if(value>score){best=i;score=value}
    }
    return best/FPS
  }
  window.Arrange={plan,nearest};
})();
