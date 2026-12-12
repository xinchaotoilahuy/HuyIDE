/* HuyIDE download center: links only to real published GitHub release assets. */
(()=>{'use strict';
const targets=[['Windows','x64','exe','Windows 64-bit (Intel / AMD)'],['Windows','arm64','exe','Windows ARM64'],['macOS','arm64','dmg','macOS Apple Silicon (M-series)'],['macOS','x64','dmg','macOS Intel'],['Linux','x64','AppImage','Linux x64 · AppImage'],['Linux','x64','deb','Linux x64 · Debian / Ubuntu'],['Linux','arm64','AppImage','Linux ARM64 · AppImage'],['Linux','arm64','deb','Linux ARM64 · Debian / Ubuntu']];
const repoValid=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s)&&!s.split('/').some(x=>x==='.'||x==='..');
function inferRepo(loc){const m=loc.hostname.match(/^([\w-]+)\.github\.io$/i);if(!m)return '';const p=loc.pathname.split('/').filter(Boolean)[0];return m[1]+'/'+(p&&!/\.html?$/i.test(p)?p:m[1]+'.github.io');}
function matchAsset(asset,repo,tag){if(!asset||typeof asset.name!=='string'||asset.state!=='uploaded'||!repoValid(repo)||typeof tag!=='string')return false;const version=tag.replace(/^v/,'');if(!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version))return false;const prefix='HuyIDE-'+version+'-';if(!asset.name.startsWith(prefix))return false;try{const u=new URL(asset.browser_download_url);if(u.origin!=='https://github.com'||u.search||u.hash||u.username||u.password||decodeURIComponent(u.pathname).split('/').slice(1,3).join('/').toLowerCase()!==repo.toLowerCase()||decodeURIComponent(u.pathname).split('/').slice(3).join('/')!==`releases/download/${tag}/${asset.name}`)return false;}catch{return false;}return true;}
function findAsset(assets,repo,tag,platform,arch,ext){const os={Windows:'win',macOS:'mac',Linux:'linux'}[platform],version=tag.replace(/^v/,'');const aliases=arch==='x64'?['x64','amd64','x86_64']:['arm64','aarch64'];return assets.find(a=>matchAsset(a,repo,tag)&&aliases.some(x=>a.name.toLowerCase()===`HuyIDE-${version}-${os}-${x}.${ext}`.toLowerCase()));}
// Resolve platform and architecture conservatively. Legacy macOS user agents say
// Intel even on Apple Silicon; unknown architectures must be selected explicitly.
function releaseCandidates(releases){if(!Array.isArray(releases))throw Error('Invalid release list');const parts=r=>r.tag_name.slice(1).split('.').map(Number);return releases.filter(r=>r&&!r.draft&&!r.prerelease&&/^v\d+\.\d+\.\d+$/.test(r.tag_name)&&Array.isArray(r.assets)).sort((a,b)=>{const x=parts(a),y=parts(b);return y[0]-x[0]||y[1]-x[1]||y[2]-x[2];});}
function findPublished(releases,repo,platform,arch,ext){for(const r of releaseCandidates(releases)){const asset=findAsset(r.assets,repo,r.tag_name,platform,arch,ext);if(asset)return {asset,tag:r.tag_name};}return null;}
function deviceFrom(info={}){
 const ua=String(info.userAgent||''), legacy=String(info.platform||''), hints=info.hints||{};
 if(hints.mobile||/Android|iPhone|iPad|iPod|CrOS|Windows Phone/i.test(ua)||( /Mac/i.test(legacy)&&info.touchPoints>1))return {platform:'',arch:'',mobile:true};
 const os=String(hints.platform||legacy||ua).toLowerCase();
 const platform=os.includes('win')?'Windows':os.includes('mac')?'macOS':os.includes('linux')?'Linux':'';
 let arch='', a=String(hints.architecture||'').toLowerCase(),bits=String(hints.bitness||'');
 if(a){if((a==='arm'&&bits==='64')||/^(arm64|aarch64)$/.test(a))arch='arm64';else if((a==='x86'&&bits==='64')||/^(x64|x86_64|amd64)$/.test(a))arch='x64';}
 else if(/\b(?:arm64|aarch64)\b/i.test(ua+' '+legacy))arch='arm64';
 else if(platform==='macOS'){
  const gpu=String(info.renderer||'');if(/\bApple M\d/i.test(gpu))arch='arm64';else if(/\bIntel\b|\bAMD Radeon\b/i.test(gpu))arch='x64';
 }else if(/\b(?:x86_64|amd64|x64)\b/i.test(ua+' '+legacy))arch='x64';
 return {platform,arch,mobile:false};
}
const targetKey=t=>t.slice(0,3).join(':');
function defaultTarget(device){return targets.find(t=>t[0]===device.platform&&t[1]===device.arch&&t[2]!== 'deb')||null;}
function pickTarget(device,key){return key==='auto'?defaultTarget(device):targets.find(t=>targetKey(t)===key)||null;}
if(typeof module==='object'&&module.exports){module.exports={repoValid,inferRepo,matchAsset,findAsset,targets,deviceFrom,defaultTarget,pickTarget,targetKey,releaseCandidates,findPublished};return;}
async function detect(){
 const n=navigator;let hints={};try{if(n.userAgentData){hints={platform:n.userAgentData.platform,mobile:n.userAgentData.mobile};const hi=await Promise.race([n.userAgentData.getHighEntropyValues(['architecture','bitness','platform']),new Promise(resolve=>setTimeout(()=>resolve({}),800))]);hints={...hints,...hi};}}catch{}
 const info={platform:n.platform,userAgent:n.userAgent,touchPoints:n.maxTouchPoints,hints};let device=deviceFrom(info);
 if(device.platform==='macOS'&&!device.arch){try{const c=document.createElement('canvas'),g=c.getContext('webgl');const x=g?.getExtension('WEBGL_debug_renderer_info');if(x)info.renderer=g.getParameter(x.UNMASKED_RENDERER_WEBGL);g?.getExtension('WEBGL_lose_context')?.loseContext();}catch{}device=deviceFrom(info);}
 return device;
}
async function fetchJSON(url,timeout=8000){const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);try{const r=await fetch(url,{signal:c.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});if(!r.ok){const e=Error('HTTP '+r.status);e.status=r.status;throw e;}return await r.json();}finally{clearTimeout(t);}}
let pending=null,cached=null,checkedAt=0,devicePromise=null;
function releaseError(message,repo=''){const e=Error(message);e.repo=repo;return e;}
async function release(){
 if(cached&&Date.now()-checkedAt<120000)return cached;if(pending)return pending;
 pending=(async()=>{
  let repo='';try{const cfg=await fetchJSON('./desktop-release.json',2500);if(repoValid(cfg.repository))repo=cfg.repository;}catch{}
  repo=repo||inferRepo(location)||(location.hostname.toLowerCase()==='huyide.pntr.dev'?'xinchaotoilahuy/HuyIDE':'');if(!repoValid(repo))throw releaseError('Chưa cấu hình GitHub: điền OWNER/REPO trong desktop-release.json.');
  const api='https://api.github.com/repos/'+repo;let rel;
  try{rel=await fetchJSON(api+'/releases?per_page=100',15000);}catch(e){
   if(e.status===404){
    try{await fetchJSON(api);}catch(check){if(check.status===404)throw releaseError('Không tìm thấy repository công khai '+repo+'. Kiểm tra desktop-release.json và quyền truy cập.',repo);if(check.status===403||check.status===429)throw releaseError('GitHub API đang giới hạn truy cập. Thử lại sau.',repo);throw releaseError('Không kiểm tra được repository '+repo+'. Kiểm tra mạng.',repo);}
    throw releaseError('Repository '+repo+' chưa có Release chính thức. Bộ cài sẽ xuất hiện sau khi GitHub Actions tự động phát hành thành công.',repo);
   }
   if(e.status===403||e.status===429)throw releaseError('GitHub API đang giới hạn truy cập. Thử lại sau.',repo);
   throw releaseError('Không kết nối được GitHub'+(e.status?' (HTTP '+e.status+')':'')+'. Kiểm tra mạng rồi thử lại.',repo);
  }
  const releases=releaseCandidates(rel);if(!releases.length)throw releaseError('Repository '+repo+' chưa có Release chính thức. Các bộ cài đã vượt kiểm thử sẽ được phát hành tự động.',repo);
  cached={repo,releases};checkedAt=Date.now();return cached;
 })().finally(()=>{pending=null;});return pending;
}
const bindings=new WeakMap();
function bindSettings(doc){if(bindings.has(doc))return;const group=doc.getElementById('desktopAppSettings'),button=doc.getElementById('desktopInstall'),select=doc.getElementById('desktopTarget'),status=doc.getElementById('desktopInstallStatus'),open=doc.getElementById('settingsOpen');if(!group||!button||!select||!status||!open)return;
 let device=null,rel=null,asset=null,loading=false,failed=false,errorMessage='';const native=location.protocol==='huyide:';group.hidden=false;
 // Use the original settings card, typography, button and animation classes.
 const style=doc.createElement('style');style.textContent=`
 #maxSettings #desktopAppSettings[hidden]{display:none!important}
 #maxSettings #desktopAppSettings .huyDesktopLine{display:flex;align-items:center;justify-content:space-between;gap:14px;min-width:0}
 #maxSettings #desktopAppSettings .huyDesktopText{flex:1;min-width:0}
 #maxSettings #desktopAppSettings h3{margin:0;line-height:1.4}
 #maxSettings #desktopAppSettings .huyDesktopVersion{display:block;color:var(--muted);font-family:inherit;font-size:11px;line-height:1.45;margin-top:4px}
 #maxSettings #desktopAppSettings .settingsBtns{margin:0;flex:0 0 auto;flex-wrap:nowrap;align-items:center}
 #maxSettings #desktopAppSettings .settingsBtns button{margin:0;min-height:34px;white-space:nowrap;font-family:inherit}
 #maxSettings #desktopAppSettings #desktopInstallStatus{margin:8px 0 0;font-family:inherit;font-size:11px;line-height:1.45;white-space:normal;overflow-wrap:anywhere}
 #maxSettings #desktopAppSettings #desktopInstallStatus:empty{display:none}
 #maxSettings #desktopAppSettings .huyDesktopProgress{display:block;width:100%;height:4px;margin-top:10px;border:0;border-radius:4px;overflow:hidden;appearance:none;background:var(--line);accent-color:var(--accent-solid)}
 #maxSettings #desktopAppSettings .huyDesktopProgress[hidden]{display:none!important}
 #maxSettings #desktopAppSettings .huyDesktopProgress::-webkit-progress-bar{background:var(--line);border-radius:4px}
 #maxSettings #desktopAppSettings .huyDesktopProgress::-webkit-progress-value{background:var(--accent-solid);border-radius:4px}
 #maxSettings #desktopAppSettings.huyDesktopNative .settingsGrid{display:none!important}
 #maxSettings #desktopAppSettings .settingsGrid{margin-top:10px}
 #maxSettings #desktopAppSettings .settingsGrid>label{padding:0;min-height:0;gap:10px}
 #maxSettings #desktopAppSettings .settingsGrid>label>select{flex:1;max-width:none;min-width:0;width:auto}
 @media(max-width:400px){#maxSettings #desktopAppSettings .huyDesktopLine{flex-wrap:wrap;gap:8px}}
 `;doc.head.append(style);
 const heading=group.querySelector('h3'),grid=group.querySelector('.settingsGrid'),actions=group.querySelector('.settingsBtns'),line=doc.createElement('div'),text=doc.createElement('div'),version=doc.createElement('span'),progress=doc.createElement('progress');
 line.className='huyDesktopLine';text.className='huyDesktopText';version.className='huyDesktopVersion';version.setAttribute('aria-live','polite');progress.className='huyDesktopProgress';progress.max=100;progress.hidden=true;progress.setAttribute('aria-label','Tiến độ cập nhật');
 group.prepend(line);line.append(text,actions);text.append(heading,version);group.append(grid,status,progress);version.textContent=native?'':'Tải đúng phiên bản cho thiết bị';
 if(native&&!window.HuyNativeUpdate){group.classList.add('huyDesktopNative');heading.textContent='Cập nhật ứng dụng';button.disabled=true;button.textContent='Không khả dụng';status.textContent='Trình cập nhật chưa sẵn sàng.';bindings.set(doc,{refresh:()=>{}});return;}
 if(native&&window.HuyNativeUpdate){
  const api=window.HuyNativeUpdate;let last=null,timer=null,locked=false;
  group.classList.add('huyDesktopNative');select.disabled=true;heading.textContent='Cập nhật ứng dụng';
  const blocked=['checking','downloading','verifying','installing','unsupported'];
  function show(s){last=s;const inline=s.message?'':({current:'Mới nhất',available:'Có bản '+s.version,ready:'Bản '+s.version+' sẵn sàng'})[s.phase]||'';version.textContent='HuyIDE '+s.current+(inline?' · '+inline:'');button.disabled=locked||blocked.includes(s.phase);button.textContent=({idle:'Kiểm tra',checking:'Đang kiểm tra…',current:'Kiểm tra',available:'Cập nhật',downloading:'Đang tải…',verifying:'Xác minh…',ready:'Khởi động lại',installing:'Đang cập nhật…',error:'Thử lại',unsupported:'Không khả dụng'})[s.phase]||'Kiểm tra';
   const descriptions={idle:'',checking:'',current:'',available:'',downloading:'Đang tải bản '+s.version+' · '+s.percent+'%',verifying:'Đang xác minh bản cập nhật.',ready:'',installing:'Đang lưu và áp dụng bản cập nhật.',error:'Không thể cập nhật.',unsupported:'Không hỗ trợ cập nhật.'};
   status.textContent=s.message||descriptions[s.phase]||'';progress.hidden=s.phase!=='downloading';progress.value=Math.max(0,Math.min(100,Number(s.percent)||0));}
  async function call(fn){if(locked)return;locked=true;button.disabled=true;try{let s=await api[fn]();show(s);if(fn==='check'&&s.phase==='available')show(await api.download());}catch{if(last)show({...last,phase:'error',message:'Không thể kết nối trình cập nhật.'});else status.textContent='Không thể kết nối trình cập nhật.';}finally{locked=false;if(last)show(last);else button.disabled=false;}}
  async function tick(){try{show(await api.status());}catch{}if(!group.isConnected||!doc.defaultView||doc.defaultView.closed||!doc.getElementById('maxSettings')?.open){clearInterval(timer);timer=null;}}
  open.addEventListener('click',()=>{call('check');if(!timer)timer=setInterval(tick,700);});button.addEventListener('click',()=>call(last?.phase==='available'?'download':last?.phase==='ready'?'install':'check'));bindings.set(doc,{refresh:()=>call('check')});tick();return;
 }
 function render(){asset=null;button.disabled=false;button.textContent='Tải HuyIDE';if(loading){button.disabled=true;status.textContent='Đang kiểm tra bộ cài…';return;}if(failed){button.textContent='Thử lại';status.textContent=errorMessage||'Không kiểm tra được bộ cài. Thử lại.';return;}if(!device||!rel){button.disabled=true;return;}
 const t=pickTarget(device,select.value);if(!t){button.disabled=true;status.textContent=device.mobile?'Thiết bị này không chạy ứng dụng máy tính. Có thể chọn bộ cài cho máy khác.':'Không xác định chắc chắn kiến trúc thiết bị. Chọn phiên bản phù hợp.';return;}
 const found=findPublished(rel.releases,rel.repo,t[0],t[1],t[2]);asset=found?.asset||null;if(!asset){button.disabled=true;status.textContent='Chưa phát hành bộ cài '+t[3]+'.';return;}
 button.textContent='Tải xuống';version.textContent=t[0]+' · '+t[1];const mb=Number(asset.size)/1048576;status.textContent=t[3]+' · '+found.tag+(Number.isFinite(mb)&&mb>0?' · '+Math.round(mb)+' MB':'');
 }
 async function refresh(){if(loading)return;loading=true;failed=false;render();try{device=await (devicePromise||(devicePromise=detect()));if(select.options.length===1){for(const t of targets){const o=doc.createElement('option');o.value=targetKey(t);o.textContent=t[3];select.append(o);}const auto=defaultTarget(device);select.options[0].textContent=auto?'Tự động · '+auto[0]+' '+auto[1]:'Tự động · Chưa xác định';}rel=await release();}catch(e){failed=true;errorMessage=e?.message||'Không kiểm tra được bộ cài.';}finally{loading=false;render();}}
 select.addEventListener('change',render);
 button.addEventListener('click',()=>{if(failed){return refresh();}if(!asset||loading)return;const a=doc.createElement('a');a.href=asset.browser_download_url;a.target='_blank';a.rel='noopener noreferrer';doc.body.append(a);a.click();a.remove();status.textContent+=' · Đã yêu cầu tải.';});
 open.addEventListener('click',refresh);bindings.set(doc,{refresh});
}
window.HuyDesktopDownloads={bindSettings,open(){const doc=document.querySelector('#ide')?.contentDocument;if(doc){bindSettings(doc);doc.getElementById('settingsOpen')?.click();}}};
})();
