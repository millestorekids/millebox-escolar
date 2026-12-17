"""Isolated Chromium + PGlite. Object storage transport emulated in memory."""
import os, subprocess,json,base64
from playwright.sync_api import sync_playwright

origin=os.getenv('MB_ORIGIN','http://127.0.0.1:3000/')
objects={}
errors=[]
with subprocess.Popen(['node','tests/portal.mjs','--bridge'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as db,sync_playwright() as w:
    assert db.stdout.readline().strip()=='SQL OK'
    def rpc(op,body,authenticated=False):
        assert authenticated==(op in ('mb_admin_requests','mb_choices_admin'))
        db.stdin.write(json.dumps(dict(op=op,body=body))+'\n')
        db.stdin.flush()
        return json.loads(db.stdout.readline())
    def storage(path,data):
        if data: objects[path]=data
        return objects[path]
    b=w.chromium.launch(executable_path='/usr/bin/chromium')
    def new(width,path=''):
        p=b.new_page(viewport={'width':width,'height':850},service_workers='block')
        p.set_default_timeout(10000)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('dialog',lambda d:d.accept())
        p.route('https://**',lambda r:r.abort())
        p.expose_function('rpc',rpc)
        p.expose_function('storage',storage)
        p.add_init_script("""window.milleboxTest={url:'https://mock.invalid',key:'mock',portalEnabled:true,choicesEnabled:location.hash!=="#local"};
        window.fetch=async(url,opts={})=>{
          if(url.startsWith('data:'))return new Response(Uint8Array.from(atob(url.split(',')[1]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg'}});
          if(url.includes('/storage/')){
            const data=await storage(url.split('/').pop(),opts.body?Array.from(new Uint8Array(await opts.body.arrayBuffer())):null);
            return new Response(Uint8Array.from(data),{headers:{'Content-Type':'image/jpeg'}});
          }
          if(url.includes('millebox_versions'))return Response.json(opts.body?[JSON.parse(opts.body)]:[]);
          const result=await rpc(url.split('/').pop(),JSON.parse(opts.body),!!opts.headers.Authorization)
          return Response.json(result.data??{}, {status:result.error?400:200})
        }""")
        p.goto(path or origin)
        return p
    p=new(390)
    auth="""session={user:{id:'mock'},access_token:'mock'};document.body.classList.remove('locked');$('gate').replaceChildren();"""
    p.evaluate(auth+"""const l={...newList(),name:'Bosque de Atibaia',group:'2º ano',items:SEED.map(([qty,name])=>({id:uid(),qty,name,prices:{a:1}})),finance:{margin:20,fixed:5,shipping:3,discount:1}};
      s.lists.push(l);s.suppliers.push({id:'a',name:'Loja privada',freight:2,discount:10});s.clients.push({id:'c',name:'Familia A'},{id:'d',name:'Familia B'});
      s.current='a';s.selected=l.id;persist();go(2)""")
    assert p.evaluate("list().items.length===27 && calc().a.valid")
    p.click('[data-act^="options:"]')
    for n in [39,24,34,29]:
        p.click('dialog [data-act^="variant:"]')
        p.fill('[name=description]',f'Estojo modelo {n}')
        p.fill('[name=amount]',str(n))
        p.click('dialog footer button:last-child')
    p.locator('dialog [data-act^="primaryV:"]').nth(2).click()
    assert p.evaluate("calc().a.lines[0].cost===3400")
    assert p.evaluate("choiceSnapshot(list(),{}).lines[0].options[0].name==='Estojo modelo 34'")
    p.locator('dialog [data-act^="primaryV:"]').first.click()
    assert p.evaluate("calc().a.lines[0].cost===3900")
    p.click('dialog [data-act^="autoV:"]')
    assert p.evaluate("calc().a.lines[0].cost===2400")
    p.locator('dialog [data-act^="photos:"]').nth(2).click()
    picture=base64.b64decode(p.evaluate('''()=>{
       const canvas=document.createElement('canvas');canvas.width=420;canvas.height=360;
       const c=canvas.getContext('2d');c.fillStyle='#def3ef';c.fillRect(0,0,420,360);
       c.fillStyle='#206477';c.beginPath();c.roundRect(40,100,340,150,32);c.fill();
       c.fillStyle='#90d2d0';c.fillRect(40,140,340,6);c.fillStyle='#ffcb64';c.fillRect(70,142,13,40);
       c.font='bold 20px sans-serif';c.fillText('ESTOJO',255,215);
       return canvas.toDataURL().split(',')[1]
    }'''))
    files=[dict(name=f'{j}.png',mimeType='image/png',buffer=picture) for j in range(3)]
    p.set_input_files('[data-index][multiple]',files)
    p.wait_for_function("list().items[0].variants[1].photos.length===3 && !uploading")
    assert len(objects)==3
    p.click('[data-main="1"]')
    p.wait_for_function("!uploading && !busy")
    p.reload()
    p.evaluate(auth+"go(2)")
    assert p.evaluate("list().items[0].variants[1].photos.length===3")
    other=new(1280)
    other.evaluate(auth+"go(0)")
    photo=p.evaluate("list().items[0].variants[1].photos[0]")
    assert other.evaluate("async id=>(await readPhoto(id)).size>0",photo)
    p.click('[data-act^="options:"]')
    p.screenshot(path='/workspace/variacoes.png')
    p.keyboard.press('Escape')
    assert p.evaluate("calc().a.lines[0].cost===2400")
    assert p.evaluate("""()=>{const i=structuredClone(list().items[0]);i.brand='Azul';i.variants[1].brand='Outra';i.variants[3].available=false;i.variants[0].active=false;return usableVariants(i).length===1}""")
    p.evaluate('go(11)')
    assert 'Estojo modelo 24' in p.inner_text('#view')
    p.evaluate('go(2)')
    p.click('[data-act=requests]')
    p.wait_for_function("document.querySelector('#requestStatus').textContent===''")
    p.click('#issue')
    link=p.locator('#invitation input').input_value()
    vendor=new(390,link)
    vendor.locator('#materials section button').first.click()
    vendor.fill('[name=description]','Estojo novo')
    vendor.fill('[name=amount]','40')
    vendor.set_input_files('fieldset input[type=file]',files)
    vendor.wait_for_function("document.querySelector('fieldset[data-option]').photos.length===3")
    vendor.fill('[name=lead]','2 dias')
    vendor.fill('[name=valid]','2099-01-02')
    vendor.click('button[type=submit]')
    vendor.click('#send')
    vendor.wait_for_function("document.querySelector('#notice').textContent.includes('recebida')")
    p.evaluate('modal.close();pollQuotes()')
    assert p.evaluate("list().items[0].variants.length===4")
    p.click('[data-act=proposals]')
    p.click('[data-approve]')
    p.wait_for_function('list().items[0].variants.length===5 && !uploading')
    p.evaluate("""modal.close();let second=list().items[1];second.variants=[1,2].map(cost=>({id:uid(),cost:cost*100,name:'Lápis '+cost,supplier:'a',available:true,compatible:true,active:true}));clearTimeout(timer);box.pending=false;persist();go(6)""")
    def issue(client):
        p.click('[data-act=personal]')
        p.select_option('dialog [name=client]',client)
        p.fill('[name=school]','Colégio Bosque de Atibaia')
        p.click('dialog footer button:last-child')
        link=p.input_value('#familyURL')
        p.keyboard.press('Escape')
        return link
    links=[issue(x) for x in ['c','d','d']]
    expected=p.evaluate('calc().sale')
    assert p.evaluate('calc().sale===Math.round(calc().a.products*1.2)+900')
    p.evaluate('list().items[0].variants[1].cost=9000')
    def call(n,op,payload={}):
        return rpc('mb_choices',dict(secret=links[n].split('#')[1],op=op,payload=payload))
    doc=call(0,'open')['data']
    assert 'Loja privada' not in json.dumps(doc) and 'cost' not in json.dumps(doc) and 'Familia' not in json.dumps(doc)
    assert doc['lines'][0]['options'][0]['sale']==2880
    assert 'error' in call(0,'accept',dict(picks=[],expected=1))
    assert 'error' in call(0,'price',dict(picks=[],cost=0))
    valid=[[l['qty']]+[0]*(len(l['options'])-1) for l in doc['lines']]
    assert 'error' in call(0,'accept',dict(picks=valid,expected=1))
    assert 'error' in call(0,'accept',dict(picks=valid,expected=expected,cost=0))
    assert 'error' in call(0,'price',dict(picks=[[2,0,0,0,0]]+valid[1:]))
    assert call(0,'photo',dict(id='00000000-0000-0000-0000-000000000000'))['data']['photo'] is None
    for n in range(2):
        parent=new(390 if n==0 else 1280,links[n])
        parent.wait_for_selector('#approve:enabled')
        assert call(n,'price',dict(picks=parent.evaluate("Array.from(document.querySelectorAll('[id^=qty]')).map(el=>Array.from(el.parentNode.querySelectorAll('input')).map(t=>t.type==='radio'?Number(t.checked):+t.value))")))['data']['sale']==expected
        if not n:
            parent.screenshot(path='/workspace/escolhas-mobile.png')
            parent.check('[data-i="0"][data-j="1"]')
            parent.fill('[data-i="1"][data-j="0"]','1')
            assert parent.is_disabled('#approve')
            parent.fill('[data-i="1"][data-j="1"]','2')
            parent.wait_for_selector('#approve:enabled')
        assert parent.evaluate('document.documentElement.scrollWidth<=innerWidth')
        parent.fill('#comments','Teste')
        parent.click('#approve')
        parent.wait_for_function("document.querySelector('#feedback').textContent.includes('recebidas')")
        assert call(n,'accept',{})['data']['accepted']
    rows=p.evaluate("choicesAdmin('list')")
    assert rows[-1]['response']['sale']>rows[-2]['response']['sale']==expected
    p.evaluate("familyOrders()")
    p.locator('[data-revoke-choice]').first.click()
    p.wait_for_function("document.body.innerText.includes('Link revogado')")
    assert call(2,'open')['data']['error']
    for status in [3,4,5]:
        p.locator('[data-step]').last.click()
        p.wait_for_function(f"document.body.innerText.includes(choiceStages[{status+1}])")
    assert p.evaluate("s.deals.length===1 && s.deals[0].state==='Confirmado'")
    p.evaluate("modal.close();window.milleboxTest.choicesEnabled=false;go(6)")
    p.click('[data-act=personal]')
    p.fill('[name=school]','Colégio Bosque')
    p.click('dialog footer button:last-child')
    frame=p.frame_locator('.choiceFrame')
    frame.locator('.option').first.wait_for()
    assert frame.locator('#approve').is_disabled()
    mobile=new(390)
    mobile.evaluate(auth+"""box.owner='mock';box.revision=0;
      const l={...newList(),name:'Lista',items:SEED.map(([qty,name])=>({id:uid(),qty,name,prices:{}}))};
      s.lists.push(l);s.suppliers.push({id:'a',name:'Loja'});s.current='a';s.selected=l.id;
      window.row={user_id:'mock',revision:6,token:uid(),payload:structuredClone(s)};
      const oldFetch=window.fetch;
      window.fetch=async(url,opts={})=>{
        if(!url.includes('millebox_versions'))return oldFetch(url,opts);
        if(opts.body)window.row=JSON.parse(opts.body);
        return Response.json([window.row])
      };
      conflict=structuredClone(row);""")
    mobile.evaluate("""async()=>{
      const blob=await new Promise(r=>document.createElement('canvas').toBlob(r,'image/jpeg'));
      for(let n=0;n<17;n++){
        const i=list().items[n],id=await cachePhoto(blob);
        if(n<11)i.prices.a=2.5;
        const v=n<10?i:(i.variants=[{name:'Modelo',id:uid(),supplier:'a',cost:250,available:true,compatible:true,active:true}])[0];
        v.photos=[id];v.pendingPhotos=[id];
      }
      save();go(10);
    }""")
    assert mobile.evaluate('losesPendingPhotos(s,row.payload)')
    assert not mobile.locator('[data-act=pull],[data-act=keep]').count()
    assert mobile.evaluate("""async()=>{const t=structuredClone(row.payload);t.lists[0].items[0].photos=[uid(),uid(),uid()];return (await reconcilePhotos(t,s)).blocked.length===1}""")
    mobile.evaluate("""()=>{
      const t=row.payload;
      t.lists[0].id=uid(); t.selected=t.lists[0].id;
      t.suppliers[0].id='b';t.current='b';
      for(const i of t.lists[0].items)i.id=uid();
      conflict=structuredClone(row);
    }""")
    assert mobile.evaluate("""()=>{const t=structuredClone(row.payload);t.lists[0].items[1].qty++;return firstQuoteMatch(t,s).blocked}""")
    mobile.click('#conflict [data-act=compareSync]')
    mobile.wait_for_selector('dialog[open]')
    assert '17 foto(s)' in mobile.inner_text('dialog') and '11 respostas ausentes' in mobile.inner_text('dialog')
    mobile.check('#sameSchoolQuote')
    mobile.click('dialog footer button:last-child')
    mobile.wait_for_function("!busy&&!uploading&&!conflict&&!box.pending&&row.revision>=8",timeout=30000)
    assert mobile.evaluate("""s.lists.length===1&&s.suppliers.length===1&&store().id==="b"&&progress(list(),store()).percent===41 && [...photoLinks(row.payload)].length===17 &&
      [...photoLinks(row.payload)].every(({obj})=>!obj.pendingPhotos.length)""")
    ids=mobile.evaluate('[...photoLinks(row.payload)].map(({obj})=>obj.photos[0])')
    assert len(set(ids))==17 and all(i+'.jpg' in objects for i in ids)
    assert other.evaluate("async id=>(await readPhoto(id)).size>0",ids[-1])
    print('OK conflito, 11/27, 17 fotos em materiais e variações, limite, reenvio e leitura externa')
    p=new(390)
    p.evaluate(auth+"""const l={...newList(),name:'Teste mínimo',budgetStore:'a',items:SEED.map(([,name],j)=>({id:uid(),qty:1,name,prices:j===23||j===24?{}:{a:j===0?29.02:10}})),finance:{margin:30}};
      s.lists.push(l);s.suppliers.push({id:'a',name:'Loja privada',minimum:500});s.clients.push({id:'c',name:'Familia A'});
      s.current='a';s.selected=l.id;persist();go(6)""")
    p.click('[data-act=budget]')
    assert '349,73' in p.inner_text('#partialTotal') and '269,02' in p.inner_text('#partialTotal')
    p.select_option('[name=client]','c')
    p.fill('[name=student]','Estudante Teste')
    p.click('#form footer button:last-child')
    p.wait_for_function("s.deals.length===1")
    p.evaluate("clearTimeout(timer);box.pending=false;persist()")
    assert p.evaluate('s.deals[0].client==="c" && s.deals[0].lines.length===25 && s.deals[0].minimums.length===1')
    with p.expect_download() as f:
        p.click('[data-act^="fileBudget:"]')
    assert 'Estudante Teste' in f.value.suggested_filename
    p.evaluate("window.milleboxTest.flexible=true;list().items[0].prices.a=999")
    p.click('[data-act^="approval:"]')
    p.click('#form footer button:last-child')
    link=p.input_value('#familyURL')
    p.keyboard.press('Escape')
    p.click('[data-act^="stage:"]')
    p.select_option('[name=state]','Confirmado')
    p.click('#form footer button:last-child')
    p.wait_for_function('document.querySelector("#notice").textContent.includes("Revise o link")')
    assert p.evaluate("s.deals[0].state==='Rascunho'")
    p.keyboard.press("Escape")
    parent=new(390,link)
    parent.wait_for_selector('#approve:enabled')
    assert '349,73' in parent.inner_text('#total')
    assert all(x not in parent.inner_text('body') for x in ['Loja privada','Estudante Teste','Familia A','269,02'])
    for picks in [[[0]]*25,[[1000]]+[[1]]*24,[[0.5]]+[[1]]*24]:
        assert rpc('mb_choices',dict(secret=link.split('#')[1],op='price',payload=dict(picks=picks))).get('error')
    parent.locator('[data-remove]').first.click()
    parent.fill('[data-i="1"]','2')
    parent.wait_for_selector('#approve:enabled')
    assert '325,00' in parent.inner_text('#total')
    parent.fill('#comments','Já tenho o primeiro')
    parent.click('#approve')
    parent.wait_for_function("document.querySelector('#feedback').textContent.includes('recebidas')")
    p.evaluate("familyOrders()")
    for status in [3,4,5]:
        p.locator('[data-step]').first.click()
        p.wait_for_function(f"document.querySelector('#form article').innerText.includes(choiceStages[{status+1}])")
    assert p.evaluate('s.deals.length===1 && s.deals[0].state==="Aguardando pagamento"')
    assert p.evaluate('s.deals[0].lines.length===24 && s.deals[0].lines[0].qty===2 && s.deals[0].cost===25000 && s.deals[0].sale===32500 && s.deals[0].sentQuote.sale===34973 && s.deals[0].choice.note.includes("primeiro")')
    assert p.evaluate('purchaseGroups([{...s.deals[0],state:"Confirmado"}])[0].total===25000')
    print("OK 25/27, mínimo, arquivo, link, aprovação e pagamento pendente")
    assert not errors,errors
    print('OK Bosque, fotos, variações, fornecedor, 2 famílias, totais, snapshots, revogação e pedido')
    b.close()
