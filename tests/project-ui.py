"""Run with Playwright for Python. No optional model downloads.
Use --movie to also check burned-in captions on an exported 6 s MP4.
"""
from pathlib import Path
import tempfile, functools, sys, threading
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass

def local():
    s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(root/'docs')))
    threading.Thread(target=s.serve_forever,daemon=True).start()
    return 'http://127.0.0.1:'+str(s.server_port)+'/'

errors=[]
with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
    app=next((x for x in sys.argv if x.startswith('https://')),None) or local()
    channel='msedge' if sys.platform=='win32' else None
    b=pw.chromium.launch(channel=channel,headless=True,args=['--disable-background-networking','--enable-unsafe-swiftshader'])
    p=b.new_page(viewport=dict(width=1366,height=768))
    p.on('pageerror',lambda e:(errors.append(e),print('ERROR',e.stack[:450],flush=True)))
    p.on('console',lambda m:print(m.type,m.text[:140]) if m.type in ('warning','error') else None)
    p.set_default_timeout(58000)
    def wait(expr='true'):
        p.wait_for_function('!!st&&!busy&&('+expr+')')
    def use(sel,expected='true'):
        p.click(sel)
        wait(expected)
    def save(sel,title):
        with p.expect_download(timeout=120000) as download:
            p.click(sel)
        file=Path(tmp)/title
        download.value.save_as(file)
        return file
    def rendered():
        return p.evaluate("""async()=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',await(await fetch(data.B.url)).arrayBuffer()))]""")
    p.goto(app,wait_until='domcontentloaded')
    wait()
    assert p.evaluate("$('intro').open&&[...$('skinCards').querySelectorAll('img')].every(i=>i.naturalWidth>0)")
    original=rendered()
    use('[data-choose=retro]')
    p.wait_for_timeout(650)
    assert p.evaluate("""()=>{const deck=$('waveDeck').getBoundingClientRect();return ['ledScope','station','ledTime'].every(id=>{const r=$(id).getBoundingClientRect();return r.top>=deck.top-1&&r.bottom<=deck.bottom+1})}""")
    assert p.evaluate("!!$('ledScope').width&&$('ledScope').getContext('2d').getImageData(0,0,$('ledScope').width,$('ledScope').height).data.filter((x,i)=>i%4===1&&x>135).length>20")
    assert p.title().endswith('Onda 98')
    p.locator('#retroSeek').focus()
    p.keyboard.press('Home')
    wait('now===0')
    use('#play')
    wait('active&&now>.3')
    use('#designs')
    position=p.evaluate('now')
    assert not p.evaluate('active')
    p.check('#skipIntro')
    use('[data-choose=current]')
    assert original==rendered() and p.title().endswith('Ritmo')
    assert abs(p.evaluate('now')-position)<.001
    p.reload(wait_until='domcontentloaded')
    wait("!$('intro').open&&document.body.dataset.skin==='current'")
    use('#designs')
    use('[data-choose=retro]')
    use('#autoSync')
    use('#asDiscard')
    print('Designs, preferences, spectrum, synchronisation OK',flush=True)
    use('[data-mode=studio]')
    use('[data-duration="6"]','st.duration===6')
    use('#export')
    song=save('[data-file=audio]','short.wav')
    use('#import')
    p.set_input_files('[name=source]',str(root/'docs/media/ritmo.mp4'))
    p.set_input_files('[name=track]',str(song))
    p.select_option('[name=mode]','stems')
    use('#upload .primary','st.key.startsWith("file")')
    p.wait_for_function('!data.project.scanning')
    assert p.evaluate("data.ctx.song[0].slice(9*48000).every(x=>x===0)")
    use('#fitTrack')
    assert p.is_checked('#fitMusic')
    use('#applyFit','st.fitMusic')
    assert p.evaluate("data.ctx.song[0].slice(9*48000).some(x=>Math.abs(x)>.01)&&data.ctx.song[0].every(Number.isFinite)")
    use('#accept')
    use('#subsBtn')
    srt=b'1\n00:00:00,000 --> 00:00:02,000\nRITMO EN LA CIUDAD\n\n2\n00:00:13,500 --> 00:00:15,000\nFINAL\n'
    p.set_input_files('#subFile',dict(name='test.srt',mimeType='text/plain',buffer=srt))
    p.wait_for_selector('#subList textarea')
    p.select_option('#subStyle','lime')
    p.select_option('#subPosition','top')
    use('#subApply','st.caption?.subtitles?.items?.length===2')
    use('#typeBtn')
    p.fill('#capOne','ESTUDIO')
    p.select_option('#aspect','square')
    use('#titleForm .primary','st.caption?.enabled')
    use('[data-mode=studio]')
    use('[data-duration="6"]','st.duration===6')
    use('#saves');use('#takeName .primary');use('#close')
    before=rendered()
    use('#shelf');use('#saveProject')
    project=save('#downloadProject','demo.ritmo')
    print('Archive bytes',project.stat().st_size,flush=True)
    p.reload(wait_until='domcontentloaded')
    wait("st.key==='azotea'&&document.body.dataset.skin==='retro'&&!$('intro').open")
    p.set_input_files('#projectInput',str(project))
    wait("st.key.startsWith('file')&&st.duration===6")
    assert before==rendered(), 'audio differs on reopening'
    assert p.evaluate("st.fitMusic&&st.caption.main==='ESTUDIO'&&st.caption.subtitles.items.length===2&&saved['takes-'+st.key].length===1")
    print('Reopened own media, exact audio match, take, subtitle and crop OK',flush=True)
    if '--movie' in sys.argv:
        use('#export')
        movie=save('[data-file=video]','final.mp4')
        meta=p.evaluate("""async encoded=>{
          const v=document.createElement('video');v.muted=true;
          v.src='data:video/mp4;base64,'+encoded;
          await new Promise((ok,fail)=>{v.onloadeddata=ok;v.onerror=fail});
          const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
          const g=c.getContext('2d',{willReadFrequently:true});
          async function count(t){
           await new Promise((ok,fail)=>{v.onseeked=ok;v.onerror=fail;v.currentTime=t});
           g.drawImage(v,0,0);const a=g.getImageData(0,0,c.width,c.height/3).data;
           let num=0;for(let i=0;i<a.length;i+=4)if(a[i]>200&&a[i+1]>201&&a[i+2]<85)num++;return num
          }
          return [v.videoWidth,v.videoHeight,v.duration,await count(.65),await count(2.5)]
        }""",__import__('base64').b64encode(movie.read_bytes()).decode())
        print('MP4 and subtitle pixels',meta,flush=True)
        assert meta[:2]==[720,720] and abs(meta[2]-6)<.003 and meta[3]>meta[4]+350
    use('[data-duration="16"]','st.duration===16')
    assert p.evaluate('st.caption.subtitles.items[1].start===13.5')
    use('#shelf')
    p.set_input_files('#projectInput',dict(name='broken.ritmo',mimeType='application/octet-stream',buffer=b'RITMO01\n\xff\xff\xff\xffx'))
    wait()
    assert p.evaluate("st.key.startsWith('file')&&st.duration===16")
    for w,h in [(390,844),(360,740),(768,1024),(1024,768),(1280,720),(1440,900)]:
        p.set_viewport_size(dict(width=w,height=h))
        use('[data-mode=seq]')
        use('#designs')
        assert p.evaluate("document.body.scrollWidth<=innerWidth&&$('intro').scrollWidth<=$('intro').clientWidth+1")
        use('[data-choose=retro]')
        assert p.evaluate("document.body.scrollWidth<=innerWidth")
    b.close()
    assert not errors,errors
    print('OK')
