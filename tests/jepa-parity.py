"""Compara los codificadores de escritorio y de la web sin red ni medios externos.

Ejecutar con python tests/jepa-parity.py desde el proyecto. Requiere NumPy,
SciPy, Node con WebAssembly SIMD y los dos pesos locales de desktop/jepa.py.
MUSICGENIA_JEPA_DIR puede indicar la carpeta que contiene a/ y v/.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import time

sys.dont_write_bytecode = True
for variable in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[variable] = os.environ.get("MUSICGENIA_THREADS", "4")

import numpy as np

TESTS = Path(__file__).resolve().parent
sys.path.insert(0, str(TESTS.parent / "desktop"))
from lab.cpu import encode
from lab.encoders import FRAMES, N, SIDE, SR, weights

TOLERANCE = 5e-4


def audio():
    """Un barrido armónico y una secuencia percusiva con fondo de ruido."""
    t = np.arange(N) / SR
    phase = 2 * np.pi * (110 * t + 85 * t**2)
    tone = np.sin(np.pi * t / 2.5)**2 * (0.50 * np.sin(phase) + 0.21 * np.sin(3 * phase))
    noise = np.random.default_rng(2026).standard_normal(N)
    beat = t % 0.25
    pulse = np.exp(-18 * beat) * (0.55 * np.sin(2 * np.pi * 83 * beat) + 0.08 * noise)
    return np.stack([tone, pulse + 0.003 * noise]).astype("<f4")


def video():
    """Dos movimientos con formas, direcciones y colores distintos en RGB."""
    t, y, x = np.indices((FRAMES, SIDE, SIDE))
    disc = (x - 12 - 7 * t)**2 + (y - 46)**2 < 13**2
    tiles = ((x // 10 + (y + 3 * t) // 10) % 2) * 180
    one = np.stack([35 + 215 * disc, 3 * y, 3 * x], axis=-1)
    two = np.stack([tiles, 255 - tiles, (x + y + 20 * t) % 256], axis=-1)
    return np.stack([one, two]).astype(np.uint8)


def compare(kind, samples):
    # Usar el mismo archivo comprobado por el escritorio. Solo las entradas
    # sintéticas y los vectores resultantes atraviesan la tubería del proceso.
    path = weights(kind)
    started = time.perf_counter()
    ref = encode(kind, samples).astype(np.float64)
    cpu_seconds = time.perf_counter() - started
    result = subprocess.run(
        ["node", str(TESTS / "jepa-infer.cjs"), kind, str(path)],
        input=samples.tobytes(), stdout=subprocess.PIPE, check=True, timeout=300,
    )
    report = json.loads(result.stdout)
    actual = np.asarray(report["vectors"], dtype=np.float64)
    expected_shape = (2, 768 if kind == "a" else 1024)
    if ref.shape != expected_shape or actual.shape != expected_shape:
        raise AssertionError(f"{kind}: formas inesperadas {ref.shape} y {actual.shape}")
    if not np.isfinite(actual).all() or not np.isfinite(ref).all():
        raise AssertionError(f"{kind}: vector no finito")

    # Se exige el umbral en cada ventana, evitando que una oculte el error de otra.
    norms = np.linalg.norm(ref, axis=1)
    if np.any(norms == 0):
        raise AssertionError(f"{kind}: referencia nula")
    delta = actual - ref
    relative = np.linalg.norm(delta, axis=1) / norms
    maximum = np.max(np.abs(delta), axis=1)
    print(f"{kind} {expected_shape} | CPU {cpu_seconds:.3f} s | "
          f"Node/WASM {report['seconds']:.3f} s (lectura y verificación {report['loadSeconds']:.3f} s)")
    for i, (err, peak) in enumerate(zip(relative, maximum), 1):
        print(f"  Ventana {i}: L2 relativo {err:.8g} | máximo absoluto {peak:.8g}")
    return bool(np.all(relative <= TOLERANCE))


if __name__ == "__main__":
    passed = [compare("a", audio()), compare("v", video())]
    if not all(passed):
        raise SystemExit(f"Error relativo superior a {TOLERANCE} en al menos una ventana.")
    print(f"OK | 4 ventanas dentro del umbral L2 relativo de {TOLERANCE}")
