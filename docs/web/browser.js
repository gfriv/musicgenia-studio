/* Audio engine for the portable web edition. All user media stays in this tab. */
const StudioWeb=(()=>{
 const rate=48000, f32=n=>new Float32Array(n), pair=n=>[f32(n),f32(n)];
 const decoder=new OfflineAudioContext(2,1,rate);
 const imports=new Map(),assets=new Map();let urls=[],labUrls=[],catalog,marks;
 const json=async name=>{const r=await fetch('media/'+name);if(!r.ok)throw Error('Falta el recurso '+name);return r.json()};
 const decode=async blob=>{const b=await decoder.decodeAudioData(await blob.arrayBuffer());return [b.getChannelData(0),b.getChannelData(b.numberOfChannels-1)]};
 async function asset(name){
  if(!assets.has(name)){
   if(assets.size>=16)assets.delete(assets.keys().next().value);
   assets.set(name,fetch('media/'+name).then(async r=>{if(!r.ok)throw Error('No se pudo cargar '+name);return decode(await r.blob())}).catch(e=>{assets.delete(name);throw e}))
  }return assets.get(name);
 }
 function adapt(buf,seconds,source,trim=false){
  const n=Math.round(seconds*rate),end=Math.round(source*rate),cut=Math.round(n*.52);
  let y=pair(n);
  for(let k=0;k<2;k++){
   let x=buf[k],a=y[k];
   if(source<=seconds+.001||trim)a.set(x.subarray(0,n));
   else{
    a.set(x.subarray(0,cut));a.set(x.subarray(end-n+cut,end),cut);
    for(let i=0;i<1000;i++){a[cut-i-1]*=i/1000;a[cut+i]*=i/1000}
   }
   for(let i=0;i<1000;i++){a[i]*=i/1000;a[n-i-1]*=i/1000}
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
 function mix(ctx,song,tag){
  let {s,p,voice,fx,duck,shots,video}=ctx;
  let n=voice[0].length,m=pair(n),x=pair(n),u=f32(n),isA=tag==='A';
  if(!isA)for(let [start,end,change] of s.automation){
   let a=Math.round(start*rate),b=Math.min(n,Math.round(end*rate));for(let i=a;i<b;i++)u[i]+=change*Math.min(1,(i-a)/10560,(b-i)/10560)
  }
  let vx=0,mx=0,peak=0;
  for(let i=0;i<n;i++){
   let g=s.musicOff?0:10**(((isA?0:s.gain)+u[i]-duck[i]*(isA?4:s.duck))/20);
   for(let k=0;k<2;k++){
    let v=voice[k][i],z=m[k][i]=song[k][i]*g;
    if(duck[i]>.4){vx+=v*v;mx+=z*z}
    let y=v+z+fx[k][i],a=Math.abs(y);if(a>.89)y=Math.sign(y)*(.89+.1*Math.tanh((a-.89)*10));
    x[k][i]=y;peak=Math.max(peak,Math.abs(y))
   }
  }
  let url=URL.createObjectURL(wav(x));(tag==='C'?labUrls:urls).push(url);
  return {url,video,state:structuredClone(s),tag,shots,stats:{gap:vx&&mx?+(db(vx/mx)).toFixed(1):null,lufs:+loudness(x).toFixed(2),peak:+db(peak*peak).toFixed(1)},peaks:[m,voice,fx].map(waveform),stems:[m,voice,fx]}
 }
 function synth(s,shots,v=0){
  let x=webScore(s.style,s.duration,s.energy/100,s.seed,v,shots),n=Math.round(s.duration*rate),m=pair(n);
  for(let i=0;i<n;i++){
   let j=i>>1,t=i%2?(x[j]+(x[j+1]||0))*.5:x[j];
   let w=(x[j-213]||0)*.05;m[0][i]=t+w;m[1][i]=t-w
  }
  return m
 }
 async function render(opt){
  marks??=await json('shots.json');
  let key=opt.key,p=imports.get(key)||library.find(o=>o.key===key);
  if(!p)throw Error('Vuelve a elegir tu archivo.');
  let s={duration:p.duration,energy:65,edits:[],seed:51,engine:'score',duck:11,gain:0,lift:0,automation:[],alt:false,voiceOff:false,fxOff:false,musicOff:false,...opt,style:p.style};
  let d=s.duration,orig=p.duration,n=Math.round(d*rate),demo=p.mode==='demo',short=d<orig-.001,split=d*.52;
  s.start??=+(d*.7).toFixed(2);s.end??=d;
  let shots=(marks[key]||[0]).filter(t=>t<split||t>=split+orig-d).map(t=>t<split?t:t-orig+d);
  if(short&&p.video)shots.push(split);shots.sort((a,b)=>a-b);
  let video=p.video?(demo?'media/'+key+'.mp4':p.source):null;
  let [raw,v,f]=demo?await Promise.all([asset(key+'0.mp3'),narration(key,d,s.alt),asset(key+'-fx.mp3')]):[p.files.track||null,p.files.voice,p.files.fx];
  const voice=s.voiceOff||!v?pair(n):demo?v:adapt(v,d,orig),fx=s.fxOff||!f?pair(n):adapt(f,d,orig);
  let ctx={s,p,shots,voice,fx,video,duck:detector(voice)};
  let reference=raw?adapt(raw,d,orig,true):synth({...s,energy:65,seed:51},[],0);
  if(!demo&&raw)level(reference);
  const a=mix(ctx,reference,'A');
  let song;
  if(s.engine==='ace')song=level(adapt(await asset('ace.mp3'),d,30));
  else if(s.engine==='track'&&p.files?.track)song=level(adapt(raw,d,orig));
  else if(demo&&s.seed===51&&s.energy===65&&s.engine==='score')song=adapt(raw,d,orig);
  else song=synth(s,shots);
  for(let [from,to,variant] of s.edits.slice(-16)){
   let start=Math.round(from*rate),end=Math.min(n,Math.round(to*rate));
   if(variant>10&&demo&&d===30){song=adapt(await asset(key+(variant-10)+'.mp3'),d,d);continue}
   let arr=synth(s,shots,variant);
   for(let i=start;i<end;i++){
    let w=Math.min(1,(i-start)/14500,end===n?1:(end-i)/14500);
    for(let k=0;k<2;k++)song[k][i]+=w*(arr[k][i]-song[k][i])
   }
  }
  let b=mix(ctx,song,'B');
  for(const u of urls.slice(0,-2).concat(labUrls))URL.revokeObjectURL(u);urls=urls.slice(-2);labUrls=[];
  return {A:a,B:b,project:p,sample:key==='car',ctx}
 }
 function compatible(s){return titles[s.key]&&s.engine==='score'&&s.energy===65&&s.duration===30&&s.seed===51&&!s.edits.length}
 async function labReport(){
  if(!compatible(st))throw Error('Elige el arreglo original de 30 s de una demo.');
  catalog??=await json('web-lab.json');
  let report=catalog[st.key].report;
  const parts=await Promise.all([0,1,2].map(i=>asset(st.key+i+'.mp3')));
  labUrls.forEach(u=>URL.revokeObjectURL(u));labUrls=[];
  let versions=parts.map((buf,i)=>({...mix({...data.ctx,s:{...st,start:21,end:30}},adapt(buf,30,30),'C'),id:i}));
  return {report,versions}
 }
 async function localFile(form){
  const main=form.get('source'),mode=form.get('mode'),key='file'+Date.now(),style=form.get('style');
  const files={},hasVideo=!!main?.size&&(/video/.test(main.type)||/\.(mp4|mov|webm|m4v)$/i.test(main.name));
  let duration=0,source=null,name=main?.name;
  if(hasVideo){
   source=URL.createObjectURL(main);const v=document.createElement('video');v.muted=true;v.preload='metadata';
   await new Promise((ok,fail)=>{v.onloadedmetadata=ok;v.onerror=()=>fail(Error('Vídeo no compatible. Prueba MP4 con H.264.'));v.src=source});
   duration=v.duration;
  }
  for(const k of ['voice','track','fx']){
   let f=form.get(k);if(!f?.size&&k==='voice'&&main?.size&&(!hasVideo||mode==='clean'))f=main;
   if(!f?.size)continue;if(f.size>150000000)throw Error('El audio para decodificar debe ocupar menos de 150 MB.');
   try{files[k]=await decode(f)}catch{throw Error('No se pudo leer el audio. Usa pistas WAV o MP3 o ignora el audio del vídeo.')}
   duration||=files[k][0].length/rate;name||=f.name;
   files[k]=files[k].map(a=>a.slice(0,rate*60));
  }
  if(!Number.isFinite(duration)||duration<4.995)throw Error('Elige una pieza de 5 segundos o más.');
  let p={key,title:name.replace(/\.[^.]+$/,'').slice(0,65),video:hasVideo,source,mode:'file',duration:Math.min(60,Math.round(duration*100)/100),style,files,original:duration,track:!!files.track};
  imports.set(key,p);return p
 }
 async function zip(m){
  const o={'mezcla.wav':new Uint8Array(await (await fetch(m.url)).arrayBuffer()),'edicion.json':fflate.strToU8(JSON.stringify({version:m.tag,ajustes:m.state,medidas:m.stats},null,2))};
  for(let i=0;i<3;i++)o[['musica','voz','efectos'][i]+'.wav']=new Uint8Array(await wav(m.stems[i]).arrayBuffer());
  o['creditos.txt']=new Uint8Array(await (await fetch('media/credits.md')).arrayBuffer());
  return new Blob([fflate.zipSync(o,{level:0})],{type:'application/zip'})
 }
 return {render,labReport,localFile,zip,compatible,time}
})();
