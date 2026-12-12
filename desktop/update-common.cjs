'use strict';
const crypto=require('node:crypto');
const repoValid=s=>typeof s==='string'&&/^[\w.-]+\/[\w.-]+$/.test(s)&&!s.split('/').some(x=>x==='.'||x==='..');
function versionParts(v){if(typeof v!=='string'||!/^\d+\.\d+\.\d+$/.test(v))throw Error('Invalid stable version');const p=v.split('.').map(Number);if(p.some(n=>!Number.isSafeInteger(n)))throw Error('Invalid version');return p;}
function newer(a,b){const x=versionParts(a),y=versionParts(b);for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i];}return false;}
const targets=['win','mac','linux'].flatMap(os=>['x64','arm64'].flatMap(arch=>(os==='win'?['exe']:os==='mac'?['dmg','zip']:['AppImage','deb']).map(ext=>({os,arch,ext}))));
function name(v,os,arch,ext){versionParts(v);if(!targets.some(t=>t.os===os&&t.arch===arch&&t.ext===ext))throw Error('Invalid target');return `HuyIDE-${v}-${os}-${arch}.${ext}`;}
function channel(arch,ext){return `stable-${arch}${ext==='deb'?'-deb':''}`;}
function manifestName(os,arch,ext){return channel(arch,ext)+(os==='mac'?'-mac':os==='linux'?'-linux'+(arch==='x64'?'':'-'+arch):'')+'.yml';}
function baseURL(repo,version){if(!repoValid(repo))throw Error('Invalid repository');versionParts(version);return `https://github.com/${repo}/releases/download/v${version}/`;}
function publicKey(privateB64){return privateB64?crypto.createPublicKey(crypto.createPrivateKey(Buffer.from(privateB64,'base64').toString('utf8'))).export({type:'spki',format:'pem'}).toString():'';}
function verifyIndex(envelope,repo,version,key=''){
 if(!envelope||typeof envelope.payload!=='string'||envelope.payload.length>100000)throw Error('Invalid update index');
 if(key&&(!envelope.signature||!crypto.verify(null,Buffer.from(envelope.payload),key,Buffer.from(envelope.signature,'base64'))))throw Error('Chữ ký bản cập nhật không hợp lệ');
 const obj=JSON.parse(envelope.payload);if(obj.schema!==1||obj.repo!==repo||obj.version!==version||!Array.isArray(obj.files)||obj.files.length!==targets.length||typeof obj.macSigned!=='boolean')throw Error('Invalid update index');
 for(const t of targets){const n=name(version,t.os,t.arch,t.ext),rows=obj.files.filter(f=>f.name===n);if(rows.length!==1||!Number.isSafeInteger(rows[0].size)||rows[0].size<=0||rows[0].size>2*1024**3||!/^[A-Za-z0-9+/]{86}==$/.test(rows[0].sha512))throw Error('Invalid update asset '+n);}
 return obj;
}
function verifyUpdaterInfo(info,version,file){if(info?.version!==version||!Array.isArray(info.files)||info.files.length!==1)throw Error('Unexpected update metadata');const f=info.files[0];if(f.url!==file.name||f.sha512!==file.sha512||f.size!==file.size||info.path!==file.name||info.sha512!==file.sha512)throw Error('Update metadata mismatch');return true;}
module.exports={repoValid,versionParts,newer,targets,name,channel,manifestName,baseURL,publicKey,verifyIndex,verifyUpdaterInfo};
