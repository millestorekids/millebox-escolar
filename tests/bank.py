"""Built Preview served locally through Playwright. No outgoing requests."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

def intercept(route):
    u = urlsplit(route.request.url)
    if u.hostname == 'fixture.vercel.app':
        return route.fulfill(path=Path('dist') / (Path(u.path).name or 'index.html'))
    assert u.path in ['/auth/v1/token','/auth/v1/user'], u.path
    user = dict(id='fixture',email='test@example.invalid')
    route.fulfill(json=user if u.path.endswith('user') else dict(user=user,access_token='fixture'))

with sync_playwright() as w:
    b=w.chromium.launch(executable_path='/usr/bin/chromium')
    p=b.new_page(service_workers='block',viewport=dict(width=1280,height=920))
    p.set_default_timeout(6000)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.route("**/*",intercept)
    p.goto("https://fixture.vercel.app/")
    assert not p.locator('[data-act="go:13"]').count()
    p.fill('[name=email]','test@example.invalid')
    p.fill('[name=password]','test')
    p.click('#login button')
    p.wait_for_selector('#avatar')
    p.evaluate("""s.suppliers=[{id:'a',name:'Papelaria Norte'},{id:'b',name:'Loja Central'}];save()""")
    p.click('aside [data-act="go:13"]')
    def add(store,amount,unit='un',valid=True,name='Lápis preto'):
        p.click('[data-act="bank:add"]')
        p.select_option('dialog [name=supplier]',store)
        for k,v in dict(material=name,amount=amount,unit=unit,brand='Atlas').items():
            p.fill('dialog [name='+k+']',v)
        if valid: p.fill('dialog [name=valid]',p.evaluate('spToday()'))
        p.click('dialog footer button:last-child')
        p.wait_for_selector('dialog',state='hidden')
    add('a','3,00')
    add('a','2,00')
    add('b','2,50')
    add('b','14,00','caixa')
    add('b','4,50',valid=False,name='Caderno')
    assert p.evaluate('s.history.length===5 && !s.lists.length')
    assert p.evaluate("bankGroups(s,bankFilter).find(g=>g.live.length===2).mean===225")
    assert 'Papelaria Norte' in p.locator('.bankBest').last.inner_text()
    p.screenshot(path='/workspace/Banco24.png',full_page=True)
    p.fill('[name=term]','lapis')
    assert p.locator('.bankBest').count()==2
    p.select_option('#bankFilters [name=supplier]','a')
    assert p.locator('.bankBest').count()==1
    p.click('.cards summary')
    assert '33,3%' in p.inner_text('.cards')
    p.set_viewport_size(dict(width=360,height=840))
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.screenshot(path='/workspace/Banco24-mobile.png',full_page=True)
    p.reload()
    p.wait_for_selector('#avatar')
    p.click('[data-act=more]')
    p.click('dialog [data-act="go:13"]')
    assert p.evaluate('s.history.length===5')
    assert p.evaluate("""()=>{
      const data=structuredClone(s), h=data.history.at(-1);
      const check=(props,state)=>{
        const r={...h,...props,time:Date.now()};
        const g=bankGroups({...data,history:[r,h]},bankDefaults())[0];
        return !g.live.length && g.rows[0].state===state && g.rows[1].state==='Anterior';
      };
      return check({price:null},'Sem estoque')&&check({valid:'2001-01-01'},'Vencido')&&check({valid:'2099-02-31'},'Revisar')&&check({valid:''},'Sem validade')
    }""")
    add('a','1,50',name='=1+1<img src=x onerror=alert(1)>')
    assert not p.locator('.cards img').count()
    with p.expect_download() as dl: p.click('[data-act="bank:csv"]')
    csv=dl.value.path().read_text()
    assert "'=1+1" in csv and 'test@example' not in csv and len(csv.splitlines())==7
    p.evaluate("""()=>{
      const v={id:'model',name:'Estojo azul',supplier:'a',active:true,available:true,compatible:true,date:spToday(),valid:spToday(),cost:3000};
      const item={id:'sample',name:'Estojo',qty:1,prices:{},variants:[v]};
      s.lists.push({...newList(),name:'Lista',items:[item]});go(2);openVariants(item)
    }""")
    p.click('[data-act="variant:sample:model"]')
    p.fill('[name=amount]','25,00')
    p.click('dialog footer button:last-child')
    p.wait_for_function('list().items[0].variants[0].cost===2500')
    p.evaluate('modal.close();go(13)')
    p.select_option('#bankFilters [name=source]','Variação')
    assert p.evaluate("bankGroups(s,bankFilter)[0].live[0].previous===3000")
    assert p.evaluate("bankGroups(s,bankFilter)[0].mean===2500")
    assert p.evaluate("calc().cost===2500")
    assert not errors,errors
    print('Banco OK: login, avulsos, ranking, média, unidade, validade, histórico, filtros, celular, persistência, CSV e HTML')
    b.close()
