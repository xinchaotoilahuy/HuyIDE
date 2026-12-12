'use strict';
const {app,BrowserWindow,Menu,protocol,session,shell,dialog,ipcMain,net}=require('electron');
const fs=require('node:fs/promises');const path=require('node:path');const os=require('node:os');
const {ENTRY,localFile,trustedOrigin,externalAllowed,frameAllowed}=require('./security.cjs');
protocol.registerSchemesAsPrivileged([{scheme:'huyide',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,codeCache:true}}]);
app.setName('HuyIDE');
const smoke=process.argv.includes('--smoke-test');
if(smoke){app.setPath('userData',require('node:fs').mkdtempSync(path.join(os.tmpdir(),'huyide-smoke-')));}
let win=null, closing=false, approved=false, quitting=false,lastExternal=0, updates=null, updateInstalling=false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function deadline(p,ms){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timeout')),ms)})]).finally(()=>clearTimeout(timer));}
function openExternal(url){if(!externalAllowed(url)||Date.now()-lastExternal<1000)return;lastExternal=Date.now();shell.openExternal(url).catch(()=>{});}
async function setup(){
  const ses=session.defaultSession;
  await ses.protocol.handle('huyide',async req=>{const f=localFile(req.url,req.method);if(!f)return new Response('Not found',{status:404});try{return new Response(await fs.readFile(path.join(__dirname,'web',f.name)),{headers:{'Content-Type':f.mime,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'}});}catch{return new Response('Missing bundled resource',{status:404});}});
  const can=(permission,origin)=>['clipboard-read','clipboard-sanitized-write'].includes(permission)&&trustedOrigin(origin);
  ses.setPermissionCheckHandler((wc,permission,origin)=>!!wc&&can(permission,origin));
  ses.setPermissionRequestHandler((wc,permission,callback,details)=>callback(!!wc&&can(permission,details.securityOrigin||details.requestingUrl||'')));
  ses.on('will-download',(event,item,contents)=>{if(contents!==win?.webContents){event.preventDefault();return;}const url=item.getURL();if(!url.startsWith('blob:')&&!url.startsWith('data:')){event.preventDefault();return;}item.setSaveDialogOptions({title:'Lưu tệp HuyIDE'});});
}
async function flushWindow(w){return deadline(w.webContents.executeJavaScript(`(async()=>{const f=document.querySelector('#ide');if(!f)return true;f.inert=true;try{const x=f.contentWindow;if(!x.HuyAccountWorkspace)throw Error('IDE chưa sẵn sàng');await x.HuyAccountWorkspace.saveLocal();await x.HuyStorage.flush();return !x.HuyStorage.isDirty();}catch(e){try{f.contentWindow.HuyStorage.journal();}catch{}throw e;}finally{f.inert=false;}})()`),10000);}
function createWindow(){
  approved=false;closing=false;
  const w=new BrowserWindow({title:'HuyIDE',width:1440,height:900,minWidth:760,minHeight:500,show:false,backgroundColor:'#242630',icon:path.join(__dirname,'icon.png'),webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,nodeIntegrationInWorker:false,nodeIntegrationInSubFrames:false,contextIsolation:true,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,devTools:!app.isPackaged}});win=w;
  w.webContents.setWindowOpenHandler(({url})=>{openExternal(url);return {action:'deny'};});
  w.webContents.on('will-frame-navigate',details=>{if(details.isMainFrame?details.url!==ENTRY:!frameAllowed(details.url)){details.preventDefault();if(details.isMainFrame)openExternal(details.url);}});
  w.webContents.on('will-navigate',details=>{if(details.url!==ENTRY){details.preventDefault();openExternal(details.url);}});
  w.webContents.on('will-redirect',details=>{if(details.isMainFrame?details.url!==ENTRY:!frameAllowed(details.url))details.preventDefault();});
  w.webContents.on('will-prevent-unload',event=>{if(approved)event.preventDefault();});
  w.webContents.on('will-attach-webview',e=>e.preventDefault());
  w.once('ready-to-show',()=>{if(!smoke)w.show();});
  w.on('close',event=>{if(approved)return;event.preventDefault();if(closing)return;closing=true;(async()=>{let ok=false;try{ok=await flushWindow(w);}catch{}if(!ok){const result=await dialog.showMessageBox(w,{type:'warning',title:'HuyIDE',message:'Chưa xác nhận lưu dữ liệu cục bộ.',detail:'Quay lại IDE và xuất dự án JSON trước khi đóng để tránh mất dữ liệu.',buttons:['Quay lại','Vẫn đóng'],defaultId:0,cancelId:0,noLink:true});if(result.response!==1){closing=false;quitting=false;return;}}approved=true;w.close();})().catch(()=>{closing=false;});});
  w.on('closed',()=>{if(win===w)win=null;if(quitting&&!updateInstalling)app.quit();});
  return w;
}
function menu(){const edit={label:'Chỉnh sửa',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]};const items=[...(process.platform==='darwin'?[{role:'appMenu'}]:[]),{label:'HuyIDE',submenu:[{label:'Tải / Kiểm tra bản mới',click:()=>win?.webContents.executeJavaScript('window.HuyDesktopDownloads?.open()').catch(()=>{})},{type:'separator'},{role:process.platform==='darwin'?'close':'quit'}]},edit,{label:'Cửa sổ',submenu:[{role:'minimize'},{role:'togglefullscreen'},{role:'zoom'}]}];Menu.setApplicationMenu(Menu.buildFromTemplate(items));}
async function waitFor(w,js){for(let i=0;i<120;i++){if(await w.webContents.executeJavaScript(js))return;await sleep(250);}throw Error('UI timeout: '+js);}
async function runSmoke(w){const exec=js=>w.webContents.executeJavaScript(js);await waitFor(w,`!!document.querySelector('#guest')`);const secure=await exec(`isSecureContext && !!crypto.subtle && typeof require==='undefined' && typeof process==='undefined'`);if(!secure)throw Error('Secure renderer / Node isolation');await exec(`document.querySelector('#guest').click()`);await waitFor(w,`!!document.querySelector('#ide')?.contentWindow?.HuyAccountWorkspace`);await exec(`(async()=>{const x=document.querySelector('#ide').contentWindow;if(x.HuyStorage.mode!=='IndexedDB'||typeof x.require!=='undefined')throw Error('IDB or isolation');const s=JSON.parse(x.HuyAccountWorkspace.snapshot(true));s.tabs[0].code='// Desktop persistence smoke';x.HuyAccountWorkspace.restore(JSON.stringify(s));await x.HuyAccountWorkspace.saveLocal();await x.HuyStorage.flush();})()`);if(!await flushWindow(w))throw Error('Flush failed');await w.loadURL(ENTRY);await waitFor(w,`!!document.querySelector('#guest')`);await exec(`document.querySelector('#guest').click()`);await waitFor(w,`!!document.querySelector('#ide')?.contentWindow?.HuyAccountWorkspace`);if(!await exec(`document.querySelector('#ide').contentWindow.HuyAccountWorkspace.snapshot(true).includes('Desktop persistence smoke')`))throw Error('Persistence after reload');const worker=await exec(`new Promise((resolve,reject)=>{const u=URL.createObjectURL(new Blob(['postMessage(typeof WebAssembly === "object")'],{type:'text/javascript'}));const w=new Worker(u);w.onmessage=e=>{w.terminate();URL.revokeObjectURL(u);resolve(e.data)};w.onerror=reject;setTimeout(()=>reject(Error('worker timeout')),5000)})`);if(!worker)throw Error('Worker unavailable');console.log('PASS: desktop guest, secure context, Node disabled, IndexedDB persistence and Blob Worker/WASM API');}
if(!smoke&&!app.requestSingleInstanceLock()){app.quit();}else{
app.on('before-quit',event=>{if(win&&!approved){event.preventDefault();quitting=true;win.close();}});
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
app.whenReady().then(async()=>{await setup();menu();const w=createWindow();
const config=JSON.parse(await fs.readFile(path.join(__dirname,'web','desktop-release.json'),'utf8'));
updates=require('./updates.cjs').createUpdates({app,net,shell,dialog,ipcMain,getWindow:()=>win,config,
 flushForInstall:async w=>{await w.webContents.executeJavaScript('document.documentElement.inert=true');try{return await flushWindow(w);}catch{return false;}},
 allowQuit:()=>{approved=true;updateInstalling=true;},resetQuit:()=>{approved=false;updateInstalling=false;win?.webContents.executeJavaScript('document.documentElement.inert=false').catch(()=>{});}});
await w.loadURL(ENTRY);if(smoke){await runSmoke(w);app.exit(0);}else if(app.isPackaged){const auto=async()=>{const s=await updates.check();if(s.phase==='available'&&!s.manual)await updates.download();};setTimeout(auto,12000).unref();setInterval(auto,6*60*60*1000).unref();}}).catch(e=>{console.error(e);if(!smoke)dialog.showErrorBox('HuyIDE','Không mở được ứng dụng. '+e.message);app.exit(1);});
app.on('activate',()=>{if(!win){const w=createWindow();w.loadURL(ENTRY).catch(console.error);}});app.on('window-all-closed',()=>{if(process.platform!=='darwin'||smoke)app.quit();});}
