"""Run with a local static server on port 3000 and Python Playwright."""
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
import json

url = 'http://127.0.0.1:3000/'
rows, errors = [], []
legacy = dict(school='Escola teste', margin=20, current='a',
              suppliers=[dict(id='a',name='Loja A'),dict(id='b',name='Loja B')],
              items=[dict(id=str(i),name='Caneta',qty=2,prices={}) for i in range(3)])

def mock(path,body):
    if '/auth/' in path:
        return {'user':{'id':'demo'},'access_token':'mock'}
    if 'quick-endpoint' in path:
        assert json.loads(body)['mime']=='application/pdf'
        return {'items':[{'name':'Livro','qty':1}]*2}
    if 'millebox_versions' in path:
        if body:
            data=json.loads(body)
            assert data['revision']==len(rows)+1
            rows.append(data)
        return rows[-1:]
    raise AssertionError(path)

def launch(width=390):
    c=w.chromium.launch_persistent_context(profile,executable_path='/usr/bin/chromium',
                                          viewport={'width':width,'height':844})
    c.expose_function('mockApi',mock)
    c.add_init_script("""window.milleboxTest={url:'https://mock.invalid',key:'mock'};window.fetch=async (url,opts={})=>{
        if(!navigator.onLine)throw Error("offline");
        if(url.includes('/logout')) return new Response(null,{status:204});
        const data=await window.mockApi(new URL(url).pathname,opts.body||null);
        return Response.json(data);
    }""")
    p=c.pages[0]
    p.set_default_timeout(4500)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('dialog',lambda d:d.accept())
    p.goto(url)
    return c,p

def click(op):
    p.locator('[data-act="'+op+'"]:visible').first.click()

def navigate(n):
    p.evaluate('go('+str(n)+')')

def price(value):
    p.fill('[name=price]',value)
    click('advance')

def login():
    p.fill('[name=email]','demo@example.invalid')
    p.fill('[name=password]','mock')
    p.click('#login button')
    p.wait_for_function('!!session && !busy')

with TemporaryDirectory() as profile, sync_playwright() as w:
    c,p=launch()
    p.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    p.evaluate("a=>localStorage.setItem(legacy,JSON.stringify(a))",legacy)
    p.evaluate("localStorage.removeItem(key)")
    p.reload()
    login()
    click('go:2')
    assert p.locator('.wide').evaluate("b=>b.getBoundingClientRect().bottom < document.querySelector('aside').getBoundingClientRect().top")
    p.fill('#itemSearch','ausente')
    assert p.locator('[data-item]').count()==0
    p.fill('#itemSearch','caneta')
    assert p.locator('[data-item]').count()==3
    p.fill('#itemSearch','')
    price('12,50')
    p.fill('[name=found]','Azul')
    p.fill('[name=price]','3,')
    c.close()
    c,p=launch()
    login()
    click('go:2')
    assert p.input_value('[name=price]')=='3,'
    assert p.input_value('[name=found]')=='Azul'
    p.reload()
    login()
    c.set_offline(True)
    click('go:2')
    price('3,25')
    click('missing')
    assert p.evaluate('list().items[2].prices.a===null')
    p.select_option('[name=current]','b')
    for v in ['13','4','1']:
        price(v)
    assert p.evaluate('list().items[0].prices.a')==12.5
    assert p.evaluate('calc().cost')==3350
    p.evaluate("s.suppliers[0].freight=10;save()")
    assert p.evaluate('calc().cost')==3600
    navigate(11)
    p.select_option('[data-win="0"]','a')
    assert p.evaluate('calc().cost')==4500
    c.set_offline(False)
    navigate(5)
    click('edit:clients')
    p.fill('#form [name=name]','Maria')
    p.click('footer button:last-child')
    navigate(8)
    click('budget')
    p.fill('[name=student]','Aluno')
    p.click('footer button:last-child')
    assert p.evaluate('s.deals[0].sale')==5200
    p.wait_for_function("!box.pending")
    c.set_offline(True)
    navigate(2)
    p.fill('[name=price]','2')
    assert p.evaluate('box.pending')
    c.set_offline(False)
    p.wait_for_function('!box.pending')
    assert rows[-1]['payload']['lists'][0]['items'][2]['prices']['b']==2
    navigate(1)
    p.locator('[data-act^="items:"]').first.click()
    p.locator('summary').first.click()
    p.set_input_files('#image',{'name':'a.pdf','mimeType':'application/pdf','buffer':b'mock'})
    click('extract')
    p.wait_for_function('draft.length===5')
    assert p.evaluate('list().items.length')==3
    click('extract')
    p.wait_for_function("document.getElementById('ai').textContent.includes('já importado')")
    assert p.evaluate('draft.length')==5
    click('up:4')
    p.click('footer button:last-child')
    assert p.evaluate('list().items.length')==5
    p.wait_for_function('!box.pending')
    p.evaluate("save();clearTimeout(timer)")
    rows.append(dict(rows[-1],token='other',revision=len(rows)+1))
    navigate(10)
    click('sync')
    p.wait_for_function('!!conflict')
    assert p.evaluate('box.revision')==len(rows)-1
    click('keep')
    p.wait_for_function('!box.pending')
    assert p.evaluate('JSON.parse(localStorage.getItem(legacy)).items.length')==3
    p.set_viewport_size({'width':1280,'height':900})
    for width in [1280,360]:
        p.set_viewport_size({'width':width,'height':900})
        for n in range(12):
            navigate(n)
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,n)
    navigate(10)
    click('logout')
    p.wait_for_load_state()
    login()
    navigate(10)
    with p.expect_download() as download:
        click('backup')
    saved=json.loads(download.value.path().read_text())
    assert saved['version']==2 and 'access_token' not in saved
    for data,count in [({},5),(legacy,3),(saved,5)]:
        p.set_input_files('#restore',{'name':'backup.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
        p.wait_for_function('document.querySelector("#restore")?.value==="" || page===0')
        assert p.evaluate('list().items.length')==count
        navigate(10)
    p.wait_for_function('!box.pending')
    p.evaluate("window.fetch=async()=>{throw Error('simulated error')};save();void sync()")
    p.wait_for_function("!!syncError")
    assert p.evaluate("JSON.parse(localStorage.getItem(key)).pending")
    assert not errors,errors
    print('OK: migration, restart, offline, suppliers, comparison, sales, reconnect, AI, conflict, layouts')
    c.close()
