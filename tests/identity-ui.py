"""Check the visual identity, desk switching and visible controls with one page at a time.

python tests/identity-ui.py [https://gfriv.github.io/musicgenia-studio/]
"""
import argparse
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import threading
from urllib.parse import urljoin, urlsplit

from playwright.sync_api import sync_playwright


DOCS = Path(__file__).resolve().parents[1] / "docs"
SIZES = [(320, 620), (390, 844), (710, 685), (820, 1180),
         (1024, 768), (1280, 720), (1440, 900), (1920, 1080)]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass  # Closing About releases its example video.


# Decode the actual favicon, even on headless browsers that don't request one.
# Check all mobile brands, including the two screens that require a video.
ASSETS = r"""async selectors => {
    const errors = [];
    const icon = document.querySelector('link[rel~="icon"]');
    if (!icon) errors.push('missing favicon');
    const checks = [];
    if (icon) {
        const probe = new Image();
        probe.src = icon.href;
        checks.push(['favicon', probe]);
    }
    for (const selector of selectors) {
        const img = document.querySelector(selector+' img[src*="mark.svg"]');
        if (img) checks.push([selector, img]);
        else errors.push(selector+' missing mark');
    }
    for (const [name, img] of checks) {
        const url = new URL(img.currentSrc || img.src);
        if (url.pathname !== new URL('web/mark.svg', document.baseURI).pathname ||
            url.origin !== location.origin || url.search.length < 2)
            errors.push(name+' expected versioned web/mark.svg, got '+url.href);
        try { await img.decode(); } catch { errors.push(name+' undecodable '+url.href); }
        if (!img.complete || !img.naturalWidth || !img.naturalHeight)
            errors.push(name+' invalid image dimensions');
    }
    for (const use of document.querySelectorAll('svg use')) {
        const ref = use.getAttribute('href') || use.getAttribute('xlink:href');
        if (!ref || (ref.startsWith('#') && !document.getElementById(ref.slice(1))))
            errors.push('missing SVG symbol '+ref);
    }
    return errors;
}"""


# Measure before any locator action can scroll a clipped control into view.
LAYOUT = r"""async ([selector, required]) => {
    await document.fonts.ready;
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const root = document.querySelector(selector), issues = [];
    const visible = el => el && el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
        && el.getClientRects().length && el.getBoundingClientRect().width > 0
        && el.getBoundingClientRect().height > 0;
    if (!visible(root)) return [selector+' hidden'];
    const mark = root.querySelector('img[src*="mark.svg"]');
    const name = el => el.id || el.dataset.choose || el.dataset.mode ||
        el.getAttribute('aria-label') || el.innerText?.trim().slice(0,30) || el.tagName;
    for (const node of [document.documentElement, document.body, root]) {
        if (node.scrollWidth > node.clientWidth+1)
            issues.push(name(node)+' horizontal overflow '+node.scrollWidth+' > '+node.clientWidth);
    }
    for (const key of required) {
        if (!visible(root.querySelector(key))) issues.push('missing or hidden '+key);
    }
    if (!visible(mark)) issues.push('logo hidden');
    const bounds = (el,label) => {
        const r = el.getBoundingClientRect();
        let l=0, t=0, b=innerHeight, right=innerWidth;
        for(let p=el.parentElement; p && p!==document.body; p=p.parentElement) {
            const s=getComputedStyle(p), box=p.getBoundingClientRect();
            if (s.overflowX!=='visible') {
                l=Math.max(l,box.left+p.clientLeft);
                right=Math.min(right,box.left+p.clientLeft+p.clientWidth);
            }
            if (s.overflowY!=='visible') {
                t=Math.max(t,box.top+p.clientTop);
                b=Math.min(b,box.top+p.clientTop+p.clientHeight);
            }
        }
        if (r.left<l-1 || r.right>right+1 || r.top<t-1 || r.bottom>b+1)
            issues.push(label+' clipped '+[r.left,r.top,r.right,r.bottom].map(Math.round).join(','));
        return r;
    };
    if (visible(mark)) bounds(mark,'logo');
    const controls = selector==='#about' ? '#closeAbout' :
        'button, a[href], label, input:not(label input)';
    for (const el of [...root.querySelectorAll(controls)].filter(visible)) {
        const r=bounds(el,name(el));
        if (!el.disabled && getComputedStyle(el).pointerEvents!=='none' &&
            !el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))
            issues.push(name(el)+' not hit-testable at center');
    }
    for (const img of [...root.querySelectorAll('img')].filter(visible)) {
        if (!img.complete || !img.naturalWidth) issues.push('broken image '+img.src);
    }
    for (const el of root.querySelectorAll('i[data-lucide]'))
        if (el.getClientRects().length) issues.push('unresolved icon '+el.dataset.lucide);
    for (const svg of [...root.querySelectorAll('svg')].filter(visible)) {
        const box=svg.getBBox();
        if (!box.width && !box.height) issues.push('empty SVG '+(svg.dataset.lucide||name(svg.parentElement)));
    }
    return issues;
}"""


