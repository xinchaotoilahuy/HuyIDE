'use strict';
const ENTRY='huyide://app/index.html';
const FILES=Object.freeze({'/index.html':'text/html; charset=utf-8','/desktop-downloads.js':'text/javascript; charset=utf-8','/local-model-objectivec-0.1.52-native-llama-bundle.jar':'application/java-archive','/local-model-python-v2-0.1.198-native-llama-bundle.jar':'application/java-archive','/desktop-release.json':'application/json; charset=utf-8'});
function localFile(raw,method='GET') {try{const u=new URL(raw);if(method!=='GET'||u.protocol!=='huyide:'||u.host!=='app'||u.username||u.password||u.search||!Object.hasOwn(FILES,u.pathname))return null;return {name:u.pathname.slice(1),mime:FILES[u.pathname]};}catch{return null;}}
function trustedOrigin(raw){try{const u=new URL(raw);return u.protocol==='huyide:'&&u.host==='app'&&!u.username&&!u.password;}catch{return false;}}
function externalAllowed(raw){try{const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.port)return false;return (u.hostname==='github.com'&&/^\/[\w.-]+\/[\w.-]+\/releases(?:\/|$)/.test(u.pathname))||(['download.jetbrains.com','download-cdn.jetbrains.com'].includes(u.hostname)&&u.pathname.startsWith('/resources/ml/full-line/models/'));}catch{return false;}}
function frameAllowed(url){return url===ENTRY||url==='about:srcdoc'||url==='about:blank';}
module.exports={ENTRY,localFile,trustedOrigin,externalAllowed,frameAllowed};
