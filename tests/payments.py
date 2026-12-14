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
 def open_payment():
  p.click('[data-act="receipt:ex0"]')
  assert p.evaluate('modal.scrollWidth<=modal.clientWidth')
 def submit():
  p.click('dialog footer button:last-child')
  p.wait_for_selector('dialog',state='hidden')
 def state():
  return p.evaluate('balance(s.deals[0])')
 p.evaluate('go(7)')
 assert state()['label']=='A conferir' and state()['left']==0
 open_payment()
 p.fill('[name=amount]','20.01')
 assert not p.evaluate('document.querySelector("[name=amount]").validity.valid')
 p.fill('[name=amount]','8.01')
 p.fill('[name=due]','2020-01-01')
 submit()
 assert state()['late'] and state()['left']==1199
 p.set_viewport_size(dict(width=1280,height=900))
 open_payment()
 p.fill('[name=amount]','11.99')
 p.select_option('[name=method]','Dinheiro')
 submit()
 assert state()['label']=='Quitado'
 open_payment()
 assert p.input_value('[name=operation]')=='Estorno'
 p.fill('[name=amount]','20.01')
 assert not p.evaluate('document.querySelector("[name=amount]").validity.valid')
 p.fill('[name=amount]','2')
 submit()
 assert state()['left']==200
 p.evaluate('go(8)')
 assert '18,00' in p.inner_text('#view')
 assert p.evaluate('validate(JSON.parse(JSON.stringify(s))).deals[0].ledger.entries.length===3')
 assert p.evaluate('''()=>{const t=structuredClone(s); t.deals[0].ledger.entries[0].amount=9999;try{validate(t);return false}catch{return true}}''')
 p.evaluate('s.deals[0].state="Cancelado";go(7)')
 assert state()['paid']==1800 and state()['left']==0
 open_payment()
 assert p.locator('[name=operation] option[value="Recebimento"]').count()==0
 p.keyboard.press('Escape')
 p.evaluate('go(8)')
 assert 'Crédito a conferir' in p.inner_text('#view')
 p.evaluate("go(10)")
 with p.expect_download() as event:
  p.click("[data-act=backup]")
 file=event.value.path()
 p.evaluate("delete s.deals[0].ledger")
 p.set_input_files("#restore",file)
 p.wait_for_function("s.deals[0].ledger?.entries.length===3")
 assert state()["paid"]==1800
 print('OK recebimentos, limites, vencimento, quitação, estorno, backup, cancelamento')
 b.close()
