from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
from pathlib import Path
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(service_workers='block',viewport={'width':390,'height':844})
 p.set_default_timeout(5000)
 p.route("**/*",lambda r: r.fulfill(path=Path('dist')/(Path(urlsplit(r.request.url).path).name or 'index.html')) if urlsplit(r.request.url).hostname=='fixture.vercel.app' else r.fulfill(json={'user':{'id':'demo','email':'test@example.invalid'},'access_token':'mock'}))
 p.on('dialog',lambda d:d.accept())
 p.on('pageerror',lambda e:print(e))
 p.goto('https://fixture.vercel.app/index.html')
 p.fill('[name=email]','test@example.invalid')
 p.fill('[name=password]','mock')
 p.click('#login button')
 p.wait_for_selector('#avatar')
 p.evaluate("""()=>{
  s.clients=[{id:"c",name:"Responsável"}];
  s.suppliers=[{id:"vendor",name:"Loja"}];
  s.lists=[{...newList(),name:"Teste",group:"2",items:[
    {id:"one",name:"Estojo",qty:1,prices:{vendor:5}},
    {id:"two",name:"Lápis",qty:2,prices:{vendor:1}}]}];
  s.current="vendor";s.selected=list().id;save();go(6)
 }""")
 p.click('[data-act=budget]')
 p.fill('#form [name=student]','Aluno')
 p.select_option('[name=priceMode]','total')
 p.uncheck('[name=showPhotos]')
 p.click('#form footer button:last-child')
 assert p.evaluate('s.deals[0].sale===840 && s.deals[0].display.mode==="total"')
 p.evaluate('go(2)')
 p.evaluate('record(list().items[0],"price","7,00")')
 p.wait_for_function('s.deals[0].sale===1080')
 p.evaluate('record(list().items[0],"availability","Indisponível")')
 p.wait_for_function('s.deals[0].sale===240 && s.deals[0].lines.length===1')
 p.evaluate('record(list().items[0],"price","5,00")')
 p.wait_for_function('s.deals[0].sale===840')
 p.evaluate('go(6)')
 for mode in ['total','service','margin']:
  p.click('[data-act^="approval:"]')
  p.select_option('#form [name=priceMode]',mode)
  p.click('#form footer button:last-child')
  frame=p.frame_locator('.choiceFrame')
  frame.locator('#total').filter(has_text='8,40').wait_for()
  items=frame.locator('article').first.inner_text()
  if mode=='total':assert 'R$' not in items
  if mode=='service':
   assert '5,00' in items and '1,40' in frame.locator('#adjust').inner_text()
  if mode=='margin':assert '6,00' in items
  p.keyboard.press('Escape')
 p.evaluate("""async()=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=180;
  const ctx=canvas.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,180,180);
  const blob=await new Promise(r=>canvas.toBlob(r));
  const id=await cachePhoto(blob);window.pic=id;
  const i=list().items[0];i.variants=[{id:uid(),supplier:'vendor',cost:500,active:true,compatible:true,available:true,name:"Modelo",photos:[id]}];
  markQuotes();save();openPhotos(i,i.variants[0])
 }""")
 p.click('[data-mask]')
 rect=p.locator('#maskCanvas').bounding_box()
 p.mouse.move(rect['x']+10,rect['y']+10)
 p.mouse.down()
 p.mouse.move(rect['x']+rect['width']-10,rect['y']+rect['height']-10)
 p.mouse.up()
 p.click('#form footer button:last-child')
 p.wait_for_function('list().items[0].variants[0].photos[0]!==window.pic && !box.quoteUpdates?.[list().id]')
 assert p.evaluate("""async()=>{
  const v=list().items[0].variants[0];
  const d=savedQuote(s.deals[0]);
  if(d.lines[0].options[0].photos[0]!==v.photos[0])return false;
  if(applyDisplay(d,{photos:false}).lines[0].options[0].photos.length)return false;
  const img=await createImageBitmap(await readPhoto(v.photos[0]));
  const ctx=document.createElement('canvas').getContext('2d');ctx.drawImage(img,0,0);
  return ctx.getImageData(90,90,1,1).data[1]>245
 }""")
 p.keyboard.press('Escape')
 p.evaluate('go(6)')
 p.click('[data-act^="deleteQuote:"]')
 assert p.evaluate('!s.deals.length && list().items.length===2')
 print('OK edição, disponibilidade, três modos, máscara, foto atualizada, exclusão')
