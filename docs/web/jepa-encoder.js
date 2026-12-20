/* Frozen transformer inference. Layout and numerical reference: desktop/lab/cpu.py.
   The same weights serve every time window in one batch. Only one transformer
   layer, plus a bounded prefetch of the next, is resident outside the arena. */
(() => {
 'use strict';
 function phaseTable(){
  const phase=new Float32Array(100*120);
  for(let i=0;i<100;i++){
   const ids=[Math.floor(i/25),Math.floor(i/5)%5,i%5];
   for(let j=0;j<60;j++){
    const angle=ids[Math.floor(j/20)]/Math.pow(10000,(j%10)/10);
    phase[i*120+j]=Math.cos(angle);
    phase[i*120+j+60]=Math.sin(angle)
   }
  }
  return phase
 }
 async function encode(kind,samples,bytes,load,progress=()=>{}){
  const visual=kind==='v',batch=samples.length;
  if(!['a','v'].includes(kind)||batch<1||batch>(visual?24:72))throw Error('Número de ventanas JEPA no válido.');
  const d=visual?1024:768,tokens=visual?100:32,depth=visual?24:12,eps=visual?1e-6:1e-5;
  const rows=batch*tokens,count=rows*d;
  const {instance}=await WebAssembly.instantiate(bytes,{});
  const k=instance.exports,mem=k.memory;
  let next=Number(k.__heap_base);
  function alloc(n){const p=next;next+=n*4;return p}
  const x=alloc(count),h=alloc(count),work=alloc(4*count),delta=alloc(count);
  const W=alloc(4*d*d),B=alloc(4*d),phase=visual?alloc(12000):0;
  if(next>mem.buffer.byteLength)mem.grow(Math.ceil((next-mem.buffer.byteLength)/65536));
  const floats=new Float32Array(mem.buffer);
  if(visual)floats.set(phaseTable(),phase/4);
  function put(address,values,n){
   if(!(values instanceof Float32Array)||values.length!==n)throw Error('Dimensiones de pesos JEPA incorrectas.');
   floats.set(values,address/4)
  }
  let weights;
  function project(input,output,name,inc,out,stride=out){
   put(W,weights[name+'.weight'],out*inc);
   put(B,weights[name+'.bias'],out);
   k.linear(input,W,B,output,rows,inc,out,stride)
  }
  function norm(name){
   put(W,weights[name+'.weight'],d);
   put(B,weights[name+'.bias'],d);
   k.norm(x,h,W,B,rows,d,eps)
  }
  const title=visual?'V-JEPA 2':'Audio-JEPA';
  progress(title+' · Preparando '+batch+' ventanas',0,depth);
  const base=await load(kind,'pre');weights=base;
  const channels=visual?1536:256;
  const front=visual?'encoder.embeddings.patch_embeddings.proj':'adapter.patch_embed.patch_embed.proj';
  const mel='adapter.spectrogram.mel_spec.';
  for(let i=0;i<batch;i++){
   const patches=visual?JepaSignal.videoPatches(samples[i]):
    JepaSignal.audioPatches(samples[i],base[mel+'spectrogram.window'],base[mel+'mel_scale.fb']);
   put(work+i*tokens*channels*4,patches,tokens*channels)
  }
  project(work,x,front,channels,d);
  if(!visual){
   const pos=base['adapter.encoder.pos_embed'];
   for(let i=0;i<count;i++)floats[x/4+i]+=pos[i%(tokens*d)]
  }
  // Start the next HTTPS request while the current block runs. A failed
  // prefetch is handled at the corresponding layer, never as a partial model.
  const prefetch=i=>load(kind,i).then(value=>({value}),error=>({error}));
  let pending=prefetch(0);
  for(let i=0;i<depth;i++){
   progress(title+' · Capa '+(i+1)+' de '+depth,i,depth);
   const item=await pending;
   if(item.error)throw item.error;
   weights=item.value;
   pending=i+1<depth?prefetch(i+1):null;
   const path=(visual?'encoder.layer.':'adapter.encoder.blocks.')+i+'.';
   const att=path+(visual?'attention.':'attn.');
   norm(path+'norm1');
   if(visual){
    for(const [idx,key] of ['query','key','value'].entries())
     project(h,work+4*d*idx,att+key,d,d,3*d)
   }else project(h,work,att+'qkv',d,3*d);
   k.attend(work,h,batch,tokens,d,phase);
   project(h,delta,att+'proj',d,d);
   k.add(x,delta,count);
   norm(path+'norm2');
   project(h,work,path+'mlp.fc1',d,4*d);
   k.gelu(work,count*4);
   project(work,delta,path+'mlp.fc2',d*4,d);
   k.add(x,delta,count);
   weights=null
  }
  weights=base;norm(visual?'encoder.layernorm':'adapter.encoder.norm');
  const result=[];
  for(let n=0;n<batch;n++){
   const out=new Float32Array(d);
   for(let j=0;j<d;j++){
    let sum=0;
    for(let i=0;i<tokens;i++)sum+=floats[h/4+(n*tokens+i)*d+j];
    out[j]=sum/tokens
   }
   if(!out.every(Number.isFinite)||!out.some(v=>v!==0))throw Error('La representación JEPA está vacía o no es finita.');
   result.push(out)
  }
  progress(title+' · Representaciones listas',depth,depth);
  return result
 }
 globalThis.JepaEncoder={encode}
})();
