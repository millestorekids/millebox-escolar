from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
from pathlib import Path
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(service_workers='block',viewport={'width':390,'height':844})
 p.set_default_timeout(15000)
 p.route("**/*",lambda r: r.fulfill(path=Path('dist')/(Path(urlsplit(r.request.url).path).name or 'index.html')) if urlsplit(r.request.url).hostname=='fixture.vercel.app' else r.fulfill(json={'id':'demo','email':'test@example.invalid'}) if r.request.url.endswith('auth/v1/user') else r.fulfill(json={'user':{'id':'demo','email':'test@example.invalid'},'access_token':'mock'}))
 p.on('dialog',lambda d:d.accept())
 p.on('pageerror',lambda e:print(e))
 prod=Path("dist/empresas.html").exists() and '"companyPilotLink":true' in Path("dist/config.js").read_text()
 requests=[]
 p.on("request",lambda r: requests.append(urlsplit(r.url).path))
 p.add_init_script("if(!localStorage.getItem('millebox:2.0'))localStorage.setItem('millebox:2.0','sentinel')")
 p.goto('https://fixture.vercel.app/'+('empresas.html' if prod else 'index.html'))
 p.fill('[name=email]','test@example.invalid')
 p.fill('[name=password]','mock')
 p.click('#login button')
 p.wait_for_selector('#avatar')
 p.set_default_timeout(4000)
 def click(action,index=0):
  p.locator('[data-org='+action+']').nth(index).click()
 def submit(name,value):
  p.fill('#form [name='+name+']',value)
  p.click('#form footer button:last-child')
 for name in ('Empresa A','Empresa B'):
  click('create')
  submit('name',name)
 click('team')
 click('grant')
 submit('member','Teste')
 click('team')
 p.get_by_text('Teste · Somente indicadores').first.wait_for()
 click('remove')
 if p.evaluate("!!window.milleboxTest.inviteDemo"):
  click("team")
  def invite(op): p.locator("[data-invite="+op+"]").first.click()
  for op in ("cancel","decline","accept"):
   invite("create")
   submit("email","demo@example.org")
   click("team")
   if op!="cancel": invite("simulate")
   invite(op)
  click("team")
  p.get_by_text("demo@example.org · Somente indicadores").first.wait_for()
  assert not any("mb_invites" in u for u in requests)
 for step,i in enumerate((0,1,0)):
  with p.expect_navigation():
   p.get_by_role('button',name='Abrir empresa').first.click()
  p.wait_for_selector('[data-act="go:16"]',state='attached')
  assert p.evaluate('tenant.name')==['Empresa A','Empresa B'][i]
  if step==0:
   p.evaluate('s.suppliers.push({id:uid(),name:"X"});save()')
  assert p.evaluate('s.suppliers.length')==1-i
  p.evaluate('go(16)')
  p.wait_for_selector('[data-org=team]')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  p.set_viewport_size({'width':1280,'height':800})
 assert p.evaluate("localStorage.getItem('millebox:2.0')")=='sentinel'
 assert not any(path.startswith(('/rest/','/storage/')) for path in requests)
 print("OK empresas, equipe, mobile, desktop, troca e persistência")
