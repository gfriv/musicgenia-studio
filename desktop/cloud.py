"""Adaptadores opcionales para ACE-Step. Por defecto, no se conecta a la red.

python cloud.py solicitud.json salida.wav
python cloud.py --self-test

Las condiciones de activación y la alternativa Gradio se explican en NUBE.md.
"""
import io
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile
import wave


MODEL_ID = "ACE-Music/acestep-v15-xl-sft-diffusers"
REVISION = "4bf7b60a63b27144f539f980927eeb89f5f912b0"
RATE = 48000
PACKAGES = (
    "torch==2.9.1", "diffusers==0.43.0", "transformers==5.27.1",
    "accelerate==1.16.0", "safetensors==0.8.0", "numpy==2.4.3",
)


class CloudError(Exception):
    """Error que se puede comunicar sin incluir el texto ni las credenciales."""


def _check_modal(env):
    if env.get("MUSICGENIA_MODAL_ZERO") != "1":
        raise CloudError(
            "Modal desactivado. Comprueba primero el límite de gasto neto de "
            "0 USD y los créditos disponibles. Consulta MUSICGENIA_MODAL_ZERO en NUBE.md."
        )
    if not all(env.get(k, "").strip() for k in ("MODAL_TOKEN_ID", "MODAL_TOKEN_SECRET")):
        raise CloudError(
            "Faltan las credenciales del espacio de trabajo. Se necesitan "
            "MODAL_TOKEN_ID y MODAL_TOKEN_SECRET. No se ha iniciado ninguna solicitud."
        )
    if sys.version_info[:2] not in ((3, 11), (3, 12), (3, 13)):
        raise CloudError("Para el adaptador Modal usa Python 3.11, 3.12 o 3.13.")


def _check_space(env):
    if (env.get("MUSICGENIA_ZEROGPU_ZERO") != "1"
            or env.get("ACCELERATOR") != "zero" or not env.get("SPACE_ID")):
        raise CloudError("ZeroGPU desactivado. Se requiere un Space ZeroGPU gratuito "
                         "y el permiso MUSICGENIA_ZEROGPU_ZERO descrito en NUBE.md.")


def _validate(data):
    if type(data) is not dict or set(data) != {"caption","duration","seed","bpm"}:
        raise CloudError("El JSON solo admite caption, duration, seed y bpm.")
    text = data["caption"]
    if (type(text) is not str or not text.strip() or len(text)>800
            or re.search(r"(?i)(?:[a-z][a-z0-9+.-]*://|www\.|data:|base64,|[a-z]:[\\/]|\\\\)",text)
            or any(not c.isprintable() and c not in "\r\n\t" for c in text)):
        raise CloudError("caption debe ser una descripción musical de 1 a 800 caracteres, "
                         "sin archivos, enlaces ni datos codificados.")
    seconds, seed, bpm = data["duration"], data["seed"], data["bpm"]
    if type(seconds) not in (int,float) or not 1<=seconds<=120:
        raise CloudError("duration debe estar entre 1 y 120 segundos por toma.")
    if type(seed) is not int or not -(2**63)<=seed<2**63:
        raise CloudError("seed debe ser un entero de 64 bits con signo.")
    if type(bpm) is not int or not 30<=bpm<=300:
        raise CloudError("bpm debe ser un entero entre 30 y 300.")
    return " ".join(text.split()), float(seconds), seed, bpm


def _read_request(path):
    try:
        with Path(path).open("rb") as source:
            raw = source.read(8193)
        if len(raw)>8192:
            raise CloudError("El JSON de texto supera el límite local de 8 KiB.")
        return _validate(json.loads(raw.decode("utf-8-sig")))
    except (ValueError, RecursionError, OSError) as exc:
        raise CloudError("No se pudo leer un JSON UTF-8 válido en el archivo de entrada.") from exc


