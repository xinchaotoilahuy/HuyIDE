'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../desktop-downloads.js'),'utf8');
async function check({host='test.github.io',repo='',latest=404,repository=200,message}){
 class Node{constructor(){this.events={};this.options=[];this.value='auto';}addEventListener(k,f){this.events[k]=f;}append(o){this.options.push(o);}click(){return this.events.click?.();}}
 const ids=Object.fromEntries(['desktopAppSettings','desktopInstall','desktopTarget','desktopInstallStatus','settingsOpen'].map(k=>[k,new Node()]));ids.desktopTarget.options=[{value:'auto'}];
 const doc={getElementById:k=>ids[k],createElement:()=>new Node()};const calls=[];
 const context={window:{},document:doc,location:{protocol:'https:',hostname:host,pathname:'/HuyIDE/'},navigator:{platform:'Linux x86_64'},URL,AbortController,setTimeout,clearTimeout,fetch:async u=>{calls.push(u);if(u.startsWith('./'))return {ok:true,json:async()=>({repository:repo})};let status=u.endsWith('/latest')?latest:repository;return {ok:status===200,status,json:async()=>({})};}};
 vm.runInNewContext(source,context);context.window.HuyDesktopDownloads.bindSettings(doc);await ids.settingsOpen.click();assert.equal(ids.desktopInstall.textContent,'Thử lại');assert.match(ids.desktopInstallStatus.textContent,message);return calls;
}
(async()=>{
 assert.equal((await check({host:'example.org',message:/Chưa cấu hình GitHub/})).length,1);
 assert.equal((await check({message:/test\/HuyIDE chưa có Release chính thức/})).length,3);
 await check({repository:404,message:/Không tìm thấy repository công khai test\/HuyIDE/});
 await check({latest:403,message:/giới hạn truy cập/});
 await check({latest:429,message:/giới hạn truy cập/});
 await check({latest:500,message:/HTTP 500/});
 const calls=await check({host:'custom.example',repo:'owner/custom',message:/owner\/custom chưa có Release/});assert(calls[1].includes('/owner/custom/releases/latest'));
 console.log('PASS V5.1.1: missing configuration, no published release, inaccessible repository, rate limit, server error, custom domain repository.');
})().catch(e=>{console.error(e);process.exitCode=1;});
