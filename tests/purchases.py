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
 p.evaluate('go(10)')
 p.set_input_files('#restore','tests/compras.json')
 p.wait_for_function('list()?.items.length===27')
 p.evaluate('s.suppliers[0].minimum=20;go(7)')
 before=p.evaluate('JSON.stringify(s.deals)')
 for width in (390,1280):
  p.set_viewport_size(dict(width=width,height=844))
  p.click('[data-act=purchases]')
  rows=p.locator('#buyOrders input')
  assert rows.count()==2
  rows.first.check()
  assert '16,00' in p.inner_text('#buySummary')
  assert 'Faltam' in p.inner_text('#buySummary') and '14,00' in p.inner_text('#buySummary')
  rows.last.check()
  assert '30,00' in p.inner_text('#buySummary')
  assert 'Mínimo atingido' in p.inner_text('#buySummary')
  assert '4 × Caneta azul' in p.inner_text('#buySummary')
  assert p.evaluate('modal.scrollWidth<=modal.clientWidth')
  with p.expect_download() as event:
   p.locator('#buySummary button').first.click()
  csv=event.value.path().read_text()
  assert 'Aluno' not in csv and 'Outra loja' not in csv and 'Família' not in csv
  assert '"4";"3,00";"12,00"' in csv and '"2";"4,00";"8,00"' in csv
  p.keyboard.press('Escape')
 assert before==p.evaluate('JSON.stringify(s.deals)')
 p.evaluate('s.deals[0].lines[0].id="_variant"')
 p.click('[data-act=purchases]')
 rows.first.check()
 assert 'bloqueada' in p.inner_text('#buySummary')
 p.keyboard.press('Escape')
 p.evaluate('s.deals[0].lines[0].id="loja";s.deals[0].lines[0].name="=1+1<img src=x>"')
 p.click('[data-act=purchases]')
 rows.first.check()
 assert not p.locator('#buySummary img').count()
 with p.expect_download() as event:
  p.locator('#buySummary button').first.click()
 assert "'=1+1" in event.value.path().read_text()
 print('OK compras')
 b.close()
