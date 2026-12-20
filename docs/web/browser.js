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
  styleOverride:'',tempo:0,texture:'original',swing:0,fadeIn:0,fadeOut:0};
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
   for(let i=0;i<full*4800;i++){
    let t=x[i],h=1.53512485958697*t+a;
    a=-2.69169618940638*t+1.69065929318241*h+b;b=1.19839281085285*t-.73248077421585*h;
    let z=h+c;c=-2*h+1.99004745483398*z+d;d=h-.99007225036621*z;
    e[(i/4800)|0]+=z*z/4800;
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
  let current=0;for(let i=0;i<n;i++){let y=env[(i/480)|0];current+=(y-current)*(current<y?.00082:.00021);out[i]=current}return out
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
   let g=music?base*Math.exp(((u?u[i]:0)-duck[i]*s.duck)*factor):0;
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
 function settings(opt,p){
  const s={...defaults,edits:[],automation:[],duration:p.duration,...opt,style:p.style};
  s.start??=+(s.duration*.7).toFixed(2);s.end??=s.duration;
  s.voiceGain=clamp(s.voiceGain,-80,24);s.fxGain=clamp(s.fxGain,-80,24);
  if(!['music','voice','fx'].includes(s.solo))s.solo='';
  s.fadeIn=clamp(s.fadeIn,0,s.duration);s.fadeOut=clamp(s.fadeOut,0,s.duration);
  s.swing=clamp(s.swing,0,60);s.tempo=clamp(s.tempo,0,400);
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
 async function instrument(s,p,shots,raw){
  const {key,duration:d}=s,demo=p.mode==='demo',orig=p.duration;
  let song;
  if(s.engine==='ace')song=level(adapt(await asset('ace.mp3'),d,30));
  else if(s.engine==='track'&&p.files?.track)song=level(adapt(p.files[s.trackKey]||raw,d,orig));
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
 async function render(opt){
  marks??=await json('shots.json');
  const key=opt.key,p=imports.get(key)||library.find(o=>o.key===key);
  if(!p)throw Error('Vuelve a elegir tu archivo.');
  const s=settings({engine:p.track?'track':'score',...opt},p),d=s.duration,orig=p.duration,split=d*.52;
  const shots=(marks[key]||[0]).filter(t=>t<split||t>=split+orig-d).map(t=>t<split?t:t-orig+d);
  if(d<orig-.001&&p.video)shots.push(split);shots.sort((a,b)=>a-b);
  const video=p.video?(p.mode==='demo'?await demoClip(key):p.source):null;
  const ref=await reference(p,d,shots,video);
  try{
   const ctx=await channels(ref,s);
   // Changing only gain, solo, region, voice or fades never resynthesizes music.
   ctx.raw=ref.raw;
   const signature=JSON.stringify([key,d,s.engine,s.trackKey,s.energy,s.seed,s.styleOverride,s.tempo,s.texture,s.swing,s.edits,shots]);
   ctx.song=signature===arrangement?.signature?arrangement.song:await instrument(s,p,shots,ref.raw);
   const b=mix(ctx,ctx.song,'B');
   if(baseline&&baseline!==ref)URL.revokeObjectURL(baseline.a.url);
   if(mixUrl)URL.revokeObjectURL(mixUrl);
   clearLab();baseline=ref;arrangement={signature,song:ctx.song};mixUrl=b.url;
   return {A:ref.a,B:b,project:p,sample:key==='car',ctx}
  }catch(error){
   if(ref!==baseline)URL.revokeObjectURL(ref.a.url);
   throw error
  }
 }
 function compatible(s){
  return !!titles[s.key]&&s.engine==='score'&&s.energy===65&&s.duration===30&&s.seed===51&&!s.edits.length&&!customScore(s)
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
 async function liveTakes(){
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
     Object.assign(s,{engine:'track',trackKey:key,styleOverride:'',texture:'original',tempo:0,swing:0,edits:[],start:0,end:s.duration});
     label=p.trackNames[key]
    }else if(id){
     const variant=1+(previous+id-1)%3;
     const a=fullTracks?0:start,b=fullTracks?s.duration:end;
     s.edits.push([a,b,variant]);s.start=a;s.end=b;
     label='Variación '+variant+' · sintetizada'
    }
    const song=id?await instrument(s,p,data.B.shots,data.ctx.raw):data.ctx.song;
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
  imports.set(key,p);return p
 }
 async function zip(m){
  const o={'mezcla.wav':new Uint8Array(await (await fetch(m.url)).arrayBuffer()),'edicion.json':fflate.strToU8(JSON.stringify({version:m.tag,ajustes:m.state,medidas:m.stats},null,2))};
  for(let i=0;i<3;i++)o[['musica','voz','efectos'][i]+'.wav']=new Uint8Array(await wav(m.stems[i]).arrayBuffer());
  o['creditos.txt']=new Uint8Array(await (await fetch('media/credits.md')).arrayBuffer());
  return new Blob([fflate.zipSync(o,{level:0})],{type:'application/zip'})
 }
 return {render,labReport,localFile,zip,compatible,time,liveTakes,keepLive}
})();
