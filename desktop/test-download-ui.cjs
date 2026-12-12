'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../desktop-downloads.js'),'utf8');
async function run(){
 const repo='test/HuyIDE',tag='v5.1.0',name='HuyIDE-5.1.0-linux-x64.AppImage',url=`https://github.com/${repo}/releases/download/${tag}/${name}`;let clicked=[],requests=[],error=false;
 class Node{constructor(){this.events={};this.options=[];this.value='';this.textContent='';this.disabled=false;}addEventListener(k,f){this.events[k]=f;}append(o){this.options.push(o);}click(){if(this.href)clicked.push(this.href);else if(!this.disabled)return this.events.click?.();}remove(){} }
 const ids=Object.fromEntries(['desktopAppSettings','desktopInstall','desktopTarget','desktopInstallStatus','settingsOpen'].map(k=>[k,new Node()]));ids.desktopAppSettings.hidden=true;ids.desktopTarget.value='auto';ids.desktopTarget.options=[{value:'auto'}];const doc={getElementById:k=>ids[k],createElement:()=>new Node(),body:{append(){}},querySelector:()=>null};
 const context={window:{},document:doc,location:{protocol:'https:',hostname:'test.github.io',pathname:'/HuyIDE/'},navigator:{platform:'Linux x86_64'},URL,AbortController,setTimeout,clearTimeout,fetch:async u=>{requests.push(u);if(error)throw Error('offline');return {ok:true,json:async()=>u.startsWith('./')?{repository:repo}:{draft:false,prerelease:false,tag_name:tag,assets:[{name,state:'uploaded',size:10485760,browser_download_url:url}]}};}};vm.runInNewContext(source,context);
 context.window.HuyDesktopDownloads.bindSettings(doc);assert.equal(ids.desktopAppSettings.hidden,false);assert.equal(requests.length,0);
 error=true;await ids.settingsOpen.click();assert.equal(ids.desktopInstall.textContent,'Thử lại');assert.equal(clicked.length,0);
 error=false;await ids.desktopInstall.click();assert.equal(ids.desktopInstall.disabled,false);assert.equal(ids.desktopInstall.textContent,'Tải HuyIDE · Linux x64');assert.equal(clicked.length,0);assert.equal(ids.desktopTarget.options.length,9);
 ids.desktopInstall.click();assert.deepEqual(clicked,[url]);
 ids.desktopTarget.value='Windows:x64:exe';ids.desktopTarget.events.change();assert(ids.desktopInstall.disabled);ids.desktopInstall.click();assert.equal(clicked.length,1);assert.match(ids.desktopInstallStatus.textContent,/Chưa phát hành/);
 ids.desktopTarget.value='auto';ids.desktopTarget.events.change();assert(!ids.desktopInstall.disabled);await ids.settingsOpen.click();assert.equal(ids.desktopTarget.options.length,9);assert.equal(clicked.length,1);
 console.log('PASS V5.1: simulated settings open, offline retry, auto-selected download, no fabricated links, manual override and cached release.');
}run().catch(e=>{console.error(e);process.exitCode=1});
