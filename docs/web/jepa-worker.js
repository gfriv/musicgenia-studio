/* No user content leaves this worker. The only external requests are verified
   ranges of pinned model weights from the two fixed Hugging Face repositories. */
'use strict';
importScripts('jepa-weights.js','jepa-signal.js','jepa-encoder.js','jepa-head.js');
async function bytes(url){
 const r=await fetch(url,{mode:'same-origin'});
 if(!r.ok)throw Error('No se pudo leer '+url);
 return r.arrayBuffer()
}
async function run({songs,rgb,starts,vectors=new Map()}){
 const start=performance.now();
 const total=rgb?36:12;
 const progress=(label,n)=>postMessage({type:'progress',label,n,total});
 progress('Preparando el audio',0);
 const [wasm,raw]=await Promise.all([bytes('jepa-kernels.wasm'),bytes('continuation.bin')]);
 if(!WebAssembly.validate(wasm))throw Error('Este navegador necesita WebAssembly SIMD. Actualiza Chrome, Edge o Firefox.');
 const params=JepaHead.unpack(raw);
 const chunks=songs.map(s=>JepaSignal.windows(s));
 const count=chunks[0].length;
 if(chunks.length!==3||count<2||chunks.some(x=>x.length!==count)||(rgb&&rgb.length!==count))throw Error('Las pistas y las ventanas de vídeo deben tener la misma duración.');
 // Identical 2.5 s segments of the three arrangements share the same forward pass.
 const unique=[],mapping=chunks.map(windows=>windows.map(w=>{
  const same=unique.findIndex(t=>t[0]===w[0]&&t[19999]===w[19999]&&t.every((v,i)=>v===w[i]));
  return same<0?unique.push(w)-1:same
 }));
 const load=(kind,part)=>JepaWeights.load(kind,part,label=>postMessage({type:'notice',label}));
 const encoded={a:0,v:0},reused={a:0,v:0};
 async function embed(kind,inputs,show){
  const keys=await Promise.all(inputs.map(async input=>{
   const digest=await crypto.subtle.digest('SHA-256',input);
   return kind+':'+Array.from(new Uint8Array(digest)).join('.')
  }));
  const missing=new Map(),outputs=keys.map((key,i)=>{
   if(!vectors.has(key)){missing.set(key,inputs[i]);return null}
   const value=vectors.get(key);vectors.delete(key);vectors.set(key,value);
   return value
  });
  encoded[kind]=missing.size;reused[kind]=inputs.length-missing.size;
  if(missing.size){
   const fresh=await JepaEncoder.encode(kind,[...missing.values()],wasm,load,show);
   let j=0;for(const key of missing.keys())vectors.set(key,fresh[j++])
  }
  const result=outputs.map((value,i)=>value||vectors.get(keys[i]));
  while(vectors.size>240)vectors.delete(vectors.keys().next().value);
  return result
 }
 const a=await embed('a',unique,progress);
 const audio=mapping.map(ids=>ids.map(id=>a[id]));
 const audioEnd=performance.now();
 let video=null,motion=null,emphasis=[];
 if(rgb){
  video=await embed('v',rgb,(label,n)=>progress(label,n+12));
  ({motion,emphasis}=JepaHead.emphasis(video,rgb,starts))
 }
 const scores=JepaHead.score(params,audio,video,motion);
 if(!scores.every(Number.isFinite))throw Error('El predictor no produjo puntuaciones válidas.');
 const end=performance.now(),best=scores.indexOf(Math.max(...scores));
 return {real:true,live:true,method:video?'Audio-JEPA + V-JEPA 2':'Audio-JEPA',predictor:'continuation · ridge',
  scores,best,emphasis,windows:count,encoded,reused,unique_audio_windows:unique.length,video_windows:video?.length||0,
  audio_only_scores:JepaHead.score(params,audio),seconds:{audio:(audioEnd-start)/1000,video:(end-audioEnd)/1000,total:(end-start)/1000},
  layers:{audio:12,video:video?24:0},audio_dimension:768,video_dimension:video?1024:0,
  input:'Pista musical de cada montaje, después de la mezcla de música y antes de sumar voz y efectos',
  note:'Afinidades experimentales, no probabilidades ni una evaluación de calidad artística.'}
}
self.onmessage=async e=>{
 try{
  const args=e.data;
  if(args.type==='run')args.vectors??=new Map();
  if(args.type==='clear')await JepaWeights.clear();
  const result=args.type==='run'?await run(args):await JepaWeights.info();
  postMessage({type:'ok',result,vectors:args.vectors})
 }catch(err){
  postMessage({type:'error',label:err.message||'No se pudo ejecutar JEPA en este navegador.'})
 }
};