def _engine():
    # Las funciones internas no dependen de directorios, datos del usuario
    # ni variables de entorno de la aplicación local. Se serializa solo código.
    model_id, revision, rate = MODEL_ID, REVISION, RATE

    def load():
        import torch
        from diffusers import AceStepPipeline

        model = AceStepPipeline.from_pretrained(
            model_id, revision=revision, torch_dtype=torch.bfloat16,
            use_safetensors=True, trust_remote_code=False, token=False,
        )
        if model.sample_rate != rate:
            raise RuntimeError("Frecuencia de muestreo inesperada en ACE-Step.")
        model.set_progress_bar_config(disable=True)
        if hasattr(model.vae, "enable_tiling"):
            model.vae.enable_tiling()
        return model.to("cuda")

    def draw(model, caption, seconds, seed, bpm):
        import io
        import wave
        import numpy as np
        import torch

        with torch.inference_mode():
            result = model(
                task_type="text2music",
                prompt="Instrumental score, no singing, no speech. " + caption,
                lyrics="[Instrumental]", audio_duration=seconds, bpm=bpm,
                num_inference_steps=50, guidance_scale=7.0, shift=3.0,
                generator=torch.Generator(device="cuda").manual_seed(seed),
                output_type="pt", return_dict=True,
            )
        samples = result.audios[0].detach().float().cpu().numpy()
        if samples.ndim != 2 or samples.shape[0] != 2 or not np.isfinite(samples).all():
            raise RuntimeError("ACE-Step no ha devuelto audio estéreo válido.")
        # El VAE genera bloques discretos. Ajustar solo los bordes de la señal,
        # sin desplazar el tiempo ni modificar el tempo musical solicitado.
        n = round(seconds*rate)
        if abs(samples.shape[1]-n) > rate//4:
            raise RuntimeError("La duración de la señal no coincide con la petición.")
        samples = samples[:, :n].copy()
        peak = float(np.max(np.abs(samples)))
        if peak<1e-6:
            raise RuntimeError("El modelo ha entregado silencio.")
        samples *= min(1.0, .955/peak)
        samples[:, :96] *= np.linspace(0,1,96,dtype=np.float32)
        samples[:, -960:] *= np.linspace(1,0,960,dtype=np.float32)
        if samples.shape[1]<n:
            samples = np.pad(samples,((0,0),(0,n-samples.shape[1])))
        output = io.BytesIO()
        with wave.open(output,"wb") as stream:
            stream.setparams((2,2,rate,0,"NONE","not compressed"))
            stream.writeframes(np.rint(samples.T*32767).astype("<i2").tobytes())
        return output.getvalue()

    return load, draw


def _modal_call(request):
    _check_modal(os.environ)
    try:
        import modal
    except ImportError as exc:
        raise CloudError("No está disponible el cliente opcional modal==1.7.1. Consulta NUBE.md.") from exc
    load, draw = _engine()
    runtime = f"{sys.version_info.major}.{sys.version_info.minor}"
    image = modal.Image.debian_slim(python_version=runtime).pip_install(*PACKAGES)
    app = modal.App("musicgenia-instrumental")

    @app.function(
        image=image, gpu="L40S", cpu=2.0, memory=24576,
        max_containers=1, min_containers=0, scaledown_window=2,
        timeout=600, retries=0, single_use_containers=True,
        serialized=True, include_source=False, restrict_modal_access=True, allow_pickle=False,
    )
    def compose_instrumental(caption, seconds, seed, bpm):
        return draw(load(),caption,seconds,seed,bpm)

    with app.run():
        return compose_instrumental.remote(*request)


def _checked_wav(content, seconds):
    n = round(seconds*RATE)
    if not isinstance(content,bytes) or len(content)!=44+4*n:
        raise CloudError("Respuesta WAV incompleta. Se conserva la salida anterior.")
    try:
        with wave.open(io.BytesIO(content),"rb") as audio:
            spec = audio.getparams()
            if spec[:4] != (2,2,RATE,n) or spec.comptype!="NONE":
                raise CloudError("La respuesta no es WAV PCM de 16 bits, estéreo y 48 kHz.")
    except (wave.Error,EOFError) as exc:
        raise CloudError("El WAV recibido no es válido.") from exc
    return content


def _write_modal(source, destination):
    _check_modal(os.environ)
    if any(str(p).startswith(("//",chr(92)*2)) for p in (source,destination)):
        raise CloudError("Usa archivos locales para la solicitud y el WAV.")
    request = _read_request(source)
    dest = Path(destination)
    if dest.suffix.lower()!=".wav" or dest.is_dir() or dest.resolve()==Path(source).resolve():
        raise CloudError("La salida debe ser un archivo .wav distinto de la solicitud.")
    try:
        local = tempfile.NamedTemporaryFile(dir=dest.parent,suffix=".part",delete=False)
    except OSError as exc:
        raise CloudError("No se puede escribir en la carpeta local de salida.") from exc
    try:
        with local:
            result = _modal_call(request)
            local.write(_checked_wav(result,request[1]))
        os.replace(local.name,dest)
    finally:
        Path(local.name).unlink(missing_ok=True)


