'use strict';
const {app,BrowserWindow,Menu,protocol,session,shell,dialog,ipcMain,net,safeStorage}=require('electron');
const fs=require('node:fs/promises');const disk=require('node:fs');const {Readable}=require('node:stream');const path=require('node:path');const os=require('node:os');
const {ENTRY,localFile,trustedOrigin,externalAllowed,frameAllowed}=require('./security.cjs');
protocol.registerSchemesAsPrivileged([{scheme:'huyide',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,codeCache:true}}]);
app.setName('HuyIDE');
const smoke=process.argv.includes('--smoke-test');
const smokeLog=process.env.HUYIDE_SMOKE_LOG;
const packagedSmoke=smoke&&app.isPackaged;
function trace(message){const line=new Date().toISOString()+' '+message;console.log(line);if(smoke&&smokeLog)try{disk.appendFileSync(smokeLog,line+'\n');}catch{}}
let smokeTimer;
if(smoke){const profile=disk.mkdtempSync(path.join(os.tmpdir(),'huyide-smoke-'));app.setPath('userData',profile);app.setPath('sessionData',profile);trace('BOOT '+process.platform+' '+process.arch+' Electron '+process.versions.electron);smokeTimer=setTimeout(()=>{trace('FAIL: global smoke timeout');app.exit(1);},650000);}

