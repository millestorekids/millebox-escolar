from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlsplit
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(service_workers='block',viewport={'width':390,'height':844})
 p.set_default_timeout(6500)
 calls=[]
 def route(r):
    u=urlsplit(r.request.url)
    if u.hostname=='fixture.vercel.app':return r.fulfill(path=Path('dist')/(Path(u.path).name or 'index.html'))
    calls.append(u.path)
    if u.path.endswith('/token'):
        user=r.request.post_data_json['email'].split('@')[0]
        return r.fulfill(json={'user':{'id':user,'email':'test@example.invalid'},'access_token':user})
    if u.path.endswith('mb_pilot005'):
        return r.fulfill(body='true' if r.request.headers.get('authorization')=='Bearer test' else 'false',content_type='application/json')
    return r.fulfill(json=[])
 p.route('**/*',route)
 p.on('dialog',lambda d:d.accept())
 p.goto('https://fixture.vercel.app/index.html')
 for user in ['store','test']:
    p.fill('[name=email]',user+'@example.invalid')
    p.fill('[name=password]','mock')
    p.click('#login button')
    if user=='store':
        p.wait_for_selector('#notice:not(:empty)')
        assert p.evaluate('!session && !box.owner') and len(calls)==2,calls
    else:
        p.wait_for_selector('#avatar')
        assert p.evaluate("key.includes('pilot005') && publicUrl('escolhas','abc')==='https://fixture.vercel.app/escolhas.html#abc' && publicUrl('fornecedor','abc').includes('fixture.vercel.app') && !window.milleboxTest.parentsEnabled")
 print('OK • login da loja bloqueado antes de sincronizar e links no Preview')
 b.close()
