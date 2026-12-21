// SPDX-License-Identifier: MIT
// MusicGenia's small ISO BMFF writer for one baseline AVC track and stereo
// AAC-LC. Both tracks run at 48 kHz. No B frames, no 64-bit offsets needed
// for the studio's short clips. Encoded samples stay separate until Blob().
const bytes = (...xs) => new Uint8Array(xs);
const u16 = n => bytes(n>>>8,n);
const u32 = n => bytes(n>>>24,n>>>16,n>>>8,n);
const zeros = n => new Uint8Array(n);
const text = s => new TextEncoder().encode(s);
const size = parts => parts.reduce((n,a)=>n+a.length,0);
function join(...parts) {
  const dst = zeros(size(parts));
  let pos = 0;
  for (const p of parts) { dst.set(p,pos); pos+=p.length; }
  return dst;
}
const box = (name,...body) => join(u32(8+size(body)),text(name),...body);
const full = (name,flags,...body) => box(name,u32(flags),...body);
const rows = (name,list) => full(name,0,u32(list.length),...list);
const matrix = join(u32(65536),zeros(12),u32(65536),zeros(12),u32(0x40000000));
const rate = 48000;

function description(track) {
  const entry = join(zeros(6),u16(1));
  if (track.video) {
    return box('avc1',entry,zeros(16),u16(track.width),u16(track.height),
      u32(72<<16),u32(72<<16),zeros(4),u16(1),zeros(32),u16(24),u16(65535),
      box('avcC',track.config));
  }
  const desc = (id,...body) => {
    if (size(body)>127) throw Error('Configuración AAC no admitida.');
    return join(bytes(id,size(body)),...body);
  };
  const audio = desc(4,bytes(0x40,0x15,0,0x20,0),u32(192000),u32(192000),desc(5,track.config));
  const es = desc(3,u16(2),bytes(0),audio,desc(6,bytes(2)));
  return box('mp4a',entry,zeros(8),u16(2),u16(16),zeros(4),u32(rate*65536),full('esds',0,es));
}

function trackBox(t,duration,offset) {
  const video=t.video, count=t.samples.length, start=t.skip||0;
  const tkhd=full('tkhd',7,zeros(8),u32(video?1:2),zeros(4),u32(duration),zeros(12),
    u16(video?0:256),zeros(2),matrix,u32((t.width||0)<<16),u32((t.height||0)<<16));
  // Skip the platform's measured AAC priming plus front padding. This makes
  // the *last* PCM sample coincide with an AAC packet boundary.
  const edits=video?zeros(0):box('edts',full('elst',0,u32(1),u32(duration),u32(start),u32(65536)));
  const mdhd=full('mdhd',0,zeros(8),u32(rate),u32(duration+start),u16(0x55c4),zeros(2));
  const hdlr=full('hdlr',0,zeros(4),text(video?'vide':'soun'),zeros(12),text(video?'Video':'Audio'),bytes(0));
  const mh=video?full('vmhd',1,zeros(8)):full('smhd',0,zeros(4));
  const dinf=box('dinf',full('dref',0,u32(1),full('url ',1)));
  const stsd=full('stsd',0,u32(1),description(t));
  const times=[], keys=[];
  t.samples.forEach((s,i)=>{
    if (s.key) keys.push(u32(i+1));
    if (times.at(-1)?.step===s.step) times.at(-1).n++;
    else times.push({step:s.step,n:1});
  });
  const stts=rows('stts',times.map(r=>join(u32(r.n),u32(r.step))));
  const stsc=full('stsc',0,u32(1),u32(1),u32(1),u32(1));
  const stsz=full('stsz',0,u32(0),u32(count),...t.samples.map(s=>u32(s.bytes.length)));
  const stco=rows('stco',t.samples.map(s=>u32(offset+s.pos)));
  const access=video?rows('stss',keys):join(
    full('sgpd',0x01000000,text('roll'),u32(2),u32(1),u16(-1)),
    full('sbgp',0,text('roll'),u32(1),u32(count),u32(1)));
  const stbl=box('stbl',stsd,stts,stsc,stsz,stco,access);
  return box('trak',tkhd,edits,box('mdia',mdhd,hdlr,box('minf',mh,dinf,stbl)));
}

export function mux(video,audio,duration) {
  const ftyp=box('ftyp',text('isom'),u32(512),text('isomiso2avc1mp41'));
  const mvhd=full('mvhd',0,zeros(8),u32(rate),u32(duration),u32(65536),
    u16(256),zeros(10),matrix,zeros(24),u32(3));
  const samples=[...video.samples,...audio.samples].sort((a,b)=>a.time-b.time);
  let total=0;
  for (const s of samples) { s.pos=total; total+=s.bytes.length; }
  const header = offset => box('moov',mvhd,trackBox(video,duration,offset),trackBox(audio,duration,offset));
  const start = ftyp.length + header(0).length + 8;
  if (start+total>=2**32) throw Error('Demasiados datos para este archivo MP4.');
  return new Blob([ftyp,header(start),u32(8+total),text('mdat'),...samples.map(s=>s.bytes)],
    {type:'video/mp4'});
}

const aac = {codec:'mp4a.40.2',sampleRate:rate,numberOfChannels:2,bitrate:192000,aac:{format:'aac'}};
const us = frames => Math.round(frames*1000000/rate);
const packet = chunk => {
  const view = new Uint8Array(chunk.byteLength);
  chunk.copyTo(view);
  return view;
};
const close = encoder => { if (encoder?.state!=='closed') encoder?.close(); };

