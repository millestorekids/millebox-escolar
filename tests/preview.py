"""Execute com o build de Preview em /dist e o servidor local na porta 3000."""
from playwright.sync_api import sync_playwright

with sync_playwright() as w:
    browser = w.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(service_workers="block")
    page.set_default_timeout(8000)
    page.route("https://**", lambda r: r.abort())
    page.add_init_script("""window.calls=[];
        window.fetch=async (url,opts)=>{
            const path=new URL(url).pathname;
            calls.push(path);
            if (path==='/auth/v1/token')return Response.json({user:{id:'mock'},access_token:'mock'});
            if (path==='/functions/v1/quick-endpoint')return Response.json({items:[{qty:1,name:'Lápis'}]});
            throw Error("Chamada inesperada");
        }""")
    # Exercise the storage selection under a Vercel hostname, serving the local build.
    from pathlib import Path
    from urllib.parse import urlsplit
    page.route("https://fixture.vercel.app/**", lambda route: route.fulfill(
        path=Path("dist") / Path(urlsplit(route.request.url).path).name))
    page.add_init_script("""if(!localStorage.getItem('millebox:2.0'))localStorage.setItem('millebox:2.0', JSON.stringify({
      data:{version:2,lists:[],schools:[],suppliers:[],clients:[],deals:[],history:[],events:[],positions:{}},
      revision:0,pending:true,token:'mock'
    }))""")
    page.goto("https://fixture.vercel.app/entrar.html")
    assert page.evaluate("key==='millebox:2.0'")
    assert page.evaluate("aiOnly")
    assert page.locator("[name=email]").is_visible()
    assert page.locator("[name=password]").is_visible()
    assert page.locator("#login button").is_visible()
    page.set_viewport_size({"width":390,"height":844})
    page.screenshot(path="/workspace/Login-Preview.png")
    page.fill("[name=email]", "teste@example.invalid")
    page.fill("[name=password]", "mock")
    page.click("#login button")
    page.wait_for_function("!!session")
    assert not page.locator('[data-act=sync],[data-act=old]').count()
    page.evaluate("go(10)")
    assert page.get_by_text("Sessão autenticada").is_visible()
    page.evaluate("go(1)")
    page.click('[data-act=seed]')
    page.locator('[data-act^="items:"]').first.click()
    page.locator('summary').first.click()
    page.set_input_files("#image",dict(name="lista.pdf",mimeType="application/pdf",buffer=b"mock"))
    page.click('[data-act=extract]')
    page.wait_for_function("draft.length===28")
    page.evaluate("sync()")
    assert page.evaluate("req('/rest/v1/quotation_drafts').then(()=>false,()=>true)")
    assert page.evaluate("calls")==['/auth/v1/token','/functions/v1/quick-endpoint']
    page.keyboard.press("Escape")
    page.evaluate("go(10)")
    page.click('[data-act=logout]')
    page.wait_for_load_state()
    page.wait_for_selector("#login button")
    assert page.evaluate("!session && list().items.length===27")
    print("Preview OK • Auth e IA simulados, nenhuma chamada REST")
    browser.close()
