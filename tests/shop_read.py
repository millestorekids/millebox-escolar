import json, os
from urllib.parse import parse_qs
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlsplit

fixture=json.loads(Path('tests/cadernos.json').read_text())
item=fixture['lists'][0]['items'][0]
item.update(primaryVariant='original.loja',prices={'loja':28},entries={'loja':{'found':'Forini','note':'PRIVATE'}})
item['variants'].pop()
scenario=os.getenv('SHOP_SCENARIO','legacy')
if scenario!='legacy':
 fixture['suppliers'].append(dict(fixture['suppliers'][0],id='outra',name='Outra loja'))
 item['prices']['outra']=1
 del item['primaryVariant']
 item['primaryByStore']={'loja':'original.loja','outra':'original.outra'}
 item['winner']='outra' if scenario=='single' else 'loja'
 if scenario=='single': fixture['lists'][0]['budgetStore']='loja'
fixture['suppliers'][0]['contact']='PRIVATE'
photo='10000000-0000-0000-0000-000000000001'
item['photos']=[photo]
row={k:fixture[k] for k in ['lists','schools','suppliers']}
row.update(user_id='demo',revision=25,created_at='2026-01-01T12:00:00Z')
requests=[]
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium')
 ctx=b.new_context(service_workers='block',viewport={'width':390,'height':844})
 ctx.set_default_timeout(5000)
 p=ctx.new_page()
 p.on('dialog',lambda d:d.accept())
 p.on('pageerror',lambda e:print(e))
 pic=p.evaluate("""() => {
 const c=document.createElement("canvas");
 return c.toDataURL('image/jpeg').split(',')[1]
 }""")
 def handle(route):
  r=route.request
  u=urlsplit(r.url)
  if u.hostname=='fixture.vercel.app':
   return route.fulfill(path=Path('dist')/('loja.html' if u.path=='/loja' else Path(u.path).name))
  if u.path=='/auth/v1/token':
   return route.fulfill(json={'user':{'id':'demo','email':'test@example.invalid'},'access_token':'mock'})
  requests.append((r.method,u.path))
  assert r.headers['authorization']=='Bearer mock' and r.method=='GET'
  if u.path.endswith('/millebox_versions'):
   params=parse_qs(u.query)
   assert params['user_id']==['eq.demo'] and params['limit']==['1'] and params['order']==['revision.desc']
   assert params['select']==['user_id,revision,created_at,lists:payload->lists,schools:payload->schools,suppliers:payload->suppliers']
   return route.fulfill(json=[row])
  assert u.path=='/storage/v1/object/authenticated/mb-products/demo/'+photo+'.jpg'
  import base64
  return route.fulfill(body=base64.b64decode(pic),content_type="image/jpeg")
 ctx.route('**/*',handle)
 p.goto('https://fixture.vercel.app/index.html')
 p.fill('[name=email]','test@example.invalid')
 p.fill('[name=password]','mock')
 p.click('#login button')
 p.wait_for_selector('#avatar')
 assert p.evaluate("aiOnly && window.milleboxTest.shopReadOnly && !window.milleboxTest.syncEnabled")
 assert p.evaluate("req(endpoint,{method:'POST'}).then(()=>false,()=>true)")
 p.evaluate('go(6)')
 p.click('[data-act=shop]')
 p.click('[data-act=cloudShop]')
 p.wait_for_selector('select[name=source]')
 assert '25' in p.inner_text('#form')
 p.click('#form footer button:last-child')
 p.wait_for_selector('[name=price0_0]')
 assert p.input_value('[name=price0_0]')=='36.40'
 assert 'Forini' in p.inner_text('#form')
 if scenario!='legacy':
  assert (p.locator('[name=price0_3]').count()==1)==(scenario=='mix')
 assert len(requests)==1
 p.fill('[name=year]','2027')
 p.fill('[name=phone]','11999999999')
 p.check('[name=photo0_0]')
 p.click('#form footer button:last-child')
 p.wait_for_selector('#form [name=photo0_0]',state='hidden')
 assert len(requests)==2 and p.evaluate('s.lists.length===0 && s.suppliers.length===0')
 assert p.evaluate("!JSON.stringify(localStorage).includes('PRIVATE')")
 p.click('[data-act=shop]')
 p.wait_for_selector('[data-pause]')
 q=ctx.new_page()
 q.goto(p.get_attribute('#storefront','href'))
 q.click('[data-kit]')
 assert '109,20' in q.inner_text('#sum')
 assert 'Forini' in q.inner_text('select option:checked')
 assert q.locator('article img').first.is_visible()
 assert 'Loja de teste' not in q.inner_text('body')
 q.click('#next')
 q.fill('[name=adult]','Teste')
 q.fill('[name=student]','Aluno')
 q.fill('[name=phone]','11912345678')
 q.check('[type=checkbox]')
 q.click('form button')
 q.wait_for_selector('#done')
 p.click('#form footer button:last-child')
 p.click('[data-act=shop]')
 p.click('#form summary')
 p.click('[data-accept]')
 p.wait_for_function('s.deals[0]?.sale===10920')
 assert len(requests)==2 and p.evaluate('!s.lists.length && !s.suppliers.length')
 print('OK leitura, foto, principal original, pedido local, zero gravações remotas')
