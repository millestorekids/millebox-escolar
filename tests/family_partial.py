"""Chromium, RPCs reais da 005/009 em PGlite e autenticação simulada."""
import json
import subprocess
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

with subprocess.Popen(['node','tests/portal.mjs','--bridge'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as db, sync_playwright() as w:
    assert db.stdout.readline().strip()=='SQL OK'
    def rpc(op,body):
        print(json.dumps(dict(op=op,body=body)),file=db.stdin,flush=True)
        return json.loads(db.stdout.readline())
    def route(r):
        url=urlsplit(r.request.url)
        if url.hostname=='fixture.vercel.app':
            return r.fulfill(path=Path('dist')/Path(url.path).name)
        if url.path.startswith('/auth/'):
            return r.fulfill(json={'user':{'id':'demo','email':'test@example.invalid'},'access_token':'mock'})
        assert url.path.endswith('/mb_choices_admin')
        result=rpc('mb_choices_admin',r.request.post_data_json)
        r.fulfill(json=result.get('data',{}),status=400 if 'error' in result else 200)
    b=w.chromium.launch(executable_path='/usr/bin/chromium')
    p=b.new_page(service_workers='block',viewport={'width':390,'height':844})
    p.set_default_timeout(6000)
    p.route('**/*',route)
    p.goto('https://fixture.vercel.app/index.html')
    p.fill('[name=email]','test@example.invalid')
    p.fill('[name=password]','mock')
    p.click('#login button')
    p.wait_for_selector('#avatar')
    p.evaluate("""()=>{
      window.milleboxTest.choicesEnabled=true; window.milleboxTest.flexible=true;
      const req0=req; req=(path,opts)=>path.endsWith('/mb_choices_admin')?
        fetch(URLBASE+path,opts).then(r=>{if(!r.ok)throw Error();return r.json()}):req0(path,opts);
      s.clients=[{id:'c',name:'Responsável'}];
      s.suppliers=[{id:'a',name:'Loja A',freight:5,minimum:500},{id:'b',name:'Loja B'}];
      s.lists=[{...newList(),name:'Teste',group:'2',budgetStore:'a',finance:{margin:20},items:[
        {id:'x',name:'Sem preço',qty:1,prices:{b:8},pendingPhotos:['x'],photos:['x']},
        {id:'y',name:'Lápis',qty:2,prices:{a:3}},
        {id:'z',name:'Pendente',qty:1,prices:{}},
        {id:'w',name:'Estojo',qty:1,prices:{a:10}}]}];
      s.selected=list().id;box.pending=false;persist();go(6);
    }""")
    before=p.evaluate('list()')
    p.click('[data-act=personal]')
    assert '2 de 4 itens' in p.inner_text('#form') and '24,20' in p.inner_text('#form')
    p.fill('#form [name=school]','Escola')
    p.click('#form footer button:last-child')
    secret=p.input_value('#familyURL').split('#')[1]
    def call(op,**payload):
        return rpc('mb_choices',dict(op=op,secret=secret,payload=payload))
    doc=call('open')['data']
    assert [x['name'] for x in doc['lines']]==['Lápis','Estojo']
    assert doc['sale']==2420 and 'parcial' in doc['group']
    assert 'Sem preço' not in json.dumps(doc,ensure_ascii=False)
    picks=[[1],[0]]
    sale=call('price',picks=picks)['data']['sale']
    assert sale==860
    accepted=call('accept',picks=picks,expected=sale)['data']
    assert accepted['accepted'] and call('accept',picks=[[2],[1]],expected=2420)['data']==accepted
    p.evaluate("async()=>{modal.close();convertChoice((await choicesAdmin('list'))[0])}")
    assert p.evaluate("s.deals[0].lines.length===1 && s.deals[0].lines[0].qty===1 && s.deals[0].sale===860")
    assert p.evaluate('list()')==before
    p.evaluate("list().items.forEach(i=>i.prices={});makeFamily()")
    assert 'ao menos um item' in p.inner_text('#notice')
    print('OK parcial, frete, mínimo, foto excluída, link, escolha, aceite único, pedido e lista intacta')
    b.close()
    db.stdin.close()
