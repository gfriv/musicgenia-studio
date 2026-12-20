"""Reproduce the head using only independently synthesized notes and 2-D motion."""
from pathlib import Path
import os
import sys
import time
import json

sys.dont_write_bytecode = True
os.environ.update(OPENBLAS_NUM_THREADS="2", MKL_NUM_THREADS="4", OMP_NUM_THREADS="4")
import numpy as np
from encoders import N, SR, SIDE, FRAMES, WINDOW, encode

HERE = Path(__file__).parent
TMP = HERE.parents[1] / "tmp" / "mg_jepa"
TRAIN, TEST, BARS = 15, 5, 4
SEED = 370137


def synth(index):
    """Four short bars. Motion is paired with beat density, not with absolute pitch."""
    rng = np.random.default_rng(SEED + index)
    pitches = np.array([0, 3, 5, 7, 10, 12])
    root = rng.uniform(120, 230)
    base = rng.uniform(.03, .14, size=3)
    color = rng.uniform(.4, .94, size=3)
    n = rng.integers(3, 8)
    initial = rng.uniform(-1, 1, (n, 2))
    radius = rng.uniform(.1, .32, size=n)
    angles = rng.uniform(0, 2*np.pi, n)
    vel = np.stack((np.sin(angles), np.cos(angles)), axis=1)
    y,x = np.mgrid[-1:1:complex(SIDE),-1:1:complex(SIDE)]
    timbre = rng.uniform(.05, .32)
    step = int(rng.integers(3))
    tracks, clips, levels = [], [], []
    drift = 0.
    for j in range(BARS):
        if j: step = (step + int(rng.choice([-1, 0, 0, 1]))) % 3
        levels.append(step)
        notes = [3, 6, 12][step]
        # Procedurally generated plucked chord, bass thump and hi-hat transients.
        bar = np.zeros(N)
        for i in range(notes):
            pos = int(i * N / notes)
            t = np.arange(min(N - pos, int(.9 * SR))) / SR
            pitch = root * 2.**(rng.choice(pitches) / 12.)
            phase = 2*np.pi*pitch*t
            note = np.sin(phase) + timbre*np.sin(phase*2) + .1*step*np.sin(phase*3)
            note = note*np.exp(-t*(4+2*step))*(1-np.exp(-300*t))
            if i % 2 == 0:
                note += .6*np.sin(2*np.pi*(56*t+40*t*np.exp(-30*t)))*np.exp(-15*t)
            note += rng.normal(0, .09 + .08*step, len(t))*np.exp(-35*t)
            bar[pos:pos+len(t)] += note
        tracks.append((bar * (.36 / max(np.abs(bar)))).astype("float32"))
        frames = []
        speed = [.095, .46, 1.15][step] * rng.uniform(.8, 1.2)
        for f in range(FRAMES):
            frame = np.broadcast_to(base, (SIDE, SIDE, 3)).copy()
            centers = 1 - np.abs((initial + drift*vel + 1) % 4 - 2)
            for idx, (cx, cy) in enumerate(centers):
                dx,dy = np.abs(x-cx),np.abs(y-cy)
                shape = np.maximum(dx,dy) if (index+idx) % 3 == 0 else np.hypot(dx,dy)
                frame[shape < radius[idx]] = np.roll(color, idx%3)
            frames.append((255*frame).astype('uint8'))
            drift += speed / FRAMES
        clips.append(np.stack(frames))
    return np.stack(tracks), np.stack(clips), np.array(levels)


def make_data():
    TMP.mkdir(parents=True,exist_ok=True)
    audio, video, levels = zip(*(synth(i) for i in range(TRAIN+TEST)))
    frames = np.concatenate(video)
    delta = np.abs(np.diff(frames.astype("float32"),axis=1)).mean((1,2,3,4))/255.
    np.savez(TMP/'labels.npz', levels=np.stack(levels), delta=delta)
    for name,samples in [('a',np.concatenate(audio)),('v',frames)]:
        filename=TMP/(name+'.npy')
        print(f"Codificando {name}, {samples.shape}",flush=True)
        t=time.perf_counter()
        vectors=encode(name,samples,verbose=True)
        np.save(filename,vectors)
        print(f"{name} guardado, {vectors.shape}, {time.perf_counter()-t:.1f} s",flush=True)


if __name__=="__main__":
    if "--fit-only" not in sys.argv:
        make_data()
    if "--vectors" not in sys.argv:
        from head import fit
        fit(TMP, TRAIN, TEST, BARS, SEED)
