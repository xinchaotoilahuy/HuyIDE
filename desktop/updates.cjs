'use strict';
const fs=require('node:fs/promises'),{createWriteStream}=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{Readable,Transform}=require('node:stream'),{pipeline}=require('node:stream/promises');
const {repoValid,newer,name,channel,baseURL,verifyIndex,verifyUpdaterInfo,releaseCandidates,releaseHas}=require('./update-common.cjs');
function createUpdates({app,net,shell,dialog,ipcMain,getWindow,flushForInstall,allowQuit,resetQuit,config,platform=process.platform,arch=process.arch,env=process.env,loadUpdater=()=>require('electron-updater')}){
 const current=app.getVersion(),repo=config.repository,os={win32:'win',darwin:'mac',linux:'linux'}[platform];
 const ext=os==='win'?'exe':os==='mac'?'zip':env.APPIMAGE?'AppImage':'deb';
 let state={phase:'idle',current,version:'',percent:0,message:'',manual:false},busy=false,updater=null,selected=null,manualFile=null,lastCheck=0;
 const set=(phase,extra={})=>{state={...state,phase,...extra};return {...state};};
 const status=()=>({...state});
 const error=e=>{console.error('HuyIDE update:',e?.message||e);return set('error',{message:'Không thể cập nhật. '+String(e?.message||e).slice(0,180)});};
 async function json(url,limit=500000){const r=await net.fetch(url,{signal:AbortSignal.timeout(25000),cache:'no-store',credentials:'omit',headers:{Accept:'application/json'}});if(!r.ok)throw Error('GitHub HTTP '+r.status);const s=await r.text();if(s.length>limit)throw Error('Update response too large');return JSON.parse(s);}
 async function check(){
  if(busy||['available','ready','installing'].includes(state.phase))return status();
  if(!app.isPackaged||!repoValid(repo)||!os||!['x64','arm64'].includes(arch))return set('unsupported',{message:'Bản chạy thử hoặc chưa cấu hình kho phát hành.'});
  if(state.phase==='current'&&Date.now()-lastCheck<60000)return status();
  busy=true;set('checking',{message:'',percent:0,manual:false});selected=null;manualFile=null;
  try{
   const releases=releaseCandidates(await json(`https://api.github.com/repos/${repo}/releases?per_page=100`,12000000));
   const rel=releases.find(r=>releaseHas(r,repo,os,arch,os==='mac'?'dmg':ext));
   if(!rel)return set('current',{version:current,message:'Chưa có bản phát hành mới cho thiết bị này.'});
   const version=rel.tag_name.slice(1);lastCheck=Date.now();if(!newer(version,current))return set('current',{version,message:''});
   const base=baseURL(repo,version),idx=verifyIndex(await json(base+'update-index.json'),repo,version,config.updatePublicKey||'');
   const manual=os==='mac'&&(!config.macSigned||!idx.macSigned);const file=idx.files.find(f=>f.name===name(version,os,arch,manual?'dmg':ext));
   if(!file||!releaseHas(rel,repo,os,arch,manual?'dmg':ext))throw Error('Thiếu bộ cài phù hợp');selected={version,base,file,manual};
   if(!manual){
    const api=loadUpdater(),Ctor={exe:api.NsisUpdater,zip:api.MacUpdater,AppImage:api.AppImageUpdater,deb:api.DebUpdater}[ext];if(typeof Ctor!=='function')throw Error('Trình cập nhật không hỗ trợ định dạng này');
    // Lock feed to this release tag, not /latest, to avoid races during a new publication.
    updater=new Ctor({provider:'generic',url:base,channel:channel(arch,ext),useMultipleRangeRequest:false});updater.autoDownload=false;updater.autoInstallOnAppQuit=false;updater.allowDowngrade=false;updater.allowPrerelease=false;updater.disableDifferentialDownload=true;updater.allowUnverifiedLinuxPackages=false;
    updater.on('error',e=>{if(state.phase==='installing'){resetQuit();error(e);}else console.error('Native updater:',e?.message||e);});
    updater.on('download-progress',p=>{if(state.phase==='downloading')set('downloading',{percent:Math.max(0,Math.min(100,Math.round(p.percent||0)))});});
    const res=await updater.checkForUpdates();if(!res)throw Error('Không đọc được phiên bản');verifyUpdaterInfo(res.updateInfo,version,file);
   }
   return set('available',{version,manual,message:manual?'macOS chưa có chữ ký Developer ID tương thích; tải DMG trong app rồi cài theo hướng dẫn hệ điều hành.':''});
  }catch(e){selected=null;return error(e);}finally{busy=false;}
 }
 async function download(){if(busy||state.phase!=='available'||!selected)return status();busy=true;set('downloading',{percent:0,message:''});
  try{if(selected.manual){
    const {base,file}=selected,dir=await fs.mkdtemp(path.join(app.getPath('temp'),'huyide-update-'));const out=path.join(dir,file.name);const hash=crypto.createHash('sha512');let bytes=0;
    try{const r=await net.fetch(base+file.name,{signal:AbortSignal.timeout(20*60*1000),credentials:'omit'});if(!r.ok||!r.body)throw Error('Không tải được DMG');await pipeline(Readable.fromWeb(r.body),new Transform({transform(chunk,enc,cb){bytes+=chunk.length;if(bytes>file.size)return cb(Error('Unexpected file size'));hash.update(chunk);set('downloading',{percent:Math.floor(bytes/file.size*100)});cb(null,chunk);}}),createWriteStream(out,{flags:'wx',mode:0o600}));if(bytes!==file.size||hash.digest('base64')!==file.sha512)throw Error('Checksum mismatch');manualFile=out;}catch(e){await fs.rm(dir,{recursive:true,force:true});throw e;}
   }else await updater.downloadUpdate();return set('ready',{percent:100,message:''});
  }catch(e){return error(e);}finally{busy=false;}}
 async function install(){if(busy||state.phase!=='ready')return status();const w=getWindow();if(!w)return status();busy=true;
  try{const answer=await dialog.showMessageBox(w,{type:'question',title:'HuyIDE',message:`Cài bản ${state.version}?`,detail:'HuyIDE sẽ lưu dự án cục bộ trước khi cài đặt. Nếu chưa lưu được, cập nhật sẽ dừng.',buttons:['Để sau','Cài đặt'],defaultId:0,cancelId:0,noLink:true});if(answer.response!==1)return status();
   if(!await flushForInstall(w))throw Error('Chưa lưu được dự án. Hãy xuất JSON hoặc lưu lại trước.');
   if(selected.manual){const result=await shell.openPath(manualFile);resetQuit();if(result)throw Error(result);return set('ready',{message:'Đã mở DMG. Thoát HuyIDE trước khi thay ứng dụng trong Applications.'});}
   set('installing',{message:''});allowQuit();updater.quitAndInstall(false,true);return status();
  }catch(e){resetQuit();return error(e);}finally{busy=false;}}
 const allowed=e=>{const w=getWindow();return !!w&&e.sender===w.webContents&&e.senderFrame===w.webContents.mainFrame&&e.senderFrame.url==='huyide://app/index.html';};
 for(const [verb,fn] of Object.entries({status,check,download,install}))ipcMain.handle('huyide:update:'+verb,(e,...args)=>{if(args.length||!allowed(e))throw Error('Denied');return fn();});
 return {status,check,download,install};
}
module.exports={createUpdates};
