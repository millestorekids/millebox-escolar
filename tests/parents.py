"""Build with VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=homologacao/pais-v23 node preview.mjs first. Browser to disposable PostgreSQL via a test-only RPC adapter. No external requests."""
import json
import subprocess
from playwright.sync_api import sync_playwright

origin = 'http://127.0.0.1:3000/dist/'
errors = []
calls = []

with subprocess.Popen(['node', 'tests/portal.mjs', '--bridge'], stdin=subprocess.PIPE,
                      stdout=subprocess.PIPE, text=True) as db, sync_playwright() as w:
    assert db.stdout.readline().strip() == 'SQL OK'

    codigo=db.stdout.readline().strip()
    def rpc(op, body, authenticated):
        assert authenticated == (op == 'piloto23_mb_manage_lists')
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
        page.add_init_script("""
          window.fetch=async(url,opts)=>{
            if(url.includes('/auth/v1/token'))return Response.json({user:{id:'mock',email:'teste@example.invalid'},access_token:'mock'})
            if(url.includes('quick-endpoint')){
                if(!opts.headers.Authorization) throw Error('Anonymous AI')
                return Response.json({items:[{qty:2,name:'Caneta',brand:'Azul',unit:'un',specs:'0,7 mm'},{qty:1,name:'Caneta',uncertain:true}]})
            }
            const result=await rpc(url.split('/').pop(),JSON.parse(opts.body),!!opts.headers.Authorization)
            return Response.json(result.data??{}, {status:result.error?400:200})
          }""")
        return page

    public=new_page(390)
    public.goto(origin+'pais.html')
    public.screenshot(path='/workspace/Portal-Pais.png',full_page=True)
    assert public.evaluate('document.documentElement.scrollWidth<=innerWidth')
    public.fill("[name=codigo]",codigo)
    for name,value in [('name','Teste'),('whatsapp','11999999999'),('city','Atibaia'),('grade','2º ano'),('school','Escola de teste')]:
        public.fill('[name='+name+']',value)
    public.set_input_files('#photo',dict(name='foto.png',mimeType='image/png',buffer=public.screenshot()))
    public.wait_for_function("document.querySelector('#thumbnail').naturalWidth>0")
    assert not calls
    public.click('#clearFile')
    assert public.is_hidden('#attachment')
    public.set_input_files('#upload',dict(name='lista.pdf',mimeType='application/pdf',buffer=b'%PDF-1.4\nsynthetic data for testing'))
    assert 'lista.pdf' in public.inner_text('#fileSummary')
    public.click('button[type=submit]')
    assert not calls
    public.check('[name=consent]')
    public.click('button[type=submit]')
    public.wait_for_function("document.querySelector('#feedback').textContent.includes('recebida')")
    assert calls==['piloto23_mb_submit_list']
    admin=new_page(390)
    admin.goto(origin+'entrar.html')
    assert admin.evaluate("aiOnly && !window.milleboxTest.portalEnabled && window.milleboxTest.parentsEnabled")
    admin.fill('#login [name=email]','teste@example.invalid')
    admin.fill('#login [name=password]','mock')
    admin.click('#login button')
    admin.wait_for_function("!!session")
    admin.evaluate("""s.suppliers=[{id:'a',name:'Loja privada'}];go(12)""")
    def click(action):
        admin.locator('[data-act^="family:'+action+':"]').first.click()
    click('ai')
    admin.wait_for_selector('[data-row="1"]')
    assert admin.evaluate("draft.length===2&&draft[1].uncertain&&draft[0].specs==='0,7 mm'&&draft[0].unit==='un'")
    admin.click('footer button:last-child')
    admin.wait_for_selector('[data-act^="family:quote:"]')
    assert admin.evaluate('leads[0].status===3')
    click('quote')
    for v in ['1,50','2,00']:
        admin.fill('input[name=price]',v)
        admin.click('[data-act=advance]')
    admin.evaluate('go(12)')
    admin.wait_for_function("document.querySelector('#leadRows').textContent.includes('Em cotação')")
    click('budget')
    admin.wait_for_selector('[data-act^="family:share:"]')
    admin.screenshot(path='/workspace/Solicitacoes-Pais.png',full_page=True)
    click('share')
    link=admin.locator('#sendEstimate').evaluate("el=>new URL(el.href).searchParams.get('text').split(' ').at(-1)")
    assert link==admin.input_value("#pilotUrl")
    assert link.startswith(origin+'orcamento.html#')
    admin.click('footer button:last-child')
    public.goto(link)
    public.wait_for_selector('#estimate h2')
    assert '6,00' in public.inner_text('#estimate')
    assert 'Loja privada' not in public.inner_text('body')
    assert all(op.startswith("piloto23_") for op in calls),calls
    assert not errors,errors
    browser.close()
    db.stdin.close()
    print('Pais OK: consentimento, envio, interpretação simulada, revisão, preços, orçamento privado')
