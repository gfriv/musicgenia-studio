// Sonido del editor móvil. Sin reproducción, archivos temporales ni servicios externos.
(() => {
  'use strict';
  const R=48000, MAX_BYTES=32*1024*1024, MAX_SECONDS=90;
  const bpm=Object.freeze({brava:120,ultramar:120,'luz-baja':90});
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const smooth=x=>x*x*(3-2*x);
  let context,last,pending;
  function decoder(){
    const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
    if(!Offline)throw Error('Este navegador no permite preparar el audio.');
    return context??=new Offline(2,1,R)
  }
  // El modo con callbacks también funciona en las versiones antiguas de WebKit.
  function decode(bytes){
    return new Promise((ok,fail)=>{
      const task=decoder().decodeAudioData(bytes,ok,fail);
      if(task?.then)task.then(ok,fail)
    })
  }
  function abort(signal){
    if(signal?.aborted)throw signal.reason||new DOMException('Cancelado','AbortError')
  }

  // En MOV/MP4 basta con leer el índice. Saltar mdat evita copiar todo un
  // vídeo sin sonido o de larga duración. Un índice desconocido no se descarta.
  async function skipMovie(file){
    if(!file.slice||!(/mp4|quicktime|m4v/i.test(file.type)||/\.(mp4|mov|m4v)$/i.test(file.name)))return false;
    let pos=0,base=0,view;
    for(let i=0;i<10&&pos+8<=file.size;i++){
      if(!view||pos+16>base+view.byteLength){
        base=pos;
        view=new DataView(await file.slice(pos,pos+32768).arrayBuffer())
      }
      const offset=pos-base,kind=view.getUint32(offset+4);
      let size=view.getUint32(offset),head=8;
      if(size===1){
        if(offset+16>view.byteLength||view.getUint32(offset+8)!==0)return false;
        size=view.getUint32(offset+12);head=16
      }
      if(size<head||size>file.size-pos)return false;
      if(kind!==0x6d6f6f76){pos+=size;continue} // moov
      if(size>1024*1024)return false;
      const atom=new DataView(await file.slice(pos,pos+size).arrayBuffer());
      let track=false,sound=false;
      for(let j=head;j+8<=size;){
        const len=atom.getUint32(j),id=atom.getUint32(j+4);
        if(len<8||j+len>size)return false;
        if(id===0x6d766864&&len>=40){ // mvhd
          const wide=atom.getUint8(j+8)===1,k=j+(wide?28:20),scale=atom.getUint32(k);
          const ticks=atom.getUint32(k+(wide?8:4));
          if(scale&&ticks!==0xffffffff&&ticks/scale>MAX_SECONDS)return true
        }
        if(id===0x7472616b){ // trak, hdlr y handler_type = soun
          track=true;
          for(let k=j+8;k+16<=j+len;k++){
            if(atom.getUint32(k)===0x68646c72&&atom.getUint32(k+12)===0x736f756e){sound=true;break}
          }
        }
        j+=len
      }
      return track&&!sound
    }
    return false
  }
  async function source(file){
    if(!file?.size||file.size>MAX_BYTES||!file.arrayBuffer||/^(image|text)\//i.test(file.type))return null;
    let timer,expired=false;
    const timeout=new Promise(resolve=>{
      timer=setTimeout(()=>{expired=true;resolve(null)},2400)
    });
    const read=async()=>{
      if(await skipMovie(file)||expired)return null;
      const bytes=await file.arrayBuffer();
      if(expired)return null;
      const audio=await decode(bytes);
      return audio?.length&&audio.duration<=MAX_SECONDS?audio:null
    };
    try{return await Promise.race([read(),timeout])}
    catch{return null}
    finally{clearTimeout(timer)}
  }

  // Los tempos de artwork/azotea.py dan la separación esperada. Medir los
  // ataques reales de cada MP3 en pasos de 2,5 ms corrige el retardo del códec
  // y descarta pulsos sin transitorio, por ejemplo durante la cola final.
  function measure(buffer,tempo){
    const l=buffer.getChannelData(0),r=buffer.getChannelData(buffer.numberOfChannels-1);
    const hop=120,frames=Math.ceil(l.length/hop),flux=new Float32Array(frames);
    let lastL=0,lastR=0,slow=0,fast=0,power=0,peak=0;
    for(let j=0;j<frames;j++){
      let e=0,high=0;
      for(let i=j*hop,stop=Math.min(i+hop,l.length);i<stop;i++){
        const a=l[i],b=r[i];
        e+=a*a+b*b;high+=(a-lastL)**2+(b-lastR)**2;
        lastL=a;lastR=b;peak=Math.max(peak,Math.abs(a),Math.abs(b))
      }
      const x=Math.sqrt(e),y=Math.sqrt(high);
      flux[j]=Math.max(0,x-1.10*slow)+2.5*Math.max(0,y-1.22*fast);
      slow+=.12*(x-slow);fast+=.16*(y-fast);power+=e
    }
    const step=R*60/(tempo*hop),beats=[];
    const rms=Math.sqrt(power/(2*l.length));
    if(!(rms>.00001))throw Error('No se pudo leer la música.');
    let delay=0;
    for(let b=0;b*step<frames;b++){
      const center=Math.round(b*step)+delay,lo=Math.max(0,center-7);
      const end=Math.min(frames,center+(b===0?32:17));
      let p=lo,best=0;
      for(let j=lo;j<end;j++){
        const score=flux[j]/(1+.025*Math.abs(j-center));
        if(score>best){best=score;p=j}
      }
      if(best<rms*.52)continue;
      while(p>lo&&flux[p-1]>.22*flux[p])p--;
      if(!b)delay=p;
      beats.push(p*hop/R)
    }
    return {l,r,beats,gain:Math.min(.83/peak,.155/rms)}
  }
  async function song(style,signal){
    if(last?.style===style)return last;
    if(pending?.style===style&&pending.signal===signal)return pending.task;
    const task=(async()=>{
      const response=await fetch('media/'+style+'.mp3',{signal});
      if(!response.ok)throw Error('No se pudo cargar la música. Comprueba la conexión.');
      const bytes=await response.arrayBuffer();
      abort(signal);
      const buffer=await decode(bytes);
      abort(signal);
      return {style,...measure(buffer,bpm[style])}
    })();
    pending={style,signal,task};
    try{
      const ready=await task;
      if(pending?.task===task)last=ready; // Conservar solo la última canción.
      return ready
    }finally{if(pending?.task===task)pending=null}
  }

  // Reutilizar la salida como memoria de trabajo. Se procesa solo el tramo
  // elegido de cámara, con paso alto de 65 Hz y detección en bloques de 10 ms.
  function camera(src,start,l,r){
    const step=src.sampleRate/R,first=start*src.sampleRate;
    const n=Math.min(l.length,Math.ceil((src.length-first)/step));
    if(!(n>0))return null;
    const env=new Float32Array(Math.ceil(l.length/480));
    const taper=Math.min(960,n>>1),direct=step===1&&Number.isInteger(first);
    for(let ch=0;ch<2;ch++){
      const input=src.getChannelData(Math.min(ch,src.numberOfChannels-1)),out=ch?r:l;
      let low=0;
      for(let i=0;i<n;i++){
        let x;
        if(direct)x=input[first+i];
        else{
          const pos=first+i*step,k=Math.min(input.length-1,Math.floor(pos));
          x=input[k]+((input[k+1]??input[k])-input[k])*(pos-k)
        }
        low+=.00847*(x-low);
        const y=(x-low)*(i>=n-taper?(n-1-i)/taper:1);
        out[i]=y;env[(i/480)|0]+=y*y
      }
    }
    for(let j=0;j<env.length;j++)env[j]=Math.sqrt(env[j]/960);
    const active=env.filter(x=>x>.0015).sort();
    if(!active.length)return null;
    const gain=clamp(.17/active[Math.floor(active.length*.84)],.26,3.8);
    const duck=new Float32Array(env.length);
    for(let j=0;j<env.length;j++){
      const intensity=smooth(clamp((env[j]*gain-.005)/.057,0,1));
      for(let k=Math.max(0,j-4);k<Math.min(env.length,j+8);k++)duck[k]=Math.max(duck[k],intensity)
    }
    return {gain,duck}
  }
  function pcm(n){
    const bytes=new ArrayBuffer(44+n*4),d=new DataView(bytes);
    const tag=(i,s)=>{for(let k=0;k<s.length;k++)d.setUint8(i+k,s.charCodeAt(k))};
    tag(0,'RIFF');d.setUint32(4,36+n*4,true);tag(8,'WAVEfmt ');
    d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,2,true);
    d.setUint32(24,R,true);d.setUint32(28,4*R,true);d.setUint16(32,4,true);
    d.setUint16(34,16,true);tag(36,'data');d.setUint32(40,n*4,true);
    return new Int16Array(bytes,44)
  }
  async function mix({source,style='brava',start=0,duration,level=0,signal}){
    abort(signal);
    if(!Object.prototype.hasOwnProperty.call(bpm,style))throw Error('Elige Brava, Ultramar o Luz baja.');
    if(!Number.isFinite(duration)||duration<=0)throw Error('La duración debe ser positiva.');
    const n=Math.max(1,Math.round(Math.min(15,duration)*R));
    level=Number.isFinite(level)?clamp(level,0,1):0;
    start=Number.isFinite(start)?Math.max(0,start):0;
    const track=await song(style,signal);
    abort(signal);
    const buffer=decoder().createBuffer(2,n,R),l=buffer.getChannelData(0),r=buffer.getChannelData(1);
    const original=level&&source?camera(source,start,l,r):null;
    const voice=original?original.gain*level:0;
    const out=pcm(n),attack=Math.min(288,n/2),tail=Math.min(.40*R,n*.20);
    let duck=0;
    for(let i=0;i<n;i++){
      if(original){
        const target=original.duck[(i/480)|0];
        duck+=(target-duck)*(target>duck?.0018:.000115);
        if(duck<1e-12)duck=0
      }
      const gain=track.gain*(original?1-level*(.13+.61*duck):1);
      const a=voice*l[i]+gain*(track.l[i]||0),b=voice*r[i]+gain*(track.r[i]||0);
      const peak=Math.max(Math.abs(a),Math.abs(b));
      let scale=i<attack?smooth(i/attack):i>=n-tail?smooth((n-1-i)/tail):1;
      if(peak>.84)scale*=(.84+.13*Math.tanh((peak-.84)/.13))/peak;
      l[i]=a*scale;r[i]=b*scale;
      out[2*i]=Math.round(32767*l[i]);out[2*i+1]=Math.round(32767*r[i])
    }
    abort(signal);
    return {buffer,beats:track.beats.filter(t=>t<n/R),wav:new Blob([out.buffer],{type:'audio/wav'})}
  }
  window.MobileSound={source,mix};
})();
