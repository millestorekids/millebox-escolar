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
    admin.click('#issue')
    link = admin.input_value('#invitation input')
    assert link.startswith(origin+'fornecedor.html#')
    assert link.split('#')[1] not in admin.evaluate('JSON.stringify(localStorage)')
    admin.wait_for_selector('[data-revoke]')
    vendor = new_page(360)
    vendor.goto(link)
    vendor.wait_for_selector('#materials section')
    assert vendor.locator('#materials section').count()==3
    assert 'Não compartilhar' not in vendor.inner_text('body')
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
    vendor.click('button[type=submit]')
    vendor.wait_for_function("document.querySelector('#notice').textContent.includes('recebida')")
    vendor.reload()
    vendor.wait_for_function("document.querySelector('#notice').textContent.includes('encerrada')")
    admin.click('#check')
    admin.click('#responses summary')
    admin.click('[data-import]')
    assert admin.evaluate('list().items.map(i=>i.prices)')==[dict(a=9,b=5),dict(a=2.75),dict(a=None)]
    assert admin.evaluate("list().items[1].entries.a.found")=='Marca A'
    assert not errors,errors
    browser.close()
    db.stdin.close()
    print('Portal OK: dois navegadores, rascunho, envio único, revisão, preços anteriores intactos')
