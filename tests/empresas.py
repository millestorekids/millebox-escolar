"""Chromium + PostgreSQL local. Autenticação e transporte HTTP simulados."""
import json
import subprocess
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

with subprocess.Popen(['node','tests/saas.mjs','--bridge'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as db, sync_playwright() as w:
    owner, editor, viewer=json.loads(db.stdout.readline())
    errors=[]
    b=w.chromium.launch(executable_path='/usr/bin/chromium')
    def device(user):
        p=b.new_page(service_workers='block',viewport={'width':390,'height':844})
        p.set_default_timeout(6000)
        def route(r):
            req=r.request
            url=urlsplit(req.url)
            if url.hostname=='fixture.vercel.app':
                return r.fulfill(path=Path('dist')/Path(url.path).name)
            profile={'id':user,'email':'test@example.invalid'}
            if url.path.startswith('/auth/'):
                return r.fulfill(json=profile if url.path.endswith('/user') else {'user':profile,'access_token':user})
            assert url.path=='/rest/v1/rpc/mb_workspace'
            assert req.headers['authorization']=='Bearer '+user
            print(json.dumps(dict(req.post_data_json,who=user)),file=db.stdin,flush=True)
            result=json.loads(db.stdout.readline())
            if result.get('error'):
                return r.fulfill(status=403,json={})
            return r.fulfill(json=result['data'])
        p.route('**/*',route)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('dialog',lambda d:d.accept())
        p.goto('https://fixture.vercel.app/equipes.html')
        p.fill('[name=email]','test@example.invalid')
        p.fill('[name=password]','mock')
        p.click('#login button')
        p.wait_for_selector('#companies section')
        return p
    def open_company(p):
        with p.expect_navigation():
            p.click('[data-org=open]')
        p.wait_for_selector('#view [data-act="go:16"]')
        assert p.evaluate('tenant.name')=='Empresa A'
    def publish(p):
        p.evaluate('go(16)')
        p.click('[data-org=publish]')
        p.wait_for_selector('[data-org=publish]',state='detached')
        assert p.evaluate('!box.pending')
    try:
        a=device(owner)
        a.click('[data-org=create]')
        a.fill('#form [name=name]','Empresa A')
        a.click('#form footer button:last-child')
        for member,role in [(editor,'editor'),(viewer,'viewer')]:
            a.click('[data-org=team]')
            a.click('[data-org=grant]')
            a.fill('#form [name=member]',member)
            a.select_option('#form [name=access]',role)
            a.click('#form footer button:last-child')
            a.wait_for_selector('[data-org=grant]',state='detached')
        open_company(a)
        a.evaluate('s.suppliers.push({id:uid(),name:"Teste"});save()')
        publish(a)
        v=device(viewer)
        assert '1 fornecedores' in v.inner_text('#companies')
        assert not v.locator('[data-org=open],[data-org=create],[data-org=team]').count()
        e=device(editor)
        open_company(e)
        assert e.evaluate('s.suppliers[0].name')=='Teste'
        e.evaluate('s.suppliers[0].name="Alterado";save()')
        publish(e)
        a.reload()
        a.wait_for_selector('#view [data-act="go:16"]')
        assert a.evaluate('s.suppliers[0].name')=='Alterado'
        a.evaluate('go(16)')
        a.click('[data-org=team]')
        a.click('[data-member="'+editor+'"]')
        a.wait_for_selector('[data-org=remove]',state='detached')
        e.reload()
        e.wait_for_selector('#companies section')
        assert e.evaluate('!tenant && !s.suppliers.length')
        assert not errors, errors
        print('OK gestor, editor, indicadores, publicação, leitura, revogação')
    finally:
        print(errors)
        b.close()
        db.stdin.close()
