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
 import json
 fixture=json.loads(Path('tests/compras.json').read_text())
 def deal(state,amount,**extras):
  return dict(state=state,sale=amount,cost=6000,time=1767355200000,list="bosque",student="NOME PRIVADO",lines=[dict(name="Caneta",store="Loja",id="loja",qty=2,cost=6000)],**extras)
 fixture.update(user_id='demo',revision=18,created_at='2026-01-02T13:00:00Z',deals=[
  deal('Confirmado',10000,ledger=dict(entries=[dict(amount=2000)])),
  deal('Entregue',12000,actual=6500,shopRequest='s'),
  deal('Enviado',9000),deal('Cancelado',34000),deal('Aguardando pagamento',8500)])
 fixture['deals'][1]['lines']=[dict(name='=1+1',store="B",id="b",qty=1,cost=3000),dict(name='Caneta',store="Loja",id="loja",qty=1,cost=3000)]
 fixture['history']=[dict(item='item0',name='Caderno',store='loja',price=x,time=t,listId='bosque') for x,t in [(10,1767355200000),(12,1767441600000)]]
 def read(r):
  assert 'user_id=eq.demo' in r.request.url and 'Bearer mock'==r.request.headers['authorization']
  calls.append(r.request.method)
  r.fulfill(json=[fixture])
 p.route('**/rest/v1/millebox_versions*',read)
 def gemini(r):
  assert all(type(x)==int for x in r.request.post_data_json.values())
  r.fulfill(json=dict(advice="Avalie o giro"))
 p.route('**/api/bi',gemini)
 p.click('[data-act=more]')
 p.click('dialog [data-act="go:14"]')
 p.wait_for_selector('#biCSV',state='attached')
 print(p.inner_text('#biStatus'))
 assert '220,00' in p.inner_text('#biResults') and 'NOME PRIVADO' not in p.inner_text('#biResults')
 a=p.evaluate('x=>biMetrics(biSource(x),{fee:10}).aggregates',fixture)
 assert a==dict(sales=22000,cost=12000,profit=5500,contribution=7800,gap=4000,buying=6000,forecast=4000,pending=6000,quotes=3,converted=2,orders=2,open=1),a
 assert '20%' in p.inner_text('#biResults') and 'Mix' in p.inner_text('#biResults')
 for wdt in [390,1280]:
  p.set_viewport_size({'width':wdt,'height':844})
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert p.evaluate('x=>biSource(x).projections.some(r=>r.row[1]==="Mix")',fixture)
 p.select_option('#biFilters [name=channel]','Loja virtual')
 assert '120,00' in p.inner_text('.biTiles:first-child') and '220,00' not in p.inner_text('#biResults')
 p.click('#biGemini')
 p.wait_for_selector('#biAdvice:text("Avalie o giro")')
 with p.expect_download() as ev:p.click('#biCSV')
 csv=ev.value.path().read_text()
 assert "'=1+1" in csv and 'NOME PRIVADO' not in csv
 p.fill('#biFilters [name=from]','2027-01-01')
 assert 'Sem registros' in p.inner_text('#biResults')
 assert calls==['GET'] and p.evaluate('s.deals.length===0&&!JSON.stringify(localStorage).includes("NOME PRIVADO")')
 print('OK indicadores, filtros, leitura, CSV, tela e análise agregada')
