"""Rank three local music candidates. Usage: python jepa.py <video.mp4|-> <folder>."""
import os
import sys
import time
import json
import subprocess
from pathlib import Path
import wave

sys.dont_write_bytecode = True
for var in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[var] = os.environ.get("MUSICGENIA_THREADS", "4")
import numpy as np
from lab.encoders import N, SIDE, FRAMES, WINDOW, weights
from lab.head import HEAD, continuity


def read_music(file):
    with wave.open(str(file), "rb") as f:
        if f.getsampwidth() != 2 or f.getnchannels() != 2 or f.getframerate() != 48000:
            raise ValueError(f"{file.name}: el formato debe ser PCM16 estéreo a 48 kHz.")
        if not 5*48000 <= f.getnframes() <= 60*48000:
            raise ValueError(f"{file.name}: se requieren entre 5 y 60 segundos de música.")
        raw = np.frombuffer(f.readframes(f.getnframes()), dtype="<i2")
        if len(raw) != 2*f.getnframes():
            raise ValueError(file.name + ": audio incompleto")
    mono = raw.reshape(-1, 2).mean(axis=1, dtype="float32") / 32768.
    # 3:1 decimation. Windowed low-pass, normalized to unity DC gain.
    kernel = np.sinc(.31*np.arange(-48,49)) * np.hanning(97)
    filtered = np.convolve(mono, (kernel/kernel.sum()).astype("float32"), mode="same")
    track = filtered[::3]
    starts = np.linspace(0,len(track)-N, int(np.ceil(len(track)/N))).round().astype(int)
    segments = np.stack([track[t:t+N] for t in starts])
    return segments, float((np.abs(raw.astype('int32')) >= 32765).mean()), len(mono)


def read_frames(video, bars, duration):
    import imageio_ffmpeg
    vf = (f"fps={FRAMES/WINDOW},scale={SIDE}:{SIDE}:force_original_aspect_ratio=increase:"
          f"flags=bilinear,crop={SIDE}:{SIDE}")
    cmd = [imageio_ffmpeg.get_ffmpeg_exe(), "-nostdin", "-v", "error", "-threads", "2",
           "-protocol_whitelist", "file,pipe", "-i", str(video.resolve()), "-an", "-sn",
           "-filter_threads", "1", "-vf", vf, "-frames:v", str(bars*FRAMES), "-pix_fmt", "rgb24",
           "-f", "rawvideo", "pipe:1"]
    out = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60,
                         creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
    frames = np.frombuffer(out.stdout, dtype="uint8").reshape(-1,SIDE,SIDE,3)
    if out.returncode or len(frames) < FRAMES:
        raise ValueError("No se pudo leer al menos una ventana de vídeo")
    expected = round(duration*FRAMES/WINDOW)
    used = bars if len(frames) >= expected else len(frames)//FRAMES
    starts = np.linspace(0,min(expected,len(frames))-FRAMES,used).round().astype(int)
    frames = np.stack([frames[i:i+FRAMES] for i in starts])
    movement = np.abs(np.diff(frames.astype("float32"), axis=1)).mean(axis=(1,2,3,4))/255.
    return frames, movement, starts


