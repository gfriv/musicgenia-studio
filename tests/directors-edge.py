"""Exercise both optional language models in an isolated Edge profile.

Run python tests/directors-edge.py --download from the repository root.
The first run downloads about 700 MB, including Transformers.js and its runtime.
Use --only smol for the lighter model. Do not pass an everyday browser profile.
"""
import argparse
import json
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


class Fixture(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/':
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html;charset=UTF-8')
        self.end_headers()
        self.wfile.write(b'''<!doctype html><meta charset="utf-8">
            <section id="direct" style="width:290px"><div id="directorModels"></div></section>
            <script src="/web/directors.js"></script><script>Directors.mount()</script>''')

    def log_message(self, *args):
        pass


def verify(ctx, port, models):
    page = ctx.pages[0]
    sent = []
    page.on('request', lambda r: sent.append((r.method, urlsplit(r.url).hostname)))
    page.on('pageerror', lambda e: print('Page error', str(e).split('?')[0][:140]))
    page.goto(f'http://127.0.0.1:{port}/')
    select, start, stop, status = (page.locator(s) for s in (
        '#directorModels select', '[data-start]', '[data-stop]', '[data-status]'))
    assert not page.evaluate('Directors.active()')
    select.select_option('smol')
    assert page.evaluate('Directors.active()')
    assert page.evaluate('Directors.interpret("Sube la música",{})') == {}
    assert all(host == '127.0.0.1' for _,host in sent), 'Network request before consent'
    page.evaluate('''() => {
        document.querySelector("[data-start]").click();
        document.querySelector("[data-stop]").click();
    }''')
    assert not page.evaluate('Directors.active()')
    for model in models:
        select.select_option(model)
        print('Activating',model)
        t = monotonic()
        start.click()
        page.wait_for_function(
            """() => ['error','ready'].includes(document.querySelector('[data-status]').dataset.phase)""",
            timeout=900000)
        assert status.get_attribute('data-phase') == 'ready', status.inner_text()
        print('Loaded',model,round(monotonic()-t,2),'s')
        assert page.evaluate('document.querySelector("#direct").scrollWidth <= 290')
        # A local inference must still work with the network disconnected.
        ctx.set_offline(True)
        sent.clear()
        try:
            for prompt, expected in [
                ('Sube la música 3 dB', {'gain':1}),
                ('Baja la música 4 dB', {'gain':-6}),
                ('Fija el tempo a 125 BPM', {'engine':'score','musicOff':False,'tempo':125}),
                ('Baja la voz 3 dB', {'voiceGain':-4}),
                ('Fija la voz a −3 dB', {'voiceGain':-3}),
                ('La música suena demasiado baja', {'gain':1} if model=='smol' else None),
                ('Fundido de salida de 2,5 s', {'fadeOut':2.5}),
                ('Textura acústica', {'engine':'score','musicOff':False,'texture':'acoustic'}),
                ('Dale espacio a la voz', {'duck':10} if model=='smol' else None),
                ('Aumenta la calidez', {'warmth':77}),
                ('Baja la anchura estéreo', {'width':22}),
                ('Sube la música 50 dB', {'gain':8}),
            ]:
                t = monotonic()
                got = page.evaluate('(s)=>Directors.interpret(s,{gain:-2,voiceGain:-1,tempo:100,duck:6,width:32,warmth:67})',prompt)
                print(prompt,json.dumps(got),round(monotonic()-t,2),'s',flush=True)
                if expected is not None:
                    assert got == expected, (prompt,expected,got,status.inner_text())
            assert page.evaluate('Directors.interpret("Baja 3 dB del segundo 4 al 9",{})') is None
            assert page.evaluate('Directors.interpret("Deshacer",{})') is None
            assert page.evaluate('''() => {
                const result=Directors.interpret('Sube la música',{gain:0});
                document.querySelector('[data-stop]').click();
                return result;
            }''') == {}
            assert not page.evaluate('Directors.active()')
            assert not sent, sent
        finally:
            ctx.set_offline(False)
    # Browser policy or a missing Worker API must leave the rule engine available.
    select.select_option('smol')
    page.evaluate('''() => {
        window.Worker = class {constructor() {throw Error('disabled')}};
        document.querySelector('[data-start]').click();
    }''')
    assert status.get_attribute('data-phase') == 'error'
    assert not page.evaluate('Directors.active()')
    print('OK')


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--download', action='store_true', required=True, help='Accept model download')
    p.add_argument('--only', choices=['smol','qwen'])
    p.add_argument('--profile', default='', help='Optional, dedicated test directory for caching')
    p.add_argument('--port', type=int, default=0, help='Use a stable origin to reuse test cache')
    args = p.parse_args()
    root = Path(__file__).resolve().parents[1] / 'docs'
    with ThreadingHTTPServer(('127.0.0.1',args.port),partial(Fixture,directory=str(root))) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            profile = str(Path(args.profile).resolve()) if args.profile else ''
            ctx = pw.chromium.launch_persistent_context(profile,channel='msedge',headless=True,
                args=['--no-first-run','--disable-background-networking','--no-default-browser-check'])
            try:
                verify(ctx,server.server_port,[args.only] if args.only else ['smol','qwen'])
            finally:
                ctx.close()
                server.shutdown()


if __name__ == '__main__':
    main()
