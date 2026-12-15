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
 p.evaluate('go(10)')
 p.set_input_files('#restore',__import__('os').getenv('PARTIAL_FIXTURE','tests/smart.json'))
 p.wait_for_function('list()?.items.length===27')
 print(p.evaluate('calc().sale'))
 p.evaluate("""() => {
   if (!s.clients.length) s.clients.push({id:uid(),name:"Teste"});
   if (!calc().a.missing) {
     for(const item of list().items.slice(-2)) {
       item.prices={}; item.variants=[];
     }
   }
   go(6);
 }""")
 before=p.evaluate('JSON.stringify(list())')
 print(p.evaluate('[calc().a.missing,calc().cost,calc().sale]'))
 p.click('[data-act=partial]')
 print(p.inner_text('#partialTotal'))
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 p.locator('[data-part]').first.select_option(label='Responsável fornecerá')
 p.click('#form details summary')
 p.select_option('[name=include0]',label='Fora deste orçamento')
 assert '24 de 27' in p.inner_text('#partialTotal')
 p.select_option('[name=include0]',label='Incluir')
 p.fill('[name=student]','Teste')
 p.click('#form footer button:last-child')
 p.wait_for_function('s.deals[0]?.omitted?.length===2',timeout=3000)
 assert before==p.evaluate('JSON.stringify(list())')
 assert p.evaluate('s.deals[0].lines.length===25 && s.deals[0].sale===calc().sale')
 p.click('[data-act^="proposal:"]')
 summary=p.input_value('#proposalText')
 assert 'Responsável fornecerá' in summary and 'Sem oferta válida' in summary
 assert p.evaluate('s.suppliers.every(x=>!x.name || !$("proposalText").value.includes(x.name))')
 print('OK parcial')
