from pathlib import Path
import tempfile, functools, os, sys, json, zipfile, threading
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
    p.set_default_timeout(58000)
    p.on('console',lambda m:print(m.type,m.text[:140]) if m.type in ('warning','error') else None)
    def wait(expr='true'):
        p.wait_for_function('!!st&&!busy&&('+expr+')')
    def use(sel,expected='true'):
        p.click(sel)
        wait(expected)
    def log(label):
        print(label,p.evaluate('[st.key,st.duration,st.offsetFrames,st.trackKey,st.padHits?.length,now.toFixed(2),which,active]'),flush=True)
    def export(kind):
        use('#export')
        with p.expect_download(timeout=46000) as dl:
            p.click('[data-file='+kind+']')
        path=Path(tmp)/dl.value.suggested_filename
        dl.value.save_as(path)
        print(kind,path.stat().st_size,flush=True)
        return path
    p.goto(app,wait_until='domcontentloaded')
    p.click('[data-choose=current]')
    wait('st.key==="azotea"&&video.readyState>=2&&Math.abs(video.currentTime-6.48)<.1')
    log('Ready')
    assert p.locator('#songBar .recordInfo small').inner_text()=='120 BPM'
    use('#play','active&&now>6.70')
    use('#play','!active')
    box=p.locator('#precision').bounding_box()
    x=box['width']/2
    y=box['y']+box['height']*.53
    p.mouse.move(x,y);p.mouse.down()
    p.mouse.move(x+box['width']*.04,y,steps=6);p.mouse.up()
    wait('st.offsetFrames===4&&active&&looping')
    log('Drag')
    use('#accept','!looping')
    use('#undo','!st.offsetFrames')
    use('#redo','st.offsetFrames===4')
    use('#frameOffset','!st.offsetFrames')
    use('#accept')
    use('#songBar [data-song="2"]','st.trackKey==="track3"')
    use('#accept')
    use('.transport .audition')
    use('[data-blind="0"]')
    use('#reveal')
    assert 'Toma 1' in p.inner_text('#revealText')
    assert p.locator('[data-keep]').count()==3
    assert 'Brava' in p.inner_text('#revealText') and 'Ultramar' in p.inner_text('#revealText')
    use('[data-keep="1"]','st.trackKey==="track"')
    use('[data-mode="keys"]')
    use('[data-pad=hit]','st.padHits?.length===1&&active')
    for i,k in enumerate(['rise','pause','end']):
        p.evaluate('()=>{pause();seek('+str(8+2*i)+')}')
        use('[data-pad='+k+']','st.padHits.length==='+str(i+2))
    log('Keys')
    use('#editCues')
    use('[data-rm="2"]','st.padHits.length===3')
    use('#typeBtn')
    p.fill('#capOne','TALLER')
    p.select_option('#capStyle','ice')
    p.select_option('#aspect','square')
    p.locator('#focus').fill('42')
    use('#titleForm .primary','st.caption.main==="TALLER"')
    use('button[data-mode=studio]')
    use('#toDeck','onDeck&&!!document.querySelector("#deck canvas")')
    use('#angle')
    use('#toFilm','!onDeck')
    use('[data-tab=direct]')
    p.fill('#prompt','Adelanta 3 fotogramas')
    use('#send','st.offsetFrames===-3')
    use('[data-tab=mixer]')
    p.locator('#swarmth').fill('71')
    p.locator('#swidth').fill('63')
    use('#applyMix','st.warmth===71&&st.width===63')
    use('#saves');use('#takeName .primary')
    use('#close')
    use('[data-duration="6"]','st.duration===6')
    log('Mix')
    wav=export('audio')
    assert wav.stat().st_size==6*48000*4+44
    pack=export('stems')
    with zipfile.ZipFile(pack) as z:
        assert wav.read_bytes()==z.read('mezcla.wav')
        assert json.loads(z.read('edicion.json'))['ajustes']['width']==63
    if '--movie' in sys.argv:
        movie=export('video')
        meta=p.evaluate("""async ([encoded,ext])=>{
          const v=document.createElement('video');v.muted=true;
          v.src='data:video/'+ext+';base64,'+encoded;
          await new Promise((ok,fail)=>{v.onloadeddata=ok;v.onerror=fail});
          await new Promise((ok,fail)=>{v.onseeked=ok;v.onerror=fail;v.currentTime=1.1});
          const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
          const g=c.getContext('2d');g.drawImage(v,0,0);
          const pixels=g.getImageData(0,0,c.width,c.height).data;
          let mint=0;
          for(let i=0;i<pixels.length;i+=4) if(pixels[i]<165&&pixels[i+1]>210&&pixels[i+2]>195)mint++;
          return [v.videoWidth,v.videoHeight,v.duration,mint]
        }""",[__import__('base64').b64encode(movie.read_bytes()).decode(),movie.suffix[1:]])
        print('Video',meta,flush=True)
        assert meta[:2]==[720,720] and meta[3]>500
    print('Opening Vértice',flush=True)
    use('#shelf');use('[data-proj=car]','st.key==="car"')
    use('#toAI');use('#catalogDemo','which==="C"')
    use('[data-take="2"]');use('#commitTake','which==="B"')
    log('Precomputed')
    use('#import')
    p.set_input_files('[name=source]',str(root/'docs/media/ritmo.mp4'))
    p.set_input_files('[name=track]',str(root/'docs/media/ultramar.mp3'))
    p.set_input_files('[name=track2]',str(root/'docs/media/brava.mp3'))
    use('#upload .primary','st.key.startsWith("file")')
    use('#songBar [data-song="1"]','st.trackKey==="track2"')
    use('#toAI');use('#analyze')
    p.wait_for_selector('#beginJEPA:enabled')
    use('#close')
    log('Own files')
    p.set_viewport_size(dict(width=390,height=844))
    use('button[data-mode=seq]');use('#advance')
    use('button[data-mode=keys]');use('[data-pad=hit]','st.padHits.length===1')
    assert p.evaluate('document.body.scrollWidth')<=390
    use('#shelf');use('[data-proj=radio]','st.key==="radio"')
    use('button[data-mode=studio]')
    use('[data-tab=direct]');use('[data-cmd=alternate]','st.alt===true')
    log('Mobile')
    b.close()
    assert not errors,errors
    print('OK')
