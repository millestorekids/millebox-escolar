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
  calls.append(r.request.method)
  assert 'user_id=eq.demo' in r.request.url
  r.fulfill(json=[dict(user_id='demo',revision=12,deals=[dict(id='d',name='Teste',student='Exemplo',state='Rascunho',time=1700000000000,sale=34973,cost=26902,terms=dict(products=26902,margin=30,vendors={'a':dict(name='Teste privado',minimum=0,discount=0,freight=0,threshold=0)}),lines=[dict(id='a',store='Teste privado',name='Caderno',qty=1,cost=2902),dict(id='a',store='Teste privado',name='Caneta',qty=24,cost=24000)])])])
 p.route('**/rest/v1/millebox_versions*',read)
 for width in [390,1280]:
  p.set_viewport_size({'width':width,'height':844})
  p.evaluate('go(6)')
  p.click('[data-act=flexPreview]')
  p.click('#form footer button:last-child')
  f=p.frame_locator('.choiceFrame')
  f.locator('#total').filter(has_text='349,73').wait_for()
  assert f.locator('body').evaluate('b=>b.scrollWidth<=b.clientWidth')
  f.locator('[data-remove]').first.click()
  f.locator('[data-remove]').last.click()
  assert f.locator('#approve').is_disabled()
  f.locator('#resetAll').click()
  f.locator('[data-remove]').first.click()
  f.locator('.stepper button').last.click()
  f.locator('#total').filter(has_text='325,00').wait_for()
  f.locator('#comments').fill('<img src=x> teste')
  f.locator('#approve').click()
  p.wait_for_selector('.changeLine.drop')
  assert '325,00' in p.inner_text('#form') and '24 → 25' in p.inner_text('#form') and not p.locator('#form img').count()
  p.keyboard.press('Escape')
  assert p.evaluate('!s.deals.length && !JSON.stringify(localStorage).includes("Teste privado")')
 assert calls==['GET','GET']
 print('OK simulação privada, restauração, vazio, valores e conferência')
 import subprocess,json
 with subprocess.Popen(["node","tests/portal.mjs","--bridge"],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as sql:
  assert sql.stdout.readline().strip()=="SQL OK"
  def bridge(r):
   op=r.request.url.split('/')[-1]
   assert op in ['mb_pilot009_admin','mb_pilot009']
   sql.stdin.write(json.dumps(dict(op=op,body=r.request.post_data_json))+'\n')
   sql.stdin.flush()
   result=json.loads(sql.stdout.readline())
   assert 'data' in result,result
   r.fulfill(json=result['data'])
  p.route('**/rpc/*',bridge)
  p.click('[data-act=pilotIssue]')
  p.click('#form footer button:last-child')
  link=p.input_value('#pilotUrl')
  mobile=b.new_page(service_workers='block',viewport={'width':390,'height':844})
  mobile.route("**/*",lambda r:r.fulfill(path=Path('dist')/Path(urlsplit(r.request.url).path).name))
  mobile.route('**/rpc/*',bridge)
  mobile.goto(link)
  mobile.wait_for_selector('#approve:enabled',timeout=6000)
  mobile.locator('[data-remove]').first.click()
  mobile.locator('.stepper button').last.click()
  mobile.click('#approve')
  mobile.locator('#feedback').filter(has_text='325,00').wait_for(timeout=5000)
  mobile.reload()
  mobile.locator('#feedback').filter(has_text='325,00').wait_for(timeout=5000)
  p.keyboard.press('Escape')
  p.click('[data-act=pilotReturns]')
  p.wait_for_selector('.changeLine.drop')
  assert '325,00' in p.inner_text('#form') and 'Exemplo' not in p.inner_text('#form')
  p.click('[data-remove-test]')
  p.locator('#form').filter(has_text="Nenhum teste").wait_for()
  mobile.reload()
  mobile.locator('#feedback').filter(has_text='indisponível').wait_for(timeout=5000)
  sql.stdin.close()
  print('OK emissão isolada, outra sessão, aprovação única, conferência e limpeza')
