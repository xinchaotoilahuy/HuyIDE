'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const c=require('./update-common.cjs'),web=require('../desktop-downloads.js'),repo='xinchaotoilahuy/HuyIDE',v='5.3.7',groups=['win','mac','linux'].flatMap(o=>['x64','arm64'].map(a=>c.targets.filter(t=>t.os===o&&t.arch===a))),sha512=crypto.createHash('sha512').update('test').digest('base64');
const names=(ts,version=v)=>ts.map(t=>c.name(version,t.os,t.arch,t.ext));
const payload=(ns,version=v)=>JSON.stringify({schema:1,repo,version,macSigned:false,files:ns.map(name=>({name,size:4,sha512}))});
for(let mask=1;mask<64;mask++){const ts=groups.filter((_,i)=>mask&(1<<i)).flat(),ns=names(ts);assert.equal(c.verifyIndex({payload:payload(ns)},repo,v).files.length,ns.length);}
for(const ns of [[],names(groups[2]).slice(0,1),[...names(groups[0]),...names(groups[0])],['evil.exe']])assert.throws(()=>c.verifyIndex({payload:payload(ns)},repo,v));
const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');const p=payload(names(groups[0]));const signature=crypto.sign(null,Buffer.from(p),privateKey).toString('base64');assert.equal(c.verifyIndex({payload:p,signature},repo,v,publicKey).files.length,1);assert.throws(()=>c.verifyIndex({payload:p+' ',signature},repo,v,publicKey));
const release=(version,ts,extra={})=>({tag_name:'v'+version,draft:false,prerelease:false,assets:[...names(ts,version),'update-index.json'].map(name=>({name,state:'uploaded',browser_download_url:c.baseURL(repo,version)+name})),...extra});
const releases=[release('5.3.10',groups[0]),release('5.3.9',groups[2]),release('5.3.11',groups[2],{draft:true}),release('5.3.12',groups[2],{prerelease:true})];
assert.equal(web.findPublished(releases,repo,'Windows','x64','exe').tag,'v5.3.10');assert.equal(web.findPublished(releases,repo,'macOS','x64','dmg').tag,'v5.3.9');assert.equal(web.findPublished(releases,repo,'Linux','arm64','deb'),null);assert.equal(c.releaseCandidates(releases).find(r=>c.releaseHas(r,repo,'mac','x64','dmg')).tag_name,'v5.3.9');
const bad=release('5.3.99',groups[0]);bad.assets[0].browser_download_url='https://example.com/a.exe';assert.equal(web.findPublished([bad],repo,'Windows','x64','exe'),null);assert.equal(c.releaseHas(bad,repo,'win','x64','exe'),false);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'huyide-release-check-'));try{for(const n of names(groups[0]))fs.writeFileSync(path.join(temp,n),'test');const res=spawnSync(process.execPath,[path.join(__dirname,'release-index.cjs'),temp,v],{encoding:'utf8',env:{...process.env,GITHUB_REPOSITORY:repo,HUYIDE_UPDATE_SIGN_KEY:'',HUYIDE_MAC_SIGNED:'false'}});assert.equal(res.status,0,res.stderr);const idx=c.verifyIndex(JSON.parse(fs.readFileSync(path.join(temp,'update-index.json'))),repo,v);assert.equal(idx.files.length,1);assert.ok(fs.existsSync(path.join(temp,c.manifestName('win','x64','exe'))));assert.equal(fs.existsSync(path.join(temp,c.manifestName('mac','x64','zip'))),false);}finally{fs.rmSync(temp,{recursive:true,force:true});}
console.log('PASS: all 63 platform subsets, incomplete/duplicate rejection, signatures, compatible release fallback, trusted URLs, partial manifest generation.');

