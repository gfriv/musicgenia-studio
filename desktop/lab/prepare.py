"""Explicit, resumable downloads of the two public, pinned checkpoints only."""
from hashlib import file_digest
import os
from pathlib import Path
import time
from .encoders import ROOT, WEIGHTS


def valid(file: Path, size: int, expected: str) -> bool:
    if not file.is_file() or file.stat().st_size != size:
        return False
    with file.open("rb") as f:
        return file_digest(f, "sha256").hexdigest() == expected


def download(url, target, size, expected):
    import requests
    partial = target.with_suffix(".part")
    for attempt in range(3):
        begin = partial.stat().st_size if partial.exists() else 0
        if begin >= size:
            if valid(partial, size, expected):
                os.replace(partial, target)
                return
            begin = 0
        headers = {"Range": f"bytes={begin}-"} if begin else {}
        try:
            with requests.get(url, headers=headers, stream=True, timeout=(15, 60)) as r:
                r.raise_for_status()
                if r.status_code == 206:
                    if not r.headers.get("Content-Range", "").startswith(f"bytes {begin}-"):
                        raise ValueError("El servidor entregó un intervalo incorrecto.")
                else:
                    begin = 0
                with partial.open("ab" if begin else "wb") as file:
                    for data in r.iter_content(2**20):
                        if file.tell() + len(data) > size:
                            raise ValueError("La descarga excede el tamaño del modelo.")
                        file.write(data)
            if valid(partial, size, expected):
                os.replace(partial, target)
                return
            if partial.stat().st_size == size:
                raise ValueError("SHA-256 inesperado. No se instalará este fichero.")
        except requests.RequestException as exc:
            if attempt == 2:
                raise RuntimeError(f"No se ha completado la descarga ({type(exc).__name__}).") from None
        time.sleep(2**attempt)
    raise IOError("Descarga incompleta. Repite el comando para reanudarla.")


def prepare():
    for key, (repo, revision, size, expected) in WEIGHTS.items():
        target = ROOT / key / "model.safetensors"
        target.parent.mkdir(parents=True, exist_ok=True)
        if not valid(target, size, expected):
            print(f"Descargando {repo} ({size / 1e6:.0f} MB)...", flush=True)
            download(f"https://huggingface.co/{repo}/resolve/{revision}/model.safetensors",
                     target, size, expected)
        print(f"{repo}: SHA-256 verificado.", flush=True)
