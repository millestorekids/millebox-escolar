"""Chromium, RPCs reais da 005/009/011 em PGlite e autenticação simulada."""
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
            if url.path=='/escolhas':
                return r.fulfill(path='dist/escolhas.html')
            if url.path=='/config.js':
                return r.fulfill(body=Path('dist/config.js').read_text()+';window.milleboxTest.choicesEnabled=true;',content_type='application/javascript')
            return r.fulfill(path=Path('dist')/Path(url.path).name)
        if url.path.startswith('/auth/'):
            return r.fulfill(json={'user':{'id':'demo','email':'test@example.invalid'},'access_token':'mock'})
        action=Path(url.path).name
        assert action in ('mb_choices_admin','mb_class_issue','mb_class_choices','mb_quote_manage')
        result=rpc(action,r.request.post_data_json)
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
      const req0=req; req=(path,opts)=>(path.endsWith('/mb_choices_admin')||path.endsWith('/mb_class_issue')||path.endsWith('/mb_quote_manage'))?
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
    controls=p.evaluate('quoteControls')
    before=p.evaluate('list()')
    p.click('[data-act=personal]')
    assert '2 de 4 itens' in p.inner_text('#form') and '24,20' in p.inner_text('#form')
    p.fill('#form [name=school]','Escola')
    p.click('#form footer button:last-child')
    secret=p.input_value('#familyURL').split('#')[1]
    def call(op,**payload):
        if controls and op in ('price','accept'): payload.setdefault('edition',3)
        return rpc('mb_choices',dict(op=op,secret=secret,payload=payload))
    doc=call('open')['data']
    assert [x['name'] for x in doc['lines']]==['Lápis','Estojo']
    assert doc['sale']==2420 and 'parcial' in doc['group']
    assert 'Sem preço' not in json.dumps(doc,ensure_ascii=False)
    if controls:
        def manage(op,**payload):
            return rpc('mb_quote_manage',dict(op=op,payload=payload))
        row=manage('list')['data'][0]
        assert 'token' not in row and row['canCopy']
        assert manage('copy',id=row['id'])['data']['token']==secret
        quote=row['snapshot']
        quote['display']['mode']='total'
        assert manage('refresh',id=row['id'],edition=1,doc=quote)['data']
        assert 'sale' not in call('open')['data']['lines'][0]['options'][0]
        assert call('price',edition=2,picks=[[2],[1]])['data']=={'sale':2420}
        assert call('accept',edition=1,picks=[[2],[1]],expected=2420)['data']['error']
        quote['display']['mode']='service'
        assert manage('refresh',id=row['id'],edition=2,doc=quote)['data']
        assert call('open')['data']['lines'][0]['options'][0]['sale']==300
        assert call('price',edition=3,picks=[[2],[1]])['data']==dict(sale=2420,fee=320)
        import hashlib,secrets
        legacy=secrets.token_hex(32)
        old={k:v for k,v in quote.items() if k not in ('display','edition','source')}
        prev=rpc('mb_choices_admin',dict(op='issue',payload=dict(doc=old,hash=hashlib.sha256(legacy.encode()).hexdigest(),days=1)))['data']
        assert 'error' in manage('remember',id=prev['id'],token=secret)
        assert manage('remember',id=prev['id'],token=legacy)['data']
        assert manage('copy',id=prev['id'])['data']['token']==legacy
        assert manage('delete',id=prev['id'])['data']
        print('OK link antigo validado, cópia, total sem unitários, taxa, bloqueio de aprovação desatualizada')
    picks=[[1],[0]]
    sale=call('price',picks=picks)['data']['sale']
    assert sale==860
    accepted=call('accept',picks=picks,expected=sale)['data']
    assert accepted['accepted'] and call('accept',picks=[[2],[1]],expected=2420)['data']==accepted
    if controls:
        assert 'error' in manage('delete',id=row['id'])
    p.evaluate("async()=>{modal.close();convertChoice((await choicesAdmin('list')).find(r=>r.accepted_at))}")
    assert p.evaluate("s.deals[0].lines.length===1 && s.deals[0].lines[0].qty===1 && s.deals[0].sale===860")
    assert p.evaluate('list()')==before
    p.evaluate("s.clients=[];box.pending=false;persist();go(6)")
    p.click('[data-act=classQuote]')
    assert not p.locator('#form [name=client]').count()
    p.fill('#form [name=school]','Escola')
    p.click('#form footer button:last-child')
    link=p.input_value('#familyURL')
    token=link.split('#turma-')[1]
    p.keyboard.press('Escape')
    def family(width):
        page=b.new_page(viewport=dict(width=width,height=850),service_workers='block')
        page.set_default_timeout(6000)
        page.route('**/*',route)
        page.goto('https://fixture.vercel.app/escolhas.html#turma-'+token)
        page.wait_for_selector('#approve:enabled')
        assert '24,20' in page.inner_text('#total')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        return page
    def approve(page,student,phone):
        page.fill('[name=adult]','Responsável '+student)
        page.fill('[name=student]',student)
        page.fill('#familyPhone',phone)
        page.click('#approve:enabled')
        page.get_by_text('Escolhas recebidas',exact=False).wait_for()
    first=family(390)
    first.locator('[data-remove]').last.click()
    approve(first,'Aluno A','11999999991')
    second=family(1280)
    assert 'Aluno A' not in second.inner_text('body')
    second.locator('.stepper button').first.click()
    approve(second,'Aluno B','11999999992')
    def group(op,**payload):
        if controls and op in ('price','accept'): payload.setdefault('edition',1)
        return rpc('mb_class_choices',dict(op=op,secret=token,payload=payload))
    assert 'Aluno A' not in json.dumps(group('open'))
    assert group('accept',adult='Teste',student='aluno a',phone='11999999991',picks=[[2],[1]],expected=2420)['data']['error']
    assert 'accepted' not in group('accept',adult='Teste',student='Aluno C',phone='11999999993',picks=[[2],[1]],expected=1).get('data',{})
    assert rpc('mb_choices',dict(op='open',secret=token,payload={}))['data']['error']
    rows=p.evaluate("choicesAdmin('list')")
    template=next(r for r in rows if r['snapshot'].get('collective'))
    orders=[r for r in rows if r['snapshot'].get('classId')==template['id']]
    assert len(orders)==2
    assert sorted(r['response']['sale'] for r in orders)==[1220,2060]
    p.evaluate("familyOrders()")
    assert '2 aprovações' in p.inner_text('#form')
    p.evaluate("modal.close()")
    for order in orders:
        for status in (3,4,5):
            p.evaluate("v=>choicesAdmin('advance',v)",dict(id=order['id'],status=status))
        p.evaluate("convertChoice",order)
    assert sorted(p.evaluate("s.deals.filter(d=>d.classId).map(d=>d.student)"))==['Aluno A','Aluno B']
    assert p.evaluate('s.clients.length')==2
    if controls:
        assert manage('copy',id=template['id'])['data']['token']==token
        p.evaluate('''async()=>{
          list().items[1].prices.a=4;
          markQuotes();
          box.pending=false;persist();
          await refreshBudgets();
        }''')
        fresh=group('open')['data']
        assert fresh['edition']==2 and fresh['sale']==2660, fresh
        assert len(manage('list')['data'])==4
        assert sorted(r['response']['sale'] for r in manage('list')['data'] if r['snapshot'].get('classId'))==[1220,2060]
        p.evaluate("list().items[1].prices.a=3")
        assert manage('delete',id=template['id'])['data']
        assert len(manage('list')['data'])==3
    else:
        p.evaluate("id=>choicesAdmin('revoke',{id})",template['id'])
    assert group('open')['data']['error']
    assert p.evaluate('list()')==before
    print('OK turma, duas famílias, privacidade, totais, duplicidade, pedidos e revogação')
    p.evaluate("list().items.forEach(i=>i.prices={});makeFamily()")
    assert 'ao menos um item' in p.inner_text('#notice')
    print('OK parcial, frete, mínimo, foto excluída, link, escolha, aceite único, pedido e lista intacta')
    b.close()
    db.stdin.close()
