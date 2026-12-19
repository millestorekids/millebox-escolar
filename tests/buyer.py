from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
from pathlib import Path
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(service_workers='block',viewport={'width':390,'height':844})
 p.set_default_timeout(15000)
 p.route("**/*",lambda r: r.fulfill(path=Path('dist')/(Path(urlsplit(r.request.url).path).name or 'index.html')) if urlsplit(r.request.url).hostname=='fixture.vercel.app' else r.fulfill(json={'user':{'id':'demo','email':'test@example.invalid'},'access_token':'mock'}))
 p.on('dialog',lambda d:d.accept())
 p.on('pageerror',lambda e:print(e))
 p.goto('https://fixture.vercel.app/index.html')
 p.fill('[name=email]','test@example.invalid')
 p.fill('[name=password]','mock')
 p.click('#login button')
 p.wait_for_selector('#avatar')
 calls=[]
 def read(r):
  assert 'user_id=eq.demo' in r.request.url and 'Bearer mock'==r.request.headers['authorization']
  calls.append(r.request.method)
  r.fulfill(json=[dict(user_id='demo',revision=19,created_at='2026-01-02T13:00:00Z',suppliers=[dict(id='a',name='VPA',minimum=500,freight=10),dict(id='b',name='Jandaia',discount=10,threshold=40)],lists=[dict(id='l',name='Lista teste',items=[
  dict(id='x',name='Caderno',qty=3,prices={'a':2,'b':12},variants=[dict(id='v1',name='Modelo',supplier='a',cost=1350,active=True,compatible=True,available=True)],primaryByStore={'a':'v1'}),
  dict(id='y',name='Estojo',qty=1,prices={'a':1,'b':6},winner='a'),
  dict(id='z',name='=Teste',qty=1,prices={'a':None,'b':2},entries={'b':{'valid':'2000-01-01'}})
  ])],deals=[dict(id='1',state='Confirmado',student='PRIVADO',lines=[dict(id='a',store='VPA',name='=Teste',qty=2,cost=600)]),dict(id='2',state='Cancelado',lines=[])])])
 p.route('**/rest/v1/millebox_versions*',read)
 def ai(r):
  assert all(type(v)==int for v in r.request.post_data_json.values())
  r.fulfill(json=dict(advice="Negocie o frete"))
 p.route('**/api/bi?mode=buyer',ai)
 p.click('[data-act=more]')
 p.click('dialog [data-act="go:15"]')
 p.wait_for_selector('#buyerExport',timeout=5000)
 assert '37,80' in p.inner_text('.buyerHero') and '2 de 3' in p.inner_text('.buyerHero')
 assert 'PRIVADO' not in p.inner_text('#buyer')
 p.check('[name=pin]')
 assert '47,00' in p.inner_text('.buyerHero')
 p.uncheck('[name=pin]')
 p.select_option('[name=skip]','b')
 print(p.inner_text('.buyerHero'))
 assert '51,50' in p.inner_text('.buyerHero') and '458,50' in p.inner_text('#buyPlan')
 p.fill('[name=budget]','40')
 assert '11,50' in p.inner_text('.buyerHero')
 p.click('#buyerAI')
 p.wait_for_selector('#buyerInsight:text("Negocie o frete")',timeout=4000)
 for wdt in [390,1280]:
  p.set_viewport_size({'width':wdt,'height':844})
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 p.select_option('[name=mode]','buy')
 assert '6,00' in p.inner_text('.buyerHero') and '494,00' in p.inner_text('#buyPlan')
 with p.expect_download() as event:p.click('#buyerExport')
 csv=event.value.path().read_text()
 assert 'PRIVADO' not in csv and "'=Teste" in csv
 assert calls==['GET'] and p.evaluate('s.deals.length===0&&!JSON.stringify(localStorage).includes("PRIVADO")')
 print('OK agente, frete, desconto, mínimo, principal, Mix, pendência, aprovados, CSV, leitura isolada e Gemini simulado')
 p.evaluate("""()=>{
 const data={suppliers:[{id:'a',name:'A'},{id:'b',name:'B'}]},l={items:[{id:'x',qty:1,name:'X',prices:{a:1,b:8}},{id:'y',qty:1,name:'Y',prices:{a:7,b:1}}]};
 const run=g=>buyerPlan(data,l,g);
 if(run('cost').best.total!==200||run('few').best.total!==800) throw Error("prioridades");
 data.suppliers[0].freight=20;
 if(run('cost').best.total!==900) throw Error('frete');
 data.suppliers[1].pickup='Sem retirada';data.suppliers[1].delivery='Sem entrega';
 if(run('cost').best.total!==2800)throw Error('bloqueio');
 const none=buyerPlan(data,l,'cost','a');if(none.best.group.length||none.gaps.length!==2)throw Error('sem oferta');
 }""")
 print('OK prioridades, indisponibilidade, frete e cobertura')
