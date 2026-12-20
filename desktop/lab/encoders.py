"""Inference only. Frozen Audio-JEPA-base and V-JEPA 2 ViT-L/16, one layer at a time.

No pickle, downloaded Python or transformers imports. The native spectrogram buffers
and every encoder block come from the pinned HF safetensors. See JEPA.md.
"""
import os
from pathlib import Path
import time
import numpy as np

ROOT = Path(os.getenv("MUSICGENIA_JEPA_DIR") or Path(os.environ.get("LOCALAPPDATA", Path.home())) / "MusicGenia/jepa")
WEIGHTS = {
    "a": ("ltuncay/Audio-JEPA-base", "e5d4bcf5a3ce2ea48fb425869b5a1b68bf1a7017",
          341956216, "bf1cf136e3307ea9e0cf1242e5edfc86d82708206d12f009d86e0b955f40633d"),
    "v": ("facebook/vjepa2-vitl-fpc64-256", "b3c1679b7c34d3255ef3547f27c7b226aefab26f",
          1303947864, "25466aef85727d16546c6cf8c99f12fcfad9cbca8225d45f23685e2e025b786b"),
}
WINDOW = 2.5
SR = 16000
N = int(WINDOW * SR)
SIDE = 80
FRAMES = 8


def weights(which):
    p = ROOT / which / "model.safetensors"
    if not p.is_file() or p.stat().st_size != WEIGHTS[which][2]:
        raise FileNotFoundError(f"Faltan pesos completos de {WEIGHTS[which][0]}")
    return p


def _rope(torch, n):
    # 3-D rotary positions for the actual grid. No interpolation of temporal ids.
    t, y, x = torch.meshgrid(torch.arange(FRAMES // 2), torch.arange(SIDE // 16),
                             torch.arange(SIDE // 16), indexing="ij")
    f = 1.0 / (10000 ** (torch.arange(10) / 10.))
    angle = torch.stack([t, y, x], -1).reshape(n, 3, 1) * f
    phase = angle.repeat(1, 1, 2).reshape(n, 60)
    return phase.cos(), phase.sin()


def _rotate(torch, x, cos, sin):
    v = x[..., :60]
    r = torch.stack((-v[..., 1::2], v[..., ::2]), -1).flatten(-2)
    return torch.cat((cos * v + sin * r, x[..., 60:]), -1)


def encode(which, samples, verbose=False):
    """Return one vector per 2.50 s window. Keep activations small on 8 GB hosts."""
    path = weights(which)
    import torch
    import torch.nn.functional as F
    from safetensors import safe_open
    torch.set_num_threads(max(1, min(int(os.getenv("MUSICGENIA_THREADS", "4")), 6)))
    start = time.perf_counter()
    video = which == "v"
    dim, blocks, eps = (1024, 24, 1e-6) if video else (768, 12, 1e-5)
    with torch.inference_mode(), safe_open(str(path), framework="pt", device="cpu") as sf:
        get = sf.get_tensor
        def wb(prefix):
            return get(prefix + ".weight"), get(prefix + ".bias")
        x = torch.from_numpy(np.ascontiguousarray(samples))
        if video:
            if x.shape[1:] != (FRAMES, SIDE, SIDE, 3):
                raise ValueError(f"Vídeo de forma incorrecta {tuple(x.shape)}")
            x = (x.float() / 255. - torch.tensor([.485, .456, .406])) / torch.tensor([.229, .224, .225])
            x = F.conv3d(x.permute(0, 4, 1, 2, 3), *wb("encoder.embeddings.patch_embeddings.proj"),
                         stride=(2, 16, 16)).flatten(2).transpose(1, 2).contiguous()
            rotary = _rope(torch, x.shape[1])
        else:
            if x.shape[1:] != (N,):
                raise ValueError("Se requieren ventanas de audio de 2,5 s a 16 kHz")
            win = get("adapter.spectrogram.mel_spec.spectrogram.window")
            mel = get("adapter.spectrogram.mel_spec.mel_scale.fb")
            stft = torch.stft(x.float(), 2048, 625, window=win, return_complex=True)
            power = (stft / win.norm()).abs().square()
            spec = 10. * torch.log10((mel.T @ power).clamp_min(1e-10))
            x = F.conv2d(spec[:, None, :, :64], *wb("adapter.patch_embed.patch_embed.proj"),
                         stride=16).flatten(2).transpose(1, 2)
            x = x + get("adapter.encoder.pos_embed")[:, :x.shape[1]]
            del spec, stft, power
        head_count = dim // 64
        for i in range(blocks):
            base = f"encoder.layer.{i}." if video else f"adapter.encoder.blocks.{i}."
            prefix = base + ("attention." if video else "attn.")
            # Traverse layer-major to avoid paging the entire checkpoint for each clip.
            for z in x.split(12 if video else 24):
                h = F.layer_norm(z, (dim,), *wb(base + "norm1"), eps)
                if video:
                    q, k, v = [F.linear(h, *wb(prefix + name)) for name in ("query", "key", "value")]
                else:
                    q, k, v = F.linear(h, *wb(prefix + "qkv")).chunk(3, -1)
                q, k, v = [a.reshape(*h.shape[:2], head_count, 64).transpose(1, 2) for a in (q, k, v)]
                if video:
                    q, k = _rotate(torch, q, *rotary), _rotate(torch, k, *rotary)
                att = F.scaled_dot_product_attention(q, k, v).transpose(1, 2).reshape_as(z)
                z.add_(F.linear(att, *wb(prefix + "proj")))
                h = F.layer_norm(z, (dim,), *wb(base + "norm2"), eps)
                h = F.gelu(F.linear(h, *wb(base + "mlp.fc1")))
                z.add_(F.linear(h, *wb(base + "mlp.fc2")))
            if verbose and (i == 0 or (i + 1) % 4 == 0):
                print(f"{which}: {i+1}/{blocks} en {time.perf_counter()-start:.1f} s", flush=True)
        name = "encoder.layernorm" if video else "adapter.encoder.norm"
        out = F.layer_norm(x, (dim,), *wb(name), eps).mean(1).numpy().copy()
    if not np.isfinite(out).all() or np.linalg.norm(out) == 0:
        raise FloatingPointError("Salida JEPA inválida")
    return out
