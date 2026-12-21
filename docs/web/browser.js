/* Audio engine for the portable web edition. All user media stays in this tab. */
const StudioWeb=(()=>{
 const rate=48000, f32=n=>new Float32Array(n), pair=n=>[f32(n),f32(n)];
 const decoder=new OfflineAudioContext(2,1,rate);
 const imports=new Map(),assets=new Map();
 let catalog,marks,baseline,arrangement,mixUrl,labUrls=[];
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(+n)?+n:0));
 const smooth=x=>x*x*(3-2*x);
 const defaults={energy:65,seed:51,engine:'score',duck:11,gain:0,lift:0,alt:false,
  voiceOff:false,fxOff:false,musicOff:false,solo:'',voiceGain:0,fxGain:0,
  styleOverride:'',tempo:0,texture:'original',swing:0,fadeIn:0,fadeOut:0,
  offsetFrames:0,warmth:50,width:50};
 const json=async name=>{const r=await fetch('media/'+name);if(!r.ok)throw Error('Falta el recurso '+name);return r.json()};
 const decode=async blob=>{const b=await decoder.decodeAudioData(await blob.arrayBuffer());return [b.getChannelData(0),b.getChannelData(b.numberOfChannels-1)]};
 async function asset(name){
  if(!assets.has(name)){
   if(assets.size>=12)assets.delete(assets.keys().next().value);
   assets.set(name,fetch('media/'+name).then(async r=>{if(!r.ok)throw Error('No se pudo cargar '+name);return decode(await r.blob())}).catch(e=>{assets.delete(name);throw e}))
  }else{
   const cached=assets.get(name);assets.delete(name);assets.set(name,cached)
  }
  return assets.get(name);
 }
 function adapt(buf,seconds,source,trim=false){
  const n=Math.round(seconds*rate),end=Math.round(source*rate),cut=Math.round(seconds*.52*rate);
  let y=pair(n);
  for(let k=0;k<2;k++){
   let x=buf[k],a=y[k];
   if(source<=seconds+.001||trim)a.set(x.subarray(0,n));
   else{
    // Both sides stay aligned to the original frames outside a 40 ms overlap.
    const jump=end-n,r=Math.min(960,cut,n-cut);
    a.set(x.subarray(0,cut-r));a.set(x.subarray(jump+cut+r,end),cut+r);
    for(let i=cut-r;i<cut+r;i++){
     const w=smooth((i-cut+r)/(2*r-1));
     a[i]=(1-w)*(x[i]||0)+w*(x[i+jump]||0)
    }
   }
   const edge=Math.min(1000,n>>1);
   for(let i=0;i<edge;i++){a[i]*=i/edge;a[n-i-1]*=i/edge}
  }return y
 }
 function level(y,target=.126){
  let sum=0,mx=0;for(let x of y)for(let i=0;i<x.length;i++){sum+=x[i]**2;mx=Math.max(mx,Math.abs(x[i]))}
  let mult=Math.min(.83/Math.max(.0001,mx),target/Math.sqrt(sum/2/y[0].length+1e-10));
  for(let x of y)for(let i=0;i<x.length;i++)x[i]*=mult;return y;
 }
 async function narration(key,d,alt){
  let n=Math.round(d*rate),out=pair(n),clips=await Promise.all((d>=23?[0,1,2,3]:[0,2,3]).map(i=>asset(key+'-v'+(key==='radio'&&i===3&&alt?4:i)+'.mp3')));
  let total=()=>clips.reduce((n,x)=>n+x[0].length,0);
  while(total()>n-.3*rate&&clips.length>1)clips.shift();
  const gap=(n-total())/(clips.length+1);let cursor=Math.max(0,Math.floor(gap*.93));
  for(let v of clips){for(let k=0;k<2;k++)out[k].set(v[k].subarray(0,n-cursor),cursor);cursor+=v[0].length+Math.floor(gap)}
  return out
 }
 function time(t,d,orig){return t+(t>=d*.52?orig-d:0)}
 const db=x=>10*Math.log10(x+1e-12);
 function loudness(samples){
  const full=Math.floor(samples[0].length/4800),e=new Float64Array(full);
  for(let x of samples){
   let a=0,b=0,c=0,d=0;
   for(let j=0;j<full;j++){
    let energy=0;
    for(let i=j*4800,stop=i+4800;i<stop;i++){
     let t=x[i],h=1.53512485958697*t+a;
     a=-2.69169618940638*t+1.69065929318241*h+b;b=1.19839281085285*t-.73248077421585*h;
     let z=h+c;c=-2*h+1.99004745483398*z+d;d=h-.99007225036621*z;
     energy+=z*z
    }
    // Flush inaudible filter tails before floating point becomes subnormal.
    if(Math.abs(a)+Math.abs(b)<1e-25)a=b=0;
    if(Math.abs(c)+Math.abs(d)<1e-25)c=d=0;
    e[j]+=energy/4800
   }
  }
  let list=[];for(let i=3;i<full;i++){let p=(e[i]+e[i-1]+e[i-2]+e[i-3])/4;if(db(p)-.691>-70)list.push(p)}
  if(!list.length)return -80;let avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const gate=avg(list)*.1;return db(avg(list.filter(x=>x>=gate)))-.691
 }
 function waveform(x){
  const a=new Float32Array(700),n=x[0].length;
  for(let i=0;i<n;i++){let k=(i*700/n)|0;a[k]=Math.max(a[k],Math.abs(x[0][i]),Math.abs(x[1][i]))}
  const hi=Math.max(.025,...a);return Array.from(a,q=>Math.round(100*(q/hi)**.67))
 }
 // Estimate a steady beat from the actual stereo signal, without assuming
 // a project style, tempo or first downbeat. Time resolution is 5 ms.
 function pulse(stereo){
  const none={bpm:0,beats:[]},n=stereo?.[0]?.length;
  if(!n||stereo[1]?.length!==n||n<rate)return none;
  const hop=240,frames=Math.ceil(n/hop),bands=[f32(frames),f32(frames),f32(frames)];
  // Sum powers, not waveforms. An out-of-phase stereo transient still counts.
  for(const x of stereo){
   let a=0,b=0;
   for(let j=0;j<frames;j++){
    let bass=0,mid=0,air=0;
    for(let i=j*hop,end=Math.min(n,i+hop);i<end;i++){
     const v=x[i];a+=.0233*(v-a);b+=.258*(v-b);
     bass+=a*a;mid+=(b-a)**2;air+=(v-b)**2
    }
    // Avoid slow subnormal filter states across long rests.
    if(Math.abs(a)<1e-20)a=0;if(Math.abs(b)<1e-20)b=0;
    bands[0][j]+=bass;bands[1][j]+=mid;bands[2][j]+=air
   }
  }
  const energy=bands.map(b=>b.reduce((a,x)=>a+x,0)/frames);
  const total=energy[0]+energy[1]+energy[2];
  if(!(total>1e-8))return none;
  const flux=f32(frames);
  for(let k=0;k<3;k++){
   const band=bands[k],weight=[1.15,.88,.72][k]/Math.sqrt(energy[k]+.035*total);
   let history=0;
   for(let j=0;j<frames;j++){
    const level=Math.sqrt(band[j]);
    const attack=(level+(j?Math.sqrt(band[j-1]):0))*.5-1.18*history;
    if(attack>0)flux[j]+=attack*weight;
    history+=.135*(level-history);if(history<1e-20)history=0
   }
  }
  const peaks=[];
  let power=0;
  for(let j=0;j<frames;j++){
   if(flux[j]<.24)continue;
   let top=true;
   for(let k=Math.max(0,j-7);k<Math.min(frames,j+8);k++){
    if(flux[k]>flux[j]||k<j&&flux[k]===flux[j]){top=false;break}
   }
   if(!top)continue;
   const weight=Math.sqrt(Math.min(8,flux[j]));
   peaks.push([Math.max(0,j-1),weight]);power+=weight*weight
  }
  if(peaks.length<4)return none;
  // Sparse onset autocorrelation up to four beats. Adjacent lags allow
  // small performance variations and the odd missed beat.
  const lags=f32(810);
  for(let i=1;i<peaks.length;i++){
   for(let j=i-1;j>=0;j--){
    const dt=peaks[i][0]-peaks[j][0];
    if(dt>=lags.length)break;
    lags[dt]+=peaks[i][1]*peaks[j][1]
   }
  }
  function corr(t){
   let sum=0;
   for(let i=Math.ceil(t-6);i<=t+6;i++)sum+=lags[i]*(1-Math.abs(i-t)/6);
   return sum/power
  }
  let best=0,tempo=0;
  for(let i=600;i<=1800;i++){
   const p=120000/i;
   const score=(corr(p)+.52*corr(2*p)+.31*corr(3*p)+.21*corr(4*p))*
    (1-.15*Math.abs(Math.log2(i/1150)));
   if(score>best){best=score;tempo=i/10}
  }
  if(best<.32)return none;
  // Resolve likely half-time backbeats when there are audible subdivisions.
  // A sparse, weak double-time fit needs evidence for the slower pulse.
  const chosen=12000/tempo;
  if(tempo<78&&corr(chosen*.5)>.18*corr(chosen))tempo*=2;
  else if(tempo>152&&best<.64&&corr(chosen*2)>.8*corr(chosen))tempo/=2;
  // Refine period and phase together. Folding nearby tempos over the whole
  // clip prevents accumulating a frame of error on each successive beat.
  let fit=0,period=0,phase=0;
  const bins=f32(202);
  for(let i=Math.max(1200,Math.round(20*tempo)-25);i<=Math.min(3600,Math.round(20*tempo)+25);i++){
   const p=240000/i,len=Math.round(p);
   bins.fill(0);
   for(const [t,w] of peaks){
    const b=Math.round((t%p)*len/p)%len;
    bins[b]+=w
   }
   for(let b=0;b<len;b++){
    let sum=0;
    for(let j=-5;j<=5;j++)sum+=bins[(b+j+len)%len]*(6-Math.abs(j));
    if(sum>fit){fit=sum;period=p;phase=b*p/len}
   }
  }
  let count=0,time=0;
  for(const [t] of peaks){
   const error=t-phase-Math.round((t-phase)/period)*period;
   if(Math.abs(error)<6){count++;time+=error}
  }
  if(count<4||count<.36*(peaks.at(-1)[0]-peaks[0][0])/period)return none;
  phase+=time/count;
  const beats=[],first=peaks[0][0]-6,last=Math.min(frames,peaks.at(-1)[0]+6);
  for(let t=phase+Math.ceil((first-phase)/period)*period;t<last;t+=period){
   beats.push(Math.max(0,Math.round(5*t)/1000))
  }
  return {bpm:Math.round(120000/period)/10,beats}
 }
 function wav([l,r]){
  const n=l.length,b=new ArrayBuffer(44+n*4),d=new DataView(b),a=new Int16Array(b,44);
  function put(i,s){for(let j=0;j<s.length;j++)d.setUint8(i+j,s.charCodeAt(j))}
  put(0,'RIFF');d.setUint32(4,36+n*4,true);put(8,'WAVEfmt ');d.setUint32(16,16,true);
  d.setUint16(20,1,true);d.setUint16(22,2,true);d.setUint32(24,rate,true);d.setUint32(28,rate*4,true);
  d.setUint16(32,4,true);d.setUint16(34,16,true);put(36,'data');d.setUint32(40,n*4,true);
  for(let i=0;i<n;i++){a[i*2]=Math.round(32767*Math.max(-1,Math.min(1,l[i])));a[2*i+1]=Math.round(32767*Math.max(-1,Math.min(1,r[i])))}
  return new Blob([b],{type:'audio/wav'})
 }
 function detector(x){
  const n=x[0].length,blocks=Math.ceil(n/480),env=f32(blocks),out=f32(n);
  for(let j=0;j<blocks;j++){
   let sum=0;for(let i=j*480;i<Math.min(n,j*480+480);i++)sum+=x[0][i]**2+x[1][i]**2;
   let value=Math.max(0,Math.min(1,(db(sum/960)+48)/22));
   for(let i=Math.max(0,j-12);i<Math.min(blocks,j+13);i++)env[i]=Math.max(env[i],value)
  }
  let current=0;for(let i=0;i<n;i++){let y=env[(i/480)|0];current+=(y-current)*(current<y?.00082:.00021);if(current<1e-20)current=0;out[i]=current}return out
 }
 function audible(s,track){return s.solo?s.solo===track:!s[track+'Off']}
 function scaledTrack(buf,dbGain){
  if(!dbGain)return buf;
  const y=pair(buf[0].length),g=10**(dbGain/20);
  for(let k=0;k<2;k++)for(let i=0;i<buf[k].length;i++)y[k][i]=buf[k][i]*g;
  return y
 }
 function automation(s,n){
  if(!s.automation.length)return null;
  const values=f32(n);
  for(const [start,end,change] of s.automation){
   const a=Math.round(clamp(start*rate,0,n)),b=Math.round(clamp(end*rate,0,n));
   const edge=Math.max(1,Math.min(10560,(b-a)>>2)),target=clamp(change,-60,24);
   // Newer regions replace the earlier local level; they never add hidden dB.
   for(let i=a;i<b;i++){
    const w=smooth(Math.min(1,(i-a)/edge,(b-1-i)/edge));
    values[i]+=w*(target-values[i])
   }
  }
  return values
 }
 function mix(ctx,song,tag){
  const {s,voice,fx,duck,shots,video}=ctx;
  const n=voice[0].length,m=pair(n),x=pair(n),music=audible(s,'music');
  const u=music?automation(s,n):null,fadeIn=Math.round(s.fadeIn*rate),fadeOut=Math.round(s.fadeOut*rate);
  const base=10**(s.gain/20),factor=Math.LN10/20;
  let vx=0,mx=0,peak=0;
  for(let i=0;i<n;i++){
   let g=music?base:0;
   if(music&&(u||duck[i]))g*=Math.exp(((u?u[i]:0)-duck[i]*s.duck)*factor);
   if(i<fadeIn)g*=smooth(i/fadeIn);
   if(i>=n-fadeOut)g*=smooth((n-1-i)/fadeOut);
   for(let k=0;k<2;k++){
    let v=voice[k][i],z=m[k][i]=song[k][i]*g;
    if(duck[i]>.4){vx+=v*v;mx+=z*z}
    let y=v+z+fx[k][i],a=Math.abs(y);if(a>.89)y=Math.sign(y)*(.89+.1*Math.tanh((a-.89)*10));
    x[k][i]=y;peak=Math.max(peak,Math.abs(y))
   }
  }
  const result={video,state:structuredClone(s),tag,shots,stats:{gap:vx&&mx?+(db(vx/mx)).toFixed(1):null,lufs:+loudness(x).toFixed(2),peak:+db(peak*peak).toFixed(1)},peaks:[waveform(m),ctx.voicePeaks,ctx.fxPeaks],stems:[m,voice,fx]};
  // RMS of the final stereo mix, at ~23 readings/s for a 30 s take.
  result.vu=x.map(samples=>Float32Array.from({length:700},(_,k)=>{
   let start=Math.floor(k*samples.length/700),end=Math.floor((k+1)*samples.length/700),sum=0;
   for(let j=start;j<end;j+=6)sum+=samples[j]*samples[j];
   return Math.sqrt(sum/Math.ceil((end-start)/6))
  }));
  result.url=URL.createObjectURL(wav(x));
  return result
 }
 function synth(s,shots,v=0){
  const x=webScore(s.styleOverride||s.style,s.duration,s.energy/100,s.seed,v,shots,
   {tempo:s.tempo,texture:s.texture,swing:s.swing}),n=Math.round(s.duration*rate),m=pair(n);
  for(let i=0;i<n;i++){
   let j=i>>1,t=i%2?((x[j]||0)+(x[j+1]||0))*.5:(x[j]||0);
   let w=(x[j-213]||0)*.05;m[0][i]=t+w;m[1][i]=t-w
  }
  return m
 }
 function customScore(s){
  return !!(s.styleOverride||s.tempo||s.swing||(s.texture&&s.texture!=='original'))
 }
 function processed(s){
  return !!(s.offsetFrames||s.padHits?.length||(s.warmth??50)!==50||(s.width??50)!==50)
 }
 // Find a local bass note for the resolving chime. An unpitched bed is safer
 // than a guessed chord if the 180 ms neighbourhood has no coherent bass.
 function bassNote([l,r],at){
  const count=1440,begin=Math.max(0,Math.min(l.length-count*6,at-6000)),samples=f32(count);
  let power=0;
  for(let i=0;i<count;i++){
   let v=0;
   for(let j=begin+6*i;j<begin+6*i+6;j++)v+=l[j]+r[j];
   samples[i]=v/12*(.5-.5*Math.cos(i*2*Math.PI/count));power+=samples[i]**2
  }
  let best=power*count*.035+1e-8,note=0;
  for(let key=33;key<=57;key++){
   const hz=440*2**((key-69)/12),c=2*Math.cos(2*Math.PI*hz/8000);
   let a=0,b=0;
   for(let i=0;i<count;i++){const next=samples[i]+c*a-b;b=a;a=next}
   const strength=a*a+b*b-c*a*b;
   if(strength>best){best=strength;note=hz}
  }
  return note
 }
 const softClip=x=>Math.abs(x)<.87?x:Math.sign(x)*(.87+.115*Math.tanh((Math.abs(x)-.87)/.115));
 // The marker is the landing time, including for a reverse swell. All layers
 // are synthesised into the music bus before automation and speech ducking.
 function accent(song,{kind,time}){
  const [l,r]=song,n=l.length,end=kind==='end',rise=kind==='rise';
  let at=Math.round(time*rate);
  if(kind==='pause'||end){
   // A marker on the out point still needs room for its audible release.
   at=Math.min(at,n-Math.round(rate*(end?.32:.12)));
   const down=Math.round(rate*(end?.12:.035)),hold=Math.round(rate*.29),up=Math.round(rate*.18);
   const stop=end?n:Math.min(n,at+hold+up);
   const note=end?bassNote(song,at):0;
   for(let i=Math.max(0,at-down);i<stop;i++){
    const g=i<at?smooth((at-i)/down):end||i<at+hold?0:smooth((i-at-hold)/up);
    l[i]*=g;r[i]*=g
   }
   if(!end)return;
   if(note){
    const freq=note<85?note*4:note<170?note*2:note;
    const tail=Math.min(n-at,Math.round(1.7*rate));
    for(let i=0;i<tail;i++){
     const t=i/rate,p=2*Math.PI*freq*t;
     const env=.123*Math.exp(-2.8*t)*Math.min(1,i/360)*Math.min(1,(tail-1-i)/2600);
     const body=Math.sin(p)+.42*Math.sin(p*2)+.18*Math.sin(p*3);
     l[at+i]+=env*(body+.27*Math.sin(p*2.995));r[at+i]+=env*(body+.27*Math.sin(p*3.005))
    }
   }
  }else at=Math.min(at,n-3840);
  const start=rise?Math.max(0,at-Math.round(1.18*rate)):at;
  const stop=Math.min(n,at+Math.round(rate*(rise?.24:end?1.32:.58)));
  let state=(at^0x6a09e667)|0,lp=0,body=0,wide=0;
  const noise=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state/2147483648};
  for(let i=start;i<stop;i++){
   const t=(i-at)/rate,x=noise();
   const ramp=rise&&t<0?(i-start)/(at-start):1;
   lp+=(.038+.67*ramp*ramp)*(x-lp);body+=.037*(lp-body);
   wide+=.38*(noise()-wide);
   const edge=Math.min(1,(i-start)/42,(stop-1-i)/960);
   let mono,side;
   if(rise){
    const g=edge*ramp*ramp*(t>0?Math.exp(-21*t):1);
    mono=g*(.235*(lp-body)+.045*Math.sin(2*Math.PI*(420*t+135*t*t)));
    side=g*.117*wide
   }else{
    // Pitch drops quickly through the transient, then settles into the sub.
    const pitch=(end?48:62)*t+3.45*(1-Math.exp(-65*t));
    const skin=Math.sin(2*Math.PI*pitch)+.24*Math.sin(4*Math.PI*pitch);
    mono=edge*(.43*skin*Math.exp((end?-5.7:-11)*t)+.24*lp*Math.exp(-85*t)+.095*(lp-body)*Math.exp(-10*t));
    side=edge*wide*(end?.14:.09)*Math.exp((end?-5:-10)*t)
   }
   l[i]=softClip(l[i]+mono+side);r[i]=softClip(r[i]+mono-side)
  }
 }
 function sequence(dry,s){
  if(!processed(s))return dry;
  const n=dry[0].length,shift=(s.offsetFrames||0)*(rate/25);
  const song=pair(n),from=Math.max(0,-shift),to=Math.max(0,shift),size=n-Math.abs(shift);
  for(let ch=0;ch<2;ch++){
   const y=song[ch];
   y.set(dry[ch].subarray(from,from+size),to);
   if(shift)for(let i=0;i<576;i++){
    const g=smooth(i/576);
    y[to+i]*=g;y[to+size-1-i]*=g
   }
  }
  // The anchors stay on the picture when the backing track moves.
  const hits=(s.padHits||[]).slice().sort((a,b)=>a.time-b.time);
  for(const hit of hits)accent(song,hit);
  const tilt=((s.warmth??50)-50)/50,width=(s.width??50)/50;
  if(!tilt&&width===1)return song;
  const [l,r]=song,low=10**(.18*tilt)-1,high=10**(-.18*tilt)-1;
  const spread=Math.max(0,width-1)*.14;
  let la=0,ra=0,lb=0,rb=0;
  // Opposing shelves and mid/side width. Added ambience is antisymmetric:
  // a mono fold-down cancels it, also for a mono source widened past 50.
  for(let i=0;i<n;i++){
   let a=l[i],b=r[i];
   if(tilt){
    if((i&511)===0){
     if(Math.abs(la)+Math.abs(ra)<1e-25)la=ra=0;
     if(Math.abs(lb)+Math.abs(rb)<1e-25)lb=rb=0
    }
    la+=.034*(a-la);ra+=.034*(b-ra);lb+=.339*(a-lb);rb+=.339*(b-rb);
    a+=low*la+high*(a-lb);b+=low*ra+high*(b-rb)
   }
   const mid=.5*(a+b);
   let side=.5*(a-b)*width;
   if(spread&&i>=451)side+=spread*(l[i-451]+r[i-451]-l[i-337]-r[i-337])*.5;
   const edge=Math.min(1,i/48,(n-1-i)/384);
   l[i]=softClip(mid+side)*edge;r[i]=softClip(mid-side)*edge
  }
  return song
 }
 function settings(opt,p){
  const s={...defaults,edits:[],automation:[],padHits:[],duration:p.duration,...opt,style:p.style};
  s.start??=+(s.duration*.7).toFixed(2);s.end??=s.duration;
  s.voiceGain=clamp(s.voiceGain,-80,24);s.fxGain=clamp(s.fxGain,-80,24);
  if(!['music','voice','fx'].includes(s.solo))s.solo='';
  s.fadeIn=clamp(s.fadeIn,0,s.duration);s.fadeOut=clamp(s.fadeOut,0,s.duration);
  s.swing=clamp(s.swing,0,60);s.tempo=clamp(s.tempo,0,400);
  s.offsetFrames=Math.round(clamp(s.offsetFrames,-50,50));
  s.warmth=clamp(s.warmth??50,0,100);s.width=clamp(s.width??50,0,100);
  s.padHits=(Array.isArray(s.padHits)?s.padHits:[]).filter(h=>
   ['hit','rise','pause','end'].includes(h?.kind)&&Number.isFinite(h.time)&&h.time>=0&&h.time<=s.duration
  ).map(({kind,time})=>({kind,time}));
  if(!Object.hasOwn(titles,s.styleOverride))s.styleOverride='';
  if(!['pulse','ambient','acoustic','minimal'].includes(s.texture))s.texture='original';
  if(customScore(s))s.engine='score';
  return s
 }
 function splice(song,arr,from,to,maxEdge=14500){
  const n=song[0].length,a=Math.round(clamp(from*rate,0,n)),b=Math.round(clamp(to*rate,0,n));
  const edge=Math.max(1,Math.min(maxEdge,(b-a)>>2));
  for(let i=a;i<b;i++){
   const w=smooth(Math.min(1,a===0?1:(i-a)/edge,b===n?1:(b-1-i)/edge));
   for(let k=0;k<2;k++)song[k][i]+=w*(arr[k][i]-song[k][i])
  }
 }
 // Select a continuous musical excerpt. If the recording is shorter, prefer
 // complete 4/4 bars and find the quietest discontinuity within that period.
 function musicalExcerpt(buf,seconds,start=0){
  const n=Math.round(seconds*rate),available=buf[0].length;
  const offset=Math.min(Math.max(0,available-12000),Math.round(Math.max(0,start)*rate));
  const src=buf.map(x=>x.subarray(offset)),total=available-offset;
  if(total>=n||total<2400)return adapt(src,seconds,seconds,true);
  let length=total;
  while(length>4800&&Math.abs(src[0][length-1])+Math.abs(src[1][length-1])<.0001)length--;
  const {bpm}=pulse(src),beat=bpm?Math.round(rate*60/bpm):0;
  const blend=Math.min(Math.round(rate*.076),Math.floor(length*.14));
  // Leave search space before and after the repeating section. Keep the
  // attack of the recording, even when the chosen return point is later.
  let period=0;
  if(beat)for(const beats of [4,2,1]){
   const block=beat*beats;
   period=Math.floor((length-blend)/block)*block;
   if(period>=length*.48)break
  }
  if(!(period>blend))period=Math.floor(length*.8);
  let best=Infinity,at=0;
  const gap=length-blend-period,step=Math.max(48,Math.floor(gap/220));
  for(let off=0;off<=gap;off+=step){
   let d=0,a=0,b=0;
   for(const x of src)for(let k=off;k<off+blend;k+=10){
    const l=x[k],r=x[k+period];d+=(l-r)**2;a+=l*l;b+=r*r
   }
   const loss=(d+.2*Math.abs(a-b))/(a+b+1e-8)+(a+b<1e-6?2:0)+.07*(1-off/(gap+1));
   if(loss<best){best=loss;at=off}
  }
  const out=pair(n);
  for(let ch=0;ch<2;ch++){
   const x=src[ch],y=out[ch];
   y.set(x.subarray(0,at+period));
   for(let j=at+period;j<n;j+=period){
    const count=Math.min(period,n-j);
    for(let i=0;i<Math.min(blend,count);i++){
     const w=smooth(i/(blend-1));
     y[j+i]=x[at+period+i]*(1-w)+x[at+i]*w
    }
    if(count>blend)y.set(x.subarray(at+blend,at+count),j+blend)
   }
   for(let j=0;j<960;j++){y[j]*=j/960;y[n-1-j]*=j/960}
  }
  return out
 }
 function songSlice(s,p){
  const src=p.files[s.trackKey||'track']||p.files.track;
  return level(s.fitMusic?musicalExcerpt(src,s.duration,s.songStart||0):adapt(src,s.duration,p.duration))
 }
 async function instrument(s,p,shots,raw){
  const {key,duration:d}=s,demo=p.mode==='demo',orig=p.duration;
  let song;
  if(s.engine==='ace')song=level(adapt(await asset('ace.mp3'),d,30));
  else if(s.engine==='track'&&p.files?.track)song=songSlice(s,p);
  else if(demo&&s.seed===51&&s.energy===65&&s.engine==='score'&&!customScore(s))song=adapt(raw,d,orig);
  else song=synth(s,shots);
  // Keep the entire edit history. Materialize each distinct source at most once.
  const variations=new Map();
  for(let [from,to,variant] of s.edits){
   if(variant>10){
    if(!demo||![11,12].includes(variant))continue;
    // The catalog contains alternate endings only. Keep the existing intro.
    const offset=30-d;
    if(offset>0&&from>=21){from-=offset;to-=offset}
    from=Math.max(from,d*.52,21-offset);to=Math.min(to,d);
    if(from>=to)continue;
    if(!variations.has(variant))variations.set(variant,adapt(await asset(key+(variant-10)+'.mp3'),d,30));
    splice(song,variations.get(variant),from,to,1440)
   }else if(from<to&&to>0&&from<d){
    if(!variations.has(variant))variations.set(variant,synth(s,shots,variant));
    splice(song,variations.get(variant),from,to)
   }
  }
  return song
 }
 async function reference(p,d,shots,video){
  if(baseline?.p===p&&baseline.d===d)return baseline;
  const demo=p.mode==='demo',n=Math.round(d*rate),key=p.key;
  const s=settings({key,duration:d,duck:4,engine:!demo&&p.files.track?'track':'score'},p);
  const [raw,v,f]=demo?await Promise.all([asset(key+'0.mp3'),narration(key,d,false),asset(key+'-fx.mp3')]):[p.files.track||null,p.files.voice,p.files.fx];
  const voice=!v?pair(n):demo?v:adapt(v,d,p.duration),fx=!f?pair(n):adapt(f,d,p.duration);
  const ctx={s,p,shots,voice,fx,video,duck:v?detector(voice):voice[0],voicePeaks:waveform(voice),fxPeaks:waveform(fx)};
  const original=raw?adapt(raw,d,p.duration,true):synth(s,[],0);
  if(!demo&&raw)level(original);
  return {p,d,raw,ctx,a:mix(ctx,original,'A')}
 }
 async function channels(ref,s){
  const ctx={...ref.ctx,s};
  let silent;
  const silence=()=>silent??=pair(Math.round(s.duration*rate));
  if(!audible(s,'voice')){
   ctx.voice=silence();ctx.duck=ctx.voice[0]
  }else if((s.alt&&s.key==='radio')||s.voiceGain){
   const v=s.alt&&s.key==='radio'?await narration(s.key,s.duration,true):ctx.voice;
   ctx.voice=scaledTrack(v,s.voiceGain);ctx.duck=detector(ctx.voice)
  }
  ctx.fx=audible(s,'fx')?scaledTrack(ctx.fx,s.fxGain):silence();
  if(ctx.voice!==ref.ctx.voice)ctx.voicePeaks=waveform(ctx.voice);
  if(ctx.fx!==ref.ctx.fx)ctx.fxPeaks=waveform(ctx.fx);
  return ctx
 }
 function clearLab(){
  for(const u of labUrls)URL.revokeObjectURL(u);
  labUrls=[]
 }
 // Keep the four small demo clips seekable even on hosts without HTTP ranges.
 const clips=new Map();
 async function demoClip(key){
  if(!clips.has(key)){
   const response=await fetch('media/'+key+'.mp4');
   if(!response.ok)throw Error('No se pudo cargar el vídeo de muestra.');
   clips.set(key,URL.createObjectURL(await response.blob()))
  }
  return clips.get(key)
 }
 // Local scene cuts. Sample the decoded video in a separate, muted element
 // so analysis never moves the playhead or takes ownership of the blob URL.
 async function detectCuts(blobUrl,duration,signal){
  signal?.throwIfAborted();
  const url=new URL(blobUrl,document.baseURI);
  if(url.protocol!=='blob:'&&(!/^https?:$/.test(url.protocol)||url.origin!==location.origin))
   throw Error('Se necesita un vídeo local o del propio estudio.');
  if(!(duration>0)||!Number.isFinite(duration))throw Error('Duración de vídeo no válida.');
  const video=document.createElement('video'),canvas=document.createElement('canvas');
  video.muted=video.defaultMuted=video.playsInline=true;
  video.preload='auto';video.disableRemotePlayback=true;
  const w=48,h=27,pixels=w*h;
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  if(!ctx)throw Error('El navegador no permite analizar los fotogramas.');
  function wait(event,start){
   signal?.throwIfAborted();
   return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>done(Error('El vídeo tardó demasiado en responder.')),10000);
    const ready=()=>done(),failed=()=>done(Error('No se pudo leer el vídeo para buscar cortes.'));
    const abort=()=>done(signal.reason||new DOMException('Cancelado','AbortError'));
    function done(error){
     clearTimeout(timer);
     video.removeEventListener(event,ready);video.removeEventListener('error',failed);
     signal?.removeEventListener('abort',abort);
     if(error)reject(error);else resolve()
    }
    video.addEventListener(event,ready);video.addEventListener('error',failed);
    signal?.addEventListener('abort',abort,{once:true});
    try{start()}catch(e){done(e)}
   })
  }
  async function frame(t){
   signal?.throwIfAborted();
   if(t>0)await wait('seeked',()=>{video.currentTime=t});
   ctx.drawImage(video,0,0,w,h);
   const rgba=ctx.getImageData(0,0,w,h).data,hist=f32(68);
   for(let i=0;i<rgba.length;i+=4){
    // Reuse alpha for luma. Split neighbouring histogram bins linearly to
    // prevent an exposure shift of one level from looking like a hard cut.
    rgba[i+3]=(54*rgba[i]+183*rgba[i+1]+19*rgba[i+2]+128)>>8;
    for(let c=0;c<4;c++){
     const value=rgba[i+c],bin=c*17+(value>>4),frac=(value&15)/16;
     hist[bin]+=1-frac;hist[bin+1]+=frac
    }
   }
   return {t,rgba,hist}
  }
  function distance(a,b){
   let color=0,luma=0,hist=0;
   for(let i=0;i<a.rgba.length;i+=4){
    for(let c=0;c<3;c++)color+=Math.abs(a.rgba[i+c]-b.rgba[i+c]);
    luma+=Math.abs(a.rgba[i+3]-b.rgba[i+3])
   }
   for(let i=0;i<a.hist.length;i++)hist+=Math.abs(a.hist[i]-b.hist[i]);
   return ((.4*luma+.1*color)/255+.3*hist/8)/pixels
  }
  try{
   await wait('loadeddata',()=>{video.src=url.href});
   const limit=Math.min(duration,video.duration||duration,60);
   const frames=[],delta=[0],skip=new Set();
   for(let i=0;i/5<limit-.01;i++){
    frames.push(await frame(i/5));
    if(i)delta.push(distance(frames[i-1],frames[i]));
    if(i>1&&Math.min(delta[i],delta[i-1])>.09&&
       distance(frames[i-2],frames[i])<.33*Math.max(delta[i],delta[i-1])){
     skip.add(i-1);skip.add(i) // one bright flash followed by a return
    }
   }
   const picks=[];
   for(let i=1;i<frames.length;i++){
    if(skip.has(i)||delta[i]<.095)continue;
    const near=delta.slice(Math.max(1,i-5),i).concat(delta.slice(i+1,i+6)).sort((a,b)=>a-b);
    const floor=near[Math.floor(near.length/2)]||0;
    if(delta[i]<1.75*floor+.025)continue;
    const last=picks.at(-1);
    if(last!==undefined&&i-last<2){if(delta[i]>delta[last])picks[picks.length-1]=i}
    else picks.push(i)
   }
   const cuts=[0];
   for(const i of picks){
    // Refine only promising intervals to approximately one frame at 25 fps.
    const a=frames[i-1],b=frames[i];
    let lo=a.t,hi=b.t;
    for(let step=0;step<2;step++){
     const mid=await frame((lo+hi)/2);
     if(distance(a,mid)<distance(b,mid))lo=mid.t;else hi=mid.t
    }
    const time=Math.round(1000*(lo+hi)/2)/1000;
    if(time-cuts.at(-1)>=.18&&time<limit-.08)cuts.push(time)
   }
   return cuts
  }finally{
   video.pause();video.removeAttribute('src');video.load();
   canvas.width=canvas.height=0
  }
 }
 async function render(opt){
  marks??=await json('shots.json');
  const key=opt.key,p=imports.get(key)||library.find(o=>o.key===key);
  if(!p)throw Error('Vuelve a elegir tu archivo.');
  const s=settings({engine:p.track?'track':'score',...opt},p),d=s.duration,orig=p.duration,split=d*.52;
  const shots=(p.shots||marks[key]||[0]).filter(t=>t<split||t>=split+orig-d).map(t=>t<split?t:t-orig+d);
  if(d<orig-.001&&p.video)shots.push(split);shots.sort((a,b)=>a-b);
  const video=p.video?(p.mode==='demo'?await demoClip(key):p.source):null;
  const ref=await reference(p,d,shots,video);
  try{
   const ctx=await channels(ref,s);
   // Changing only gain, solo, region, voice or fades never resynthesizes music.
   ctx.raw=ref.raw;
   const signature=JSON.stringify([key,d,s.engine,s.trackKey,!!s.fitMusic,s.songStart,s.energy,s.seed,s.styleOverride,s.tempo,s.texture,s.swing,s.edits,shots]);
   const cached=signature===arrangement?.signature;
   ctx.dry=cached?arrangement.dry:await instrument(s,p,shots,ref.raw);
   const controls=JSON.stringify([s.offsetFrames,s.padHits,s.warmth,s.width]);
   ctx.song=cached&&controls===arrangement.controls?arrangement.song:sequence(ctx.dry,s);
   const b=mix(ctx,ctx.song,'B');
   if(baseline&&baseline!==ref)URL.revokeObjectURL(baseline.a.url);
   if(mixUrl)URL.revokeObjectURL(mixUrl);
   clearLab();baseline=ref;arrangement={signature,dry:ctx.dry,controls,song:ctx.song};mixUrl=b.url;
   return {A:ref.a,B:b,project:p,sample:key==='car',ctx}
  }catch(error){
   if(ref!==baseline)URL.revokeObjectURL(ref.a.url);
   throw error
  }
 }
 function compatible(s){
  return (!s.caption?.aspect||s.caption.aspect==='original')&&!!titles[s.key]&&s.engine==='score'&&s.energy===65&&s.duration===30&&s.seed===51&&!s.edits.length&&!customScore(s)&&!processed(s)
 }
 async function labReport(){
  if(!compatible(st))throw Error('Elige el arreglo original de 30 s de una demo.');
  catalog??=await json('web-lab.json');
  const report=catalog[st.key].report;
  const parts=await Promise.all([1,2].map(i=>asset(st.key+i+'.mp3')));
  const versions=[];
  try{
   for(let i=0;i<3;i++){
    const s={...st,start:21,end:30,edits:i?[[21,30,i+10]]:[]};
    const song=i?data.ctx.song.map(x=>x.slice()):data.ctx.song;
    if(i)splice(song,adapt(parts[i-1],30,30),21,30,1440);
    versions.push({...mix({...data.ctx,s},song,'C'),id:i})
   }
  }catch(error){
   versions.forEach(v=>URL.revokeObjectURL(v.url));throw error
  }
  clearLab();labUrls=versions.map(v=>v.url);
  return {report,versions}
 }
 async function liveTakes(editState=st,projectData=data){
  return makeTakes(editState,projectData)
 }
 async function makeTakes(st,data){
  const p=data.project,versions=[],names=[];
  if(!audible(st,'music'))throw Error('Activa Música y quita el solo de voz o efectos para analizar la banda sonora.');
  const start=st.start,end=st.end;
  const previous=st.edits.findLast(x=>x[0]===start&&x[1]===end)?.[2]||0;
  const others=['track','track2','track3'].filter(k=>p.files?.[k]&&!(st.engine==='track'&&k===(st.trackKey||'track')));
  const fullTracks=others.length>0;
  try{
   for(let id=0;id<3;id++){
    const s=structuredClone(st);
    let label=st.engine==='track'?p.trackNames?.[st.trackKey||'track']:'Montaje actual';
    const key=others[id-1];
    if(id&&key){
     Object.assign(s,{engine:'track',trackKey:key,songStart:0,styleOverride:'',texture:'original',tempo:0,swing:0,edits:[],start:0,end:s.duration});
     label=p.trackNames[key]
    }else if(id){
     const variant=1+(previous+id-1)%3;
     const a=fullTracks?0:start,b=fullTracks?s.duration:end;
     s.edits.push([a,b,variant]);s.start=a;s.end=b;
     label='Variación '+variant+' · sintetizada'
    }
    // Both synthesised takes append one edit to the current dry arrangement.
    // Reusing it avoids rebuilding every earlier take and applying pads twice.
    let song=data.ctx.song;
    if(id&&key)song=sequence(await instrument(s,p,data.B.shots,data.ctx.raw),s);
    else if(id){
     const [a,b,variant]=s.edits.at(-1),dry=data.ctx.dry.map(x=>x.slice());
     splice(dry,synth(s,data.B.shots,variant),a,b);
     song=sequence(dry,s)
    }
    const mixdown=mix({...data.ctx,s},song,'C');
    versions.push({...mixdown,id});
    names.push(label||'Montaje actual');
    if(!mixdown.stems[0].some(track=>track.some(v=>Math.abs(v)>.00001)))throw Error('La pista musical está en silencio. Elige otra pista o revisa la mezcla.')
   }
   return {versions,names,fullTracks,start:fullTracks?0:start,end:fullTracks?st.duration:end}
  }catch(err){versions.forEach(v=>URL.revokeObjectURL(v.url));throw err}
 }
 function keepLive(versions){clearLab();labUrls=versions.map(v=>v.url)}
 async function localFile(form){
  const main=form.get('source'),mode=form.get('mode'),key='file'+Date.now(),style=form.get('style');
  const files={},hasVideo=!!main?.size&&(/video/.test(main.type)||/\.(mp4|mov|webm|m4v)$/i.test(main.name));
  let duration=0,source=null,name=main?.name;
  if(hasVideo){
   source=URL.createObjectURL(main);const v=document.createElement('video');v.muted=true;v.preload='metadata';
   await new Promise((ok,fail)=>{v.onloadedmetadata=ok;v.onerror=()=>fail(Error('Vídeo no compatible. Prueba MP4 con H.264.'));v.src=source});
   duration=v.duration;
  }
  const trackNames={};
  for(const k of ['track','voice','fx','track2','track3']){
   let f=form.get(k);
   if(!f?.size&&main?.size&&((k==='voice'&&mode==='clean')||(k==='track'&&mode==='music')))f=main;
   if(!f?.size)continue;if(f.size>150000000)throw Error('El audio para decodificar debe ocupar menos de 150 MB.');
   try{files[k]=await decode(f)}catch{
    if(hasVideo&&f===main&&mode==='clean')continue;
    throw Error('No se pudo leer el audio. Usa pistas WAV o MP3 o ignora el audio del vídeo.')
   }
   if(k.startsWith('track'))trackNames[k]=f.name.replace(/\.[^.]+$/,'').slice(0,65);
   duration||=files[k][0].length/rate;name||=f.name;
   files[k]=files[k].map(a=>a.slice(0,rate*60));
  }
  if(!Number.isFinite(duration)||duration<4.995)throw Error('Elige una pieza de 5 segundos o más.');
  if((files.track2||files.track3)&&!files.track)throw Error('Añade la primera pista musical para comparar las alternativas.');
  let p={key,title:name.replace(/\.[^.]+$/,'').slice(0,65),video:hasVideo,source,mode:'file',duration:Math.min(60,Math.round(duration*100)/100),style,files,original:duration,track:!!files.track,trackNames};
  p.shortMusic=Object.keys(trackNames).some(k=>files[k][0].length/48000<p.duration-.05);
  p.noVoice=hasVideo&&mode==='clean'&&!files.voice;
  p.inputMode=mode;
  p.materials=['source','track','track2','track3','voice','fx'].map(slot=>({slot,file:form.get(slot)})).filter(m=>m.file?.size>0);
  imports.set(key,p);return p
 }
 async function zip(m){
  const o={'mezcla.wav':new Uint8Array(await (await fetch(m.url)).arrayBuffer()),'edicion.json':fflate.strToU8(JSON.stringify({version:m.tag,ajustes:m.state,medidas:m.stats},null,2))};
  for(let i=0;i<3;i++)o[['musica','voz','efectos'][i]+'.wav']=new Uint8Array(await wav(m.stems[i]).arrayBuffer());
  o['creditos.txt']=new Uint8Array(await (await fetch(m.state.key==='azotea'?'media/ritmo-credits.md':'media/credits.md')).arrayBuffer());
  return new Blob([fflate.zipSync(o,{level:0})],{type:'application/zip'})
 }
 // Render a disposable comparison without replacing the open mix or its cache.
 function preview(s,d){return mix({...d.ctx,s},sequence(d.ctx.dry,s),'B')}
 function release(p){
  if(imports.get(p.key)!==p)return;
  imports.delete(p.key);if(p.source)URL.revokeObjectURL(p.source)
 }
 return {musicalExcerpt,songSlice,preview,release,render,labReport,localFile,zip,compatible,time,liveTakes,keepLive,pulse,detectCuts}
})();
