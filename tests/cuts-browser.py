"""Prueba sin red con los recursos de la aplicación y un navegador local.

python tests/cuts-browser.py [--channel msedge]
Requiere Playwright para Python y Chrome o Edge con decodificación H.264 y MP3.
"""
import argparse
import base64
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


DOCS = Path(__file__).resolve().parents[1] / "docs"
MEDIA = DOCS / "media"


def load(page, name):
    """Pasar el fichero al navegador como si se hubiese seleccionado localmente."""
    data = base64.b64encode((MEDIA / name).read_bytes()).decode("ascii")
    return page.evaluate("""async ([name, data]) => {
      const video = name.endsWith('.mp4');
      const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      const file = new File([bytes], name, {type: video ? 'video/mp4' : 'audio/mpeg'});
      const form = new FormData();
      form.set('source', file);
      form.set('mode', video ? 'ignore' : 'music');
      form.set('style', 'car');
      const p = await StudioWeb.localFile(form);
      if (!video) {
        const { bpm, beats } = StudioWeb.pulse(p.files.track);
        return {bpm, beats};
      }
      try {
        const controller = new AbortController();
        const pending = StudioWeb.detectCuts(p.source, p.duration, controller.signal);
        controller.abort();
        let cancelled = false;
        try { await pending; } catch (e) { cancelled = e.name === 'AbortError'; }
        const started = performance.now();
        const cuts = await StudioWeb.detectCuts(p.source, p.duration, new AbortController().signal);
        const elapsed = (performance.now() - started) / 1000;
        // El análisis no debe revocar la URL que utiliza el reproductor.
        const stillValid = (await fetch(p.source)).ok;
        return {cancelled, cuts, elapsed, stillValid};
      } finally { URL.revokeObjectURL(p.source); }
    }""", [name, data])


def run(channel):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=channel, headless=True, args=["--mute-audio"])
        try:
            page = browser.new_page(offline=True)
            page.set_content('<!doctype html><meta charset="utf-8"><title>Prueba local</title>')
            page.add_script_tag(path=str(DOCS / "web/browser.js"))
            video = load(page, "car.mp4")
            cuts = video["cuts"]
            expected = json.loads((MEDIA / "shots.json").read_text(encoding="utf-8"))["car"][1:]
            assert video["cancelled"] and video["stillValid"]
            assert cuts[0] == 0 and cuts == sorted(set(cuts))
            # Los marcadores de montaje también pueden incluir cambios graduales.
            matches = sum(any(abs(t - cut) <= 0.10 for cut in cuts[1:]) for t in expected)
            assert matches >= 0.8 * len(expected) and len(cuts) - 1 - matches <= 2, cuts
            print(f"car.mp4: {matches}/{len(expected)} cortes a 100 ms en {video['elapsed']:.2f} s")
            for name, tempo in (("brava.mp3", 120), ("ultramar.mp3", 120), ("luz-baja.mp3", 90)):
                pulse = load(page, name)
                assert abs(pulse["bpm"] - tempo) <= 0.25, (name, pulse)
                assert len(pulse["beats"]) >= 20 and pulse["beats"][0] < 0.05, (name, pulse)
                print(f"{name}: {pulse['bpm']} BPM, {len(pulse['beats'])} pulsos")
        finally:
            browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel", choices=("chrome", "msedge"), default="chrome")
    run(parser.parse_args().channel)
