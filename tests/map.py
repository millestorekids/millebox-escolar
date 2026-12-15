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
 rows=[]
 for j in range(27):
  row=dict(id=f'i{j}',name=f'Material {j+1}',prices={'j':2.15 if j<25 else None},qty=3 if j==0 else 1)
  if j<19:
   row.update(prices={**row['prices'],'v':4},variants=[dict(id=f'v{j}',supplier='v',active=True,compatible=True,available=True,cost=150,name="Opção")])
  rows.append(row)
 data=dict(user_id='demo',revision=12,created_at='2026-12-14T23:00:00Z',
  suppliers=[dict(id='v',name='VPA'),dict(id='j',name='Jandaia')],
  lists=[dict(id='l',name='Teste 27',items=rows,finance=dict(margin=30))])
 calls=[]
 def read(route):
  calls.append(route.request.method)
  route.fulfill(json=[data])
 p.route("**/rest/v1/millebox_versions*",read)
 p.evaluate("go(11)")
 p.click('[data-act=cloudMap]')
 p.wait_for_selector('#cloudReport tfoot')
 assert calls==['GET']
 assert p.evaluate('s.lists.length===0 && !JSON.stringify(localStorage).includes("Jandaia")')
 assert p.locator("#cloudReport [data-win]").count()==27
 def totals():
  table=p.locator('table:has(tfoot):visible')
  cells=table.locator('tbody tr td:nth-child(4)').all_inner_texts()
  assert len(cells)==27 and sum('2,15' in x for x in cells)==25
  assert sum('Sem estoque' in x for x in cells)==2
  t=table.locator('tfoot td').nth(1).inner_text()
  assert '58,05' in t and '25 cotados' in t and '6 selecionados' in t and '12,90' in t,t
 totals()
 p.select_option('#cloudReport [data-win=i0]','j')
 assert '7 selecionados' in p.locator('#cloudReport tfoot td').nth(1).inner_text()
 p.select_option('#cloudReport [data-scenario]','j')
 assert 'Jandaia' in p.locator('#cloudReport .scenarioCard.pick h3').inner_text()
 assert calls==['GET'] and p.evaluate('s.lists.length===0')
 p.click('dialog footer button:last-child')
 p.evaluate("""d=>{s.lists=d.lists;s.suppliers=d.suppliers;s.selected="l";s.current="j";go(11)}""",data)
 totals()
 assert p.evaluate('calc().cost===4440 && calc().a.missing===2')
 p.evaluate('go(8)')
 assert '25 cotados' in p.inner_text('main') and '58,05' in p.inner_text('main')
 p.evaluate("""()=>{let i=list().items[0];i.prices.j=1;go(11)}""")
 assert p.evaluate('calc().a.lines[0].id==="j" && calc().cost===4290')
 assert p.evaluate("""()=>{const i=list().items[0]; i.primaryVariant="v0";
 return calc().a.lines[0].id==="j" && variantItem(i).prices.j===1}""")
 assert p.evaluate("""()=>{const i=list().items[0];delete i.primaryVariant;
 i.entries={j:{valid:"2000-01-01"}};return calc().a.lines[0].id==="v"}""")
 print("OK 25 preços, 2 indisponíveis, 6 selecionados, total ponderado, principal, validade e leitura isolada")
