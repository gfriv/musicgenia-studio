"""MusicGenia | Servidor de estudio local y recetas de edición."""
import os
for k in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS','NUMEXPR_NUM_THREADS'):os.environ[k]='1'
from audio import *
from flask import Flask,request,send_from_directory,abort,jsonify
from werkzeug.exceptions import HTTPException
from score import compose
import sys,threading,traceback,webbrowser,urllib.request,shutil,zipfile
from contextlib import contextmanager
app=Flask(__name__,static_folder='web',static_url_path='/web')
app.config.update(MAX_CONTENT_LENGTH=750*1024**2)
PORT=8738
HOST=f'127.0.0.1:{PORT}'
URL='http://'+HOST
lock=threading.Lock()
ACE=DATA/'acebin/ace-synth.exe'
GRAN=DATA/'text/bin/llama-cli.exe'
@contextmanager
def worker():
 if not lock.acquire(False):raise ValueError('Hay otro proceso de audio en marcha. Espera a que termine.')
 try:yield
 finally:lock.release()

@app.before_request
def local():
 if request.host!=HOST or (request.method=='POST' and (request.headers.get('Origin',URL)!=URL or request.headers.get('X-Studio')!='local')):abort(403)
@app.after_request
def secure(res):
 res.headers['X-Content-Type-Options']='nosniff'
 res.headers['Content-Security-Policy']="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'"
 res.headers['Cache-Control']='no-store' if request.path.startswith('/api') else 'no-cache'
 return res
@app.errorhandler(Exception)
def errors(e):
 if isinstance(e,HTTPException):return jsonify(error='Petición no válida o archivo demasiado grande.'),e.code
 if not isinstance(e,ValueError):traceback.print_exc()
 return jsonify(error=str(e)[:480] if isinstance(e,(ValueError,RuntimeError)) else 'No se pudo completar la edición. Revisa los archivos de entrada.'),422
@app.get('/')
def home():return send_from_directory(ROOT/'web','index.html')
@app.get('/media/<name>')
def media(name):return send_from_directory(MEDIA,name,conditional=True)
def valid(k):
 if not re.fullmatch('[a-f0-9]{20}',str(k)):raise ValueError('Identificador no válido.')
 return CACHE/k
@app.get('/data/<key>/<name>')
def data(key,name):
 if 'dl' in request.args:
  if name not in ('mix.wav','master.mp4','pistas.zip'):abort(404)
  title=re.sub(r'[^a-zA-Z0-9À-ÿ_-]','_',request.args.get('dl','MusicGenia'))[:96]
  return send_from_directory(valid(key),name,as_attachment=True,download_name=title+Path(name).suffix)
 if Path(name).suffix not in ('.wav','.mp4','.zip','.jpg','.json'):abort(404)
 return send_from_directory(valid(key),name,conditional=True)
def href(p):
 return '/media/'+p.name if p.parent==MEDIA else '/data/'+p.parent.name+'/'+p.name
def unique(*keys):
 h=hashlib.sha256(json.dumps(keys,sort_keys=True).encode()).hexdigest()[:20]
 p=CACHE/h;p.mkdir(exist_ok=True);return p
def project(key):
 if key in TITLES:return dict(key=key,title=TITLES[key],duration=30,style=key,shots=loadfile(MEDIA/'shots.json',{}).get(key,[0]),video=key!='radio',mode='demo')
 j=loadfile(valid(key)/'project.json',None)
 if not j:raise ValueError('No se encuentra el proyecto local.')
 return j
