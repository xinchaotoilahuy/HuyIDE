"""Browser integration test with actual HuyIDE iframe and mocked Apps Script. No live traffic."""
import json, pathlib, os, copy, time
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).parent
url='https://huyide.test/index.html'
uid='u_'+'a'*32; token='t_'+'b'*64
user=dict(uid=uid,username='alice',email='alice@example.com',verified=True,token=token,expires=int(time.time()*1000)+3600000)
base=dict(schema=1,tabs=[dict(name='main.cpp',folder='',kind='cpp',code='// Cloud initial',input='',version='17'),dict(name='other.py',folder='',kind='py',code='x'*2000,input='',version='3.12')],folders=[],cwd='',active=0)
cloud={'revision':'rev1','updatedAt':'2026-12-12T00:00:00Z','data':json.dumps(base,separators=(',',':')),'exists':True};calls=[];history=[]
def mock(route):
    p=json.loads(route.request.post_data or '{}');action=p.get('action');calls.append(action)
    if action in ('login','session'): data=user.copy()
    elif action=='cloudRead': data=cloud.copy()
    elif action=='cloudInfo': data={k:v for k,v in cloud.items() if k!='data'}
    elif action in ('cloudSave','cloudPatch'):
        if p['expectedRevision']!=cloud['revision']:
            return route.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':False,'error':'CONFLICT: Bản cloud đã thay đổi.'}),headers={'Access-Control-Allow-Origin':'*'})
        history.append(copy.deepcopy(cloud));new=p.get('workspace')
        if action=='cloudPatch':
            old=json.loads(cloud['data']);patch=p['patch'];key=lambda t:(t['folder']+'/' if t['folder'] else '')+t['name'];files={key(t):t for t in old['tabs']};files.update({key(t):t for t in patch['upsert']});new=json.dumps(dict(schema=1,tabs=[files[k] for k in patch['order']],folders=patch['folders'],cwd=patch['cwd'],active=patch['active']),separators=(',',':'))
        cloud.update(revision='rev'+str(len(history)+1),data=new);data={k:v for k,v in cloud.items() if k!='data'}
    elif action=='cloudHistory':data={**cloud,'history':[{k:v for k,v in x.items() if k!='data'} for x in history]}
    elif action in ('logout','logoutAll'): data={'revoked':True}
    else: data={}
    route.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'data':data}),headers={'Access-Control-Allow-Origin':'*'})
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,**({'executable_path':os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}))
    context=browser.new_context(accept_downloads=True)
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
    page.route('**/*',lambda r:mock(r) if r.request.url.startswith('https://script.google.com/macros/') else r.fulfill(status=200,content_type='text/html',body=(ROOT/'index.html').read_bytes()) if r.request.url==url else r.abort())
    page.goto(url);page.locator('#loginId').fill('alice');page.locator('#password').fill('HelloClay123');page.locator('#form button[type=submit]').click();page.wait_for_selector('iframe#ide',timeout=15000)
    f=page.frame_locator('#ide');f.locator('#huyAccountOpen').wait_for(timeout=30000)
    # Actual IDE, not a stub. Verify the initial workspace automatically arrives from cloud.
    page.wait_for_function("()=>{try{return document.querySelector('#ide').contentWindow.HuyAccountWorkspace.snapshot().includes('// Cloud initial')}catch(e){return false}}",timeout=30000)
    print('PASS: actual iframe, account login, cloud bootstrap',flush=True)
    page.evaluate("()=>{let w=document.querySelector('#ide').contentWindow;let x=JSON.parse(w.HuyAccountWorkspace.snapshot());x.tabs[0].code='// edited locally';w.HuyAccountWorkspace.restore(JSON.stringify(x));}")
    # Wait for background save.
    deadline=time.monotonic()+20
    while '// edited locally' not in cloud['data'] and time.monotonic()<deadline:page.wait_for_timeout(250)
    assert '// edited locally' in cloud['data'],(calls,cloud,errors)
    assert 'cloudPatch' in calls,calls
    page.evaluate("async()=>{const w=document.querySelector('#ide').contentWindow;await w.HuyStorage.flush();if(w.HuyStorage.mode!=='IndexedDB')throw Error('not IDB');}")
    print('PASS: automatic durable IndexedDB write, incremental cloud patch',flush=True)
    page.evaluate("()=>document.querySelector('#ide').contentWindow.HuyHost")
    page.evaluate("()=>window.HuyHost.exit(false)")
    page.locator('#accountList button').first.click();f=page.frame_locator('#ide');f.locator('#huyAccountOpen').wait_for(timeout=30000)
    page.wait_for_function("()=>{try{return document.querySelector('#ide').contentWindow.HuyAccountWorkspace.snapshot().includes('// edited locally')}catch(e){return false}}",timeout=20000)
    print('PASS: switch account and reload durable local workspace',flush=True)
    # Guest uses a separate store.
    page.evaluate("()=>window.HuyHost.exit(false)");page.locator('#guest').click();f=page.frame_locator('#ide');f.locator('#huyAccountOpen').wait_for(timeout=30000)
    raw=page.evaluate("()=>document.querySelector('#ide').contentWindow.HuyAccountWorkspace.snapshot()")
    assert '// edited locally' not in raw
    print('PASS: guest isolation',flush=True)
    print('Browser page errors:',errors,flush=True)
    assert not errors,errors
    browser.close()
