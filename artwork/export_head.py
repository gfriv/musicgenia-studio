"""Export the fitted JEPA head for the browser, using only NumPy.

Run from any directory with python path/to/artwork/export_head.py
The binary has no header. Its tensor order must match docs/web/jepa-head.js.
"""
from hashlib import sha256
from pathlib import Path

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "desktop" / "lab" / "continuation.npz"
TARGET = ROOT / "docs" / "web" / "continuation.bin"
LAYOUT = (
    ("audio_center", (768,)),
    ("image_center", (1024,)),
    ("mean_change", ()),
    ("std_change", ()),
    ("a_design", (45, 768)),
    ("a_dual", (45, 768)),
    ("av_design", (45, 1793)),
    ("av_dual", (45, 768)),
)


def export(source=SOURCE, target=TARGET):
    chunks = []
    with np.load(source, allow_pickle=False) as model:
        if set(model.files) != {name for name, _ in LAYOUT}:
            raise ValueError("Unexpected predictor tensors")
        for name, shape in LAYOUT:
            value = np.asarray(model[name], dtype="<f4")
            if value.shape != shape or not np.isfinite(value).all():
                raise ValueError(f"Invalid shape or non-finite value in {name}")
            if name == "std_change" and value.item() <= 0:
                raise ValueError("std_change must be positive")
            chunks.append(value.tobytes(order="C"))
    payload = b"".join(chunks)
    if not target.is_file() or target.read_bytes() != payload:
        target.write_bytes(payload)
    print(f"{target.name}  {len(payload)} bytes  SHA-256 {sha256(payload).hexdigest()}")


if __name__ == "__main__":
    export()
