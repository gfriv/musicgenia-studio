"""Audio de proyecto, adaptación de duración y mezclas reproducibles."""
from pathlib import Path
import os, json, subprocess, re, secrets, hashlib, time, wave
import numpy as np
from scipy import signal, ndimage
import imageio_ffmpeg
ROOT=Path(__file__).resolve().parent
MEDIA=ROOT/'media'
DATA=Path(os.environ.get('LOCALAPPDATA',str(Path.home()/'.local/share')))/'MusicGenia'
CACHE=DATA/'studio-public'
CACHE.mkdir(exist_ok=True,parents=True)
FF=imageio_ffmpeg.get_ffmpeg_exe()
SR=48000
TITLES={'car':'Vértice','travel':'Extremadura','sport':'Impulso','radio':'Café Bruma','trailer':'El umbral'}
PROMPTS={
'car':'Premium automotive commercial. Powerful rising analog synth bass, layered arpeggios, electronic percussion, polished cinematic tension, bright piano motif, decisive resolving ending.',
'travel':'Warm Iberian acoustic travel documentary score. Expressive nylon guitar, soft piano, warm strings, airy organic percussion, delicate memorable motif and hopeful resolution.',
'sport':'High-energy sports advert. Punchy breakbeats, crisp drums, strong electronic bass and short orchestral accents. Rhythmic build to a victorious landing.',
'radio':'Delicate coffee radio advert background music, light syncopated jazz, brushed drums, Rhodes electric piano and upright bass. Cheerful, subtle, open space for a spoken voice.',
'trailer':'Dark orchestral sci-fi trailer, rising low strings, suspended piano notes, deep brass swells, layered cinematic drums, dramatic release and silence at the end.'}
def run(cmd,timeout=240,where=None):
 p=subprocess.run([str(x) for x in cmd],cwd=where,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 if p.returncode:raise RuntimeError(p.stderr.decode('utf-8','replace')[-550:] or 'El proceso no pudo terminar.')
 return p
def ff(*opts):
 return run([FF,'-hide_banner','-nostdin','-loglevel','error','-y','-threads','2',*opts],360).stdout
def read(p):
 with wave.open(str(p),'rb') as f:
  a=np.frombuffer(f.readframes(f.getnframes()),dtype='<i2').reshape(-1,f.getnchannels()).astype('float32')/32768
  if f.getframerate()!=SR:
   a=signal.resample_poly(a,SR,f.getframerate(),axis=0).astype('float32')
  if a.shape[1]==1:a=np.repeat(a,2,axis=1)
  return a[:,:2]
def save(p,a,sr=SR):
 a=np.ascontiguousarray(np.nan_to_num(a,copy=True)); a=np.clip(a,-1.,32767/32768)
 t=p.with_suffix('.tmp')
 with wave.open(str(t),'wb') as f:
  f.setparams((2,2,sr,0,'NONE','not compressed'));f.writeframes(np.rint(a*32768).astype('<i2').tobytes())
 os.replace(t,p)
def loadfile(p,otherwise):return json.loads(Path(p).read_text('utf-8-sig')) if Path(p).exists() else otherwise
def dump(p,d):
 t=p.with_suffix('.part'); t.write_text(json.dumps(d,ensure_ascii=False),'utf8');os.replace(t,p)
def clamp(v,lo,hi):return max(lo,min(hi,float(v)))
def length(p):
 with wave.open(str(p),'rb') as f:return f.getnframes()/f.getframerate()
def rms(a):return float(np.sqrt(np.mean(np.square(a),dtype='float64')+1e-12))
def db(v):return 20*np.log10(max(1.e-6,float(v)))
def scaled(x,level,peak=.77):
 return x*np.float32(min(10**(level/20)/max(1e-5,rms(x)),peak/max(.00001,float(np.abs(x).max()))))
def padded(a,n):
 if len(a)>=n:return a[:n].copy()
 return np.pad(a,((0,n-len(a)),(0,0)))
def edges(x,t=.035):
 n=min(len(x)//2,int(SR*t))
 if n:
  e=(.5-.5*np.cos(np.linspace(0,np.pi,n,dtype=np.float32)))[:,None]
  x[:n]*=e;x[-n:]*=e[::-1]
 return x
def envelope(n,points):
 t=np.arange(0,n,128)
 a=np.interp(t,[p[0]*SR for p in points],[p[1] for p in points])
 return np.interp(np.arange(n,dtype='float32'),t,a).astype('float32')[:,None]
def transcode(src,target,dur=180):
 ff('-protocol_whitelist','file,pipe','-i',src,'-t',str(dur),'-vn','-ar','48000','-ac','2','-c:a','pcm_s16le',target)
def movie(src,target,dur=180,quick=False):
 ff('-protocol_whitelist','file,pipe','-i',src,'-t',str(dur),'-an','-vf','scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25','-c:v','libx264','-threads','2','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',target)
def probe(src):
 cmd=subprocess.run([FF,'-hide_banner','-protocol_whitelist','file,pipe','-i',str(src)],capture_output=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 s=cmd.stderr.decode('utf8','replace');m=re.search(r'Duration: (\d+):(\d+):([\d.]+)',s)
 return ((int(m[1])*3600+int(m[2])*60+float(m[3])) if m else 0,'Audio:' in s,'Video:' in s)
def moments(p,d):
 buf=ff('-i',p,'-an','-vf','fps=5,scale=48:27,format=gray','-f','rawvideo','-')
 a=np.frombuffer(buf,np.uint8).reshape(-1,1296).astype('float32')
 if len(a)<5:return [0]
 dif=np.mean(np.abs(np.diff(a,axis=0)),1)
 peaks=signal.find_peaks(dif,distance=6,prominence=max(3,np.median(dif)*1.5))[0]
 return [0]+sorted([round((i+1)/5,2) for i in sorted(peaks,key=lambda i:-dif[i])[:max(2,int(d/3))] if 1<(i+1)/5<d-1])
def video_cut(src,path,target,orig):
 # Recorte central. Se conservan el arranque y el cierre en sus posiciones relativas.
 if target>=orig-.035:return src
 n=round(target*25);split=round(n*.52);tail=round(orig*25)-(n-split)
 if not path.exists():
  vf=f'[0:v]trim=end_frame={split},setpts=PTS-STARTPTS[a];[0:v]trim=start_frame={tail}:end_frame={round(orig*25)},setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1:a=0[v]'
  ff('-i',src,'-filter_complex',vf,'-map','[v]','-an','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-crf','18','-threads','2','-movflags','+faststart',path)
 return path
def cut_track(x,d,orig):
 n=round(d*SR)
 if d>=orig-.035:return padded(x,n)
 mid=round(round(round(d*25)*.52)*SR/25)
 a=padded(x,int(round(orig*SR)))
 return np.concatenate([edges(a[:mid].copy(),.012),edges(a[-(n-mid):].copy(),.012)])
def ticks(shots,d,orig):
 split=round(round(d*25)*.52)/25
 a=[s if s<split else s-orig+d for s in shots if s<split or s>=split+orig-d]
 if d<orig-.035:a.append(split)
 return sorted(set(float(round(k,2)) for k in a if 0<=k<d))
def voice_and_fx(style,d,alt=False):
 n=round(d*SR);voice=np.zeros((n,2),'f');fx=np.zeros_like(voice)
 ix=[0,1,2,3] if d>=23 else ([0,2,3] if d>=14 else ([0,3] if d>=10 else [3]))
 clips=[]
 for i in ix:
  if alt and style=='radio' and i==3:i=4
  a=read(MEDIA/f'{style}{i}.wav')
  z=np.flatnonzero(np.abs(a[:,0])>.002)
  if z.size:a=a[max(0,z[0]-400):z[-1]+800]
  clips.append(edges(scaled(a,-19,.72),.007))
 while sum(map(len,clips))>n-.4*SR and len(clips)>1:clips.pop(0)
 gap=max(.08*SR,(n-sum(map(len,clips)))/(len(clips)+1))
 offset=gap*.9
 for a in clips:
  j=int(offset);chunk=a[:max(0,n-j)]
  if len(chunk):voice[j:j+len(chunk)]=chunk
  offset+=gap+len(a)
 rng=np.random.default_rng(133+len(style))
 def effect(at,signal1,pan):
  j=int(at*SR);u=signal1[:n-j]
  fx[j:j+len(u)]+=u[:,None]*np.array([np.sqrt(1-pan),np.sqrt(pan)])
 for j,t0 in enumerate([.17*d,.49*d,.79*d]):
  t=np.arange(int(SR*min(1.7,d*.13)))/SR
  env=np.sin(np.linspace(0,np.pi,len(t)))**2
  noise=rng.standard_normal(len(t))
  if style=='travel':
   for f in [1760,2140]:
    s=t[:int(.19*SR)];effect(t0+(f-1760)*.00057,np.sin(np.pi*s/.19)**2*np.sin(2*np.pi*(f*s+1750*s*s))*.031,.7-j*.2)
  elif style=='sport':
   effect(t0,.27*np.exp(-13*t)*np.sin(2*np.pi*(54*t+2*(1-np.exp(-36*t))))+noise*.09*np.exp(-45*t),.5)
  elif style=='radio':
   effect(t0,.036*(np.sin(2*np.pi*911*t)+np.sin(2*np.pi*1440*t))*np.exp(-8*t),.4)
  else:
   low=signal.sosfilt(signal.butter(2,510,fs=SR,output='sos'),noise)
   effect(t0,env*(.19*low+.039*np.sin(2*np.pi*(47*t+(42 if style=='car' else 12)*t*t))),.24+j*.26)
 return voice,fx
def peaks(x,n=400):
 step=max(1,len(x)//n);v=np.max(np.abs(x[:step*n].reshape(n,-1)),axis=1)
 return np.round(100*(v/max(.025,float(v.max())))**.67).astype(int).tolist()
def ducking(voice):
 # Medir en ventanas de diez milisegundos. Anticipación y salida suavizada.
 N=len(voice);m=(N+479)//480
 s=padded(voice,m*480).reshape(m,-1)
 e=np.sqrt((s*s).mean(1)+1e-12)
 raw=np.clip((20*np.log10(e)+49)/23,0,1)
 v=ndimage.gaussian_filter1d(ndimage.maximum_filter1d(raw,size=27),5)
 return np.interp(np.arange(N,dtype=np.float32),np.arange(m)*480+240,v).astype('float32')[:,None]
def loudness(x):
 # ITU BS.1770, estéreo 48 kHz, filtrado K y compuerta de 400 ms.
 f=signal.sosfilt(np.array([[1.53512485958697,-2.69169618940638,1.19839281085285,1,-1.69065929318241,.73248077421585],[1,-2,1,1,-1.99004745483398,.99007225036621]],np.float32),x,axis=0)
 f=f[:(len(f)//4800)*4800].reshape(-1,4800,2)
 e=np.convolve(np.sum(np.mean(f*f,axis=1),axis=1),[.25]*4,'valid')
 e=e[e>10**((-70+.691)/10)]
 if len(e)==0:return -80.
 return float(-.691+10*np.log10(np.mean(e[e>=np.mean(e)*.1])))
def mixdown(music,voice,fx,duck,st,reference=False):
 gain=10**(float(st.get('gain',0))/20)
 if reference:
  m=music*gain*10**(-duck*4/20)
 else:
  m=music*gain*10**(-duck*float(st['duck'])/20)
  for a,b,g in st.get('automation',[]):
   n=len(m)
   s,t=max(0,round(a*SR)),min(n,round(b*SR))
   if t>s:
    shape=edges(np.ones((t-s,1),'f'),min(.26,(t-s)/3))
    m[s:t]*=10**(shape*g/20)
 if st.get('musicOff'):m*=0
 x=m+voice+fx
 peak=float(np.max(np.abs(x)))
 if peak>.986:
  b=np.abs(x)>.89;x[b]=np.sign(x[b])*(.89+.10*np.tanh((np.abs(x[b])-.89)/.1))
 mask=duck[:,0]>.4
 gap=round(db(rms(voice[mask]))-db(rms(m[mask])),1) if mask.any() and rms(m[mask])>.0001 else None
 return x,m,dict(lufs=round(loudness(x),2),peak=round(db(np.max(np.abs(x))),1),gap=gap)


