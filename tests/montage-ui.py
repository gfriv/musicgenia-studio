"""End-to-end tests for visual arrangements and templates. Use --movie for H.264/AAC exports with FFmpeg verification."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from tempfile import TemporaryDirectory
import zipfile, functools, sys, threading, subprocess, struct, os
from playwright.sync_api import sync_playwright

docs=Path(__file__).resolve().parents[1]/'docs'
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass

def local():
    s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(docs)))
    threading.Thread(target=s.serve_forever,daemon=True).start()
    return 'http://127.0.0.1:%s/'%s.server_port

def verify(path,img):
    import imageio_ffmpeg as ff
    import numpy as np
    def read(media,opts):
        return subprocess.check_output([ff.get_ffmpeg_exe(),'-v','error','-i',str(media),*opts,'pipe:1'])
    def small(media):
        return np.frombuffer(read(media,['-vf','scale=72:128','-pix_fmt','rgb24','-f','rawvideo']),np.uint8).reshape((-1,128,72,3)).astype(np.float32)
    frames=small(path)
    snd=np.frombuffer(read(path,['-vn','-f','s16le','-ac','2','-ar','48000']),'<i2').astype(np.float32)
    error=np.abs(frames[0]-small(img)[0]).mean()
    print(path.name,len(frames),'frames',len(snd)//2,'stereo samples, poster delta',round(float(error),3),flush=True)
    assert len(frames)==150 and 0<=len(snd)//2-288000<1024 and np.std(snd)>100
    assert error<12 and np.abs(frames[1:]-frames[:-1]).mean()>.04

with sync_playwright() as pw,TemporaryDirectory() as tmp:
    url=next((x for x in sys.argv if x.startswith('https://')),None) or local()
    channel='msedge' if sys.platform=='win32' else None
    b=pw.chromium.launch(channel=channel,headless=True,args=['--disable-background-networking','--enable-unsafe-swiftshader'])
    p=b.new_page(viewport=dict(width=1366,height=768))
    errors=[]
    p.on('pageerror',lambda e:(errors.append(e),print('ERROR',e.stack[:450],flush=True)))
    p.on('console',lambda m:print(m.type,m.text[:140]) if m.type in ('warning','error') else None)
    p.set_default_timeout(50000)
    def wait(expr='true'):
        p.wait_for_function('!!st&&!busy&&('+expr+')')
    def use(sel,expected='true'):
        p.click(sel)
        wait(expected)
    def save(sel,title):
        with p.expect_download(timeout=124000) as download:
            p.click(sel)
        file=Path(os.environ.get('CLIP_EXAMPLES',tmp))/title
        download.value.save_as(file)
        return file
    def cover(name):
        wait("$('clipJob').hidden")
        p.wait_for_timeout(500)
        file=save('#coverPNG',name+'.png')
        assert struct.unpack('>II',file.read_bytes()[16:24])==(720,1280)
        return file
    p.goto(url+'#montaje',wait_until='domcontentloaded')
    p.click('[data-choose=current]'); wait("$('clips').open&&$('clips').classList.contains('directorOn')")
    p.wait_for_timeout(800)
    count=lambda:p.locator('[data-piece]').count()
    def design():
        return p.evaluate("""()=>Array.from(document.querySelectorAll('[data-piece]'),el=>[el.title,el.querySelector('time').textContent])""")
    def image():
        return p.evaluate("$('clipCanvas').toDataURL('image/jpeg',.45).slice(-6000)")
    original=design()
    print('Initial',original,flush=True)
    assert 2<=count()<=12
    use('[data-piece="1"]')
    p.wait_for_timeout(540)
    a=image();use('#compareCut')
    assert image()!=a
    use('#compareCut')
    use('#oneScene')
    assert count()==0
    use('#autoCut')
    assert design()==original
    use('[data-pace=fast]')
    assert count()>len(original)
    use('[data-pace=slow]')
    assert count()<len(original)
    use('#newTake')
    use('#backCut');use('#backCut');use('#backCut')
    assert design()==original
    use('[data-piece="1"]')
    use('#sceneEarlier')
    assert design()!=original
    use('#backCut');assert design()==original
    use('#redoCut');assert design()!=original
    use('#backCut')
    use('#cutMagnet')
    grip=p.locator('#cutGrip1').bounding_box()
    x=grip['x']+grip['width']/2
    y=grip['y']+grip['height']/2
    p.mouse.move(x,y);p.mouse.down();p.mouse.move(x-54,y,steps=6);p.mouse.up()
    assert design()!=original
    use('#backCut')
    use('[data-piece="0"]');use('#splitScene');assert count()==len(original)+1
    use('#removeScene');assert count()==len(original)
    use('#backCut');use('#backCut')
    assert design()==original
    print('Split, deletion, manual cut, pace, A/B and history OK',flush=True)
    use('[data-piece="2"]')
    p.select_option('#transition','iris')
    use('[data-panel=type]')
    p.check('#customScene');p.fill('#clipTitle','ECO');p.fill('#clipLine','tres')
    use('[data-piece="1"]');use('[data-panel=type]')
    assert p.input_value('#clipTitle')=='Azotea'
    use('[data-piece="2"]');use('[data-panel=type]')
    assert p.input_value('#clipTitle')=='ECO'
    use('[data-piece="0"]')
    use('#styleFile')
    template=save('#saveTemplate','prueba-sin-texto.json')
    assert 'Azotea' not in template.read_text(encoding='utf8') and 'ECO' not in template.read_text(encoding='utf8')
    p.check('#templateWords')
    withtext=save('#saveTemplate','prueba-texto.json')
    assert 'ECO' in withtext.read_text(encoding='utf8')
    p.set_input_files('#templateInput',dict(name='error.json',mimeType='application/json',buffer=b'{"version":"error"}'))
    p.wait_for_function("$('templateStatus').textContent.includes('JSON')")
    use('#templateClose')
    use('[data-piece="2"]');use('[data-panel=type]');p.uncheck('#customScene')
    use('[data-piece="0"]')
    p.locator('#clipWave').focus()
    p.keyboard.press('ArrowLeft')
    p.wait_for_timeout(580)
    if '--movie' in sys.argv:
        poster=cover('montaje')
        verify(save('#saveClip','montaje.mp4'),poster)
        use('#packClips');p.uncheck('[value=square][type=checkbox]')
        with zipfile.ZipFile(save('#runBundle','montaje.zip')) as z:
            csv=z.read('escenas.csv').decode('utf-8-sig')
            assert len(csv.splitlines())==len(original)+1 and 'Iris' in csv
            assert 'creditos.md' in z.namelist()
    use('#leaveClips')
    assert p.evaluate("st.clip.director.scenes[2].transition==='iris'")
    use('#designs');use('[data-choose=retro]')
    use('#import')
    p.set_input_files('[name=source]',str(docs/'media/brava.mp3'))
    p.select_option('[name=mode]','music')
    use('#upload .primary','st.key.startsWith("file")')
    use('#openClips')
    use('#styleFile')
    p.set_input_files('#templateInput',str(template))
    wait("$('clipTemplate').hidden")
    assert count()==len(original)
    assert 'Vinilo' in design()[0][0]
    use('#styleFile');use('#undoTemplate');assert count()==0
    use('#styleFile')
    p.set_input_files('#templateInput',str(withtext))
    wait("$('clipTemplate').hidden")
    use('[data-piece="2"]');use('[data-panel=type]')
    assert p.input_value('#clipTitle')=='ECO'
    use('[data-piece="0"]');use('[data-panel=type]')
    p.fill('#clipTitle','Brava');p.fill('#clipLine','MusicGenia')
    use('[data-face=lcd]')
    for i,style,palette,transition in [(1,'drive',2,'push'),(2,'orbit',3,'iris'),(3,'tape',1,'mix')]:
        use('[data-piece="'+str(i)+'"]')
        use('[data-scene='+style+']')
        use('[data-swatch="'+str(palette)+'"]')
        p.select_option('#transition',transition)
        if i==2:
            use('[data-panel=type]');p.uncheck('#customScene')
    use('[data-piece="0"]');use('[data-swatch="1"]')
    p.locator('#clipWave').focus();p.keyboard.press('ArrowLeft')
    print('Template transfer',design(),flush=True)
    if '--movie' in sys.argv:
        poster=cover('sonido')
        verify(save('#saveClip','sonido.mp4'),poster)
    use('#leaveClips');use('#shelf');use('#saveProject')
    project=save('#downloadProject','brava.ritmo')
    p.reload(wait_until='domcontentloaded');p.click('[data-choose=retro]')
    wait("st.key==='azotea'&&$('clips').open")
    use('#leaveClips')
    p.set_input_files('#projectInput',str(project))
    wait("st.key.startsWith('file')&&st.clip?.director?.enabled")
    assert p.evaluate("st.clip.director.scenes[3].style==='tape'&&st.clip.face==='lcd'")
    use('#openClips')
    for w,h in [(390,844),(360,700),(320,620),(844,390),(768,1024),(1024,768),(1280,720),(1440,900)]:
        p.set_viewport_size(dict(width=w,height=h))
        if w<=920:
            for tab in ['part','type','mix','art']:
                p.click('[data-page='+tab+']')
                assert p.evaluate("$('clips').scrollWidth<=innerWidth+1")
        assert p.evaluate("$('clips').scrollWidth<=innerWidth+1&&$('clipCanvas').clientHeight>100")
    p.click('#leaveClips')
    assert not errors,errors
    b.close()
    print('OK')
