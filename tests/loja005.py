"""VERCEL_ENV=preview node preview.mjs. All requests intercepted."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
data=dict(version=2,lists=[],suppliers=[dict(id="a",name="Loja")],schools=[],clients=[],deals=[],events=[],history=[],positions={})
row=dict(user_id='operator',token='remote',revision=7,payload=data)
with sync_playwright() as w:
    b=w.chromium.launch(executable_path='/usr/bin/chromium')
    p=b.new_page(service_workers="block")
    p.set_default_timeout(6000)
    writes=[]
    def reply(r):
        u=urlsplit(r.request.url)
        if u.hostname=="fixture.vercel.app":
            return r.fulfill(path=Path('dist')/(Path(u.path).name or 'index.html'))
        if u.path.endswith('/token'):
            return r.fulfill(json=dict(user=dict(id='operator',email='test@example.invalid'),access_token='mock'))
        if u.path.endswith('mb_choices_admin'):
            assert r.request.post_data_json['op']=='proposals'
            if mode=='missing':return r.fulfill(status=404,json={})
            return r.fulfill(json=[])
        if u.path.endswith('millebox_versions'):
            if r.request.method=="POST":
                writes.append(r.request.post_data_json)
                return r.fulfill(json=writes)
            return r.fulfill(json=[] if mode=='empty' else [row])
        if u.path.endswith('mb_admin_requests'):
            assert r.request.post_data_json['action']=='inbox'
            return r.fulfill(json=[])
        raise AssertionError(u.path)
    p.route('**/*',reply)
    p.on('dialog',lambda d:d.dismiss() if mode=='cancel' else d.accept())
    for mode in ['missing','empty','cancel','valid']:
        p.goto('https://fixture.vercel.app/index.html')
        p.fill('[name=email]','test@example.invalid')
        p.fill('[name=password]','mock')
        p.click('#login button')
        p.wait_for_function('session || !document.querySelector("#login button").disabled')
        if mode!='valid':
            assert p.evaluate('!session&&!storeReady&&!box.owner')
        else:
            p.wait_for_function('session&&!busy')
            assert p.evaluate("storeReady && box.revision===7 && !box.pending && s.suppliers[0].name==='Loja'")
            p.evaluate('go(10)')
            assert not p.locator('#restore,[data-act=old]').count()
            assert p.evaluate("['fornecedor','escolhas'].every(k=>publicUrl(k,'abc')==='https://fixture.vercel.app/'+k+'.html#abc')")
        assert not writes
    p.evaluate('save("Teste");sync()')
    assert len(writes)==1 and writes[0]['revision']==8 and writes[0]['payload']['suppliers']==data['suppliers']
    print('OK • bloqueios sem migração, sem revisão e cancelamento, sem gravação na abertura, links no Preview e gravação incremental')
    b.close()
