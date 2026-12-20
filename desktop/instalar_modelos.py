"""Instalación opcional fuera del paquete. Usa solo la biblioteca estándar de Python 3.12."""
from __future__ import annotations

import argparse
import hashlib
import http.client
import os
from pathlib import Path
import re
import sys
import time
from typing import NamedTuple
from urllib.request import Request, urlopen
import zipfile


DATA = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "MusicGenia"
JEPA = Path(os.environ.get("MUSICGENIA_JEPA_DIR") or DATA / "jepa")
HF = "https://huggingface.co/"
ACE = HF + "Serveurperso/ACE-Step-1.5-GGUF/resolve/666ac70204440867d8c01ba4b119cc79c95b370a/"
IBM = HF + "ibm-granite/granite-4.0-1b-GGUF/resolve/638f3dd95f5183fadecdc7b57064b5f7eb6f8b87/"
CPU = "https://www.serveurperso.com/temp/acestep.cpp-win64/build/Release/"
ZIP = DATA / "text" / "llama.zip"
BLOCK = 1024 * 1024


class Item(NamedTuple):
    dest: Path
    size: int
    sha: str
    url: str


def named(base, folder, name, size, sha):
    return Item(DATA / folder / name, size, sha, base + name)


WEIGHTS = {
    "mrx": [
        Item(DATA / "mrx.pth", 122317463,
             "9cecc071c9e58afda34d1a98609a1540f61320e718bafecc4c9c1c5e3ed20a0c",
             "https://media.githubusercontent.com/media/merlresearch/cocktail-fork-separation/"
             "19b3de827ebc4bfb014570cf92dd32b4ee3b6921/checkpoints/default_mrx_pre_trained_weights.pth"),
    ],
    "granite": [
        named(IBM, "text", "granite-4.0-1b-Q4_K_M.gguf", 1023645440,
              "22ec0f9cc99a90185312de3c882c84e7bd6789bdd050389844380a01a831d7f1"),
    ],
    "jepa": [
        Item(JEPA / "a/model.safetensors", 341956216,
             "bf1cf136e3307ea9e0cf1242e5edfc86d82708206d12f009d86e0b955f40633d",
             HF + "ltuncay/Audio-JEPA-base/resolve/e5d4bcf5a3ce2ea48fb425869b5a1b68bf1a7017/model.safetensors"),
        Item(JEPA / "v/model.safetensors", 1303947864,
             "25466aef85727d16546c6cf8c99f12fcfad9cbca8225d45f23685e2e025b786b",
             HF + "facebook/vjepa2-vitl-fpc64-256/resolve/b3c1679b7c34d3255ef3547f27c7b226aefab26f/model.safetensors"),
    ],
    "ace": [
        named(ACE, "ace", "acestep-v15-turbo-Q4_K_M.gguf", 1445710272,
              "55b4d8514850f3d0f82536f37e99673aaf48df802b5ae5b153eea32a2e2daa5e"),
        named(ACE, "ace", "Qwen3-Embedding-0.6B-Q8_0.gguf", 784144960,
              "972f23255e46adfe744a0eb9a0039f3c63988f65753b0968d776e8b27168c321"),
        named(ACE, "ace", "vae-BF16.gguf", 337420928,
              "0599862ac5d15cd308e1d2e368373aea6c02e25ebd1737ad4a4562a0901b0ef8"),
    ],
}

# El ZIP tiene un resumen publicado por GitHub. Las cinco huellas de ACE
# identifican el lote probado localmente, sin presuponer una firma del autor.
ENGINES = {
    "granite": [
        Item(ZIP, 27732980,
             "d4726e86292a0e2054049f08c611157f4cfbe41e0fe8eb342599824afcaf885e",
             "https://github.com/ggml-org/llama.cpp/releases/download/b13552/llama-b13552-bin-win-cpu-x64.zip"),
    ],
    "ace": [
        named(CPU, "acebin", "ggml.dll", 61440,
              "53270835b2c3fded44a3ee468953fce77e9abcecbeacdb29b44210fafd71178c"),
        named(CPU, "acebin", "ggml-base.dll", 732160,
              "5e9307e72737e28961ee658c35a3d37e45d181da26f605495dece05b5db9d3d7"),
        named(CPU, "acebin", "ggml-cpu-x64.dll", 896512,
              "bb5d88f8af148cd63771c9fd9511e3aa4048d9f93222ff2427f21a19b84f50d6"),
        named(CPU, "acebin", "ggml-cpu-haswell.dll", 1016832,
              "ffbe622b33e2a84721e204df43bffd45a1830426911ea9f2d11f5bcd78df188e"),
        named(CPU, "acebin", "ace-synth.exe", 646144,
              "c61a08e7ca9208ddca362df5ce6fb669f8a5bde6121c5bb50de3158227f5dbd6"),
    ],
}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def present(path, size, sha):
    if path.is_symlink():
        raise ValueError(f"Enlace simbólico rechazado: {path}")
    if not path.exists():
        return False
    if not path.is_file() or path.stat().st_size != size or digest(path) != sha:
        raise ValueError(f"Archivo diferente. Se conserva sin cambios: {path}")
    return True


