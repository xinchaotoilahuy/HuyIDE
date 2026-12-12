"""Real browser UI regression with synthetic releases; no downloads from live GitHub."""
import pathlib,json,os
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).parent
origin='http://127.0.0.1:8765'; repo='test/HuyIDE';tag='v5.1.0'
name='HuyIDE-5.1.0-linux-x64.AppImage';url=f'https://github.com/{repo}/releases/download/{tag}/{name}'
assets=[dict(name=name,state='uploaded',size=100000000,browser_download_url=url)]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True)
 c=b.new_context(accept_downloads=True);page=c.new_page()
 c.add_init_script("Object.defineProperty(navigator,'userAgentData',{get:()=>({platform:'Linux',mobile:false,getHighEntropyValues:async()=>({platform:'Linux',architecture:'x86',bitness:'64'})})});")
 def route(r):
  u=r.request.url
  if u==origin+'/index.html':return r.fulfill(content_type='text/html',body=(root/'index.html').read_bytes())
  if u==origin+'/desktop-downloads.js':return r.fulfill(content_type='application/javascript',body=(root/'desktop-downloads.js').read_bytes())
  if u==origin+'/desktop-release.json':return r.fulfill(json={'repository':repo})
  if u==f'https://api.github.com/repos/{repo}/releases/latest':return r.fulfill(json={'tag_name':tag,'draft':False,'prerelease':False,'assets':assets},headers={'Access-Control-Allow-Origin':'*'})
  if u==url:return r.fulfill(body=b'fake installer test',headers={'Content-Disposition':f'attachment; filename="{name}"','Content-Type':'application/octet-stream'})
  return r.abort()
 c.route('**/*',route)
 page.goto(origin+'/index.html',wait_until='domcontentloaded',timeout=20000)
 assert page.locator('.huy-dl-launch').count()==0
 page.locator('#guest').click(timeout=10000)
 f=page.frame_locator('#ide');f.locator('#settingsOpen').wait_for(timeout=30000);f.locator('#settingsOpen').click(timeout=30000)
 button=f.locator('#desktopInstall');button.wait_for(timeout=15000)
 from playwright.sync_api import expect
 expect(button).to_be_enabled(timeout=15000);expect(button).to_have_text('Tải HuyIDE · Linux x64')
 same=f.locator('#desktopInstall').evaluate("b=>{const a=getComputedStyle(b),c=getComputedStyle(document.querySelector('#runtimeAll'));return ['backgroundColor','borderRadius','boxShadow','fontSize','transition'].every(k=>a[k]===c[k])}")
 assert same,'settings button style differs'
 # Observe exact URL handed to browser without actually downloading an executable.
 page.evaluate("()=>{const w=document.querySelector('#ide').contentWindow;w.HTMLAnchorElement.prototype.click=function(){w.__downloadURL=this.href;};}")
 button.click();assert page.evaluate("document.querySelector('#ide').contentWindow.__downloadURL")==url
 f.locator('#desktopTarget').evaluate("s=>{s.value='Windows:x64:exe';s.dispatchEvent(new Event('change',{bubbles:true}));}");expect(button).to_be_disabled();expect(f.locator('#desktopInstallStatus')).to_contain_text('Chưa phát hành')
 print('PASS: real settings dialog, same button style, Linux x64 auto-target, correct download URL, missing asset blocked')
 b.close()