def _gradio_space():
    _check_space(os.environ)
    # ZeroGPU activa su contexto virtual antes de importar torch.
    import spaces
    import gradio as gr
    import numpy as np

    load, draw = _engine()
    model = load()

    @spaces.GPU(duration=120, size="large")
    def infer(caption,seconds,seed,bpm):
        return draw(model,caption,seconds,seed,bpm)

    def render(caption,seconds,seed,bpm):
        try:
            req = _validate(dict(caption=caption,duration=seconds,seed=seed,bpm=bpm))
            payload = _checked_wav(infer(*req),req[1])
        except CloudError as exc:
            raise gr.Error(str(exc)) from exc
        with wave.open(io.BytesIO(payload),"rb") as stream:
            return RATE,np.frombuffer(stream.readframes(stream.getnframes()),dtype="<i2").reshape(-1,2)

    with gr.Blocks(delete_cache=(600,1200), analytics_enabled=False) as ui:
        gr.Markdown("# MusicGenia · Instrumental\nSolo texto musical sin nombres ni datos privados.")
        caption = gr.Textbox(label="Descripción musical",lines=3,max_length=800)
        with gr.Row():
            duration = gr.Number(label="Duración en segundos",value=15,minimum=1,maximum=120)
            seed = gr.Number(label="Semilla",value=42,precision=0)
            bpm = gr.Number(label="Pulsos por minuto",value=120,minimum=30,maximum=300,precision=0)
        button = gr.Button("Crear una toma",variant="primary")
        out = gr.Audio(label="WAV estéreo · 48 kHz",format="wav",interactive=False)
        button.click(render,[caption,duration,seed,bpm],out,concurrency_limit=1,
                     api_visibility="private")
    ui.queue(max_size=1).launch(share=False,show_error=False)


def _self_test():
    # Pruebas exclusivamente locales. No se leen credenciales, no se importa
    # ningún SDK, no se llaman adaptadores de red y no se escriben archivos.
    cases = (
        (_check_modal,{}),
        (_check_modal,{"MODAL_TOKEN_ID":"demo","MODAL_TOKEN_SECRET":"demo"}),
        (_check_modal,{"MUSICGENIA_MODAL_ZERO":"1"}),
        (_check_space,{}),
        (_check_space,{"MUSICGENIA_ZEROGPU_ZERO":"1","ACCELERATOR":"gpu","SPACE_ID":"demo"}),
        (_validate,{"caption":"x","duration":15,"seed":0,"bpm":120,"audio":"x"}),
        (_validate,{"caption":"https://example.org","duration":15,"seed":0,"bpm":120}),
        (_validate,{"caption":"x","duration":math.nan,"seed":0,"bpm":120}),
    )
    for fn,value in cases:
        try:
            fn(value)
        except CloudError:
            continue
        raise AssertionError(f"Se omitió el bloqueo de {fn.__name__}.")
    target = ("cuerdas suaves",15.25,8,90)
    if _validate(dict(caption=target[0],duration=target[1],seed=8,bpm=90))!=target:
        raise AssertionError("El adaptador ha alterado la petición de prueba.")
    print("OK · 8 bloqueos y 1 solicitud válida. Sin red ni generación.")


def main(argv=None):
    args = sys.argv[1:] if argv is None else argv
    try:
        if args==["--self-test"]:
            _self_test()
        elif args==["--gradio"] or (not args and os.getenv("SPACE_ID")):
            _gradio_space()
        elif len(args)==2:
            _write_modal(*args)
            print("WAV PCM estéreo de 48 kHz guardado.")
        else:
            raise CloudError("Uso local: python cloud.py solicitud.json salida.wav")
        return 0
    except CloudError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except Exception as exc:
        # Los mensajes de los SDK pueden incluir rutas o el contenido de la solicitud.
        print(f"No se completó la toma ({type(exc).__name__}). Comprueba la cuota, "
              "las dependencias y el registro del proveedor antes de repetir.",file=sys.stderr)
        return 1


if __name__=="__main__":
    raise SystemExit(main())
