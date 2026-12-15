from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
from pathlib import Path
from contextlib import ExitStack
import json
import subprocess

with ExitStack() as stack, sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_context(service_workers='block',viewport={'width':390,'height':844}).new_page()
 p.set_default_timeout(15000)
 p.route("**/*",lambda r: r.fulfill(path=Path('dist')/(Path(urlsplit(r.request.url).path).name or 'index.html')) if urlsplit(r.request.url).hostname=='fixture.vercel.app' else r.fulfill(json={'user':{'id':'demo','email':'test@example.invalid'},'access_token':'mock'}))
 accept=True
 p.on('dialog',lambda d:d.accept() if accept else d.dismiss())
 p.on('pageerror',lambda e:print(e))
 p.goto('https://fixture.vercel.app/index.html')
 p.fill('[name=email]','test@example.invalid')
 p.fill('[name=password]','mock')
 p.click('#login button')
 p.wait_for_selector('#avatar')
 p.set_default_timeout(3000)
 pilot=p.evaluate("window.milleboxTest.schoolPilot")
 if pilot:
  assert p.evaluate("aiOnly && !window.milleboxTest.syncEnabled")
  assert p.evaluate("req('/rest/v1/millebox_versions').then(()=>false,()=>true)")
  db=stack.enter_context(subprocess.Popen(
   ['node','tests/schools.mjs','--bridge'],
   stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True))
  assert db.stdout.readline().startswith('OK SQL')
  def rpc(r,operation):
   db.stdin.write(json.dumps(dict(rpc=operation,payload=r.request.post_data_json))+'\n')
   db.stdin.flush()
   body=db.stdout.readline()
   assert body, 'O banco isolado encerrou sem resposta'
   r.fulfill(body=body,content_type='application/json')
  def admin(r):
   v=r.request.post_data_json
   assert v['sid'] in ('pilot31_test','pilot31_other') and r.request.headers['authorization']=='Bearer mock'
   rpc(r,'admin')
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
   assert 'authorization' not in r.request.headers
   rpc(r,'submit')
  q.route("**/rpc/mb_school_submit",receive)
 q.on('pageerror' ,lambda e:print(e))
 q.goto(url)
 q.wait_for_selector('form')
 q.goto(url.split('#')[0]+'#invalido')
 q.wait_for_selector('text=Convite indisponível')
 assert q.is_hidden('form')
 q.goto(url)
 q.wait_for_selector('form')
 q.fill('[name=year]','2027')
 q.fill('[name=grade]','2º ano')
 q.fill('textarea','zero')
 q.click('#send')
 assert 'linha 1' in q.inner_text('#review')
 q.fill('textarea','\n2 lápis\n\nzero')
 q.click('#send')
 assert 'linha 4.' in q.inner_text('#review')
 q.fill('textarea','1 caderno')
 q.click('#send')
 assert 'Confirmar envio' in q.inner_text('#send')
 # jsonb::text usa espaços após vírgulas e dois-pontos.
 items=[dict(qty=2,name='lápis'),dict(qty=1,name='régua <img src=x>')]
 items.extend(dict(qty=9999,name='á'*240) for _ in range(498))
 doc=dict(grade='2º ano',year='2027',group='',items=items)
 excess=len(json.dumps(doc,ensure_ascii=False).encode())-250000
 assert 0<excess<498*240
 for item in items[2:]:
  n=min(240,excess)
  item['name']='a'*n+'á'*(240-n)
  excess-=n
 assert len(json.dumps(doc,ensure_ascii=False).encode())==250000
 materials='\n'.join(f"{i['qty']} {i['name']}" for i in items)
 for invalid,message in [
  ('10000 lápis','linha 1.'),
  ('1 '+'a'*241,'linha 1.'),
  ('1 lápis\n'*501,'500 materiais'),
  (materials.replace('a','á',1),'tamanho máximo'),
 ]:
  q.fill('textarea',invalid)
  q.click('#send')
  assert message in q.inner_text('#review'),message
  assert q.inner_text('#send')=='Revisar lista'
 q.fill('textarea',materials)
 q.click('#send')
 assert '2 × lápis' in q.inner_text('#review')
 assert q.locator('#review img').count()==0
 if pilot:
  # Interromper somente a primeira confirmação, antes de chegar ao banco.
  pending=[]
  q.route("**/rpc/mb_school_submit",lambda r:pending.append(r),times=1)
  original=q.input_value('textarea')
  with q.expect_request('**/rpc/mb_school_submit'):
   q.click('#send')
  locked=q.locator('form input:enabled, form textarea:enabled').count()==0
  pending[0].abort('internetdisconnected')
  q.wait_for_selector('text=Envio não confirmado')
  assert q.input_value('textarea')==original and q.is_editable('textarea')
  assert locked, 'Campos editáveis durante envio'
  assert q.inner_text('#send')=='Revisar lista'
  q.click('#send')
  assert '2 × lápis' in q.inner_text('#review')
  assert q.inner_text('#send')=='Confirmar envio'
  print('OK interrupção, preservação dos campos e nova revisão')
 q.click('#send')
 q.wait_for_selector('text=Lista recebida')
 q.reload()
 q.wait_for_selector('text=Convite indisponível')
 p.click('#form footer button:last-child')
 panel()
 p.click('#form summary')
 assert p.locator('#form img').count()==0
 before=p.evaluate('s.lists')
 accept=False
 p.click('[data-approve]')
 assert p.evaluate('s.lists')==before
 accept=True
 p.click('[data-approve]')
 p.wait_for_function('list()?.items?.length===500')
 assert p.evaluate('list().school==="test" && list().items[0].qty===2')
 assert p.evaluate('list().items.map(({qty,name})=>({qty,name}))')==items
 print('OK 500 materiais, 9999 unidades e 250000 bytes')
 p.evaluate('go(4)')
 panel()
 assert p.locator('[data-approve]').count()==0
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 # Revogar outro convite não deve alterar a lista já importada.
 imported=p.evaluate('s.lists')
 p.click('#schoolCreate')
 revoked=p.input_value('[aria-label=Convite]')
 assert revoked!=url
 p.click('#form footer button:last-child')
 panel()
 p.click('[data-revoke]')
 p.wait_for_selector('[data-revoke]',state='detached')
 q.goto(revoked)
 q.wait_for_selector('text=Convite indisponível')
 assert p.evaluate('s.lists')==imported
 print("OK revogação e cancelamento da importação")
 print("OK convite, revisão, importação, isolamento HTML, uso único e duplicidade")
 # Expirar o convite entre a revisão e a confirmação.
 p.click('#schoolCreate')
 expiring=p.input_value('[aria-label=Convite]')
 q.goto(expiring)
 q.wait_for_selector('form')
 q.fill('[name=year]','2027')
 q.fill('[name=grade]','3º ano')
 q.fill('textarea','3 livros')
 q.click('#send')
 assert q.inner_text('#send')=='Confirmar envio'
 if pilot:
  db.stdin.write(json.dumps({'rpc':'expireFixture'})+'\n')
  db.stdin.flush()
  assert json.loads(db.stdout.readline())==1
 else:
  q.evaluate('''() => {
   const now=Date.now()+8*86400000;
   Date.now=()=>now;
  }''')
 q.click('#send')
 q.wait_for_selector('text=Envio não confirmado')
 assert q.input_value('textarea')=='3 livros'
 p.click('#form footer button:last-child')
 panel()
 assert p.locator('[data-approve]').count()==0
 assert p.evaluate('s.lists')==imported
 print('OK expiração durante a revisão sem importação')
 if pilot:
  # Uma resposta atrasada não pode publicar o link em outro painel.
  p.evaluate("""() => {
   const original=schoolAdmin;
   schoolAdmin=async (...args)=>{
    try { return await original(...args); }
    finally { if(args[0]==='create') window.createFinished=true; }
   };
  }""")
  held=[]
  p.route("**/rpc/mb_school_admin",lambda r:held.append(r),times=1)
  with p.expect_request("**/rpc/mb_school_admin"):
   p.click('#schoolCreate')
  p.click('#form footer button:last-child')
  p.evaluate("s.schools.push({id:'other',name:'Outra escola',state:'Parceira'});go(4)")
  p.click('[data-act="schoolPortal:other"]')
  p.wait_for_selector('#schoolCreate')
  with p.expect_response("**/rpc/mb_school_admin"):
   admin(held[0])
  p.wait_for_function('window.createFinished === true')
  assert p.locator('[aria-label=Convite]').count()==0, 'Link de outra escola exibido'
  # Consultas simultâneas devem respeitar a última escola escolhida.
  p.click('#form footer button:last-child')
  p.evaluate("""() => {
   const original=schoolPanel;
   schoolPanel=async sid=>{
    try { return await original(sid); }
    finally { if(sid==='test') window.firstListDone=true; }
   };
  }""")
  held.clear()
  p.route("**/rpc/mb_school_admin",lambda r:held.append(r),times=1)
  with p.expect_request("**/rpc/mb_school_admin"):
   p.click('[data-act="schoolPortal:test"]')
  p.click('[data-act="schoolPortal:other"]')
  p.wait_for_selector('#schoolCreate')
  assert p.locator('#form h3').first.inner_text()=='Outra escola'
  admin(held[0])
  p.wait_for_function('window.firstListDone === true')
  assert p.locator('#form h3').first.inner_text()=='Outra escola', 'Consulta antiga substituiu o painel'
  print('OK consultas em ordem inversa')