def visual_emphasis(frames, starts, vectors):
    """Localize sustained action within visually distinctive time windows."""
    if vectors is None or len(vectors) < 2:
        return []
    # Contrast between adjacent JEPA representations, before joining the music.
    z = vectors / np.maximum(np.linalg.norm(vectors,axis=1,keepdims=True),1e-8)
    novelty = np.linalg.norm(np.diff(z,axis=0),axis=1)
    contrast = .5 * (np.r_[novelty[0],novelty] + np.r_[novelty,novelty[-1]])
    contrast /= max(float(np.max(contrast)),1e-6)

    # Evaluate changes inside each window. Remove uniform flashes and clip
    # pixel-level outliers so a one-frame cut cannot dominate the motion curve.
    rgb = frames.astype("float32") / 255.
    luma = rgb @ np.array([.213,.715,.072],dtype="float32")
    delta = np.diff(luma,axis=1)
    delta -= np.median(delta,axis=(2,3),keepdims=True)
    activity = np.clip(np.abs(delta)-.012,0.,.18).mean(axis=(2,3))
    # A single bright frame can create two apparent changes. Reject reversals
    # that immediately recover the same image, including a one-frame insert.
    paired = np.abs(delta[:,:-1]+delta[:,1:])
    persistent = np.clip(paired-.012,0.,.18).mean(axis=(2,3))
    flash = persistent < .25*np.minimum(activity[:,:-1],activity[:,1:])
    activity[:,:-1][flash] = 0.
    activity[:,1:][flash] = 0.
    left = np.pad(activity[:,:-1],((0,0),(1,0)))
    right = np.pad(activity[:,1:],((0,0),(0,1)))
    support = np.maximum(left,right)
    # A spike surrounded by quiet frames is weak evidence of a rhythmic accent.
    isolated = (activity > 2.8*support + .002)
    sustained = np.minimum(activity,1.3*support)
    arrival = np.maximum(0.,activity-left)
    strength = .70*sustained + .30*np.minimum(arrival,support)
    strength[isolated | (support < .0008)] = 0.
    # Let true action changes, rather than the beginning of a window, set the time.
    strength[:,0] *= .68
    strength[:,-1] *= .85
    winners = np.argmax(strength,axis=1)
    peak = strength[np.arange(len(strength)),winners]
    if peak.max() < .0008:
        return []
    score = np.sqrt(peak/peak.max()) * (.40 + .60*contrast)
    times = (starts+winners+1)*(WINDOW/FRAMES)
    picked = []
    limit = min(3,max(1,int(np.ceil(len(vectors)/4))))
    for i in np.argsort(-score,kind="stable"):
        if score[i] < .45*score.max() or peak[i] < .0008:
            continue
        if all(abs(float(times[i])-old)>=WINDOW*1.25 for old in picked):
            picked.append(round(float(times[i]),3))
            if len(picked)==limit:
                break
    return sorted(picked)


def fallback(audio, movement):
    """Only for missing weights/head. Do not label this path JEPA."""
    envelope = np.sqrt(np.mean(audio.reshape(*audio.shape[:2],50,-1)**2, axis=-1)+1e-10)
    jump = np.abs(np.diff(np.log(envelope.mean(-1)), axis=-1))
    values = np.exp(-jump).mean(-1)
    if movement is not None and np.std(movement)>1e-5:
        n = len(movement)
        accents = np.maximum(0.,np.diff(envelope[:,:n], axis=-1)).mean(-1)
        accents -= accents.mean(-1,keepdims=True)
        changes = movement - movement.mean()
        corr = (accents @ changes)/(np.linalg.norm(accents,axis=-1)*np.linalg.norm(changes)+1e-9)
        values = .65*values + .35*(.5+.5*corr)
    return values


