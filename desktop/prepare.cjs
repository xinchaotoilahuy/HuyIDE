'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{repoValid,publicKey}=require('./update-common.cjs');
const root=path.resolve(__dirname,'..'),dest=path.join(__dirname,'web');fs.mkdirSync(dest,{recursive:true});for(const name of ['index.html','desktop-downloads.js'])fs.copyFileSync(path.join(root,name),path.join(dest,name));
// Desktop distributions must include both real model archives. Never silently ship an AI-less app.
for(const name of ['local-model-objectivec-0.1.52-native-llama-bundle.jar','local-model-python-v2-0.1.198-native-llama-bundle.jar']){
 const src=path.join(root,name),out=path.join(dest,name);
 if(!fs.existsSync(src)){fs.rmSync(out,{force:true});throw Error('Required bundled AI model missing from repository: '+name);}
 const stat=fs.statSync(src);if(!stat.isFile()||stat.size<1024*1024||stat.size>512*1024*1024)throw Error('Invalid AI archive size: '+name);
 const fd=fs.openSync(src,'r');try{const head=Buffer.alloc(4);fs.readSync(fd,head,0,4,0);if(head.readUInt32LE(0)!==0x04034b50)throw Error('Not a JAR/ZIP: '+name);}finally{fs.closeSync(fd);}
 fs.copyFileSync(src,out);console.log('Bundled AI: '+name+' ('+stat.size+' bytes)');
}
const config=JSON.parse(fs.readFileSync(path.join(root,'desktop-release.json'),'utf8'));
if(repoValid(process.env.GITHUB_REPOSITORY))config.repository=process.env.GITHUB_REPOSITORY;
if(!repoValid(config.repository)){try{const remote=execFileSync('git',['remote','get-url','origin'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();const m=remote.match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i);if(repoValid(m?.[1]))config.repository=m[1];}catch{}}
config.macSigned=process.env.HUYIDE_MAC_SIGNED==='true';config.updatePublicKey=publicKey(process.env.HUYIDE_UPDATE_SIGN_KEY||'');
fs.writeFileSync(path.join(dest,'desktop-release.json'),JSON.stringify(config));
// electron-updater reads this to resolve the cache directory; actual feed is pinned in main.
fs.writeFileSync(path.join(__dirname,'app-update.yml'),JSON.stringify({provider:'generic',url:repoValid(config.repository)?`https://github.com/${config.repository}/releases/latest/download/`:'https://github.com/',updaterCacheDirName:'huyide-desktop-updater'}));
console.log('Bundled HuyIDE web source.');
