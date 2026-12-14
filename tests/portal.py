"""Browser to disposable PostgreSQL via a test-only RPC adapter. No external requests."""
import json
import subprocess
from playwright.sync_api import sync_playwright

origin = 'http://127.0.0.1:3000/'
errors = []
calls = []

with subprocess.Popen(['node', 'tests/portal.mjs', '--bridge'], stdin=subprocess.PIPE,
                      stdout=subprocess.PIPE, text=True) as db, sync_playwright() as w:
    assert db.stdout.readline().strip() == 'SQL OK'

    def rpc(op, body, authenticated):
        assert authenticated == (op == 'mb_admin_requests')
        calls.append(op)
        db.stdin.write(json.dumps(dict(op=op, body=body)) + '\n')
        db.stdin.flush()
        return json.loads(db.stdout.readline())

    browser = w.chromium.launch(executable_path='/usr/bin/chromium')

    def new_page(width):
        page = browser.new_page(viewport={'width':width, 'height':844}, service_workers='block')
        page.route('https://**', lambda route: route.abort())
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_default_timeout(8000)
        page.on('dialog', lambda d: d.accept())
        page.expose_function('rpc', rpc)
        page.add_init_script("""window.milleboxTest={url:'https://mock.invalid',key:'mock',portalEnabled:true};
          window.fetch=async(url,opts)=>{
            const result=await rpc(url.split('/').pop(),JSON.parse(opts.body),!!opts.headers.Authorization)
            return Response.json(result.data??{}, {status:result.error?400:200})
          }""")
        return page

    admin = new_page(390)
    admin.goto(origin)
    admin.evaluate("""()=>{
      const l={...newList(),name:'Não compartilhar',items:['Lápis','Lápis','Cola'].map(
        (name,n)=>({id:uid(),qty:n+1,name,prices:n===0?{a:9,b:5}:{}}))}
      s.lists.push(l);s.suppliers.push({id:'a',name:'Loja A'},{id:'b',name:'Loja B'})
      s.current='a';s.selected=l.id;save()
      session={user:{id:'mock'},access_token:'mock'};go(2)
    }""")
    admin.click('[data-act=requests]')
    admin.wait_for_function("document.querySelector('#requestStatus').textContent===''")
    admin.locator('[name=destination]').last.check()
    admin.click('#issue')
    admin.wait_for_function("document.querySelectorAll('#invitation input').length===2")
    link,second = admin.locator('#invitation input').evaluate_all('els=>els.map(e=>e.value)')
    assert second!=link
    assert admin.evaluate("whats('11999999999','a #b').includes('%23b')")
    assert link.startswith(origin+'fornecedor.html#')
    assert link.split('#')[1] not in admin.evaluate('JSON.stringify(localStorage)')
    admin.wait_for_selector('[data-revoke]')
    vendor = new_page(360)
    vendor.goto(link)
    vendor.wait_for_selector('#materials section')
    assert vendor.locator('#materials section').count()==3
    assert 'Loja A' in vendor.inner_text('body') and 'Loja B' not in vendor.inner_text('body')
    assert vendor.evaluate('document.documentElement.scrollWidth<=innerWidth')
    vendor.locator('[name=price]').first.fill('1,50')
    vendor.reload()
    assert vendor.locator('[name=price]').first.input_value()=='1,50'
    vendor.locator('[name=price]').nth(1).fill('2,75')
    vendor.locator('[name=brand]').nth(1).fill('Marca A')
    vendor.locator('[name=out]').last.check()
    assert '7,00' in vendor.inner_text('#count')
    vendor.evaluate('scrollTo(0,0)')
    vendor.screenshot(path='/tmp/portal-celular.png')
    vendor.fill('[name=lead]','2 dias')
    vendor.fill('[name=valid]','2099-01-02')
    vendor.click('button[type=submit]')
    vendor.click('#send')
    vendor.wait_for_function("document.querySelector('#notice').textContent.includes('recebida')")
    vendor.reload()
    vendor.wait_for_function("document.querySelector('#notice').textContent.includes('encerrada')")
    vendor.goto('about:blank')
    vendor.goto(second)
    vendor.wait_for_selector('#materials section')
    assert 'Loja B' in vendor.inner_text('#shop')
    vendor.locator('[name=price]').first.fill('10,00')
    vendor.fill('[name=lead]','Amanhã')
    vendor.fill('[name=valid]','2099-01-01')
    vendor.select_option('[name=mode]','Entrega')
    vendor.fill('[name=freight]','3,50')
    vendor.fill('[name=discount]','10')
    assert '12,50' in vendor.inner_text('#count')
    vendor.click('button[type=submit]')
    assert 'parcial' in vendor.inner_text('#review')
    vendor.click('#send')
    vendor.wait_for_function("document.querySelector('#notice').textContent.includes('recebida')")
    admin.evaluate('pollQuotes()')
    admin.click('#check')
    admin.locator('#responses summary').first.click()
    assert admin.evaluate("list().items[0].prices.a===9&&list().items[0].prices.b===5")
    assert admin.evaluate("list().portalQuotes.length===2 && s.history.length===4")
    assert admin.evaluate("list().items[1].entries[list().portalQuotes.find(q=>q.sourceId==='a').id].found")=='Marca A'
    assert admin.evaluate("list().items[2].prices[list().portalQuotes.find(q=>q.sourceId==='a').id]===null")
    assert admin.evaluate("classify({name:'Lápis',unit:'cx'}, {name:'Lapis',specs:{unit:'un'}})==='Revisar'")
    assert admin.evaluate("classify({name:'Lápis'}, {name:'Lapis',specs:{}})==='Exata'")
    assert admin.evaluate("classify({name:'Lápis'}, {name:'Lapis',specs:{unit:'un'}})==='Provável'")
    assert admin.evaluate("!currentOffer(list().items[0],{portal:true,id:'x',valid:'2000-01-01'})")
    assert not errors,errors
    browser.close()
    db.stdin.close()
    print('Portal OK: dois navegadores, rascunho, envio único, revisão, preços anteriores intactos')