def rank(video, folder, backend=None):
    start = time.perf_counter()
    music = [read_music(folder/f"v{i}.wav") for i in range(3)]
    if len({r[2] for r in music}) != 1:
        raise ValueError("Las tres pistas deben durar lo mismo.")
    duration = music[0][2] / 48000
    audio = np.stack([r[0] for r in music])
    clipping = np.asarray([r[1] for r in music])
    count = audio.shape[1]
    frames = movement = starts = None
    warnings = []
    elapsed = {}
    if video is not None:
        try:
            frames, movement, starts = read_frames(video,count,duration)
            if len(frames)<2:
                raise ValueError("El vídeo cubre menos de dos ventanas completas")
            if len(frames)<count:
                warnings.append(f"Vídeo parcial, {len(frames)*WINDOW:g} s útiles")
        except Exception as exc:
            warnings.append(f"Sin imagen ({type(exc).__name__})")
            frames = movement = starts = None
    elapsed['decode'] = round(time.perf_counter()-start,3)
    audio_z = video_z = None
    backend = backend or os.getenv('MUSICGENIA_JEPA_ENGINE','numpy')
    try:
        if not HEAD.is_file():
            raise FileNotFoundError("Falta lab/continuation.npz")
        weights('a')
        if backend == 'torch':
            from lab.encoders import encode
        else:
            from lab.cpu import encode
        t = time.perf_counter()
        audio_z = encode('a',audio.reshape(-1,N)).reshape(3,count,768)
        elapsed['audio_encoder'] = round(time.perf_counter()-t,3)
        if frames is not None:
            try:
                t = time.perf_counter()
                video_z = encode('v',frames)
                elapsed['video_encoder'] = round(time.perf_counter()-t,3)
            except Exception as exc:
                warnings.append(f"V-JEPA 2 no disponible ({type(exc).__name__}: {str(exc)[:105]})")
        audio_scores = continuity(audio_z)
        if video_z is None:
            score = audio_scores
            method = 'Audio-JEPA-base + predictor temporal'
        else:
            covered = len(video_z)
            av = continuity(audio_z[:,:covered],video_z,movement)
            mix = (covered-1)/(count-1)
            score = mix*av + (1.-mix)*audio_scores
            method = 'V-JEPA 2 ViT-L + Audio-JEPA-base + predictor audiovisual'
        detail = ("Predicción del siguiente vector musical en ventanas de 2,5 s. "
                  "Ajuste con secuencias sintéticas. La puntuación compara continuidad")
        if video_z is not None:
            detail += " y movimiento visual"
        detail += ". No mide calidad artística."
        real = audio_z is not None and (video is None or video_z is not None)
    except Exception as exc:
        score = fallback(audio,movement)
        method = 'Modo degradado · envolvente y cambios de energía'
        detail = 'Puntuación heurística sin predictor JEPA.'
        warnings.append(f"{type(exc).__name__}: {str(exc)[:145]}")
        audio_z = video_z = None
        real = False
    if not real and audio_z is not None:
        method = "Modo degradado · " + method
    # Silence must never score as perfect continuity. Signal-level guard only.
    silent = np.mean(np.mean(audio**2,axis=-1)<1e-8,axis=-1)
    scores = np.clip(score*(1.-silent)*np.exp(-5*clipping),0.,1.)
    if not np.isfinite(scores).all():
        raise ValueError("La puntuación no es finita")
    if np.ptp(scores) < .002:
        warnings.append("Empate aproximado, conviene escuchar las tres pistas")
    if warnings:
        detail += " " + ". ".join(warnings) + "."
    emphasis = visual_emphasis(frames, starts, video_z)
    elapsed["total"] = round(time.perf_counter()-start,3)
    rounded = [round(float(s),7) for s in scores]
    return dict(scores=rounded, best=int(np.argmax(rounded)), emphasis=emphasis,
                method=method, real=bool(real), details=detail, seconds=elapsed,
                encoders=dict(audio=audio_z is not None,video=video_z is not None),
                backend=backend if audio_z is not None else "dsp", windows=count,
                video_windows=0 if video_z is None else len(video_z))


def main():
    if len(sys.argv)==2 and sys.argv[1]=="--prepare":
        from lab.prepare import prepare
        prepare()
        return
    if len(sys.argv)!=3:
        raise SystemExit('Uso: python jepa.py <video.mp4|-> <carpeta> o python jepa.py --prepare')
    folder = Path(sys.argv[2])
    video = None if sys.argv[1]=='-' else Path(sys.argv[1])
    payload = rank(video, folder)
    blob = json.dumps(payload,ensure_ascii=False,indent=2,allow_nan=False)
    temp = folder / f".scores-{os.getpid()}.tmp"
    temp.write_text(blob,encoding='utf-8')
    temp.replace(folder/"scores.json")
    print(json.dumps(payload,ensure_ascii=True,allow_nan=False),flush=True)


if __name__ == "__main__":
    main()
