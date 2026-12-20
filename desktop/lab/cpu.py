"""Memory-mapped float32 inference for the two specific frozen JEPA checkpoints.

This mirrors encoders.encode without loading a second PyTorch runtime in the
desktop session. Only numeric safetensors are used. No downloaded code executes.
"""
import json
import numpy as np
from .encoders import N, SIDE, FRAMES, weights


class Parameters:
    def __init__(self, path):
        with path.open('rb') as f:
            n = int.from_bytes(f.read(8), 'little')
            if not 0 < n <= 2000000:
                raise ValueError("Cabecera de safetensors no válida")
            self.items = json.loads(f.read(n))
        self.data = np.memmap(path, mode='r', dtype=np.uint8, offset=n+8)

    def __getitem__(self, key):
        item = self.items[key]
        start, stop = item['data_offsets']
        if item['dtype'] != 'F32' or not (0 <= start < stop <= self.data.size):
            raise ValueError(f"Tensor desconocido {key}")
        return self.data[start:stop].view('<f4').reshape(item['shape'])

    def linear(self, x, name):
        # A single GEMM shares the weights across windows, unlike batched matmul.
        vals = x.reshape(-1, x.shape[-1]) @ self[name+'.weight'].T
        vals += self[name+'.bias']
        return vals.reshape(*x.shape[:-1], -1)

    def normalize(self, x, name, eps):
        x = x - x.mean(-1, keepdims=True)
        x /= np.sqrt((x*x).mean(-1, keepdims=True) + eps)
        return x * self[name+'.weight'] + self[name+'.bias']


def _audio_patches(params, wave):
    if wave.shape[1:] != (N,):
        raise ValueError("La entrada a Audio-JEPA debe ser de 2,5 s a 16 kHz")
    base = 'adapter.spectrogram.mel_spec.'
    window = params[base+'spectrogram.window']
    frames = np.lib.stride_tricks.sliding_window_view(
        np.pad(wave, ((0,0),(1024,1024)), mode='reflect'), 2048, axis=-1)
    spectra = np.fft.rfft(frames[:, :64*625:625] * window, axis=-1)
    energy = np.abs(spectra).astype('float32')**2 / (window @ window)
    mel = energy @ params[base+'mel_scale.fb']
    db = (10. * np.log10(np.maximum(mel, 1e-10))).transpose(0,2,1)
    patches = db.reshape(len(db),8,16,4,16).transpose(0,1,3,2,4).reshape(-1,32,256)
    prefix = 'adapter.patch_embed.patch_embed.proj'
    tokens = patches @ params[prefix+'.weight'].reshape(768,-1).T + params[prefix+'.bias']
    return tokens + params['adapter.encoder.pos_embed'][:, :32]


def _video_patches(params, frames):
    if frames.shape[1:] != (FRAMES, SIDE, SIDE, 3):
        raise ValueError("Forma de vídeo inesperada")
    x = (frames.astype('float32') / 255. - np.array([.485,.456,.406],'f')) / np.array([.229,.224,.225],'f')
    nt, ns = FRAMES//2, SIDE//16
    windows = x.reshape(len(x),nt,2,ns,16,ns,16,3).transpose(0,1,3,5,7,2,4,6)
    mat = windows.reshape(len(x),nt*ns*ns,3*2*16*16)
    pre = 'encoder.embeddings.patch_embeddings.proj'
    h = mat @ params[pre+'.weight'].reshape(1024,-1).T + params[pre+'.bias']
    # RoPE convention of the HF V-JEPA2 encoder (three groups of 20, four untouched).
    ids = np.indices((nt,ns,ns)).reshape(3,-1).T.astype('float32')
    omega = 1. / (10000. ** (np.arange(10,dtype='float32') / 10.))
    phase = np.tile(ids[...,None]*omega,(1,1,2)).reshape(nt*ns*ns,60)
    return h, (np.cos(phase), np.sin(phase))


def _rotate(x, phase):
    c, s = phase
    pair = x[..., :60]
    y = np.stack((-pair[...,1::2],pair[...,::2]),axis=-1).reshape(pair.shape)
    pair[:] = c*pair + s*y


def encode(which, samples, verbose=False):
    from scipy.special import ndtr
    params = Parameters(weights(which))
    visual = which == 'v'
    if visual:
        x, phase = _video_patches(params,samples)
        depth, eps, prefix, final = 24, 1e-6, 'encoder.layer.', 'encoder.layernorm'
    else:
        x = _audio_patches(params,samples)
        depth, eps, prefix, final = 12, 1e-5, 'adapter.encoder.blocks.', 'adapter.encoder.norm'
    b, n, dim = x.shape
    for i in range(depth):
        path = f'{prefix}{i}.'
        att = path + ('attention.' if visual else 'attn.')
        h = params.normalize(x, path+'norm1', eps)
        if visual:
            qkv = [params.linear(h, att+name) for name in ('query','key','value')]
        else:
            qkv = np.split(params.linear(h,att+'qkv'),3,axis=-1)
        q,k,v = [a.reshape(b,n,dim//64,64).transpose(0,2,1,3) for a in qkv]
        if visual:
            _rotate(q,phase)
            _rotate(k,phase)
        p = (q @ k.swapaxes(-1,-2)) * .125
        p -= p.max(-1,keepdims=True)
        np.exp(p,out=p)
        p /= p.sum(-1,keepdims=True)
        z = (p @ v).transpose(0,2,1,3).reshape(b,n,dim)
        x += params.linear(z,att+'proj')
        h = params.linear(params.normalize(x,path+'norm2',eps),path+'mlp.fc1')
        h *= ndtr(h)
        x += params.linear(h,path+'mlp.fc2')
        if verbose and (i+1) % 4 == 0:
            print(f"{which}: {i+1}/{depth}",flush=True)
    out = params.normalize(x,final,eps).mean(1)
    if not np.isfinite(out).all() or np.linalg.norm(out)==0:
        raise FloatingPointError('Resultado JEPA no finito o vacío')
    return out
