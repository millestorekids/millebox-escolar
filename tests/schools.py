from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
from pathlib import Path
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_context(service_workers='block',viewport={'width':390,'height':844}).new_page()
 p.set_default_timeout(15000)
 p.route("**/*",lambda r: r.fulfill(path=Path('dist')/(Path(urlsplit(r.request.url).path).name or 'index.html')) if urlsplit(r.request.url).hostname=='fixture.vercel.app' else r.fulfill(json={'user':{'id':'demo','email':'test@example.invalid'},'access_token':'mock'}))
 p.on('dialog',lambda d:d.accept())
 p.on('pageerror',lambda e:print(e))
 p.goto('https://fixture.vercel.app/index.html')
 p.fill('[name=email]','test@example.invalid')
 p.fill('[name=password]','mock')
 p.click('#login button')
 p.wait_for_selector('#avatar')
 p.set_default_timeout(3000)
 pilot=p.evaluate("window.milleboxTest.schoolPilot")
 row={}
 if pilot:
  assert p.evaluate("aiOnly && !window.milleboxTest.syncEnabled")
  assert p.evaluate("req('/rest/v1/millebox_versions').then(()=>false,()=>true)")
  def admin(r):
   v=r.request.post_data_json
   assert v['sid']=='pilot31_test' and r.request.headers['authorization']=='Bearer mock'
   if v['op']=='create':
    row.update(v['params'],id='testInvite',expires='2030-01-01')
    return r.fulfill(json={'ok':True})
   r.fulfill(json=[row] if row else [])
  p.route("**/rpc/mb_school_admin",admin)
 p.evaluate("s.schools.push({id:'test',name:'Escola Exemplo',state:'Parceira'});go(4)")
 def panel():
  p.click('[data-act="schoolPortal:test"]')
  p.wait_for_selector('#schoolCreate')
 panel()
 p.click('#schoolCreate')
 url=p.input_value('[aria-label=Convite]')
 q=b.new_page(service_workers="block") if pilot else p.context.new_page()
 q.set_default_timeout(3000)
 q.route("**/*",lambda r:r.fulfill(path=Path('dist')/Path(urlsplit(r.request.url).path).name))
 if pilot:
  def receive(r):
   import hashlib
   v=r.request.post_data_json
   assert 'authorization' not in r.request.headers
   assert hashlib.sha256(v['secret'].encode()).hexdigest()==row['fingerprint']
   if row.get('submission'): return r.fulfill(body="null",content_type="application/json")
   if v['doc'] is None: return r.fulfill(json={'title':row['title']})
   row['submission']=v['doc']
   r.fulfill(json={'ok':True})
  q.route("**/rpc/mb_school_submit",receive)
 q.on('pageerror' ,lambda e:print(e))
 q.goto(url)
 print(q.inner_text('#status'))
 q.fill('[name=year]','2027')
 q.fill('[name=grade]','2º ano')
 q.fill('textarea','zero')
 q.click('#send')
 assert 'linha 1' in q.inner_text('#review')
 q.fill('textarea','2 lápis\n1 régua <img src=x>')
 q.click('#send')
 assert q.locator('#review img').count()==0
 q.click('#send')
 q.wait_for_selector('text=Lista recebida')
 q.reload()
 q.wait_for_selector('text=Convite indisponível')
 p.click('#form footer button:last-child')
 panel()
 p.click('#form summary')
 assert p.locator('#form img').count()==0
 p.click('[data-approve]')
 p.wait_for_function('list()?.items?.length===2')
 assert p.evaluate('list().school==="test" && list().items[0].qty===2')
 p.evaluate('go(4)')
 panel()
 assert p.locator('[data-approve]').count()==0
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 print("OK convite, revisão, importação, isolamento HTML, uso único e duplicidade")
