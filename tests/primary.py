from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
from pathlib import Path
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(service_workers='block',viewport={'width':390,'height':844})
 p.set_default_timeout(5000)
 p.route("**/*",lambda r: r.fulfill(path=Path('dist')/(Path(urlsplit(r.request.url).path).name or 'index.html')) if urlsplit(r.request.url).hostname=='fixture.vercel.app' else r.fulfill(json={'user':{'id':'demo','email':'test@example.invalid'},'access_token':'mock'}))
 p.on('dialog',lambda d:d.accept())
 p.on('pageerror',lambda e:print(e))
 p.goto('https://fixture.vercel.app/index.html')
 p.fill('[name=email]','test@example.invalid')
 p.fill('[name=password]','mock')
 p.click('#login button')
 p.wait_for_selector('#avatar')
 p.evaluate('go(10)')
 p.set_input_files('#restore','tests/cadernos.json')
 p.wait_for_function("list()?.items.length===1")
 p.evaluate('go(2)')
 assert p.evaluate('calc().cost===2070')
 p.click('[data-act^="options:"]')
 p.evaluate("""() => {
 const i=list().items[0]; i.prices.loja=28;
 i.entries={loja:{found:"Forini",note:"Hulk"}};
 i.variants.pop();openVariants(i);
 }""")
 assert 'Forini' in p.inner_text('dialog') and 'Hulk' in p.inner_text('dialog')
 p.click('[data-act^="originalV:"]')
 assert p.evaluate("""() => {
 const i=list().items[0],d=choiceSnapshot(list(),{});
 return calc().cost===8400 && calc().sale===10920 && i.variants.length===2 &&
 d.lines[0].options.length===3 && d.lines[0].options[0].name.includes("Forini") &&
 !JSON.stringify(d).includes('Hulk') && supplierPicks(validate(JSON.parse(JSON.stringify(s))).lists[0].items[0]).get("loja")==="original.loja";
 }""")
 p.click('dialog footer button:last-child')
 p.fill('[name=price]','29,00')
 assert p.evaluate('calc().cost===8700')
 p.fill('[name=price]','')
 assert p.evaluate('!calc().a.valid')
 p.fill('[name=price]','28,00')
 p.click('[data-act^="options:"]')
 p.locator('dialog [data-act^="primaryV:"]').nth(1).click()
 assert p.evaluate('calc().cost===4650 && calc().sale===6045')
 assert p.evaluate("choiceSnapshot(list(),{}).lines[0].options[0].name==='Caderno capa dura'")
 p.click('dialog footer button:last-child')
 assert 'Caderno capa dura' in p.inner_text('main')
 p.evaluate('go(6)')
 p.click('[data-act=budget]')
 p.fill('[name=student]','Aluno')
 p.click('dialog footer button:last-child')
 assert p.evaluate('s.deals[0].sale===6045')
 p.set_viewport_size(dict(width=1280,height=840))
 p.evaluate('go(11)')
 p.click('[data-act^="options:"]')
 p.click('[data-act^="originalV:"]')
 assert p.evaluate('calc().cost===8400 && calc().sale===10920 && s.deals[0].sale===6045')
 p.evaluate("list().items[0].entries.loja.valid='2000-01-01';openVariants(list().items[0])")
 assert 'Principal indisponível' in p.inner_text('dialog')
 assert p.evaluate('!calc().a.valid')
 p.click('dialog [data-act^="autoV:"]')
 assert p.evaluate('calc().cost===2070')
 p.locator('dialog [data-act^="primaryV:"]').nth(1).click()
 assert p.evaluate("""() => {
 const i=list().items[0];
 const copy=validate(JSON.parse(JSON.stringify(s)));
 if(supplierPicks(copy.lists[0].items[0]).get("loja")!==i.variants[1].id)return false;
 i.variants=[];
 return !calc().a.valid;
 }""")
 print('OK principal, 3 cadernos, troca, família, histórico, validade, automático, JSON, original e remoção')
