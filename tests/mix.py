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
 p.set_default_timeout(5000)
 p.evaluate("""() => {
 const v=(id,supplier,cost)=>({id,supplier,cost,name:'Modelo '+id,active:true,compatible:true,available:true});
 s.suppliers=[{id:'a',name:'VPA',freight:5,minimum:40},{id:'b',name:'Jandaia',discount:10,threshold:50}];
 s.clients=[{id:'c',name:'Teste'}];
 s.lists=[{...newList(),name:'Teste Mix',finance:{margin:30},items:[
 {id:'x',name:'Caderno',qty:3,prices:{a:28,b:20},primaryVariant:'a1',
 variants:[v('a1','a',1550),v('a2','a',690),v('b1','b',1200),v('b2','b',1700)]},
 {id:'y',name:'Estojo',qty:1,prices:{a:4,b:10}}]}];
 s.selected=list().id;go(11);
 }""")
 assert p.evaluate('scenarios().single.map(x=>x.total)')==[5550,4600]
 assert p.evaluate('calc().cost===4500 && !calc().a.valid')
 assert 'faltam' in p.inner_text('.scenarioCards')
 p.select_option('[data-principal=x][data-vendor=b]','b2')
 assert p.evaluate('scenarios().single.map(x=>x.total)')==[5550,5490]
 assert p.evaluate('JSON.stringify(list().items[0].primaryByStore)')=='{"a":"a1","b":"b2"}'
 p.select_option('[data-win=x]','a')
 p.select_option('[data-win=y]','b')
 assert p.evaluate('calc().cost===6150 && calc().a.valid')
 assert p.evaluate("choiceSnapshot(list(),{}).lines[0].options[0].id==='a1'")
 p.select_option('[data-scenario]','b')
 assert p.evaluate('calc().cost===5490 && calc().sale===7137')
 assert p.evaluate("choiceSnapshot(list(),{}).lines[0].options.every(o=>o.vendor==='b') && choiceSnapshot(list(),{}).lines[0].options[0].id==='b2'")
 p.evaluate('go(6)')
 assert p.input_value('[data-scenario]')=='b'
 p.click('[data-act=budget]')
 p.fill('[name=student]','Aluno')
 p.click('dialog footer button:last-child')
 assert p.evaluate("s.deals[0].lines.every(l=>l.id==='b') && s.deals[0].sale===7137")
 p.evaluate('go(8)')
 p.select_option('[data-scenario]','')
 assert p.evaluate('calc().cost===6150 && s.deals[0].sale===7137')
 p.evaluate('go(11)')
 assert p.input_value('[data-win=x]')=='a' and p.input_value('[data-win=y]')=='b'
 p.select_option('[data-principal=x][data-vendor=a]','original.a')
 assert p.evaluate('scenarios().single.map(x=>x.total)')==[9300,5490]
 assert p.evaluate('calc().cost===9900')
 p.evaluate('list().items[0].prices.a=null;go(11)')
 assert p.evaluate('calc().a.missing===1 && scenarios().single[1].valid')
 p.select_option('[data-principal=x][data-vendor=a]','')
 assert p.evaluate('calc().a.missing===0 && !calc().a.valid')
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 print('OK principais independentes, Mix, mínimo, frete, desconto, família e orçamento preservado')
