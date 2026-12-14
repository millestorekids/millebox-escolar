"""Run after building the homologacao/validar-v22 preview. All requests intercepted."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import json
rows = []
def respond(route):
    req = route.request
    url = urlsplit(req.url)
    if url.hostname == "fixture.vercel.app":
        return route.fulfill(path=Path("dist") / Path(url.path).name)
    if url.path.startswith("/auth/"):
        return route.fulfill(json={"user":{"id":"mock","email":"mock@example.invalid"},"access_token":"mock"})
    if "quotation_drafts" in url.path:
        assert req.method == "GET"
        return route.fulfill(json=[{"payload":{"items":[{"name":"Lápis","qty":1,"prices":{}}],"suppliers":[]}}])
    if "millebox_versions" in url.path:
        if req.method == "POST":
            rows.append(json.loads(req.post_data))
        return route.fulfill(json=rows[-1:])
    return route.fulfill(json=[])
with sync_playwright() as w:
    b = w.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280,390]:
        p=b.new_page(viewport={"width":width,"height":840},service_workers="block")
        p.set_default_timeout(5000)
        p.route("**/*",respond)
        p.on("dialog",lambda d:d.accept())
        p.goto("https://fixture.vercel.app/entrar.html")
        p.fill("[name=email]","mock@example.invalid")
        p.fill("[name=password]","mock")
        p.click("#login button")
        p.wait_for_function("!!session && !busy")
        if width==1280:
            assert not rows
            p.click("[data-act=old]")
            p.wait_for_function("box.revision===1")
        else:
            p.click("[data-act=pull]")
        assert p.evaluate("s.lists[0].items[0].name")== "Lápis"
        assert len(rows)==1
        assert p.evaluate("publicUrl('fornecedor','test')")=="https://fixture.vercel.app/fornecedor#test"
    b.close()
print("OK: primeiro acesso, recuperação, segundo aparelho, URL de teste")
