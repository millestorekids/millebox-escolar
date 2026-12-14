from pathlib import Path
from playwright.sync_api import sync_playwright
import json
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(viewport=dict(width=360,height=800))
 p.set_content(Path('docs/conferir-cotacao.html').read_text())
 p.context.set_offline(True)
 d=json.loads(Path('tests/smart.json').read_text())
 def load(selector):
  p.set_input_files(selector,dict(name='quote.json',mimeType='application/json',buffer=json.dumps(d).encode()))
 for i in d['lists'][0]['items']:i['prices']={}
 load('#other')
 for i in d['lists'][0]['items'][:11]:i['prices']['loja']=2.50
 d['lists'][0]['items'][0]['name']='<img src=x>'
 load('#cell')
 p.click('#run')
 assert '11/27 (41%)' in p.inner_text('#result') and '11 diferenças' in p.inner_text('#result')
 assert not p.locator('img').count()
 b.close()
 print('OK comparação offline, 11/27 e texto escapado')
