"""Local Chromium and PostgreSQL. Auth and HTTP adapter are simulated."""
import json,subprocess,tempfile
from urllib.parse import urlsplit,parse_qs
from pathlib import Path
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as profile, subprocess.Popen(['node','tests/team.mjs','--bridge'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as db,sync_playwright() as w:
 owner,member,other=json.loads(db.stdout.readline())
 def rpc(actor,scope=None,body=None,team=False,revision=None):
  print(json.dumps(dict(actor=actor,owner=scope,body=body,team=team,revision=revision)),file=db.stdin,flush=True)
  return json.loads(db.stdout.readline())
 browser=w.chromium.launch(executable_path='/usr/bin/chromium')
 faults=[]
 def device(actor,width=390):
  opts=dict(service_workers='block',viewport=dict(width=width,height=850))
  p=w.chromium.launch_persistent_context(profile,executable_path='/usr/bin/chromium',**opts).pages[0] if actor==owner and width==390 else browser.new_page(**opts)
  p.set_default_timeout(15000)
  def handle(route):
   r=route.request
   u=urlsplit(r.url)
   if u.hostname=='fixture.vercel.app':return route.fulfill(path=Path('dist')/Path(u.path).name)
   if u.path=='/auth/v1/user':return route.fulfill(json=dict(id=actor))
   if u.path.startswith('/auth/'):return route.fulfill(json={'user':dict(id=actor),'access_token':'mock'})
   if u.path.endswith('/mb_team_members'):return route.fulfill(json=rpc(actor,team=True))
   if u.path.endswith('/millebox_versions'):
    if r.method=='POST':
     fault=faults.pop(0) if faults else None
     if fault=='503':return route.fulfill(status=503,json={})
     res=rpc(actor,body=r.post_data_json)
     if fault=='lost':return route.abort()
    else:
     params=parse_qs(u.query)
     res=rpc(actor,params["user_id"][0][3:],revision=params["revision"][0][3:] if "revision" in params else None)
    return route.fulfill(json=res,status=200 if isinstance(res,list) else 409)
   return route.fulfill(json=[])
  p.route('**/*',handle)
  p.on('pageerror',lambda e:print('browser error',str(e)[:150],flush=True))
  p.on('dialog',lambda d:d.accept())
  p.goto('https://fixture.vercel.app/entrar.html')
  p.wait_for_selector('#login:visible,#avatar:visible')
  if p.is_visible('#avatar'):return p
  p.fill('[name=email]','teste@example.invalid')
  p.fill('[name=password]','mock')
  p.click('#login button')
  p.wait_for_function('session&&!busy')
  return p
 def synced(p):
  p.wait_for_function('!busy&&!box.pending&&!syncError&&!conflict')
 a=device(owner)
 seed=json.load(open('tests/smart.json'))
 for i in seed['lists'][0]['items']:i['prices']={}
 a.evaluate('data=>{s=box.data=data;save();go(2)}',seed)
 synced(a)
 b=device(owner,1280)
 b.evaluate('go(2)')
 assert '0% concluído' in b.inner_text('#meter')
 b.select_option('[name=mode]','Lista completa')
 assert b.evaluate("!box.pending && document.activeElement.name==='price'")
 a.context.set_offline(True)
 # Older client saved a view change as a whole new revision.
 b.evaluate("save()")
 synced(b)
 a.evaluate("""()=>{for(let n=0;n<11;n++){
 const el=document.querySelector('[name=price]');el.value='2,50';el.dispatchEvent(new Event('input',{bubbles:true}));
 if(n<10)document.querySelector('.wide').click();
 }}""")
 assert a.evaluate('progress(list(),store()).percent===41&&JSON.parse(localStorage.getItem(key)).pending')
 faults.append('lost')
 a.context.set_offline(False)
 a.wait_for_function('!!syncError&&box.pending')
 assert 'Sincronizado com sucesso' not in a.inner_text('#status')
 synced(a)
 assert a.evaluate('box.revision===3')
 b.evaluate("window.dispatchEvent(new Event('focus'))")
 b.wait_for_function("document.querySelector('#meter').innerText.includes('41%')")
 assert b.input_value('[name=mode]')=='Lista completa'
 assert b.locator('[name=price]').first.input_value()=='2,50'
 assert b.evaluate('progress(list(),store()).percent===41')
 b.evaluate("list().items[2].prices.loja=4;save()")
 synced(b)
 a.evaluate("document.activeElement.blur();window.dispatchEvent(new Event('focus'))")
 a.wait_for_function("list().items[2].prices.loja===4")
 c=device(member)
 assert c.evaluate('box.scope!==box.owner&&progress(list(),store()).percent===41')
 assert not rpc(other,owner)
 c.evaluate('list().items[0].prices.loja=7;save()')
 synced(c)
 b.evaluate("window.dispatchEvent(new Event('focus'))")
 b.wait_for_function('list().items[0].prices.loja===7')
 a.evaluate("document.activeElement.blur();window.dispatchEvent(new Event('focus'))")
 a.wait_for_function('list().items[0].prices.loja===7')
 assert rpc(owner,owner)[0]['actor_id']==member
 a.context.set_offline(True)
 a.evaluate('list().items[11].prices.loja=9;save()')
 b.evaluate('list().items[12].prices.loja=8;save()')
 synced(b)
 a.context.set_offline(False)
 a.wait_for_function('!!conflict')
 a.evaluate('go(10)')
 a.click('[data-act=compareSync]')
 a.click('dialog footer button:last-child')
 synced(a)
 assert a.evaluate('list().items[11].prices.loja===9&&list().items[12].prices.loja===8')
 snap=a.evaluate('s')
 assert a.evaluate('mergeQuotes(s,structuredClone(s)).count===0')
 snap['lists'][0]['items'][13]['prices']['loja']=6
 snap['lists'][0]['items'][12]['prices']['loja']=77
 a.set_input_files('#quoteBackup',dict(name='b.json',mimeType='application/json',buffer=json.dumps(snap).encode()))
 a.click('[data-act=compareSync]')
 assert '1 respostas ausentes' in a.inner_text('dialog')
 faults.append('503')
 a.click('dialog footer button:last-child')
 a.wait_for_function('syncError.includes("503")&&box.pending')
 a.context.close()
 a=device(owner)
 synced(a)
 assert a.evaluate('list().items[13].prices.loja===6&&list().items[12].prices.loja===8')
 original=a.evaluate('JSON.stringify(s)')
 latest=rpc(owner,owner)[0]
 import uuid
 invalid=dict(latest,revision=latest["revision"]+1,token=str(uuid.uuid4()))
 invalid['payload']['lists']=[]
 assert isinstance(rpc(owner,owner,invalid),list)
 a.evaluate('sync()')
 assert a.evaluate('!!conflict && JSON.stringify(s)')==original
 print('OK 41%, offline, perda de confirmação, dois aparelhos, equipe, edição concorrente, recuperação, HTTP 503 e reabertura')
 a.context.close()
 browser.close()
 db.stdin.close()
