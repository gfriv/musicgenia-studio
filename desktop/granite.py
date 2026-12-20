"""Spanish editing intents via an offline Granite 4.0 1B subprocess."""
import json
import os
from pathlib import Path
import re
import subprocess
import time
import unicodedata


ROOT = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "MusicGenia" / "text"
CLI = ROOT / "bin" / "llama-cli.exe"
MODEL = ROOT / "granite-4.0-1b-Q4_K_M.gguf"
LABELS = ("short", "long", "voice", "rise", "soft", "final", "alternate",
          "quieter", "louder", "reset", "undo", "unknown")
EXCLUSIVE = ({"short", "long"}, {"quieter", "louder"}, {"rise", "soft"})
SYSTEM = """Etiqueta una petición de edición musical en español. Usa solo las acciones pedidas.
short: recortar a 15 segundos.
long: extender a 30 segundos.
voice: entender mejor la voz, bajar el fondo al hablar.
rise: dar más energía o intensidad al fragmento.
soft: suavizar el fragmento.
final: reforzar el cierre, rematar el final.
alternate: sustituir la locución por otra.
quieter: bajar el volumen de la música.
louder: subir el volumen de la música.
reset: restablecer todo el original.
undo: deshacer el último cambio.
unknown: otras peticiones.
Ejemplos:
Haz la cuña más corta y despeja la voz -> [[short,voice]]
Más fuerza en este tramo -> [[rise]]
Pon otra locución -> [[alternate]]
Escribe un correo -> [[unknown]]
La respuesta contiene exclusivamente las etiquetas, entre corchetes dobles."""


def _prompt(text, st):
    # Do not expose paths, file metadata or the rest of the studio's state.
    state = {key: round(float(st[key]), 2) for key in ("duration", "start", "end", "duck", "gain")
             if isinstance(st.get(key), (float, int)) and abs(st[key]) < 10000}
    guide = ""
    if re.search(r"(?i)\b(?:m[uú]sica|volumen|ganancia|decibelios|db)\b", text):
        guide = ("Ejemplos de volumen: Más volumen musical -> [[louder]]. "
                 "Más larga y con menos volumen -> [[long,quieter]]. "
                 "Música más baja durante la locución -> [[voice]].\n")
    return (guide + "Estado actual, solo como referencia: " + json.dumps(state, separators=(",", ":")) +
            "\nPetición: " + json.dumps(text, ensure_ascii=False) + " ->")


def _grammar(max_actions, text=""):
    more = f' ("," label){{0,{max_actions-1}}}' if max_actions > 1 else ''
    allowed = LABELS
    # Distinguish an overall music level change from ducking underneath speech.
    # Retain all other intents and the option to abstain.
    level = re.search(r"(?i)\b(?:m[uú]sica|volumen|ganancia|decibelios|db)\b", text)
    speech = re.search(r"(?i)\b(?:voz|voces|locu|habl|di[aá]log|anunci|narr|tap|entien|entend|mensaje|vocal|dicci|letra|cant|palabra|texto|frase|cu[nñ]a|persona|clar|presentador)", text)
    if level and not speech:
        allowed = tuple(a for a in LABELS if a not in ("voice", "alternate"))
    return ('root ::= "[[" label' + more + ' "]]"\nlabel ::= ' +
            ' | '.join(json.dumps(a) for a in allowed))


def _parse(out, limit):
    # llama-cli builds may also echo the original prompt when piped.
    matches = re.findall(r"(?m)^\s*\[\[([a-z]+(?:,[a-z]+)*)\]\]\s*$", out)
    if not matches:
        raise RuntimeError("Granite no produjo una respuesta válida.")
    return _accept(matches[-1].split(","), limit)


def _accept(actions, limit):
    if len(actions) > limit or any(a not in LABELS for a in actions):
        raise RuntimeError("Granite devolvió una acción no permitida.")
    chosen = set(actions)
    if any(pair <= chosen for pair in EXCLUSIVE):
        return ["unknown"]
    if len(chosen) > 1 and chosen & {"undo", "reset", "unknown"}:
        return ["unknown"]
    return list(dict.fromkeys(actions))


def _validate_scope(actions, text):
    """Block unsupported topics and sensitive edits without an explicit request."""
    plain = "".join(c for c in unicodedata.normalize("NFD", text.casefold())
                    if not unicodedata.combining(c))
    if re.search(r"\b(?:no quiero cambios|no hagas nada|no cambies|dejalo igual)\b", plain):
        return ["unknown"]
    # A short prompt can elicit a valid but unrelated label from this 1B model.
    # These checks can abstain, never replace Granite's decision with another edit.
    evidence = {
        "short": r"\b(?:15s?|quince|breve\w*|cort[ao]\w*|acort\w*|recort\w*|reduc\w*|abrev\w*|mitad|condens\w*|menos segundos)\b",
        "long": r"\b(?:30s?|treinta|larg[oa]\w*|alarg\w*|extend\w*|extiend\w*|ampli\w*|complet[oa]\w*|doble|mas segundos|mas duracion|prolong\w*)\b",
        "undo": r"\b(?:desha\w*|reviert\w*|revert\w*|atras|ultimo|anterior|undo|anula\w*)\b",
        "reset": r"\b(?:reinici\w*|restaur\w*|restabl\w*|reset\w*|principio|inicial|original|cero|todos los cambios)\b",
    }
    if any(a in evidence and not re.search(evidence[a], plain) for a in actions):
        return ["unknown"]
    return actions


def classify(text: str, st: dict) -> list[str]:
    """Return validated labels. Engine errors stay distinct from unsupported requests."""
    if not isinstance(text, str) or not text.strip():
        return ["unknown"]
    if len(text) > 500:
        raise ValueError("Escribe una orden de un máximo de 500 caracteres.")
    if not MODEL.is_file() or not CLI.is_file():
        raise RuntimeError("Granite o llama-cli no están instalados en este equipo.")
    clean = " ".join(unicodedata.normalize("NFC", text).split())
    clean = re.sub(r"[<>|\x00-\x1f]", " ", clean).strip()
    parts = [s.strip() for s in re.split(r"(?i)\b(?:y|e|también|luego|después|además)\b|[,;.](?=\s+\w)", clean)
             if s.strip()]
    deadline = time.monotonic() + 120.
    result = _request(clean, st, min(4, max(1, len(parts))), deadline)
    if result == ["unknown"] and len(parts) == 2 and not re.search(r"(?i)\bno\b", clean):
        # A small model can mix up a duration and a level change in the same sentence.
        # Retry exactly two clauses independently, within the original time limit.
        if time.monotonic() + 30. < deadline:
            pair = [_request(part, st, 1, deadline)[0] for part in parts]
            result = _accept(pair, 2)
    return result


def _request(clean, st, limit, deadline):
    cmd = [str(CLI), "-m", str(MODEL), "--offline", "-c", "2048", "-t", "3",
           "-n", "40", "--temp", "0", "--no-warmup", "--no-display-prompt", "--single-turn",
           "--simple-io", "--color", "off", "--reasoning", "off", "--no-escape",
           "--grammar", _grammar(limit, clean), "--log-disable", "-sys", SYSTEM, "-p", _prompt(clean, st)]
    try:
        remaining = max(.01, deadline-time.monotonic())
        done = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, timeout=remaining,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("Granite no respondió en dos minutos.") from exc
    except OSError as exc:
        raise RuntimeError("No se pudo abrir el ejecutable local de Granite.") from exc
    if done.returncode:
        raise RuntimeError("Problema al ejecutar el modelo local Granite.")
    return _validate_scope(_parse(done.stdout.decode("utf-8", "replace"), limit), clean)
