"""Check the welcome and header routes to About in both MusicGenia studios.

Run python tests/about-ui.py, optionally followed by the HTTPS URL to test.
"""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import threading

from playwright.sync_api import TimeoutError as PlaywrightTimeout, sync_playwright


docs = Path(__file__).resolve().parents[1] / 'docs'
sizes = [(320, 620), (360, 700), (390, 844), (768, 1024), (801, 720), (820, 1180),
         (1024, 768), (1251, 768), (1366, 768), (1440, 900), (1540, 920), (1920, 1080)]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def local():
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(docs)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


# Restrict intersections to the painted area of each button. The mode strip
# may scroll on a phone. Buttons clipped by that strip cannot cover siblings.
header_geometry = r"""() => {
    const header = document.querySelector('body > header');
    const about = header.querySelector('#aboutBtn');
    const issues = [];
    const name = el => el.id ? '#'+el.id : el.dataset.mode || el.innerText.trim();
    function visible(el, rect) {
        let l=Math.max(0,rect.left), r=Math.min(innerWidth,rect.right);
        let t=Math.max(0,rect.top), b=Math.min(innerHeight,rect.bottom);
        for(let p=el;p;p=p.parentElement){
            const css=getComputedStyle(p);
            if(css.display==='none'||css.visibility==='hidden'||Number(css.opacity)===0)return null;
            const bounds=p.getBoundingClientRect();
            if(css.overflowX!=='visible'){
                l=Math.max(l,bounds.left+p.clientLeft);
                r=Math.min(r,bounds.left+p.clientLeft+p.clientWidth);
            }
            if(css.overflowY!=='visible'){
                t=Math.max(t,bounds.top+p.clientTop);
                b=Math.min(b,bounds.top+p.clientTop+p.clientHeight);
            }
        }
        return r>l&&b>t ? {l,r,t,b} : null;
    }
    const buttons=[];
    for(const el of header.querySelectorAll('button')){
        const box=visible(el,el.getBoundingClientRect());
        if(box)buttons.push({el,...box});
    }
    for(let i=0;i<buttons.length;i++)for(const a of buttons.slice(i+1)){
        const b=buttons[i];
        const x=Math.max(a.l,b.l), y=Math.max(a.t,b.t);
        const w=Math.min(a.r,b.r)-x, h=Math.min(a.b,b.b)-y;
        if(w<=1||h<=1)continue;
        // Ignore contacts confined to rounded, unpainted corners.
        const overlap=[.2,.5,.8].some(u=>[.2,.5,.8].some(v=>{
            const stack=document.elementsFromPoint(x+w*u,y+h*v);
            return stack.includes(a.el)&&stack.includes(b.el);
        }));
        if(overlap)issues.push('overlap '+name(a.el)+' / '+name(b.el)+' '+
            w.toFixed(1)+' × '+h.toFixed(1)+' px at '+Math.round(x)+','+Math.round(y));
    }
    if(!about||!buttons.some(b=>b.el===about)){
        issues.push('header #aboutBtn missing or hidden');
        return issues;
    }
    const walker=document.createTreeWalker(about,NodeFilter.SHOW_TEXT);
    const labels=[];
    let node;
    while((node=walker.nextNode())){
        if(!node.textContent.trim()||node.parentElement.closest('svg'))continue;
        const range=document.createRange();
        range.selectNodeContents(node);
        const rectangles=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);
        if(!rectangles.length)continue;
        if(rectangles.every(rect=>{
            const shown=visible(node.parentElement,rect);
            return shown&&shown.r-shown.l>=rect.width-1&&shown.b-shown.t>rect.height*.5;
        }))labels.push(node.textContent.trim());
    }
    const label=labels.join(' ').replace(/\s+/g,' ').toLocaleLowerCase('es');
    if(label!=='¿qué es esto?')issues.push('visible #aboutBtn text: '+JSON.stringify(label));
    return issues;
}"""