// In-app update state machine: no DMG launch, no installer wizard on Windows,
// no install until the workspace is durably saved, no unverified archive handoff.
(async()=>{
 const {createUpdates}=require('./updates.cjs'),{EventEmitter}=require('node:events'),{acknowledgeMac,HELPER}=require('./mac-update.cjs');
 const next='5.5.9',old='5.4.7',data=Buffer.from('test'),testRoot=fs.mkdtempSync(path.join(os.tmpdir(),'huyide-update-check-'));
 try{
  for(const [platform,arch,ext,signed] of [['win32','x64','exe',false],['win32','arm64','exe',false],['darwin','x64','zip',false],['darwin','arm64','zip',false],['darwin','x64','zip',true],['darwin','arm64','zip',true],['linux','x64','AppImage',false],['linux','arm64','AppImage',false],['linux','x64','deb',false],['linux','arm64','deb',false]]){
   const o={win32:'win',darwin:'mac',linux:'linux'}[platform],ts=c.targets.filter(t=>t.os===o&&t.arch===arch),file=c.name(next,o,arch,ext),rel=release(next,ts),index=JSON.parse(payload(names(ts,next),next));index.macSigned=signed;
   let allow=false,quit=0,flushed=0,reset=0,launched=0,prepared=0,installed=null,corrupt=false,canSave=false,version=next;const handlers={};
   class Updater extends EventEmitter{constructor(opts){super();assert.equal(opts.url,c.baseURL(repo,next));}async checkForUpdates(){return {updateInfo:{version:next,files:[{url:file,sha512,size:4}],path:file,sha512}};}async downloadUpdate(){this.emit('download-progress',{percent:75});}quitAndInstall(...args){assert.ok(allow);installed=args;}}
   const wc={mainFrame:{url:'huyide://app/index.html'}},app=new EventEmitter();Object.assign(app,{isPackaged:true,getVersion:()=>old,getPath:()=>testRoot,quit:()=>quit++});
   const api=createUpdates({app,platform,arch,env:ext==='AppImage'?{APPIMAGE:'/test'}:{},config:{repository:repo,macSigned:signed},net:{fetch:async url=>new Response(url.endsWith('/releases?per_page=100')?JSON.stringify([rel]):url.endsWith('update-index.json')?JSON.stringify({payload:JSON.stringify(index)}):corrupt?'fail':data)},ipcMain:{handle:(k,fn)=>handlers[k]=fn},getWindow:()=>({webContents:wc}),flushForInstall:async()=>{flushed++;return canSave;},allowQuit:()=>allow=true,resetQuit:()=>reset++,loadUpdater:()=>({NsisUpdater:Updater,MacUpdater:Updater,AppImageUpdater:Updater,DebUpdater:Updater}),mac:{installedBundle:async()=>{},prepareMac:async plan=>{prepared++;assert.equal(plan.version,version);assert.equal(fs.readFileSync(plan.archive).toString(),'test');return {stage:fs.mkdtempSync(path.join(testRoot,'stage-'))};},launchMac:async()=>{assert.ok(canSave);launched++;}}});
   assert.equal((await api.check()).phase,'available');assert.equal((await api.install()).phase,'available');assert.equal(flushed,0);
   if(o==='mac'&&!signed){corrupt=true;assert.equal((await api.download()).phase,'error');assert.equal(prepared,0);corrupt=false;assert.equal((await api.check()).phase,'available');}
   assert.equal((await api.download()).phase,'ready');assert.equal((await api.install()).phase,'ready');assert.equal(allow,false);assert.equal(launched,0);assert.equal(installed,null);assert.equal(reset,1);
   canSave=true;assert.equal((await api.install()).phase,'installing');assert.equal(flushed,2);assert.ok(allow);
   if(o==='mac'&&!signed){assert.equal(prepared,1);assert.equal(launched,1);assert.equal(quit,1);assert.equal(installed,null);}else{assert.deepEqual(installed,[o==='win',true]);assert.equal(launched,0);}
   assert.throws(()=>handlers['huyide:update:status']({sender:{}}));assert.throws(()=>handlers['huyide:update:status']({sender:wc,senderFrame:wc.mainFrame},'path'));assert.equal(handlers['huyide:update:status']({sender:wc,senderFrame:wc.mainFrame}).phase,'installing');
  }
  if(process.platform!=='win32'){
   const target=path.join(testRoot,'HuyIDE.app','Contents','MacOS','HuyIDE'),stage=fs.mkdtempSync(path.join(testRoot,'.huyide-update-'));fs.chmodSync(stage,0o700);fs.mkdirSync(path.join(stage,'previous.app'));
   assert.equal(await acknowledgeMac(target,['--huyide-update-ack',testRoot]),false);assert.equal(await acknowledgeMac(target,['--huyide-update-ack',stage]),true);assert.ok(fs.existsSync(path.join(stage,'healthy')));
   assert.equal(spawnSync('/bin/sh',['-n'],{input:HELPER}).status,0);
  }
  console.log('PASS: 10 in-app update paths, checksum rejection, save-before-restart, IPC restrictions and macOS acknowledgment.');
 }finally{fs.rmSync(testRoot,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
