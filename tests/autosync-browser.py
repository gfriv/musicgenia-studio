"""Prueba de integración local con Chrome o Edge. No reproduce sonido por el altavoz."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class Fixture(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(page, url):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.add_init_script("localStorage.setItem('MG-skipIntro','true')")
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_function("!!st && !busy && st.key==='azotea' && !!data.B.video")
    page.evaluate("document.getElementById('intro')?.close()")
    snapshot = page.evaluate("JSON.stringify([st,history,data.B.url,now])")
    page.evaluate("AutoSync.open()")
    page.wait_for_selector("#asApply")
    assert page.locator(".asCut").count() == 8
    page.wait_for_function("document.querySelector('#asMovie').readyState>=2")
    assert page.evaluate("document.querySelector('#asArt').height > 0")
    page.click("#asCurrent")
    page.wait_for_function("!document.querySelector('#asMovie').paused")
    page.click("#asProposal")
    page.wait_for_function("document.querySelector('#asProposal').getAttribute('aria-pressed')==='true'")
    page.click("#asDiscard")
    assert page.evaluate("JSON.stringify([st,history,data.B.url,now])") == snapshot
    assert page.evaluate("fetch(data.B.url).then(r=>r.ok)")

    # Desplazar el material real cinco fotogramas. El desfase al ataque más
    # próximo puede ser menor de 200 ms si hay una subdivisión entre pulsos.
    page.evaluate("edit({...st,offsetFrames:5},'Prueba')")
    page.wait_for_function("!busy && st.offsetFrames===5")
    page.evaluate("AutoSync.open()")
    before = int(page.inner_text("#asEarlier").split()[0])
    after = int(page.inner_text("#asLater").split()[0])
    assert before > after and after < 10, (before, after)
    page.click("#asSuggest")
    page.select_option("[data-as-kind='2']", "hit")
    page.click("#asApply")
    page.wait_for_function("!busy && st.offsetFrames===0 && st.padHits.length>0")
    assert page.evaluate("st.padHits.some(h=>h.kind==='hit' && h.time===6)")
    page.evaluate("undo()")
    page.wait_for_function("!busy && st.offsetFrames===5 && !st.padHits.length")
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate("AutoSync.open()")
    assert page.evaluate("document.querySelector('#dialog').scrollWidth<=document.querySelector('#dialog').clientWidth")
    page.keyboard.press("Escape")
    page.wait_for_function("!document.querySelector('#dialog').open")
    assert not errors, errors
    print(f"OK | Azotea Club: {before} -> {after} ms | escucha A/B, descarte, acentos, deshacer y móvil")


def run(channel):
    folder = Path(__file__).resolve().parents[1] / "docs"
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Fixture, directory=str(folder)))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel=channel, headless=True,
                                         args=["--mute-audio", "--disable-background-networking"])
            try:
                check(browser.new_page(viewport={"width": 1366, "height": 768}),
                      f"http://127.0.0.1:{server.server_port}/")
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel", choices=("chrome", "msedge"), default="chrome")
    run(parser.parse_args().channel)