let win=null, closing=false, approved=false, quitting=false,lastExternal=0, updates=null, updateInstalling=false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function deadline(p,ms){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timeout')),ms)})]).finally(()=>clearTimeout(timer));}
function openExternal(url){if(!externalAllowed(url)||Date.now()-lastExternal<1000)return;lastExternal=Date.now();shell.openExternal(url).catch(()=>{});}
// Only the local main portal can request encryption/decryption of a valid scoped session.
// Never fall back to Electron's Linux basic_text backend (no real encryption).
function rememberAvailable(){try{return safeStorage.isEncryptionAvailable()&&(process.platform!=='linux'||safeStorage.getSelectedStorageBackend()!=='basic_text');}catch{return false;}}
function rememberScope(scope,uid){return typeof scope==='string'&&scope.length<512&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(scope)&&typeof uid==='string'&&/^u_[a-f0-9]{32}$/.test(uid);}
function rememberValue(value){return !!value&&typeof value.token==='string'&&/^t_[a-f0-9]{64}$/.test(value.token)&&Number.isSafeInteger(value.expires)&&value.expires>Date.now();}
function registerRememberIPC(){
 const allowed=e=>!!win&&e.sender===win.webContents&&e.senderFrame===win.webContents.mainFrame&&e.senderFrame.url===ENTRY;
 ipcMain.handle('huyide:remember:seal',(e,scope,uid,value)=>{if(!allowed(e)||!rememberScope(scope,uid)||!rememberValue(value))throw Error('Denied');if(!rememberAvailable())return null;try{return safeStorage.encryptString(JSON.stringify({version:1,scope,uid,token:value.token,expires:value.expires})).toString('base64');}catch{return null;}});
 ipcMain.handle('huyide:remember:open',(e,scope,uid,cipher)=>{if(!allowed(e)||!rememberScope(scope,uid)||typeof cipher!=='string'||cipher.length>4096||!/^[A-Za-z0-9+/]+={0,2}$/.test(cipher))throw Error('Denied');if(!rememberAvailable())return null;try{const value=JSON.parse(safeStorage.decryptString(Buffer.from(cipher,'base64')));if(value.version!==1||value.scope!==scope||value.uid!==uid||!rememberValue(value))return null;return {token:value.token,expires:value.expires};}catch{return null;}});
}
async function setup(){
  registerRememberIPC();
  const ses=session.defaultSession;
  if(packagedSmoke)ses.webRequest.onBeforeRequest({urls:["http://*/*","https://*/*"]},(_details,callback)=>callback({cancel:true}));
  ses.protocol.handle('huyide',async req=>{const f=localFile(req.url,req.method);if(!f)return new Response('Not found',{status:404});try{const file=path.join(__dirname,'web',f.name),stat=await fs.stat(file);if(!stat.isFile())throw Error('Not a file');const headers={'Content-Type':f.mime,'Content-Length':String(stat.size),'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'};return new Response(f.name.endsWith('.jar')?Readable.toWeb(disk.createReadStream(file)):await fs.readFile(file),{headers});}catch(e){if(smoke)trace('Resource error: '+f.name+' '+e.message);return new Response('Missing bundled resource',{status:404});}});
  const can=(permission,origin)=>['clipboard-read','clipboard-sanitized-write'].includes(permission)&&trustedOrigin(origin);
  ses.setPermissionCheckHandler((wc,permission,origin)=>!!wc&&can(permission,origin));
  ses.setPermissionRequestHandler((wc,permission,callback,details)=>callback(!!wc&&can(permission,details.securityOrigin||details.requestingUrl||'')));
  ses.on('will-download',(event,item,contents)=>{if(contents!==win?.webContents){event.preventDefault();return;}const url=item.getURL();if(!url.startsWith('blob:')&&!url.startsWith('data:')){event.preventDefault();return;}item.setSaveDialogOptions({title:'Lưu tệp HuyIDE'});});
}
async function flushWindow(w){return deadline(w.webContents.executeJavaScript(`(async()=>{const f=document.querySelector('#ide');if(!f)return true;f.inert=true;try{const x=f.contentWindow;if(!x.HuyAccountWorkspace)throw Error('IDE chưa sẵn sàng');await x.HuyAccountWorkspace.saveLocal();await x.HuyStorage.flush();return !x.HuyStorage.isDirty();}catch(e){try{f.contentWindow.HuyStorage.journal();}catch{}throw e;}finally{f.inert=false;}})()`),10000);}
function createWindow(){
  approved=false;closing=false;
  const w=new BrowserWindow({title:'HuyIDE',width:1440,height:900,minWidth:760,minHeight:500,show:smoke,backgroundColor:'#242630',icon:path.join(__dirname,'icon.png'),webPreferences:{backgroundThrottling:!smoke,preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,nodeIntegrationInWorker:false,nodeIntegrationInSubFrames:false,contextIsolation:true,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,devTools:!app.isPackaged}});win=w;
  w.webContents.setWindowOpenHandler(({url})=>{openExternal(url);return {action:'deny'};});
  w.webContents.on('will-frame-navigate',details=>{if(details.isMainFrame?details.url!==ENTRY:!frameAllowed(details.url)){details.preventDefault();if(details.isMainFrame)openExternal(details.url);}});
  w.webContents.on('will-navigate',details=>{if(details.url!==ENTRY){details.preventDefault();openExternal(details.url);}});
  w.webContents.on('will-redirect',details=>{if(details.isMainFrame?details.url!==ENTRY:!frameAllowed(details.url))details.preventDefault();});
  w.webContents.on('will-prevent-unload',event=>{if(approved)event.preventDefault();});
  w.webContents.on('will-attach-webview',e=>e.preventDefault());
  w.once('ready-to-show',()=>{if(!smoke)w.show();});
  if(smoke){const wc=w.webContents;wc.on('console-message',(event,...rest)=>{const d=event&&typeof event.message==='string'?event:{level:rest[0],message:rest[1]};if(d.level==='error'||d.level===3)trace('Renderer: '+String(d.message).slice(0,1500));});wc.on('preload-error',(_e,preload,error)=>trace('Preload error '+path.basename(preload)+': '+error.message));wc.on('did-fail-load',(_e,code,description,_url,main)=>trace('Load failure '+code+' '+description+' main='+main));wc.on('render-process-gone',(_e,d)=>{trace('Renderer exited: '+JSON.stringify(d));app.exit(1);});}
  w.on('close',event=>{if(approved)return;event.preventDefault();if(closing)return;closing=true;(async()=>{let ok=false;try{ok=await flushWindow(w);}catch{}if(!ok){const result=await dialog.showMessageBox(w,{type:'warning',title:'HuyIDE',message:'Chưa xác nhận lưu dữ liệu cục bộ.',detail:'Quay lại IDE và xuất dự án JSON trước khi đóng để tránh mất dữ liệu.',buttons:['Quay lại','Vẫn đóng'],defaultId:0,cancelId:0,noLink:true});if(result.response!==1){closing=false;quitting=false;return;}}approved=true;w.close();})().catch(()=>{closing=false;});});
  w.on('closed',()=>{if(win===w)win=null;if(quitting&&!updateInstalling)app.quit();});
  return w;
}
function menu(){const edit={label:'Chỉnh sửa',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]};const items=[...(process.platform==='darwin'?[{role:'appMenu'}]:[]),{label:'HuyIDE',submenu:[{label:'Tải / Kiểm tra bản mới',click:()=>win?.webContents.executeJavaScript('window.HuyDesktopDownloads?.open()').catch(()=>{})},{type:'separator'},{role:process.platform==='darwin'?'close':'quit'}]},edit,{label:'Cửa sổ',submenu:[{role:'minimize'},{role:'togglefullscreen'},{role:'zoom'}]}];Menu.setApplicationMenu(Menu.buildFromTemplate(items));}
async function waitFor(w,js,label,ms=45000){const end=Date.now()+ms;let last;while(Date.now()<end){try{if(await deadline(w.webContents.executeJavaScript(js),5000))return;}catch(e){last=e;}await sleep(250);}throw Error(label+' timeout'+(last?': '+last.message:''));}
async function runSmoke(w){
 const exec=(js,gesture=false)=>deadline(w.webContents.executeJavaScript(js,gesture),20000);
 const ready=()=>waitFor(w,`(()=>{const b=document.querySelector('#guest');return document.readyState==='complete'&&!!b&&!b.disabled&&typeof b.onclick==='function'&&!!window.HuyHost&&!!window.HuyNativeUpdate&&!document.querySelector('#ide');})()`,'Portal / preload',90000);
 const mount=async()=>{await ready();await exec(`(()=>{const b=document.querySelector('#guest');if(!b||b.disabled)throw Error('Guest button unavailable');b.click();return true;})()`,true);await waitFor(w,`(()=>{const f=document.querySelector('#ide');const x=f?.contentWindow;return !!x?.HuyAccountWorkspace && !!x.HuyStorage && typeof x.huyValidateWorkspace==='function' && x.document.readyState!=='loading';})()`,'Guest IDE',90000);};
 const stage=async(label,fn)=>{trace('START '+label);try{const result=await fn();trace('PASS '+label);return result;}catch(e){let state;try{state=await deadline(w.webContents.executeJavaScript(`JSON.stringify({ready:document.readyState,guest:!!document.querySelector('#guest'),disabled:document.querySelector('#guest')?.disabled,busy:document.querySelector('#view')?.getAttribute('aria-busy'),notice:document.querySelector('#notice')?.textContent,frame:!!document.querySelector('#ide'),frameReady:document.querySelector('#ide')?.contentDocument?.readyState,storage:window.HuyHost?.storage()?.mode,preload:!!window.HuyNativeUpdate})`),3000);}catch{}throw Error(label+': '+e.message+(state?' | '+state:''),{cause:e});}};
 await stage('Portal and renderer isolation',async()=>{await ready();const v=await exec(`({secure:isSecureContext,crypto:!!globalThis.crypto?.subtle,node:typeof require,process:typeof process})`);if(!v.secure||!v.crypto||v.node!=='undefined'||v.process!=='undefined')throw Error(JSON.stringify(v));const st=await exec(`window.HuyNativeUpdate.status()`);if(!st||typeof st.current!=='string')throw Error('IPC status unavailable');});
 await stage('Guest workspace and IndexedDB',async()=>{await mount();const result=await exec(`(async()=>{try{const x=document.querySelector('#ide').contentWindow;if(x.HuyStorage.mode!=='IndexedDB'||typeof x.require!=='undefined')throw Error('Storage mode '+x.HuyStorage.mode);const s=JSON.parse(x.HuyAccountWorkspace.snapshot(true));s.tabs[s.active].code='// Desktop persistence smoke';x.HuyAccountWorkspace.restore(JSON.stringify(s));await x.HuyAccountWorkspace.saveLocal();await x.HuyStorage.flush();return {ok:!x.HuyStorage.isDirty()};}catch(e){return {ok:false,error:e.stack||e.message};}})()`);if(!result.ok)throw Error(result.error||'Dirty store');if(!await flushWindow(w))throw Error('Flush failed');});
 await stage('Compact native update settings',async()=>{const result=await exec(`(()=>{const x=document.querySelector('#ide').contentWindow,d=x.document,g=d.querySelector('#desktopAppSettings'),grid=g?.querySelector('.settingsGrid');return {native:g?.classList.contains('huyDesktopNative'),layout:!!g?.querySelector('.huyDesktopLine'),selectHidden:!!grid&&x.getComputedStyle(grid).display==='none',button:!!g?.querySelector('.settingsBtns #desktopInstall'),version:!!g?.querySelector('.huyDesktopVersion')};})()`);if(!Object.values(result).every(Boolean))throw Error(JSON.stringify(result));});
 await stage('Close guest workspace cleanly before reload',async()=>{if(!await flushWindow(w))throw Error('Flush failed before reload');await exec(`(async()=>{await window.HuyHost.exit(false);if(document.querySelector('#ide')||window.HuyHost.storage())throw Error('Workspace still open');return true;})()`);await ready();});
 await stage('Reload and verify persisted code',async()=>{approved=true;try{await deadline(w.loadURL(ENTRY),45000);}finally{approved=false;}await mount();const v=await exec(`(()=>{const x=document.querySelector('#ide').contentWindow;return {mode:x.HuyStorage.mode,saved:x.HuyAccountWorkspace.snapshot(true).includes('Desktop persistence smoke')};})()`);if(v.mode!=='IndexedDB'||!v.saved)throw Error('Persistence after reload: '+JSON.stringify(v));});
 await stage('IDE Blob Worker and WASM execution',async()=>{const result=await exec(`(async()=>{const x=document.querySelector('#ide').contentWindow;const u=x.URL.createObjectURL(new x.Blob(['postMessage({wasm:WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0])),node:typeof require})'],{type:'text/javascript'}));let w;try{return await new Promise((resolve,reject)=>{w=new x.Worker(u);const t=setTimeout(()=>reject(Error('Worker timeout')),12000);w.onmessage=e=>{clearTimeout(t);resolve(e.data)};w.onerror=e=>{clearTimeout(t);reject(Error(e.message||'Worker error'))};});}finally{w?.terminate();x.URL.revokeObjectURL(u);}})()`);if(!result.wasm||result.node!=='undefined')throw Error('Worker/WASM or isolation failure');});
 if(packagedSmoke)await stage('Offline bundled C++ and Python AI engines',async()=>{
  const runModel=async kind=>{
   // Poll the genuine adapter; do not depend on network or manual imports.
   const initCode=`(()=>{stopAI();jbMemory.clear();window.__huyModelSmoke={phase:'loading',detail:''};const a=createGGUFAI(${JSON.stringify(kind)});window.__huyModelAdapter=a;a.onmessage=e=>{const d=e.data;if(d.type==='boot')a.postMessage({type:'init'});else if(d.type==='ready')window.__huyModelSmoke={phase:'ready',detail:String(d.engine||'')};else if(d.type==='error')window.__huyModelSmoke={phase:'error',detail:String(d.text)};else if(d.type==='status')window.__huyModelSmoke.detail=String(d.text);};return true;})()`;
   const frame="document.querySelector('#ide').contentWindow";
   await exec(`${frame}.eval(${JSON.stringify(initCode)})`);
   try{
    await waitFor(w,`['ready','error'].includes(${frame}.__huyModelSmoke?.phase)`,'Offline AI '+kind,150000);
    const result=await exec(`${frame}.__huyModelSmoke`);if(result.phase!=='ready')throw Error(kind+': '+result.detail);trace('PASS bundled model '+kind+' '+result.detail);
   }finally{await exec(`${frame}.eval("window.__huyModelAdapter?.terminate();window.__huyModelAdapter=null;jbMemory.clear();true")`);}
  };
  await runModel('cpp');await runModel('py');
 });
 trace('HUYIDE_SMOKE_PASS');
}
if(!smoke&&!app.requestSingleInstanceLock()){app.quit();}else{
app.on('before-quit',event=>{if(win&&!approved){event.preventDefault();quitting=true;win.close();}});
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
app.whenReady().then(async()=>{if(smoke)trace('READY');await setup();if(smoke)trace('PROTOCOL READY');menu();const w=createWindow();
const config=JSON.parse(await fs.readFile(path.join(__dirname,'web','desktop-release.json'),'utf8'));
updates=require('./updates.cjs').createUpdates({app,net,shell,dialog,ipcMain,getWindow:()=>win,config,
 flushForInstall:async w=>{await w.webContents.executeJavaScript('document.documentElement.inert=true');try{return await flushWindow(w);}catch{return false;}},
 allowQuit:()=>{approved=true;updateInstalling=true;},resetQuit:()=>{approved=false;updateInstalling=false;win?.webContents.executeJavaScript('document.documentElement.inert=false').catch(()=>{});}});
await w.loadURL(ENTRY);if(!smoke&&process.platform==='darwin')await require('./mac-update.cjs').acknowledgeMac(process.execPath,process.argv).catch(console.error);if(smoke){await runSmoke(w);clearTimeout(smokeTimer);app.exit(0);}else if(app.isPackaged){const auto=async()=>{const s=await updates.check();if(s.phase==='available')await updates.download();};setTimeout(auto,12000).unref();setInterval(auto,6*60*60*1000).unref();}}).catch(e=>{console.error(e);if(smoke){trace('FAIL '+(e.stack||e.message));clearTimeout(smokeTimer);}if(!smoke)dialog.showErrorBox('HuyIDE','Không mở được ứng dụng. '+e.message);app.exit(1);});
app.on('activate',()=>{if(!win){const w=createWindow();w.loadURL(ENTRY).catch(console.error);}});app.on('window-all-closed',()=>{if(process.platform!=='darwin'||smoke)app.quit();});}