def norm(opts):
 p=project(opts['key']);orig=p['duration']
 d=round(clamp(opts.get('duration',orig),min(5,orig),orig),2)
 start=clamp(opts.get('start',d*.7),0,d-.25)
 end=clamp(opts.get('end',d),start+.25,d)
 st=dict(key=p['key'],duration=d,start=start,end=end,style=p['style'],engine=opts.get('engine','score'),seed=int(clamp(opts.get('seed',51),1,999999)),energy=int(clamp(opts.get('energy',65),0,100)),gain=clamp(opts.get('gain',0),-24,8),duck=clamp(opts.get('duck',11),0,24),lift=clamp(opts.get('lift',0),-18,8),alt=bool(opts.get('alt')),edits=[])
 st['automation']=[]
 for x in opts.get('automation',[])[-30:]:
  a=clamp(x[0],0,d);b=clamp(x[1],0,d);g=clamp(x[2],-18,8)
  if b>a and g!=0:st['automation'].append([a,b,g])
 if st['lift'] and not st['automation']:st['automation']=[[start,end,st['lift']]]
 for ch in ['voiceOff','musicOff','fxOff']:st[ch]=bool(opts.get(ch))
 for x in opts.get('edits',[])[-20:]:
  a=clamp(x[0],0,d);b=clamp(x[1],0,d)
  if b>a:st['edits'].append([a,b,int(clamp(x[2],1,3))])
 return st,p
def parts(st,p):
 d=st['duration'];orig=p['duration'];key=p['key'];demo=p['mode']=='demo'
 folder=unique('premix5',key,d,st['alt'])
 src=MEDIA/(key+'.mp4') if demo else valid(key)/'image.mp4'
 video=video_cut(src,folder/'film.mp4',d,orig) if p['video'] else None
 if not (folder/'fx.wav').exists():
  if demo:v,f=voice_and_fx(key,d,st['alt'])
  else:
   v,f=[cut_track(read(valid(key)/(k+'.wav')),d,orig) for k in ['voice','fx']]
  save(folder/'voice.wav',v);save(folder/'fx.wav',f)
 return folder,video,ticks(p['shots'],d,orig)
def score(st,p,shots,variation=0,base=False):
 style=st['style'];d=p['duration'] if base else st['duration']
 seed=51 if base else st['seed'];energy=65 if base else st['energy']
 s=[] if base else shots[1:]
 path=unique('score6' if style=='car' else 'score5',style,d,seed,energy,variation,s)/'piece.wav'
 if not path.exists():
  song=compose(style,d,energy/100,seed,variation,s)
  save(path,scaled(song,-18,.83))
 return read(path)
def external(st,p):
 engine=st['engine']
 if engine=='track' and p.get('track'):return valid(p['key'])/'track.wav'
 if engine=='ace' and p['key']=='car':return MEDIA/'ace-car.wav'
 if engine.startswith('gen-'):return valid(engine[4:])/'generated.wav'
 raise ValueError('Elige otra fuente musical.')
def instrumental(st,p,shots,baseline=False):
 d=st['duration'];n=round(d*SR)
 if baseline:
  if p.get('track'):a=scaled(read(valid(p['key'])/'track.wav'),-18,.83)
  else:a=score(st,p,shots,base=True)
  return edges(padded(a,n),.18)
 if st['engine']=='score':a=score(st,p,shots)
 else:
  x=scaled(read(external(st,p)),-18,.83);dl=len(x)/SR
  a=edges(cut_track(x,d,dl) if dl>=d else padded(x,n),.14)
 for start,end,idx in st['edits']:
  b=score(st,p,shots,idx);a=splice(a,b,start,end)
 return a
