"""Use the actual site in a temporary Edge profile. Pass --whisper to
authorize the optional ~67 MB model + runtime download for the ASR test.
"""
import argparse
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright


class Fixture(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class LocalServer(ThreadingHTTPServer):
    request_queue_size = 64

def test(ctx, port, args):
    p = ctx.pages[0]
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.add_init_script("""if (location.hostname==='127.0.0.1') {
      localStorage.setItem('MG-skipIntro','true');
      localStorage.removeItem('MG-azotea');
      localStorage.removeItem('MG-radio');
    }""")
    p.set_default_timeout(45000)
    p.goto(f'http://127.0.0.1:{port}/', wait_until='domcontentloaded')
    p.wait_for_function('()=>typeof st!=="undefined"&&!!st&&!busy&&window.Subtitles')
    p.evaluate("document.getElementById('intro')?.close()")
    print('Project',p.evaluate('st.key'))
    before = p.evaluate('JSON.stringify(st)')
    p.locator('#subsBtn').click()
    p.locator('#subAdd').click()
    assert p.locator('#subApply').is_disabled()
    p.locator('.subCue textarea').fill('Hola desde la azotea')
    p.locator('.subCue input').first.fill('0.12')
    p.locator('.subCue input').last.fill('2.34')
    p.locator('#subHighlight').check()
    p.locator('.subListen').click()
    p.wait_for_function('()=>Number(document.querySelector("#subTime").value)>.22')
    assert p.evaluate('JSON.stringify(st)') == before
    print('Manual playback OK')
    p.locator('#subApply').click()
    p.wait_for_function('()=>!busy&&st.caption?.subtitles?.items?.length===1')
    item = p.evaluate('st.caption.subtitles.items[0]')
    assert item == {'start':.12,'end':2.34,'text':'Hola desde la azotea'},item
    p.evaluate('seek(1)')
    p.wait_for_function("""()=>{
        let c=document.getElementById('subLayer');
        return c.width>0 && c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x)
    }""")
    print('Visible layer OK')
    p.locator('#undo').click()
    p.wait_for_function('()=>!busy&&!st.caption?.subtitles')
    assert p.evaluate('JSON.stringify(st)') == before
    print('Undo OK')
    p.locator('#subsBtn').click()
    srt = '1\n00:00:00,100 --> 00:00:01,100\nLa ciudad\n\n2\n00:00:02,100 --> 00:00:04,200\nDespierta & baila'
    p.locator('#subFile').set_input_files({'name':'test.srt','mimeType':'text/plain','buffer':srt.encode()})
    p.wait_for_function('()=>document.querySelectorAll(".subCue").length===2')
    p.locator('#subPosition').select_option('top')
    p.locator('#subStyle').select_option('paper')
    p.locator('#subHighlight').check()
    with p.expect_download() as download:
        p.locator('#subVtt').click()
    vtt = download.value.path().read_bytes()
    assert vtt.startswith(b'WEBVTT') and b'Despierta &amp; baila' in vtt
    p.locator('#subFile').set_input_files({'name':'test.vtt','mimeType':'text/vtt','buffer':vtt})
    p.wait_for_function('()=>document.querySelectorAll(".subCue").length===2')
    with p.expect_download() as download:
        p.locator('#subSrt').click()
    assert b'00:00:04,200' in download.value.path().read_bytes()
    p.locator('.subCue input').nth(2).fill('0.25')
    assert p.locator('#subApply').is_disabled()
    p.locator('.subCue input').nth(2).fill('2.1')
    for w,h in [(1360,880),(390,844),(330,690)]:
        p.set_viewport_size({'width':w,'height':h})
        p.wait_for_timeout(240)
        p.locator('#dialog').evaluate('(d)=>d.scrollTop=0')
        if args.screens:
            p.screenshot(path=str(Path(args.screens)/f'subtitles-{w}.png'))
        assert p.locator('#dialog').evaluate('d=>d.scrollWidth<=d.clientWidth+1'),w
    print('Round-trip SRT/VTT, overlap validation and narrow dialogs OK')
    p.locator('#subApply').click()
    p.wait_for_function('()=>!busy&&st.caption?.subtitles?.items?.length===2')
    assert p.evaluate('st.caption.subtitles.style')=='paper'
    assert p.evaluate('''() => {
        const n=structuredClone(st), previous=JSON.stringify(n.caption), duration=n.duration;
        resizeCut(n,6);
        const valid=n.caption.subtitles.items.every(c=>c.start>=0&&c.end<=6);
        resizeCut(n,duration);
        return valid && JSON.stringify(n.caption)===previous;
    }''')
    print('Duration change and restoration OK')
    if args.whisper:
        p.set_viewport_size({'width':1360,'height':880})
        p.evaluate("loadProject('radio')")
        p.evaluate('Subtitles.open()')
        p.locator('#subAI summary').click()
        p.evaluate("""() => {
            document.getElementById('subRun').click();
            document.getElementById('subStop').click();
        }""")
        assert 'cancelada' in p.locator('#subMsg').inner_text()
        p.locator('#subRun').click()
        p.wait_for_function('()=>!document.querySelector("#subRun").hidden',timeout=310000)
        print('Whisper result',p.locator('#subMsg').inner_text(),p.locator('.subCue textarea').count())
        assert p.locator('.subCue textarea').count()>0
        assert not p.evaluate('!!st.caption?.subtitles')
        p.locator('#subApply').click()
        p.wait_for_function('()=>!busy&&!!st.caption?.subtitles?.items.length')
        print('Whisper draft applied',p.evaluate('st.caption.subtitles.items[0]'))
    assert not errors,errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--profile',default='',help='Dedicated test profile for cache reuse only')
    parser.add_argument('--port',type=int,default=0)
    parser.add_argument('--whisper',action='store_true')
    parser.add_argument('--offline',action='store_true',help='Resolve local host only')
    parser.add_argument('--screens',default='',help='Existing output directory for screenshots')
    args = parser.parse_args()
    docs=Path(__file__).resolve().parents[1]/'docs'
    with LocalServer(('127.0.0.1',args.port),partial(Fixture,directory=str(docs))) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            flags=['--no-first-run','--disable-background-networking','--no-default-browser-check']
            if args.offline:
                flags.append('--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1')
            profile=str(Path(args.profile).resolve()) if args.profile else ''
            ctx=pw.chromium.launch_persistent_context(profile,channel='msedge',headless=True,args=flags,
                viewport={'width':1360,'height':880})
            try:
                test(ctx,server.server_port,args)
            finally:
                ctx.close()
                server.shutdown()


if __name__=='__main__':
    main()