def fetch(item):
    target, size, sha, url = item
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_name(target.name + ".part")
    if part.is_symlink():
        raise ValueError(f"Enlace simbólico rechazado: {part}")
    for attempt in range(3):
        pos = part.stat().st_size if part.exists() else 0
        if pos > size:
            raise ValueError(f"Temporal demasiado grande. Aparta {part} y vuelve a intentarlo.")
        if pos < size:
            headers = {"Accept-Encoding": "identity", "User-Agent": "MusicGenia-modelos/1.0"}
            if pos:
                headers["Range"] = f"bytes={pos}-"
            print(f"  Descarga de {target.name} desde {pos / 1e6:.1f} de {size / 1e6:.1f} MB", flush=True)
            try:
                with urlopen(Request(url, headers=headers), timeout=80) as reply:
                    if not reply.url.startswith("https://"):
                        raise ValueError("Se requiere HTTPS.")
                    if reply.status == 200:
                        pos = 0  # El servidor no admite reanudación.
                    elif reply.status != 206 or not reply.headers.get("Content-Range", "").startswith(f"bytes {pos}-"):
                        raise ValueError("Respuesta parcial incompatible con la descarga.")
                    with part.open("ab" if pos else "wb") as stream:
                        while chunk := reply.read(BLOCK):
                            if stream.tell() + len(chunk) > size:
                                raise ValueError(f"Tamaño inesperado en {target.name}.")
                            stream.write(chunk)
            except (OSError, http.client.HTTPException) as exc:
                if attempt == 2:
                    raise OSError(f"{target.name}: {type(exc).__name__}. Repite la orden para reanudar.") from None
                time.sleep(2 ** attempt)
                continue
        if part.stat().st_size == size:
            if digest(part) != sha:
                raise ValueError(f"SHA-256 inesperado. No se ha instalado. Aparta {part} y revisa la fuente.")
            part.rename(target)  # En Windows falla si otro proceso acaba de crear el destino.
            return
    raise OSError(f"Descarga incompleta de {target.name}. Repite la orden para reanudar.")


def llama_files(install):
    folder = ZIP.parent / "bin"
    if install:
        folder.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(ZIP) as archive:
        # Solo el cliente de consola, sus bibliotecas locales y el aviso de OpenMP.
        names = ["LICENSE-LLVM-OpenMP", "libomp.dll", "ggml.dll", "ggml-base.dll",
                 "llama.dll", "llama-common.dll", "mtmd.dll", "llama-server-impl.dll",
                 "llama-cli-impl.dll"]
        names.extend(n for n in archive.namelist() if re.fullmatch(r"ggml-cpu-[a-z0-9-]+\.dll", n))
        names.append("llama-cli.exe")
        for name in names:
            dst = folder / name
            data = archive.read(name)
            if present(dst, len(data), hashlib.sha256(data).hexdigest()):
                continue
            if not install:
                raise FileNotFoundError(f"Falta {dst}")
            tmp = dst.with_name(name + ".tmp")
            with tmp.open("xb") as f:
                f.write(data)
            tmp.rename(dst)
    print(f"  Cliente y bibliotecas comprobados frente al ZIP en {folder}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--listar", action="store_true", help="Mostrar tamaños, destinos, enlaces y huellas sin red.")
    mode.add_argument("--verificar", action="store_true", help="Comprobar archivos locales sin red ni cambios.")
    mode.add_argument("--instalar", action="store_true", help="Descargar solo los elementos ausentes.")
    parser.add_argument("--con-motores", action="store_true", help="Incluir llama.cpp y/o acestep.cpp para Windows x64.")
    parser.add_argument("componentes", nargs="+", choices=[*WEIGHTS, "todo"])
    args = parser.parse_args()
    if not args.listar and (os.name != "nt" or not os.environ.get("LOCALAPPDATA")):
        parser.error("Se requiere Windows y la variable LOCALAPPDATA del usuario del estudio.")
    groups = WEIGHTS if "todo" in args.componentes else dict.fromkeys(args.componentes)
    failed = []
    for group in groups:
        print(f"\n{group.upper()}", flush=True)
        items = WEIGHTS[group] + (ENGINES.get(group, []) if args.con_motores else [])
        for item in items:
            if args.listar:
                print(f"{item.dest}  ({item.size} bytes)\n  SHA-256 {item.sha}\n  {item.url}")
                continue
            try:
                if not present(item.dest, item.size, item.sha):
                    if not args.instalar:
                        raise FileNotFoundError(f"Falta {item.dest}")
                    fetch(item)
                print(f"  SHA-256 correcto · {item.dest}", flush=True)
                if item.dest == ZIP:
                    llama_files(args.instalar)
            except (OSError, ValueError, zipfile.BadZipFile, KeyError) as exc:
                print(f"  ERROR · {exc}", file=sys.stderr)
                failed.append(group)
                if args.instalar:
                    break  # No publicar el ejecutable si faltan las DLL del grupo.
    if failed:
        print("Pendiente: " + ", ".join(sorted(set(failed))), file=sys.stderr)
        return 1
    if not args.listar and not args.con_motores and {"ace", "granite"}.intersection(groups):
        print("Solo pesos. Para incluir ejecutables y bibliotecas añade --con-motores.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit("Interrumpido. Puedes repetir la orden para continuar.")
