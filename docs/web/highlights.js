// Selección de fragmentos y señal para gráficos reactivos. Sin AudioContext ni red.
(() => {
  'use strict';
  const RATE=48000, FPS=25, HOP=RATE/FPS, N=4096, COUNT=36;
  const f32=n=>new Float32Array(n);
  const unit=x=>Math.max(0,Math.min(1,x));
  const cache=new WeakMap();
  const empty=Object.freeze({bass:0,level:0,high:0,hit:0,bands:Object.freeze(Array(COUNT).fill(0))});
  const silence=()=>empty;

  function reference(values){
    // Los silencios largos no deben convertir el fondo acústico en un máximo.
    const active=values.filter(x=>x>.0001).sort();
    return Math.max(.001,active[Math.floor(active.length*.93)]||0,(active.at(-1)||0)*.20)
  }
  function normalized(values,ref){
    return values.map(x=>unit(x/ref)**.72)
  }
  function transient(values){
    const out=f32(values.length/4);
    let tail=0;
    for(let i=0;i<values.length;i++){
      const attack=Math.max(0,values[i]-1.12*tail),j=i>>2;
      out[j]=Math.max(out[j],attack);
      tail+=.18*(values[i]-tail);
      if(tail<1e-12)tail=0
    }
    return out
  }
  function read(version){
    if(!version?.stems?.[0]?.[0]?.length)return null;
    const cached=cache.get(version);
    if(cached?.source===version.stems)return cached;
    const stems=version.stems,n=stems[0][0].length;
    const duration=Math.min(n/RATE,version.state?.duration||n/RATE);
    const samples=Math.min(n,Math.round(duration*RATE)),size=Math.ceil(samples/HOP);
    if(size<1||samples<1)return null;
    const missing=f32(0);
    const [ml,mr=ml]=stems[0],[vl=missing,vr=vl]=stems[1]||[],[fl=missing,fr=fl]=stems[2]||[];
    const rms=f32(size),voice=f32(size),music=f32(size),brightness=f32(size);
    const onset=f32(4*size),musicOnset=f32(4*size);
    let prevL=0,prevR=0,prevML=0,prevMR=0;
    // Cuatro bloques de 10 ms por fotograma. Sumar potencias por oído conserva
    // los golpes de los canales de polaridad opuesta y las voces descentradas.
    for(let j=0;j<size*4;j++){
      let sum=0,m=0,v=0,hi=0,mhi=0;
      const start=j*480,end=Math.min(samples,start+480);
      for(let i=start;i<end;i++){
        const a=ml[i],b=mr[i],c=vl[i]||0,d=vr[i]||0;
        const l=a+c+(fl[i]||0),r=b+d+(fr[i]||0);
        m+=a*a+b*b;v+=c*c+d*d;sum+=l*l+r*r;
        hi+=(l-prevL)**2+(r-prevR)**2;mhi+=(a-prevML)**2+(b-prevMR)**2;
        prevL=l;prevR=r;prevML=a;prevMR=b
      }
      const k=j>>2;
      rms[k]+=sum;music[k]+=m;voice[k]+=v;brightness[k]+=hi;
      onset[j]=Math.sqrt((sum+3*hi)/960);
      musicOnset[j]=Math.sqrt((m+3*mhi)/960)
    }
    for(let i=0;i<size;i++){
      const divisor=2*Math.min(HOP,samples-i*HOP);
      if(divisor<1)continue;
      brightness[i]=unit(Math.sqrt(brightness[i]/(rms[i]+1e-9)));
      rms[i]=Math.sqrt(rms[i]/divisor);
      voice[i]=Math.sqrt(voice[i]/divisor);music[i]=Math.sqrt(music[i]/divisor)
    }
    const amp=reference(rms),pulse=transient(onset),musicPulse=transient(musicOnset);
    const result={source:stems,size,samples,duration,amp,rms,voice,music,brightness,
      level:normalized(rms,amp),attacks:normalized(pulse,Math.max(amp*.42,reference(pulse))),
      musicHits:normalized(musicPulse,Math.max(reference(music)*.42,reference(musicPulse)))};
    cache.set(version,result);
    return result
  }

  // Espectro logarítmico con reparto entre centros vecinos. Una FFT compleja
  // calcula ambos canales a la vez. Los índices corresponden a 35 Hz…18 kHz.
  let fft;
  function setup(){
    const order=new Uint16Array(N),window=f32(N),cos=f32(N/2),sin=f32(N/2);
    const low=new Uint8Array(N/2),frac=f32(N/2);
    const max=Math.floor(18000*N/RATE);
    for(let k=0;k<N;k++){
      order[k]=(order[k>>1]>>1)|((k&1)*N/2);
      const angle=2*Math.PI*k/N;
      window[k]=.5-.5*Math.cos(angle);
      if(k>=N/2)continue;
      cos[k]=Math.cos(angle);sin[k]=-Math.sin(angle);
      const band=(COUNT-1)*unit(Math.log(k*RATE/N/35)/Math.log(18000/35));
      low[k]=Math.floor(band);frac[k]=band-low[k]
    }
    return {order,window,cos,sin,low,frac,max,re:f32(N),im:f32(N),power:f32(COUNT+1)}
  }

  function spectrum(info,index){
    const {order,window,cos,sin,low,frac,max,re,im,power}=fft??=setup();
    const first=index*HOP+HOP/2-N/2;
    re.fill(0);im.fill(0);power.fill(0);
    for(const pair of info.source){
      if(!pair?.[0])continue;
      const [l,r=l]=pair,stop=Math.min(N,info.samples-first,l.length-first,r.length-first);
      for(let j=Math.max(0,-first);j<stop;j++){
        const k=order[j];
        re[k]+=l[first+j]*window[j];im[k]+=r[first+j]*window[j]
      }
    }
    for(let half=1;half<N;half*=2){
      const step=N/(half*2);
      for(let base=0;base<N;base+=half*2){
        for(let i=base,k=0;i<base+half;i++,k+=step){
          const j=i+half,x=re[j]*cos[k]-im[j]*sin[k],y=re[j]*sin[k]+im[j]*cos[k];
          re[j]=re[i]-x;im[j]=im[i]-y;re[i]+=x;im[i]+=y
        }
      }
    }
    let bass=0,highs=0;
    for(let k=2;k<=max;k++){
      const energy=(re[k]**2+im[k]**2+re[N-k]**2+im[N-k]**2)/(.75*N*N);
      power[low[k]]+=energy*(1-frac[k]);power[low[k]+1]+=energy*frac[k];
      if(k*RATE/N<180)bass+=energy;
      if(k*RATE/N>=4000)highs+=energy
    }
    // Referencia única para toda la versión. Una pausa sigue siendo una pausa
    // incluso al buscar un instante en orden inverso.
    const ref=Math.max(.012,info.amp),bands=new Array(COUNT);
    for(let b=0;b<COUNT;b++)bands[b]=unit(1+10*Math.log10(power[b]/(ref*ref)+1e-12)/46);
    return {bass:unit(Math.sqrt(bass)/ref)**.68,high:unit(Math.sqrt(highs)*1.75/ref)**.68,
      bands:Object.freeze(bands)}
  }
  function envelope(version){
    const info=read(version);
    if(!info)return silence;
    if(info.sample)return info.sample;
    // Memoización por fotograma, también al saltar por el vídeo. No se guarda
    // estado de reproducción ni se calculan FFT de fragmentos sin utilizar.
    const memo=new Array(info.size);
    info.sample=time=>{
      if(!Number.isFinite(time)||time<0||time>=info.duration)return empty;
      const i=Math.min(info.size-1,Math.floor(time*FPS+1e-8));
      if(memo[i])return memo[i];
      if(info.rms[i]<1e-6)return memo[i]=empty;
      const hit=Math.max(info.attacks[i],(info.attacks[i-1]||0)*.5,(info.attacks[i-2]||0)*.21);
      return memo[i]=Object.freeze({...spectrum(info,i),level:info.level[i],hit})
    };
    return info.sample
  }

  function peaks(values){
    const out=f32(values.length);
    for(let i=0;i<values.length;i++){
      if(values[i]<.47)continue;
      let top=true;
      for(let j=Math.max(0,i-3);j<=Math.min(values.length-1,i+3);j++){
        if(values[j]>values[i]||j<i&&values[j]===values[i]){top=false;break}
      }
      if(top)out[i]=1
    }
    return out
  }
  function near(values,i,r=2){
    let max=0;
    for(let j=Math.max(0,i-r);j<=Math.min(values.length-1,i+r);j++)max=Math.max(max,values[j]);
    return max
  }
  function integral(values){
    const sums=new Float64Array(values.length+1);
    for(let i=0;i<values.length;i++)sums[i+1]=sums[i]+values[i];
    return (a,b)=>sums[b]-sums[a]
  }
  function bars(info,version){
    if(info.bars)return info.bars;
    const grid=f32(info.size),values=info.musicHits;
    let pulses=typeof StudioWeb!=='undefined'&&StudioWeb.pulse?StudioWeb.pulse(info.source[0]).beats:[];
    if(!pulses.length&&version.state?.tempo>=60&&version.state.tempo<=180){
      const step=60/version.state.tempo;
      for(let t=(version.state.offsetFrames||0)/FPS;t<info.duration;t+=step)pulses.push(t)
    }
    // Estimar el primer tiempo de un 4/4 por la fuerza de los ataques.
    // No se propone un compás a partir de una cuadrícula sin notas audibles.
    const starts=pulses.map(t=>Math.round(t*FPS)),weights=[0,0,0,0];
    starts.forEach((v,i)=>{weights[i%4]+=near(values,v,1)});
    const largest=Math.max(...weights);
    const first=weights[0]>=.90*largest?0:weights.indexOf(largest);
    starts.forEach((v,i)=>{
      if(v<0||v>=grid.length)return;
      const strength=near(values,v,1);
      if(strength<.22)return;
      for(let j=Math.max(0,v-1);j<=Math.min(grid.length-1,v+1);j++){
        grid[j]=Math.max(grid[j],(i%4===first?1:.42)*(v===j?1:.69)*strength)
      }
    });
    return info.bars=grid
  }

  const decimal=x=>x.toFixed(1).replace('.',',');
  function describe(c,used){
    const options=[];
    const add=(label,reason)=>options.push({label,reason});
    if(c.close>.38)add(c.finish?'Cierre musical':'Salida suave',c.finish?
      'Incluye la caída de nivel del final.':'La mezcla pierde intensidad antes del corte de salida.');
    if(c.sync>=2)add('Cortes a pulso',c.sync+' cambios de plano coinciden con golpes fuertes.');
    if(c.speech>.18&&!c.split)add('Con locución',
      'La pista de voz suena '+decimal(c.speech*(c.end-c.start))+' s. Los cortes respetan las pausas detectadas.');
    if(c.rise>.22)add('En ascenso','La energía aumenta entre el primer tercio y el último.');
    if(c.bar>.62)add('Entrada a compás','Arranca cerca de un primer tiempo estimado por los acentos.');
    if(c.hits>=2)add('Pulso marcado','Se distinguen '+c.hits+' ataques fuertes en la mezcla.');
    if(c.cuts>=2)add('Cambio de planos','Abarca '+c.cuts+' cambios de plano.');
    if(c.contrast>.58)add('Contraste','Alterna pasajes suaves y fuertes dentro del mismo fragmento.');
    if(c.finish)add('Final','Llega hasta el final del montaje con sonido en el último segundo.');
    if(!c.start)add('Apertura','Incluye el arranque de la mezcla.');
    if(c.speech>.05)add('Con voz','Se oye la pista de voz durante '+decimal(c.speech*(c.end-c.start))+' s.');
    if(c.hits===1)add('Acento','Destaca un ataque por encima del acompañamiento.');
    if(c.cuts===1)add('Transición','Incluye un cambio de plano.');
    add('Pasaje sostenido','Hay sonido durante '+decimal(c.coverage*(c.end-c.start))+' s del fragmento.');
    const pick=options.find(o=>!used.has(o.label))||options[0];
    used.add(pick.label);
    return {start:c.start,end:c.end,...pick,score:c.score}
  }

  function suggest(version,shots,length){
    const info=read(version);
    if(!info||!Number.isFinite(length)||length<=0)return [];
    const n=Math.floor(info.samples/HOP),width=Math.min(n,Math.max(1,Math.round(length*FPS)));
    if(!width)return [];
    const {rms,amp,level,voice,brightness,attacks}=info;
    const sound=rms.map(x=>+(x>Math.max(.00032,amp*.045)));
    const covered=integral(sound),active=covered(0,n);
    if(!active)return [];
    const voiceFloor=Math.max(.0015,reference(voice)*.11);
    const spoken=voice.map(x=>+(x>voiceFloor));
    const speech=integral(spoken),hits=peaks(attacks),beat=bars(info,version);
    const countHits=integral(hits),cuts=f32(n+1),matches=f32(n+1);
    for(const t of shots||[]){
      if(!Number.isFinite(t)||t<=0||t>=info.duration)continue;
      const i=Math.round(t*FPS);
      cuts[i]=1;matches[i]=near(hits,i)
    }
    const countCuts=integral(cuts),countSync=integral(matches);
    const power=integral(level),power2=integral(level.map(x=>x*x)),color=integral(brightness);
    const words=version.state?.caption?.subtitles?.items||[],protectedEdge=f32(n+1);
    for(const {start,end} of words){
      const b=Math.min(n,Math.ceil(end*FPS));
      for(let i=Math.max(1,Math.floor(start*FPS)+1);i<b;i++)protectedEdge[i]=1
    }
    // Evitar partir palabras, también en breves huecos entre sílabas.
    for(let i=1;i<n;i++){
      if(speech(Math.max(0,i-2),i)&&speech(i,Math.min(n,i+2)))protectedEdge[i]=1
    }
    const candidates=[],seconds=width/FPS,third=Math.max(1,Math.floor(width/3)),edge=Math.min(width,7);
    for(let a=0,b=width;b<=n;a++,b++){
      const amount=covered(a,b);
      if(amount<Math.min(.5*width,.68*active))continue;
      const coverage=amount/width,loud=power(a,b)/width,voiced=speech(a,b)/width;
      const spread=Math.sqrt(Math.max(0,power2(a,b)/width-loud*loud));
      const contrast=unit(spread/.26),rise=(power(b-third,b)-power(a,a+third))/third;
      const strong=countHits(a,b),scene=countCuts(a+1,b),sync=countSync(a+1,b);
      const density=unit(strong/(seconds*1.6)),vision=unit(scene/(seconds*.65));
      const opener=near(hits,a,1),finish=b===n&&covered(Math.max(a,b-25),b)>0;
      const tail=power(b-edge,b)/edge,prev=power(Math.max(a,b-edge*3),b-edge)/Math.min(width,edge*2);
      const close=unit((prev-tail)*1.55)*(finish?1:.73);
      const split=protectedEdge[a]+protectedEdge[b];
      const emptyEdges=2-(covered(a,a+edge)+covered(b-edge,b))/edge;
      const phrase=!split&&voiced>.18&&voiced<.95;
      const score=unit(.22*loud+.17*coverage+.11*contrast+.085*density+.055*vision+
        .045*unit(sync/2)+.10*unit(2.5*voiced)+.05*phrase+.075*beat[a]+.04*opener+
        .032*near(cuts,a,1)+.018*near(cuts,b,1)+.075*close+.035*finish+.035*unit(rise*2)-
        .30*split-.12*emptyEdges-.14*unit(4*(1-coverage)));
      candidates.push({start:a/FPS,end:b/FPS,score,bar:beat[a],hits:strong,cuts:scene,sync,contrast,
        rise,coverage,speech:voiced,split,finish,close,
        features:[loud,voiced,contrast,density,.35*vision,color(a,b)/width,close]})
    }
    // Diversidad temporal y sonora. Evitar tres variaciones del mismo tramo.
    const picked=[],used=new Set();
    while(picked.length<3){
      let best=null,quality=-Infinity;
      for(const c of candidates){
        if(picked.length&&c.score<.58*picked[0].score)continue;
        let overlap=0,diversity=1,spacing=1;
        for(const p of picked){
          spacing=Math.min(spacing,Math.abs(p.start-c.start)/(.36*info.duration));
          overlap=Math.max(overlap,1-Math.abs(p.start-c.start)/seconds);
          let diff=0;
          for(let j=0;j<p.features.length;j++)diff+=(p.features[j]-c.features[j])**2;
          diversity=Math.min(diversity,Math.sqrt(diff))
        }
        if(overlap>.43||picked.length&&diversity<.09)continue;
        const value=c.score-.29*overlap+.19*diversity+.105*spacing;
        if(value>quality){quality=value;best=c}
      }
      if(!best)break;
      picked.push(best)
    }
    return picked.sort((a,b)=>b.score-a.score).map(c=>describe(c,used))
  }
  window.Highlights={envelope,suggest};
})();
