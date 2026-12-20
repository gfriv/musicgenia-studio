"""Separación real MRX de MERL por bloques solapados, con pesos comprobados."""
from pathlib import Path
import numpy as np
from scipy import signal
import torch,sys,hashlib
from audio import read,save,SR,padded,DATA
from support.mrx_source import MRX
def main(folder):
 torch.set_num_threads(3)
 w=DATA/'mrx.pth'
 with w.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()=='9cecc071c9e58afda34d1a98609a1540f61320e718bafecc4c9c1c5e3ed20a0c'
 model=MRX().eval()
 model.load_state_dict(torch.load(w,map_location='cpu',weights_only=True,mmap=True))
 x=read(folder/'input.wav');n=len(x)
 x=signal.resample_poly(x,147,160,axis=0).astype('float32')
 rate=44100;step=rate*3;pad=rate//2
 stems=np.zeros((3,2,len(x)),np.float32)
 gain=np.float32(.043/max(.004,float(np.sqrt((x*x).mean()))))
 x=np.pad(x,((pad,pad),(0,0)),mode='reflect')
 with torch.inference_mode():
  for j in range(0,len(x)-2*pad,step):
   a=torch.from_numpy(np.ascontiguousarray(x[j:j+step+2*pad].T*gain))
   b=model(a).numpy()/gain
   t=stems[:,:,j:j+step].shape[-1]
   if b.shape[-1]<t+pad:raise ValueError('Longitud de ventana MRX inválida')
   stems[:,:,j:j+t]=b[:,:,pad:pad+t]
   print(j//rate,flush=True)
 for name,y in zip(('removed','voice','fx'),stems):
  save(folder/(name+'.wav'),padded(signal.resample_poly(y.T,160,147,axis=0),n))
if __name__=='__main__':main(Path(sys.argv[1]))