def verify(p, url):
    failures = []
    errors = []
    p.set_default_timeout(50000)
    p.on('pageerror', lambda e: (errors.append(str(e)), print('ERROR', str(e)[:450], flush=True)))

    def wait(expr='true'):
        p.wait_for_function("typeof st!=='undefined' && !!st && !busy && (" + expr + ')')

    def stable():
        p.evaluate("""async () => {
            await document.fonts.ready;
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        }""")

    def snapshot():
        return p.evaluate('({state:structuredClone(st),position:now,version:which,skin:document.body.dataset.skin})')

    def check_layout(label, selector):
        stable()
        issues = p.evaluate("""selector => {
            const issues=[];
            for(const el of [document.documentElement, document.body, document.querySelector(selector)]) {
                const name=el.id||el.tagName;
                const rect=el.getBoundingClientRect();
                if(el.scrollWidth>el.clientWidth+1)
                    issues.push(name+' horizontal overflow '+el.scrollWidth+' > '+el.clientWidth);
                if(rect.left < -1 || rect.right > innerWidth+1)
                    issues.push(name+' outside viewport: '+Math.round(rect.left)+'…'+Math.round(rect.right));
            }
            return issues;
        }""", selector)
        if selector == 'body > header':
            issues.extend(p.evaluate(header_geometry))
        for issue in issues:
            print('LAYOUT', label, issue, flush=True)
            failures.append(label+' '+issue)

    def check_about(label):
        p.wait_for_selector('#about[open]', state='visible')
        check_layout(label+' about', '#about')
        videos = p.locator('#about video')
        assert videos.count() > 0, label+' no videos in #about'
        assert videos.evaluate_all('all=>all.every(v=>v.controls)'), label+' video without controls'
        assert p.locator('#closeAbout').is_visible(), label+' missing close button'

    p.goto(url.split('#')[0] + '#que-es', wait_until='domcontentloaded')
    wait("$('about').open")
    check_about('direct link')
    for key in ('sonido', 'montaje'):
        button = p.locator('[data-example=' + key + ']')
        if button.get_attribute('aria-pressed') != 'true':
            button.click()
        wait("$('aboutMovie').currentSrc.endsWith('/" + key + ".mp4') && $('aboutMovie').readyState >= 2")
        p.evaluate("async () => {await $('aboutMovie').play()}")
        wait("$('aboutMovie').currentTime > .15")
        assert p.evaluate("Math.abs($('aboutMovie').duration - 6) < .1")
    p.locator('#about summary').nth(2).click()
    assert p.locator('#about details[open]').count() == 1
    p.click('#closeAbout')
    wait("!$('aboutMovie').hasAttribute('src') && $('aboutMovie').paused")
    p.wait_for_selector('#intro[open]')
    for skin in ('current', 'retro'):
        if not p.is_visible('#intro[open]'):
            p.click('#designs')
        p.click('[data-choose='+skin+']')
        wait("document.body.dataset.skin==='"+skin+"'&&!$('intro').open")
        # A non-zero playhead catches accidental resets to the start.
        p.evaluate('()=>{pause();seek(Math.min(3.125,st.duration/2))}')
        initial = snapshot()
        assert initial['position'] > 0
        p.click('#designs')
        p.wait_for_selector('#intro[open]')
        check_layout(skin+' welcome', '#intro')
        p.click('#introAbout')
        check_about(skin+' welcome')
        p.click('#closeAbout')
        p.wait_for_selector('#about', state='hidden')
        if p.is_visible('#intro[open]'):
            p.click('#welcomeClose')
        wait("!$('intro').open")
        assert snapshot() == initial, skin+' welcome changed the edit or playhead'

        for i, (w, h) in enumerate(sizes):
            label = f'{skin} {w}×{h}'
            p.set_viewport_size(dict(width=w, height=h))
            check_layout(label, 'body > header')
            before = snapshot()
            try:
                p.click('body > header #aboutBtn', timeout=3000)
            except PlaywrightTimeout:
                failures.append(label+' #aboutBtn not clickable')
                print('LAYOUT', failures[-1], flush=True)
                continue
            check_about(label)
            if i % 2:
                p.click('#closeAbout')
            else:
                p.keyboard.press('Escape')
            p.wait_for_selector('#about', state='hidden')
            wait()
            assert snapshot() == before, label+' About changed the edit or playhead'
            print(label, 'checked', flush=True)

        # Enter Clips from a running session, once on mobile and once on desktop.
        w, h = (390, 844) if skin == 'current' else (1366, 768)
        p.set_viewport_size(dict(width=w, height=h))
        stable()
        before = snapshot()
        p.click('#aboutBtn')
        check_about(skin+' Clips')
        p.click('#aboutClips')
        wait("$('clips').open&&!$('about').open")
        p.click('#clipAbout')
        check_about(skin + ' from Clips')
        assert p.is_hidden('#aboutImport')
        p.click('#aboutClips')
        wait("$('clips').open && !$('about').open")
        p.click('#leaveClips')
        wait("!$('clips').open")
        after = snapshot()
        # Clips is allowed to remember its own settings on exit.
        for item in (before, after):
            item['state'].pop('clip', None)
        assert before == after, skin+' Clips changed the edit or playhead'
        p.set_viewport_size(dict(width=1366, height=768))

    for action, title in [('Guide', 'Guía rápida'), ('Import', 'Importar material')]:
        p.click('#aboutBtn')
        p.click('#about' + action)
        wait("$('dialog').open && !$('about').open")
        assert p.inner_text('#dialogtitle') == title
        p.click('#close')
        wait("!$('dialog').open")
    assert not errors, errors
    assert not failures, '\n'.join(failures)
    print('OK', flush=True)


if __name__ == '__main__':
    url = next((x for x in sys.argv if x.startswith('https://')), None)
    server = None if url else local()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge' if sys.platform == 'win32' else None,
                headless=True, args=['--disable-background-networking', '--enable-unsafe-swiftshader'])
            try:
                page = browser.new_page(viewport=dict(width=1366, height=768))
                verify(page, url or f'http://127.0.0.1:{server.server_port}/')
            finally:
                browser.close()
    finally:
        if server:
            server.shutdown()
            server.server_close()