def splice(a,b,start,end):
 x,y=round(start*SR),round(end*SR)
 if y<=x:return a
 u=edges(np.ones((y-x,1),'f'),min(.34,(end-start)*.25))
 if y==len(a):u[len(u)//2:]=1.
 a[x:y]=a[x:y]*(1-u)+b[x:y]*u
 return a
def mix(st,p,folder,video,shots,tag='B',candidate=None):
 ref=tag=='A'
 base=dict(key=st['key'],duration=st['duration'],alt=st['alt'],voiceOff=st['voiceOff'],musicOff=st['musicOff'],fxOff=st['fxOff']) if ref else st
 out=unique('mix10',base,tag,str(candidate),shots)
 meta=out/'meta.json'
 if meta.exists() and (out/'mix.wav').exists():return loadfile(meta,None)
 v,f=[read(folder/(i+'.wav')) for i in ['voice','fx']]
 if st['voiceOff']:v*=0
 if st['fxOff']:f*=0
 song=read(candidate) if candidate else instrumental(st,p,shots,ref)
 x,m,stats=mixdown(song,v,f,ducking(v),base,ref)
 for name,a in [('mix',x),('music',m),('voice',v),('fx',f)]:save(out/(name+'.wav'),a)
 info=dict(id=out.name,url=href(out/'mix.wav'),video=href(video) if video else None,stats=stats,peaks=[peaks(a,700) for a in (m,v,f)],state=st,tag=tag,shots=shots)
 dump(meta,info);return info
def render(opts):
 st,p=norm(opts);folder,vid,shots=parts(st,p)
 a=mix(st,p,folder,vid,shots,'A')
 b=mix(st,p,folder,vid,shots)
 return dict(A=a,B=b,project=p,ace=ACE.exists(),granite=GRAN.exists(),sample=(MEDIA/'ace-car.wav').exists(),modal=os.getenv('MUSICGENIA_MODAL_ZERO')=='1' and (ROOT/'cloud.py').exists())
@app.post('/api/render')
def api_render():
 with worker():return jsonify(render(request.json))
@app.post('/api/lab')
def lab():
 with worker():
  st,p=norm(request.json);folder,vid,shots=parts(st,p)
  if st['musicOff']:raise ValueError('Activa la pista de música antes del análisis.')
  path=unique('jepa7' if st['style']=='car' else 'jepa6',st,shots)
  if not loadfile(path/'scores.json',{}).get('real') or 'emphasis' not in loadfile(path/'scores.json',{}):
   a=instrumental(st,p,shots);save(path/'v0.wav',a)
   for i in (1,2):
    b=score(st,p,shots,i);save(path/f'v{i}.wav',splice(a.copy(),b,st['start'],st['end']))
   run([sys.executable,ROOT/'jepa.py',vid or '-',path],1800,ROOT)
  r=loadfile(path/'scores.json',{})
  if not r.get('real'):raise ValueError('No se ha podido validar la inferencia JEPA. '+str(r.get('details','')))
  versions=[mix(st,p,folder,vid,shots,'C',path/f'v{i}.wav') for i in range(3)]
  return jsonify(report=r,versions=versions)


@app.post('/api/upload')
def upload():
 with worker():
  folder=unique('upload',secrets.token_hex(12));names={};src={}
  style=request.form.get('style','car')
  if style not in TITLES:raise ValueError('Estilo desconocido.')
  for k in ['source','voice','fx','track']:
   f=request.files.get(k)
   if not f or not f.filename:continue
   ext=Path(f.filename).suffix.lower()
   if ext not in ('.wav','.mp3','.aac','.flac','.m4a','.mp4','.mov','.webm','.mkv','.ogg'):raise ValueError('Formato no admitido. Prueba MP4, MOV, WAV o MP3.')
   src[k]=folder/('src-'+k+ext);f.save(src[k]);names[k]=Path(f.filename).stem[:56]
  if not src:raise ValueError('Elige al menos una pista o un vídeo.')
  first=next(iter(src));orig,sound,video=probe(src[first])
  video=video and first=='source' and src[first].suffix in ('.mp4','.mov','.mkv','.webm')
  if orig<5:raise ValueError('La pieza debe durar al menos 5 segundos y ser legible.')
  d=round(min(orig,60)*25)/25
  mode=request.form.get('mode','stems')
  if mode not in ('stems','clean','separate'):raise ValueError('Indica el tipo de audio.')
  if video:
   movie(src[first],folder/'image.mp4',d)
   ff('-ss',str(d*.3),'-i',folder/'image.mp4','-frames:v','1','-vf','scale=320:180',folder/'thumb.jpg')
  if first=='source' and sound and mode!='stems':
   transcode(src[first],folder/'input.wav',d)
   if mode=='separate':
    run([sys.executable,ROOT/'isolate.py',folder],1200,ROOT)
    shutil.copyfile(folder/'removed.wav',folder/'track.wav')
   else:shutil.copyfile(folder/'input.wav',folder/'voice.wav')
  if first=='source' and not video and mode=='stems' and 'voice' not in src:src['voice']=src[first]
  for k in ('voice','fx','track'):
   fn=folder/(k+'.wav')
   if k in src:transcode(src[k],fn,d)
   if not fn.exists() and k!='track':save(fn,np.zeros((int(d*SR),2),'f'))
  p=dict(key=folder.name,title=names[first],duration=d,original=orig,mode=mode,style=style,video=video,track=(folder/'track.wav').exists(),separated=(folder/'removed.wav').exists(),shots=moments(folder/'image.mp4',d) if video else [0])
  dump(folder/'project.json',p);return jsonify(p)
@app.post('/api/assistant')
def assistant():
 with worker():
  from granite import classify
  st,p=norm(request.json['state'])
  return jsonify(actions=classify(str(request.json['text'])[:500],st))
@app.post('/api/generate')
def generate():
 with worker():
  st,p=norm(request.json);seed=secrets.randbelow(999999)+1
  folder=unique('generated',seed,secrets.token_hex(5))
  dest=folder/'generated.wav'
  caption=PROMPTS[st['style']]+' '+str(request.json.get('caption',''))[:350]+' Instrumental only, no vocals.'
  duration=max(10,round(st['duration']))
  bpm={'car':120,'travel':92,'sport':138,'trailer':98,'radio':108}[st['style']]
  recipe=dict(caption=caption,duration=duration,bpm=bpm,seed=seed)
  if request.json.get('cloud'):
   if os.getenv('MUSICGENIA_MODAL_ZERO')!='1':raise ValueError('La nube está desactivada para evitar cargos.')
   dump(folder/'request.json',recipe)
   run([sys.executable,ROOT/'cloud.py',folder/'request.json',dest],1500,ROOT)
  else:
   if not ACE.exists():raise ValueError('Faltan los archivos de ACE-Step en el equipo.')
   recipe.update(synth_model='acestep-v15-turbo-Q4_K_M.gguf',lyrics='[Instrumental]',keyscale='D minor',timesignature='4',vocal_language='en',inference_steps=8,guidance_scale=1,shift=3)
   dump(folder/'track.json',recipe)
   run([ACE,'--models',DATA/'ace','--device','CPU','--request','track.json','--vae-chunk','256','--vae-overlap','32'],2400,folder)
   transcode(folder/'track0.mp3',dest,duration)
  if length(dest)<4 or rms(read(dest))<1e-5:raise ValueError('No se pudo obtener audio válido.')
  return jsonify(engine='gen-'+folder.name,caption=caption,seed=seed)
def export(key,kind):
 folder=valid(key);meta=loadfile(folder/'meta.json',None)
 if not meta:raise ValueError('Primero prepara una versión.')
 if kind=='video':
  if not meta['video']:raise ValueError('Esta pieza es solo de audio.')
  path=folder/'master.mp4'
  if not path.exists():
   x=meta['video'].split('/');video=MEDIA/x[-1] if x[1]=='media' else valid(x[2])/x[-1]
   ff('-i',video,'-i',folder/'mix.wav','-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','256k','-movflags','+faststart','-shortest',folder/'temp.mp4')
   os.replace(folder/'temp.mp4',path)
 elif kind=='stems':
  path=folder/'pistas.zip'
  with zipfile.ZipFile(folder/'new.zip','w') as archive:
   for item in ['music.wav','voice.wav','fx.wav','mix.wav','meta.json']:archive.write(folder/item,item)
   if meta['state']['key'] in TITLES:archive.write(MEDIA/'credits.md','creditos.md')
  os.replace(folder/'new.zip',path)
 elif kind=='audio':path=folder/'mix.wav'
 else:raise ValueError('Formato no admitido.')
 return path
@app.post('/api/export')
def api_export():
 with worker():
  path=export(request.json['id'],request.json['kind'])
  return jsonify(url=href(path))
@app.get('/api/ping')
def ping():return jsonify(app='musicgenia-local-1')
if __name__=='__main__':
 if '--open' in sys.argv:
  try:
   with urllib.request.urlopen(URL+'/api/ping',timeout=1) as r:
    if 'musicgenia-local-1' in r.read().decode():webbrowser.open(URL);sys.exit()
  except Exception:pass
  threading.Timer(1.3,lambda:webbrowser.open(URL)).start()
 app.run(host='127.0.0.1',port=PORT,debug=False,threaded=True,use_reloader=False)

