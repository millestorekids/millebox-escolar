"""Run against local production build with intercepted requests."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

user = dict(id="mock", email="user@example.invalid")
updates = []
errors = []

def respond(route):
    req = route.request
    url = urlsplit(req.url)
    if url.hostname == "fixture.vercel.app":
        return route.fulfill(path=Path("dist") / (Path(url.path).name or "index.html"))
    if url.path == "/auth/v1/token":
        assert set(req.post_data_json) == {"email", "password"}
        return route.fulfill(json=dict(user=user, access_token="mock"))
    if url.path == "/auth/v1/user":
        if req.method == "PUT":
            updates.append(req.post_data_json)
            if "data" in updates[-1]:
                user["user_metadata"] = updates[-1]["data"]
        return route.fulfill(json=user)
    if url.path == "/auth/v1/logout":
        return route.fulfill(status=204)
    assert req.method == "GET" or url.path.endswith("mb_admin_requests")
    return route.fulfill(json=[])

with sync_playwright() as w:
    b = w.chromium.launch(executable_path="/usr/bin/chromium")
    c = b.new_context(viewport={"width":390,"height":844},service_workers="block")
    c.route("**/*",respond)
    c.set_default_timeout(6500)
    p = c.new_page()
    p.on("dialog", lambda d:d.accept())
    p.on("pageerror", lambda e:errors.append(str(e)))
    url = "https://fixture.vercel.app/"
    p.goto(url)
    assert not p.locator("main").is_visible()
    assert not p.locator("aside button").count()
    p.screenshot(path="/workspace/acesso-mobile.png")
    p.fill("[name=email]",user["email"])
    p.fill("[name=password]","secret-test")
    p.check("[name=remember]")
    p.check("[name=recall]")
    p.click("#login button")
    p.wait_for_function("session && !busy && page===0")
    assert not p.evaluate("JSON.stringify(localStorage).includes('secret-test')")
    p.click("#avatar")
    p.fill("[name=display]","Juliana")
    p.set_input_files("[name=photo]", "/workspace/acesso-mobile.png")
    p.click("dialog footer button:last-child")
    p.wait_for_selector("#avatar img")
    assert updates == [{"data":{"display_name":"Juliana"}}]
    p.reload()
    p.wait_for_selector("#avatar img")
    assert p.locator("#avatar").get_attribute("title") == "Juliana"
    p.click("#avatar")
    p.screenshot(path="/workspace/perfil-mobile.png")
    p.click("[data-act=password]")
    p.fill("[name=current]","secret-test")
    p.fill("[name=next]","different-test")
    p.fill("[name=repeat]","different-test")
    p.click("dialog footer button:last-child")
    p.wait_for_selector("dialog",state="hidden")
    assert updates[-1]["password"] == "different-test"
    p.evaluate("""s.suppliers.push({id:'fake',name:'Teste'});
      conflict={revision:2,payload:structuredClone(s)};go(3)""")
    p.click('[data-act="removeSupplier:fake"]')
    p.wait_for_selector("#conflict [data-act=pull]")
    assert p.evaluate("s.suppliers.length===1 && !modal.open")
    p.click("#avatar")
    with p.expect_navigation():
        p.click("dialog [data-act=logout]")
    p.wait_for_selector("#login")
    assert p.input_value("[name=email]") == user["email"]
    assert not p.evaluate("localStorage.getItem(authKey) || sessionStorage.getItem(authKey)")
    p.fill("[name=password]","secret-test")
    p.click("#login button")
    p.wait_for_function("session && !busy")
    assert p.evaluate("!!sessionStorage.getItem(authKey) && !localStorage.getItem(authKey)")
    p.route("**/auth/v1/user", lambda r:r.fulfill(status=401,json={}))
    p.reload()
    p.wait_for_selector("#login")
    assert not p.locator("main").is_visible()
    assert not errors,errors
    print("OK: acesso, perfil, foto, senha, sessão persistente, conflito e saída")
    b.close()
