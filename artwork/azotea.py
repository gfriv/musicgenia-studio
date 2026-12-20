"""Render the three original, sample-free Azotea Club instrumentals.
Run from the repository root with NumPy, SciPy and imageio-ffmpeg installed.
"""
from pathlib import Path
import subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
import imageio_ffmpeg as ff

R = 48000
T = 2*np.pi
def filt(x, f, mode='low'):
    return sosfilt(butter(2, f, mode, fs=R, output='sos'), x)

def track(idx, bpm, name, chords, hook):
    rng = np.random.default_rng(128 + idx)
    beat = 60/bpm
    n = R*16
    kit, band, send = np.zeros((3, n, 2))
    def t(d):
        return np.arange(round(d*R))/R
    def noise(u):
        return rng.standard_normal(len(u))
    def add(bus, b, x, pan=0, fx=0):
        i = round(b*beat*R)
        if i >= n: return
        y = x[:n-i,None] * np.sqrt([1-pan,1+pan])
        bus[i:i+len(y)] += y
        send[i:i+len(y)] += y*fx
    def note(m, u):
        return T*440*2**((m-69)/12)*u
    def env(u, a, r):
        return np.minimum(1, np.minimum(u/a, (u[-1]-u)/r))
    def lead(m, b, d, g, pan):
        u = t(d*beat+.22)
        p = note(m, u)*(1-.005*np.exp(-30*u))+.04*np.sin(34*u)
        if idx==0:
            s=np.sin(p+.9*np.exp(-14*u)*np.sin(2*p))+.23*np.sin(2.003*p)+.14*np.sin(3*p)
        elif idx==1:
            s=.68*np.sin(p)+.42*np.sin(1.007*p)+.29*np.sin(p*2)+.18*np.sin(p*3.009)
        else:
            s=np.sin(p+.8*np.exp(-8*u)*np.sin(3.003*p))+.36*np.sin(p*2.002)
        x=g*s*env(u,.006,.22)*np.exp(-u*2.6)
        add(band,b,x,pan,.51)
        add(band,b+.75,x*.21,-pan-.15,.32)
        add(band,b+1.5,x*.095,.52)
    u=t(.47)
    kick=np.tanh(1.55*np.sin(T*(48*u+1.6*(1-np.exp(-53*u))+.32*(1-np.exp(-390*u))))*np.exp(-u*9))
    kick+=.24*filt(noise(u),6000,'high')*np.exp(-360*u)
    kick*=env(u,.00045,.05)
    u=t(.31)
    clap=filt(noise(u),[950,10000],'band')*sum(np.where(u>=delay,np.exp(-(u-delay)*k),0) for delay,k in [(0,170),(.011,180),(.021,25)])
    clap=clap*.22+.18*np.sin(T*(186*u+.6*(1-np.exp(-65*u))))*np.exp(-23*u)
    u=t(.23)
    hat=filt(noise(u),8200,'high')
    for bar in range(8):
        root,*keys=chords[bar%len(chords)]
        b=4*bar
        for off in [[0,1,2,3],[0,1,2,3],[0,1.75,2.5]][idx]:
            if (bar==3 and off>=3) or (bar==7 and off>1.5): continue
            add(kit,b+off,kick*[.75,.71,.67][idx])
        for off in [1,3]:
            if bar==7 and off==3:continue
            add(kit,b+off+.009,clap*[.86,.95,.7][idx],.03,.18)
        for j in range(16):
            if (bar==7 and j>6) or (bar==3 and j>=12):continue
            v=([.04,.037,.13,.055] if idx!=2 else [.1,.02,.08,.048])[j%4]
            add(kit,b+j/4+(.04 if j%2 else 0),v*hat*np.exp(-u*(22 if j%4==2 else 82)),rng.uniform(-.53,.53))
        for off,d,pitch in [[(0,.66,0),(.75,.45,12),(1.5,.38,0),(2,.62,0),(2.75,.36,7),(3.5,.36,12)],
                            [(.5,.46,0),(1.5,.46,0),(2.5,.46,0),(3.5,.46,0)],
                            [(0,1.43,0),(1.75,.55,7),(2.5,1.1,0)]][idx]:
            if bar==7 and off>1.5:continue
            x=t(beat*d)
            p=note(root+pitch,x)
            bass=np.tanh(1.26*np.sin(p)+.33*np.sin(2*p)+.14*np.sin(3*p))
            add(band,b+off,.39*bass*env(x,.005,.046)*np.exp(-1.72*x))
        for off,d in [[(.5,.45),(1.25,.25),(2.5,.26),(3.25,.6)],
                      [(0,2.7),(3,.7)],[(0,1.2),(1.5,1.2),(2.75,.86)]][idx]:
            if bar==7 and off>1: continue
            x=t(beat*d+.19)
            for k,key in enumerate(keys):
                p=note(key,x)
                s=np.sin(p+(.86+idx*.3)*np.sin(2*p)*np.exp(-11*x))+.31*np.sin(p*1.005)+.16*np.sin(p*3.003)
                if idx==1:s+=.5*(2*((p/T)%1)-1)
                add(band,b+off+.009*k,.094*env(x,.009,.19)*np.exp(-1.47*x)*s,(-1)**k*.59,.44)
        for off,m,d in hook[bar%2]:
            if bar==7 and off>1:continue
            lead(m+(12 if bar==5 else 0),b+off,d,.105 if bar<2 else .153,.13 if off<2 else -.2)
    for when in (4,8,12):
        x=t(.95)
        whoosh=filt(noise(x),[1800,9500],'band')
        add(kit,(when-.95)/beat,whoosh*.083*x**3*env(x,.01,.03),.2,.35)
        add(kit,when/beat,.115*whoosh*np.exp(-4.3*x),-.2,.54)
    for k in range(2):
        x=t(1.42)
        ir=filt(noise(x),[500,6500],'band')*np.exp(-4.7*x)*env(x,.022,.1)
        band[:,k]+=.51*fftconvolve(send[:,k],ir/np.linalg.norm(ir))[:n]
    x=t(16)
    band*= (1-.61*np.exp(-18*(x%beat)))[:,None]
    mix=np.tanh((kit+band)*1.25)*env(x,.001,.65)[:,None]
    mix*=.93/np.max(np.abs(mix))
    subprocess.run([ff.get_ffmpeg_exe(),'-loglevel','error','-y','-f','f32le','-ar',str(R),'-ac','2','-i','-',
        '-b:a','192k',str(Path('docs/media')/(name+'.mp3'))], input=mix.astype('<f4').tobytes(),check=True)
    print(name, bpm, round(20*np.log10(np.std(mix)),1), flush=True)

if __name__=='__main__':
    track(0,120,'brava',[(38,53,57,60,64),(34,53,57,62,65),(41,53,57,60,67),(36,52,55,60,62)],
          [[(0,69,.65),(.75,72,.25),(1.5,74,.65),(2.75,72,.28),(3.25,69,.61)],
           [(.5,65,.58),(1.25,69,.25),(1.75,67,.67),(3,64,.78)]])
    track(1,120,'ultramar',[(33,52,55,60,64),(41,53,57,60,64),(36,52,55,60,64),(43,50,55,59,62)],
          [[(0,76,1.2),(1.5,79,.44),(2,76,.58),(3.5,72,.26)],[(0,69,1.4),(2.5,67,1)]])
    track(2,90,'luz-baja',[(36,51,55,58,62),(41,53,56,60,63),(34,50,53,56,60),(39,50,55,58,62)],
          [[(0,67,1.31),(1.75,70,.46),(2.5,74,.65)],[(.5,72,.55),(1.25,68,1.14),(3,67,.46)]])