def verify(browser, base):
    failures = []

    def page_for(path, mobile=False):
        p = browser.new_page(viewport=dict(width=390, height=844) if mobile else dict(width=1280, height=720),
                             is_mobile=mobile, has_touch=mobile, reduced_motion="reduce")
        p.set_default_timeout(45000)
        p.on("pageerror", lambda error: failures.append(path+" "+str(error)))
        p.goto(urljoin(base, path), wait_until="domcontentloaded")
        return p

    def report(where, errors):
        for msg in errors:
            print("FAIL", where, msg, flush=True)
            failures.append(where+" "+msg)

    def inspect(label, root, required, sizes=SIZES):
        p.mouse.move(0, 0)
        for width, height in sizes:
            p.set_viewport_size(dict(width=width, height=height))
            report(f"{label} {width}x{height}", p.evaluate(LAYOUT, [root, required]))
        print(label, "checked", len(sizes), "sizes", flush=True)

    def snapshot():
        return p.evaluate("({project:structuredClone(st), position:now, take:which, mode:document.body.dataset.mode})")

    def desk(skin):
        assert p.evaluate("""skin => document.body.dataset.skin===skin &&
            ['current','retro'].every(k=>document.querySelector('[data-choose='+k+']')
                ?.getAttribute('aria-pressed')===String(k===skin)) &&
            [...document.querySelectorAll('#modes [data-mode]')].every(el=>
                el.getAttribute('aria-pressed')===String(el.dataset.mode===document.body.dataset.mode)) &&
            ['A','B','C'].every(k=>document.querySelector('#pick'+k).classList.contains('on')===(k===which))
            """, skin), skin+" inconsistent desk, mode or selected take"

    def about(origin, label):
        p.click(origin)
        p.wait_for_selector("#about[open]")
        assert p.get_attribute(origin, "aria-expanded") == "true"
        report(label+" About", p.evaluate(LAYOUT, ["#about", ["#closeAbout"]]))
        p.click("#closeAbout")
        p.wait_for_selector(origin+'[aria-expanded="false"]')
        assert p.is_hidden("#about")

    p = page_for("?estudio=1")
    try:
        p.wait_for_function("typeof st!=='undefined' && !!st && !busy && document.querySelector('#intro').open")
        report("studio", p.evaluate(ASSETS, ["#intro", "#designs", "#about"]))
        assert not p.locator('#intro [data-choose] img[src*="preview-"]').count(), "old welcome screenshot"
        p.click("#previewSong")
        p.wait_for_function("document.querySelector('#themeSong').currentTime > .1")
        p.click("#introImport")
        p.wait_for_selector("#upload")
        p.wait_for_function("document.querySelector('#themeSong').paused")
        p.click("#close")
        p.click("#designs")
        p.click("#previewSong")
        p.wait_for_function("document.querySelector('#themeSong').currentTime > .1")
        p.click("[data-choose=current]")
        p.wait_for_function("document.querySelector('#themeSong').paused")
        p.wait_for_selector("#intro", state="hidden")
        p.evaluate("()=>{pause();select('A');seek(Math.min(3.125,st.duration/2))}")
        initial = snapshot()
        assert initial["position"] > 0 and initial["take"] == "A"
        for skin, target in [("current", "retro"), ("retro", "current")]:
            desk(skin)
            inspect(skin+" header", "body > header", ["#designs", "#shelf", "#aboutBtn", "#export"])
            p.click('#modes [data-mode="studio"]')
            p.wait_for_selector('body[data-mode="studio"]')
            desk(skin)
            report(skin+" studio", p.evaluate(LAYOUT, ["body > header", ["#designs", "#aboutBtn"]]))
            p.click('#modes [data-mode="seq"]')
            p.wait_for_selector('body[data-mode="seq"]')
            desk(skin)
            about("#aboutBtn", skin)
            p.click("#designs")
            p.wait_for_selector("#intro[open]")
            inspect(skin+" welcome", "#intro", ["#introAbout", "#welcomeClose", ".phoneLink",
                    "[data-choose=current]", "[data-choose=retro]"], SIZES[::-1])
            about("#introAbout", skin+" welcome")
            p.click("#intro .phoneLink")
            p.wait_for_selector("#phoneInfo[open]")
            p.keyboard.press("Escape")
            p.wait_for_selector("#phoneInfo", state="hidden")
            p.click("#welcomeClose")
            p.wait_for_selector("#intro", state="hidden")
            assert snapshot() == initial, skin+" opening/closing dialogs changed the project"
            p.click("#designs")
            p.click("[data-choose="+target+"]")
            p.wait_for_selector("#intro", state="hidden")
            desk(target)
            assert snapshot() == initial, target+" changed the project, playhead, view or take"
    finally:
        p.close()

    p = page_for("mobile.html", mobile=True)
    try:
        p.wait_for_selector("#home header")
        report("mobile", p.evaluate(ASSETS, ["#home header", "#editor header", "#done header"]))
        inspect("mobile", "#home header", ["#help"])
    finally:
        p.close()
    assert not failures, "\n".join(failures)
    print("OK", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", help="HTTPS base URL of the published site")
    args = parser.parse_args()
    server = None
    if args.url:
        parsed = urlsplit(args.url)
        if parsed.scheme != "https" or not parsed.netloc:
            parser.error("Expected an HTTPS base URL")
        url = urljoin(args.url, "./") if parsed.path.endswith(".html") else args.url.rstrip("/")+"/"
    else:
        server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(DOCS)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/"
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="msedge" if sys.platform=="win32" else None,
                headless=True, args=["--disable-background-networking", "--disable-webgl"])
            try:
                verify(browser, url)
            finally:
                browser.close()
    finally:
        if server:
            server.shutdown()
            server.server_close()
