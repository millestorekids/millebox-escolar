"""Teste offline em perfil descartável. Servir a raiz na porta 3000."""
from playwright.sync_api import sync_playwright
from tempfile import TemporaryDirectory
from pathlib import Path
import json

url = "http://127.0.0.1:3000/"
rows, errors = [], []

def launch(offline):
    c = w.chromium.launch_persistent_context(profile, executable_path='/usr/bin/chromium',
        is_mobile=True,has_touch=True,viewport={"width":390,"height":844})
    c.set_offline(offline)
    c.expose_function("service",service)
    c.add_init_script("""window.milleboxTest={url:'https://mock.invalid',key:'mock'};
    window.fetch=async(url,opts={})=>{
      if(!navigator.onLine) throw Error('offline')
      return Response.json(await service(url,opts.body||null))
    }""")
    p=c.pages[0]
    p.set_default_timeout(10000)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('dialog',lambda d:d.accept())
    if not offline:
        dev=c.new_cdp_session(p)
        dev.send('Network.enable')
        dev.send('Network.emulateNetworkConditions',dict(offline=False,latency=350,
            downloadThroughput=90000,uploadThroughput=40000))
    p.goto(url)
    return c,p

refreshes=[]
def service(url,body):
    if '/auth/' in url:
        if 'refresh_token' in url:
            refreshes.append(True)
        return dict(user=dict(id='pilot'),access_token='mock',expires_at=4102444800)
    assert 'millebox_versions' in url
    if body:
        row=json.loads(body)
        assert row['revision']==len(rows)+1
        rows.append(row)
    return rows[-1:]

def login():
    p.evaluate("go(10)")
    p.fill('[name=email]','pilot@example.invalid')
    p.fill('[name=password]','mock')
    p.click('#login button')
    p.wait_for_function('!!session&&!busy&&!box.pending')

with TemporaryDirectory() as profile, sync_playwright() as w:
    c,p=launch(False)
    p.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    p.evaluate("go(1)")
    p.click('[data-act=seed]')
    assert p.evaluate('list().items.length')==27
    seed=p.evaluate('list().items.map(i=>[i.qty,i.name])')
    assert seed==json.loads(Path('tests/bosque.json').read_text())
    p.evaluate("""s.suppliers=[{id:'a',name:'Loja A'},{id:'b',name:'Loja B'}];s.current='a';save()""")
    login()
    p.evaluate("session.expires_at=1;session.refresh_token='mock';sync()")
    assert refreshes
    p.evaluate("go(2)")
    assert p.get_attribute('[name=price]','inputmode')=='decimal'
    p.fill('[name=price]','12,50')
    p.click('[data-act=advance]')
    c.set_offline(True)
    for shop in ['a','b']:
        if shop=='b':
            p.select_option('[name=current]',shop)
        p.evaluate("""()=>{for(let n=store().id==='a'?1:0;n<27;n++){
          let t=document.querySelector('input[name=price]')
          t.value=String(n+(store().id==='a'?2:3))+',50'
          t.dispatchEvent(new Event('input',{bubbles:true}))
          if(n<26)document.querySelector('.wide').click()
        }}""")
    assert p.evaluate('list().items.every(i=>Object.keys(i.prices).length===2)')
    p.fill('[name=price]','31,70')
    data=p.evaluate('s')
    assert data['lists'][0]['items'][26]['prices']==dict(a=28.5,b=31.7)
    assert p.evaluate('box.pending')
    c.close()
    c,p=launch(True)
    assert p.evaluate('!navigator.onLine && box.pending')
    actual=p.evaluate('s')
    # Chromium may commit the focused input on close, adding one history row.
    if len(actual["history"])==len(data["history"])+1:
        latest=actual["history"][0]
        assert latest["price"]==31.7 and latest["store"]=="b"
        assert latest["item"]==data["lists"][0]["items"][-1]["id"]
        data["history"].insert(0,latest)
    assert p.evaluate('s')==data
    p.evaluate('go(2)')
    assert p.input_value('[name=price]')=='31,70'
    for width,height in [(360,800),(393,852),(412,915),(375,667)]:
        p.set_viewport_size(dict(width=width,height=height))
        for n in [0,1,2,11,10]:
            p.evaluate('go('+str(n)+')')
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,n)
    c.set_offline(False)
    login()
    assert rows[-1]['payload']==data
    p.evaluate('go(2)')
    p.select_option('[name=mode]','Cotados')
    assert p.locator('[data-item]').count()==27
    p.evaluate('scrollTo(0,600)')
    assert p.locator('.shops').bounding_box()['y']==0
    p.evaluate("""()=>{let [i,j]=list().items;i.prices={a:null};j.prices={};go(11)}""")
    assert p.evaluate('calc().a.missing===2&&!calc().a.valid')
    assert 'Sem estoque' in p.inner_text('table') and 'Pendente' in p.inner_text('table')
    p.evaluate("""()=>{list().items=list().items.slice(0,2)
      list().items[0].prices={a:10,b:12};list().items[1].prices={a:4,b:3};go(11)}""")
    assert p.evaluate('calc().cost===1900&&calc().sale===2280&&summary().includes("16,67%")')
    assert p.locator('td.low').count()==2
    p.locator('[data-win]').first.select_option('b')
    assert p.evaluate('calc().cost===2100')
    assert not errors,errors
    c.close()
    print('OK Bosque, 54 preços, reinício offline, 4 larguras, refresh e sincronização simulados, comparativo')
