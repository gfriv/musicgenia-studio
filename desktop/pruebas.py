"""Pruebas reproducibles sobre los cinco ejemplos. Sin acceso a Internet."""
import os
os.environ['PYTHONUTF8']='1'
from studio import *
def verify():
 evidence={}
 for key in TITLES:
  r=render(dict(key=key));a,b=r['A'],r['B']
  for m in (a,b):
   f=valid(m['id'])/'mix.wav';assert length(f)==30 and m['stats']['peak']<0
  if key!='radio':assert probe(MEDIA/(key+'.mp4'))==(30.,False,True)
  evidence[key]=dict(reference=a['stats'],studio=b['stats'])
  print(key,evidence[key],flush=True)
 car={'key':'car'}
 for duration in (30,15):
  r=render(dict(**car,duration=duration))
  video=export(r['B']['id'],'video')
  d,sound,image=probe(video);assert abs(d-duration)<.06 and sound and image
  if duration==15:evidence['short']=r['B']['stats']
 r=render(car)
 for j,(a,b) in enumerate([(21,30),(6,11)]):
  modified=render(dict(**car,edits=[[a,b,j+1]]))
  for stem in ('mix.wav','music.wav','voice.wav','fx.wav'):
   orig=read(valid(r['B']['id'])/stem)
   cut=read(valid(modified['B']['id'])/stem)
   assert np.array_equal(orig[:a*SR],cut[:a*SR]) and np.array_equal(orig[b*SR:],cut[b*SR:])
   if stem in ('voice.wav','fx.wav'):assert np.array_equal(orig,cut)
   else:assert not np.array_equal(orig[a*SR:b*SR],cut[a*SR:b*SR])
  print('Edición localizada verificada',a,b,flush=True)
 long=render(dict(key='radio',alt=True));standard=render(dict(key='radio'))
 assert not np.array_equal(read(valid(long['B']['id'])/'voice.wav'),read(valid(standard['B']['id'])/'voice.wav'))
 opt=render(dict(**car,engine='ace'))
 evidence['ace']=opt['B']['stats']
 assert length(MEDIA/'ace-car.wav')==30
 assert opt['B']['peaks'][0]!=r['B']['peaks'][0]
 print('ACE y segunda toma de voz verificadas',flush=True)
 with app.test_client() as c:
  assert c.post('/api/render',base_url=URL,json=car).status_code==403
  assert c.post('/api/generate',base_url=URL,json=dict(**car,cloud=True),headers={'X-Studio':'local'}).status_code==422
 return evidence
if __name__=='__main__':
 os.environ.pop('MUSICGENIA_MODAL_ZERO',None)
 dump(CACHE/'pruebas.json',verify())