// Native AAC implementations differ in whether they compensate their own
// priming. Round-trip a separate 341 ms test impulse, never part of the mix.
async function priming(wait) {
  let config, failure, decoder, peak=0, position=0, written=0;
  const chunks=[];
  const error=e=>{failure=e;};
  const encoder=new AudioEncoder({error,output:(chunk,meta)=>{
    config ||= meta.decoderConfig;
    chunks.push(chunk);
  }});
  try {
    encoder.configure(aac);
    for (let i=0;i<16;i++) {
      const data=new Float32Array(2048);
      if (i===2) data[128]=data[1152]=.92;
      sendAudio(encoder,data,i);
    }
    await wait(encoder.flush());
    if (failure) throw failure;
    decoder=new AudioDecoder({error,output:frame=>{
      try {
        const x=new Float32Array(frame.numberOfFrames);
        frame.copyTo(x,{format:'f32-planar',planeIndex:0});
        for(let i=0;i<x.length;i++) if (Math.abs(x[i])>peak) {
          peak=Math.abs(x[i]); position=written+i;
        }
        written+=x.length;
      } catch(e) { failure=e; }
      finally { frame.close(); }
    }});
    decoder.configure(config);
    for (const chunk of chunks) decoder.decode(chunk);
    await wait(decoder.flush());
    if (failure) throw failure;
    const delay=position-2176;
    if (peak<.05 || delay<0 || delay>4096) throw Error('No se pudo calibrar el audio AAC.');
    return delay;
  } finally { close(encoder); close(decoder); }
}

function sendAudio(encoder,data,index) {
  const frame=new AudioData({format:'f32-planar',sampleRate:rate,numberOfChannels:2,
    timestamp:us(index*1024),numberOfFrames:1024,data});
  try { encoder.encode(frame); } finally { frame.close(); }
}

// Bound the queue on machines where the native encoder is slower than JS.
async function space(encoder,limit,wait) {
  if (encoder.encodeQueueSize<limit) return;
  await wait(new Promise(resolve=>encoder.addEventListener('dequeue',resolve,{once:true})));
}

async function encodeAudio(buffer,duration,wait,check) {
  const delay=await priming(wait);
  const packets=Math.ceil((duration+delay)/1024);
  const skip=packets*1024-duration;
  const channels=[buffer.getChannelData(0),buffer.getChannelData(buffer.numberOfChannels>1?1:0)];
  const audio={samples:[],skip};
  let failure;
  const encoder=new AudioEncoder({error:e=>{failure=e;},output:(chunk,meta)=>{
    if (meta.decoderConfig?.description) audio.config=new Uint8Array(meta.decoderConfig.description);
    const i=audio.samples.length;
    if (i<packets) audio.samples.push({bytes:packet(chunk),time:i*1024-skip,step:1024});
  }});
  try {
    encoder.configure(aac);
    const data=new Float32Array(2048);
    for (let i=0;i<packets+2;i++) {
      check();
      if (failure) throw failure;
      const first=i*1024-(skip-delay), start=Math.max(first,0), end=Math.min(first+1024,duration,buffer.length);
      data.fill(0);
      if (end>start) channels.forEach((plane,c)=>data.set(plane.subarray(start,end),c*1024+start-first));
      sendAudio(encoder,data,i);
      if (encoder.encodeQueueSize>=12) await space(encoder,12,wait);
    }
    await wait(encoder.flush());
    if (failure) throw failure;
    if (!audio.config?.length || audio.samples.length!==packets) throw Error('Faltan datos del audio AAC.');
    return audio;
  } finally { close(encoder); }
}

export async function preciseMovie({canvas,buffer,seconds,drawAt,check,wait,progress}) {
  const {width,height}=canvas;
  const duration=Math.round(seconds*rate), fps=25, step=rate/fps;
  const count=Math.ceil(duration/step), hd=width*height>1280*720;
  // Constrained Baseline keeps decode and presentation order identical.
  const config={codec:hd?'avc1.42E028':'avc1.42E01F',width,height,framerate:fps,
    bitrate:hd?8200000:4800000,latencyMode:'quality',avc:{format:'avc'}};
  if (!(await wait(VideoEncoder.isConfigSupported(config))).supported ||
      !(await wait(AudioEncoder.isConfigSupported(aac))).supported)
    throw Error('Este navegador no dispone de codificación H.264 y AAC.');
  check();
  const audio=await encodeAudio(buffer,duration,wait,check);
  progress(.05);
  let failure;
  const video={video:true,width,height,samples:[]};
  const encoder=new VideoEncoder({error:e=>{failure=e;},output:(chunk,meta)=>{
    if (meta.decoderConfig?.description) video.config=new Uint8Array(meta.decoderConfig.description);
    const time=video.samples.length*step;
    if (chunk.timestamp!==us(time)) failure=Error('El codificador alteró el orden de los fotogramas.');
    video.samples.push({bytes:packet(chunk),key:chunk.type==='key',time,step:Math.min(step,duration-time)});
  }});
  try {
    encoder.configure(config);
    for (let i=0;i<count;i++) {
      check();
      if (failure) throw failure;
      const t=i*step;
      await drawAt(t/rate);
      const frame=new VideoFrame(canvas,{timestamp:us(t),duration:us(Math.min(step,duration-t))});
      try { encoder.encode(frame,{keyFrame:i%fps===0}); } finally { frame.close(); }
      if (encoder.encodeQueueSize>=6) await space(encoder,6,wait);
      if (i%3===0) progress(.05+.93*(i+1)/count);
    }
    await wait(encoder.flush());
    if (failure) throw failure;
    if (!video.config?.length || video.samples.length!==count || !video.samples[0]?.key)
      throw Error('Faltan fotogramas en la exportación AVC.');
    check();
    return mux(video,audio,duration);
  } finally { close(encoder); }
}
