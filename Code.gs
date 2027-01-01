/* HuyIDE — Apps Script backend, independent of Firebase and VocaNomi data. */
const HUY={days:30,rounds:12,otpMs:600000,lockMs:900000,headers:{Users:['uid','username','email','bcrypt','created','failed','locked_until'],Sessions:['token_sha256','uid','expires','revoked'],EmailOTP:['key','challenge','otp_hmac','expires','tries','sent','day','count'],Limits:['key','window','count']}};
function fail_(msg){const e=Error(msg);e.public=true;throw e;}
function props_(){return PropertiesService.getScriptProperties();}
function hex_(b){return b.map(x=>(x&255).toString(16).padStart(2,'0')).join('');}
function hash_(s){return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8));}
function secret_(){const s=props_().getProperty('HUYIDE_AUTH_SECRET');if(!/^[a-f0-9]{64}$/.test(s||''))fail_('Chưa cấu hình hệ thống.');return s;}
function mac_(s){return hex_(Utilities.computeHmacSha256Signature(s,secret_()));}
function equal_(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function random_(tag){return mac_(tag+'|'+Utilities.getUuid()+'|'+Utilities.getUuid()+'|'+Date.now());}
function bcrypt_(password){let n=0;VH18_BCRYPT.setRandomFallback(size=>{let out=[];while(out.length<size){const h=random_('salt'+(++n));for(let i=0;i<h.length;i+=2)out.push(parseInt(h.slice(i,i+2),16));}return out.slice(0,size);});return VH18_BCRYPT.hashSync(password,VH18_BCRYPT.genSaltSync(HUY.rounds));}
function locked_(fn){const l=LockService.getScriptLock();if(!l.tryLock(20000))fail_('Hệ thống đang bận. Thử lại sau.');try{return fn();}finally{try{SpreadsheetApp.flush();}finally{l.releaseLock();}}}
function khoiTao(){return locked_(()=>{const p=props_(),existing=p.getProperty('HUYIDE_SHEET_ID'),ss=existing?SpreadsheetApp.openById(existing):SpreadsheetApp.getActiveSpreadsheet();if(!ss)throw Error('Mở Apps Script từ Google Sheets mới.');
 // Do not reuse an unrelated sheet or silently overwrite data.
 for(const [name,head] of Object.entries(HUY.headers)){let s=ss.getSheetByName(name);if(!s)s=ss.insertSheet(name);if(!s.getLastRow()){s.getRange(1,1,1,head.length).setValues([head]);s.setFrozenRows(1);}else if(JSON.stringify(s.getRange(1,1,1,head.length).getValues()[0])!==JSON.stringify(head))throw Error('Sai cấu trúc sheet '+name+'; dùng bảng tính riêng.');}
 p.setProperty('HUYIDE_SHEET_ID',ss.getId());if(!p.getProperty('HUYIDE_DRIVE_FOLDER_ID'))p.setProperty('HUYIDE_DRIVE_FOLDER_ID',DriveApp.createFolder('HuyIDE_DATABASE').getId());if(!p.getProperty('HUYIDE_AUTH_SECRET'))p.setProperty('HUYIDE_AUTH_SECRET',hash_(Array.from({length:8},()=>Utilities.getUuid()).join('|')));secret_();if(!p.getProperty('HUYIDE_DUMMY_HASH'))p.setProperty('HUYIDE_DUMMY_HASH',bcrypt_(random_('dummy')));return 'HuyIDE đã khởi tạo. Không xóa dữ liệu khi chạy lại.';});}
function ready_(){const p=props_();return !!(p.getProperty('HUYIDE_SHEET_ID')&&p.getProperty('HUYIDE_DRIVE_FOLDER_ID')&&p.getProperty('HUYIDE_AUTH_SECRET')&&p.getProperty('HUYIDE_DUMMY_HASH'));}
let huySheets_={},huyBook_=null;
function sheet_(name){
 if(!huyBook_){
  if(!ready_())fail_('Chưa cấu hình hệ thống.');
  huyBook_=SpreadsheetApp.openById(props_().getProperty('HUYIDE_SHEET_ID'));
 }
 return huySheets_[name]||(huySheets_[name]=huyBook_.getSheetByName(name));
}
function rows_(name){const s=sheet_(name),n=s.getLastRow();return n<2?[]:s.getRange(2,1,n-1,HUY.headers[name].length).getValues().map((v,i)=>({v,row:i+2}));}
// Cache only a row hint, never a password, session status, or OTP. Verify against live cells.
function find_(name,col,value){const sh=sheet_(name),n=sh.getLastRow();if(n<2)return null;const width=HUY.headers[name].length,key='row:'+name+':'+col+':'+hash_(String(value));let cache=null,row=0;try{cache=CacheService.getScriptCache();row=Number(cache.get(key)||0);}catch(_){}const read=i=>({row:i,v:sh.getRange(i,1,1,width).getValues()[0]});if(row>=2&&row<=n){const x=read(row);if(x.v[col-1]===value)return x;}const range=sh.getRange(2,col,n-1,1);let x;if(typeof range.createTextFinder==='function'){const hit=range.createTextFinder(String(value)).matchEntireCell(true).matchCase(true).useRegularExpression(false).findNext();if(hit){const candidate=read(hit.getRow());if(candidate.v[col-1]===value)x=candidate;}}else{x=rows_(name).find(r=>r.v[col-1]===value);}if(x&&cache)try{cache.put(key,String(x.row),300);}catch(_){}return x||null;}
function put_(name,x,v){const s=sheet_(name);if(x)s.getRange(x.row,1,1,v.length).setValues([v]);else s.appendRow(v);}
function email_(s){s=String(s||'').trim().toLowerCase();if(s.length>254||! /^[a-z0-9][a-z0-9._+\-]*@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(s))fail_('Email không hợp lệ.');return s;}
function username_(s){s=String(s||'').trim().toLowerCase();if(!/^[a-z0-9_][a-z0-9_.-]{2,31}$/.test(s))fail_('Tên đăng nhập cần 3–32 ký tự: chữ không dấu, số, _, . hoặc -.');return s;}
function password_(s){if(typeof s!=='string'||s.length<8||s.includes('\u0000')||Utilities.newBlob(s).getBytes().length>72)fail_('Mật khẩu cần ít nhất 8 ký tự, tối đa 72 byte.');return s;}
function userByEmail_(email){return find_('Users',3,email);}
function publicUser_(u){return {uid:String(u.v[0]),username:String(u.v[1]).slice(2),email:String(u.v[2]),verified:true};}
function limit_(key,windowMs,max){const now=Date.now(),slot=Math.floor(now/windowMs),x=find_('Limits',1,key),n=x&&Number(x.v[1])===slot?Number(x.v[2]):0;if(n>=max)fail_('Quá nhiều yêu cầu. Thử lại sau.');put_('Limits',x,[key,slot,n+1]);}
function session_(u){const token='t_'+random_('session'),expires=Date.now()+HUY.days*86400000;put_('Sessions',null,['h:'+hash_(token),u.v[0],expires,false]);return {...publicUser_(u),token,expires};}
function sessionRow_(t){if(typeof t!=='string'||!/^t_[a-f0-9]{64}$/.test(t))fail_('Phiên đã hết hạn. Hãy đăng nhập lại.');const h='h:'+hash_(t),s=find_('Sessions',1,h);if(!s||s.v[3]||Number(s.v[2])<=Date.now())fail_('Phiên đã hết hạn. Hãy đăng nhập lại.');return s;}
function identity_(t){const s=sessionRow_(t),u=find_('Users',1,s.v[1]);if(!u)fail_('Phiên đã hết hạn. Hãy đăng nhập lại.');return {session:s,uid:u.v[0],folderId:props_().getProperty('HUYIDE_DRIVE_FOLDER_ID'),user:u};}
function revokeAll_(uid){const s=sheet_('Sessions');for(const x of rows_('Sessions'))if(x.v[1]===uid&&!x.v[3])s.getRange(x.row,4).setValue(true);}
function login_(p){const login=String(p.login||'').trim().toLowerCase(),pwd=password_(p.password);if(login.length>254||!login)fail_('Email hoặc mật khẩu không đúng.');const initial=locked_(()=>{limit_('login-minute',60000,60);const u=login.includes('@')?userByEmail_(login):find_('Users',2,'n:'+login);if(u&&Number(u.v[6])>Date.now())fail_('Tài khoản tạm khóa. Thử lại sau 15 phút.');return u;});const h=initial?String(initial.v[3]):props_().getProperty('HUYIDE_DUMMY_HASH');const match=VH18_BCRYPT.compareSync(pwd,h);return locked_(()=>{const u=login.includes('@')?userByEmail_(login):find_('Users',2,'n:'+login);if(u&&Number(u.v[6])>Date.now())fail_('Tài khoản tạm khóa. Thử lại sau 15 phút.');if(!u||!initial||u.v[0]!==initial.v[0]||u.v[3]!==h||!match){if(u&&initial&&u.v[3]===h){const n=Number(u.v[5]||0)+1;sheet_('Users').getRange(u.row,6,1,2).setValues([[n>=8?0:n,n>=8?Date.now()+HUY.lockMs:0]]);}fail_('Email hoặc mật khẩu không đúng.');}if(Number(u.v[5])||Number(u.v[6]))sheet_('Users').getRange(u.row,6,1,2).setValues([[0,0]]);return session_(u);});}
function otpKey_(purpose,email){return 'h:'+mac_('otp-key|'+purpose+'|'+email);}
function otpMac_(purpose,email,id,code){return 'h:'+mac_('otp|'+purpose+'|'+email+'|'+id+'|'+code);}
function issueOtp_(p){const job=locked_(()=>{const purpose=p.purpose;if(!['signup','reset'].includes(purpose))fail_('Thao tác không hợp lệ.');const email=email_(p.email),now=Date.now(),day=Math.floor(now/86400000),key=otpKey_(purpose,email),x=find_('EmailOTP',1,key),count=x&&Number(x.v[6])===day?Number(x.v[7]):0;if(x&&now-Number(x.v[5])<60000)fail_('Vui lòng đợi 60 giây trước khi gửi lại mã.');if(count>=5)fail_('Đã đạt giới hạn gửi mã hôm nay.');limit_('otp-hour',3600000,25);limit_('otp-day',86400000,80);const id='c_'+random_('challenge'),code=String(parseInt(random_('otp').slice(0,12),16)%1000000).padStart(6,'0'),u=userByEmail_(email),eligible=purpose==='signup'?!u:!!u;
 // Same response for unknown recovery addresses and already registered addresses.
 put_('EmailOTP',x,[key,id,eligible?otpMac_(purpose,email,id,code):'invalid',now+HUY.otpMs,0,now,day,count+1]);return {purpose,email,key,id,code,eligible,now};});const {purpose,email,key,id,code,eligible,now}=job;if(eligible){try{if(MailApp.getRemainingDailyQuota()<1)fail_('Hết hạn mức gửi email. Thử lại sau.');MailApp.sendEmail({to:email,subject:'HuyIDE · Mã xác minh',body:'Mã '+(purpose==='signup'?'đăng ký':'đặt lại mật khẩu')+' HuyIDE: '+code+'\nMã có hiệu lực 10 phút. Không chia sẻ mã này. Nếu bạn không yêu cầu, hãy bỏ qua email.',name:'HuyIDE'});}catch(e){locked_(()=>{const x=find_('EmailOTP',1,key);if(x&&x.v[1]===id){x.v[2]='invalid';x.v[3]=0;x.v[5]=0;put_('EmailOTP',x,x.v);}});fail_('Không gửi được mã email. Thử lại sau.');}}return {challenge:id,expires:now+HUY.otpMs,resendAfter:now+60000};}
function checkOtp_(purpose,email,p){const key=otpKey_(purpose,email),x=find_('EmailOTP',1,key);if(!x||x.v[1]!==p.challenge||Number(x.v[3])<=Date.now()||Number(x.v[4])>=5)fail_('Mã không hợp lệ hoặc đã hết hạn.');if(typeof p.otp!=='string'||!/^\d{6}$/.test(p.otp)||!equal_(String(x.v[2]),otpMac_(purpose,email,p.challenge,p.otp))){sheet_('EmailOTP').getRange(x.row,5).setValue(Number(x.v[4])+1);fail_('Mã không hợp lệ hoặc đã hết hạn.');}return x;}
function consumeOtp_(x){sheet_('EmailOTP').getRange(x.row,3,1,2).setValues([['used',0]]);}
function register_(p){const email=email_(p.email),name=username_(p.username),password=password_(p.password);locked_(()=>{checkOtp_('signup',email,p);if(userByEmail_(email)||find_('Users',2,'n:'+name))fail_('Tên đăng nhập hoặc email đã được sử dụng.');});const h=bcrypt_(password);return locked_(()=>{const otp=checkOtp_('signup',email,p);if(userByEmail_(email)||find_('Users',2,'n:'+name))fail_('Tên đăng nhập hoặc email đã được sử dụng.');const v=['u_'+Utilities.getUuid().replace(/-/g,''),'n:'+name,email,h,new Date().toISOString(),0,0];put_('Users',null,v);consumeOtp_(otp);return session_({v});});}
function reset_(p){const email=email_(p.email),password=password_(p.password);locked_(()=>{checkOtp_('reset',email,p);if(!userByEmail_(email))fail_('Mã không hợp lệ hoặc đã hết hạn.');});const h=bcrypt_(password);return locked_(()=>{const otp=checkOtp_('reset',email,p),u=userByEmail_(email);if(!u)fail_('Mã không hợp lệ hoặc đã hết hạn.');revokeAll_(u.v[0]);const s=sheet_('Users');s.getRange(u.row,4).setValue(h);s.getRange(u.row,6,1,2).setValues([[0,0]]);consumeOtp_(otp);return {reset:true};});}
function json_(v){return ContentService.createTextOutput(JSON.stringify(v)).setMimeType(ContentService.MimeType.JSON);}
function doGet(){return json_({ok:true,service:'HuyIDE API',version:4,configured:ready_()});}
function doPost(e){try{huySheets_={};huyBook_=null;const raw=e&&e.postData&&e.postData.contents;if(typeof raw!=='string'||raw.length>13000000)fail_('Yêu cầu không hợp lệ.');let p;try{p=JSON.parse(raw);}catch(_){fail_('JSON không hợp lệ.');}if(!p||Array.isArray(p)||typeof p!=='object')fail_('Yêu cầu không hợp lệ.');let data;switch(p.action){case 'otpRequest':data=issueOtp_(p);break;case 'register':data=register_(p);break;case 'login':data=login_(p);break;case 'resetPassword':data=reset_(p);break;case 'session':{const a=identity_(p.token),ss=a.session;data={...publicUser_(a.user),expires:Number(ss.v[2])};break;}case 'logout':data=locked_(()=>{const ss=sessionRow_(p.token);sheet_('Sessions').getRange(ss.row,4).setValue(true);return {revoked:true};});break;case 'logoutAll':data=locked_(()=>{const a=identity_(p.token);revokeAll_(a.uid);return {revoked:true};});break;case 'settingsRead':data=settingsRead_(p.token);break;case 'settingsSave':data=locked_(()=>settingsSave_(p));break;case 'projectsList':data=projectsList_(p.token);break;case 'projectCreate':data=locked_(()=>projectCreate_(p));break;case 'sessionsList':data=sessionsList_(p.token);break;case 'sessionRevoke':data=locked_(()=>sessionRevoke_(p));break;case 'cloudInfo':data=cloudInfo_(p.token,p.project);break;case 'cloudRead':data=cloudRead_(p.token,p.project);break;case 'cloudSave':case 'cloudPatch':data=locked_(()=>cloudWrite_(p));break;default:fail_('Thao tác không hợp lệ.');}if(p.includeSettings===true&&['login','session','register'].includes(p.action)){
 try{const prefs=prefsFor_({uid:data.uid,folderId:props_().getProperty('HUYIDE_DRIVE_FOLDER_ID')}).old;
 data.preferences={revision:prefs.revision,data:prefs.data};}catch(_){}
}
return json_({ok:true,data});}catch(e){return json_({ok:false,error:e.public?e.message:'Không thể xử lý yêu cầu. Kiểm tra cấu hình hoặc thử lại.'});}}
// Optional owner maintenance. Keeps live sessions; expires old records without touching projects.
function donDepPhien(){return locked_(()=>{const s=sheet_('Sessions');for(const x of rows_('Sessions').reverse())if(x.v[3]||Number(x.v[2])<Date.now())s.deleteRow(x.row);const o=sheet_('EmailOTP');for(const x of rows_('EmailOTP').reverse())if(Number(x.v[5])<Date.now()-2*86400000)o.deleteRow(x.row);});}
function name_(uid){return 'workspace-'+Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,uid,Utilities.Charset.UTF_8).map(b=>(b&255).toString(16).padStart(2,'0')).join('')+'.json';}
function projectId_(id){if(id===undefined||id==='default')return 'default';if(typeof id!=='string'||!/^p_[a-f0-9]{32}$/.test(id))fail_('Mã dự án không hợp lệ.');return id;}
function singleFile_(folder,name){const it=folder.getFilesByName(name),f=it.hasNext()?it.next():null;if(it.hasNext())fail_('Dữ liệu cloud bị trùng. Liên hệ quản trị.');return f;}
function catalog_(a){const folder=DriveApp.getFolderById(a.folderId),name='catalog-'+hash_(a.uid)+'.json',file=singleFile_(folder,name);const list=file?JSON.parse(file.getBlob().getDataAsString('UTF-8')):[];if(!Array.isArray(list)||list.length>29||list.some(x=>!x||!/^p_[a-f0-9]{32}$/.test(x.id)||typeof x.name!=='string'))fail_('Danh mục dự án không hợp lệ.');return {folder,name,file,list};}
function projectsList_(token){const a=identity_(token);return {projects:[{id:'default',name:'Dự án chính'},...catalog_(a).list]};}
function projectCreate_(p){const a=identity_(p.token),id=projectId_(p.id),title=String(p.name||'').trim().normalize('NFC');if(id==='default'||!title||title.length>80||/[\u0000-\u001f\u007f]/.test(title))fail_('Tên dự án không hợp lệ (1–80 ký tự).');const c=catalog_(a),existing=c.list.find(x=>x.id===id);if(existing){if(existing.name!==title)fail_('Mã dự án đã được sử dụng.');return existing;}if(c.list.length>=29)fail_('Tối đa 30 dự án trên tài khoản.');if(c.list.some(x=>x.name.toLowerCase()===title.toLowerCase())||title.toLowerCase()==='dự án chính')fail_('Tên dự án đã tồn tại.');const record={id,name:title,created:new Date().toISOString()};c.list.push(record);const text=JSON.stringify(c.list);if(c.file)c.file.setContent(text);else c.folder.createFile(c.name,text,MimeType.PLAIN_TEXT);return record;}
const HUY_PREF_BOOL=['wrap','lineNumbers','autoBrackets','matchBrackets','activeLine','tabs','fold','project','actions','focus'];
function validatePrefs_(x){if(!x||typeof x!=='object'||Array.isArray(x))fail_('Cài đặt không hợp lệ.');const out={};if(x.theme!==undefined){if(!['light','dark','system'].includes(x.theme))fail_('Giao diện không hợp lệ.');out.theme=x.theme;}if(x.sound!==undefined){const a=x.sound;if(!a||typeof a!=='object'||Array.isArray(a))fail_('Âm thanh không hợp lệ.');out.sound={};for(const k of ['enabled','hover','typing'])if(a[k]!==undefined){if(typeof a[k]!=='boolean')fail_('Âm thanh không hợp lệ.');out.sound[k]=a[k];}if(a.volume!==undefined){if(!Number.isFinite(a.volume)||a.volume<0||a.volume>100)fail_('Âm lượng không hợp lệ.');out.sound.volume=a.volume;}}if(x.editor!==undefined){const a=x.editor;if(!a||typeof a!=='object'||Array.isArray(a))fail_('Cài đặt editor không hợp lệ.');out.editor={};for(const k of HUY_PREF_BOOL)if(a[k]!==undefined){if(typeof a[k]!=='boolean')fail_('Cài đặt editor không hợp lệ.');out.editor[k]=a[k];}for(const [k,min,max] of [['font',10,32],['indent',1,8],['ioWidth',20,60]])if(a[k]!==undefined){if(!Number.isInteger(a[k])||a[k]<min||a[k]>max)fail_('Cài đặt editor không hợp lệ.');out.editor[k]=a[k];}if(a.fontFamily!==undefined){if(!['default','jetbrains','menlo','mono'].includes(a.fontFamily))fail_('Font không hợp lệ.');out.editor.fontFamily=a.fontFamily;}}return out;}
function settingsFile_(token){return prefsFor_(identity_(token));}
function prefsFor_(a){const folder=DriveApp.getFolderById(a.folderId),name='preferences-'+hash_(a.uid)+'.json',file=singleFile_(folder,name),old=file?JSON.parse(file.getBlob().getDataAsString('UTF-8')):{revision:'',data:null};return {folder,name,file,old};}
function settingsRead_(token){const o=settingsFile_(token).old;return {revision:o.revision,data:o.data===null?null:validatePrefs_(o.data)};}
function settingsSave_(p){const x=settingsFile_(p.token),data=validatePrefs_(p.settings);if(typeof p.expectedRevision!=='string'||p.expectedRevision!==x.old.revision)fail_('CONFLICT: Cài đặt cloud đã thay đổi.');if(JSON.stringify(data)===JSON.stringify(x.old.data))return x.old;const o={revision:Utilities.getUuid(),data};const raw=JSON.stringify(o);if(x.file)x.file.setContent(raw);else x.folder.createFile(x.name,raw,MimeType.PLAIN_TEXT);return o;}
function sessionRef_(row){return mac_('session-ref|'+row.v[0]);}
function sessionsList_(token){const s=sessionRow_(token);return {sessions:rows_('Sessions').filter(x=>x.v[1]===s.v[1]&&!x.v[3]&&Number(x.v[2])>Date.now()).map(x=>({id:sessionRef_(x),expires:Number(x.v[2]),current:x.v[0]===s.v[0]})).sort((a,b)=>b.expires-a.expires)};}
function sessionRevoke_(p){const s=sessionRow_(p.token);if(typeof p.id!=='string'||! /^[a-f0-9]{64}$/.test(p.id))fail_('Mã phiên không hợp lệ.');const target=rows_('Sessions').find(x=>x.v[1]===s.v[1]&&equal_(sessionRef_(x),p.id));if(!target||target.v[3])fail_('Phiên không tồn tại.');if(target.v[0]===s.v[0])fail_('Dùng chức năng Đăng xuất để đóng phiên hiện tại.');sheet_('Sessions').getRange(target.row,4).setValue(true);return {revoked:true};}
function withWorkspace_(token,project,fn){const a=identity_(token),id=projectId_(project);if(id!=='default'&&!catalog_(a).list.some(x=>x.id===id))fail_('Dự án không tồn tại.');const folder=DriveApp.getFolderById(a.folderId),name=id==='default'?name_(a.uid):'workspace-'+hash_(a.uid+'|'+id)+'.json',iter=folder.getFilesByName(name),file=iter.hasNext()?iter.next():null;if(iter.hasNext())fail_('Bản cloud bị trùng. Liên hệ quản trị.');const old=file?JSON.parse(file.getBlob().getDataAsString('UTF-8')):{revision:'',updatedAt:null,data:null};return fn(folder,name,file,old);}
function meta_(o){return {revision:o.revision,updatedAt:o.updatedAt,exists:!!o.revision};}
function cloudInfo_(token,project){return withWorkspace_(token,project,(f,n,file,o)=>meta_(o));}
function cloudRead_(token,project){return withWorkspace_(token,project,(f,n,file,o)=>({...meta_(o),data:o.data?JSON.stringify(huyValidateWorkspace_(o.data)):null}));}
const HUY_MAX_BYTES=4000000, HUY_ENVELOPE_BYTES=9000000;
function byteSize_(s){return Utilities.newBlob(s).getBytes().length;}
function fileKey_(t){return (t.folder?t.folder+'/':'')+t.name;}
function applyPatch_(old,p){if(!old||!p||!Array.isArray(p.order)||!Array.isArray(p.upsert)||p.order.length>1000||p.upsert.length>1000)fail_('Bản thay đổi không hợp lệ.');const map=new Map(old.tabs.map(t=>[fileKey_(t),t]));for(const t of p.upsert){if(!t||typeof t.name!=='string'||typeof t.folder!=='string')fail_('Tệp thay đổi không hợp lệ.');map.set(fileKey_(t),t);}const tabs=p.order.map(k=>{if(typeof k!=='string'||!map.has(k))fail_('Thiếu tệp trong bản thay đổi.');return map.get(k);});return {schema:1,tabs,folders:p.folders,cwd:p.cwd,active:p.active};}
function cloudWrite_(p){if(typeof p.expectedRevision!=='string'||p.expectedRevision.length>100)fail_('Phiên bản không hợp lệ.');return withWorkspace_(p.token,p.project,(folder,name,file,old)=>{const op=p.operationId;if(op!==undefined&&(typeof op!=='string'||! /^[a-zA-Z0-9_-]{16,80}$/.test(op)))fail_('Mã thao tác không hợp lệ.');const fingerprint=op?hash_(JSON.stringify([p.action,p.expectedRevision,p.workspace,p.patch,p.revision,p.backupRevision])):null;if(op&&old.operationId===op){if(old.operationHash&&old.operationHash!==fingerprint)fail_('Mã thao tác đã dùng với nội dung khác.');return meta_(old);}if(p.expectedRevision!==old.revision)fail_('CONFLICT: Bản cloud đã thay đổi. Tải lại trước khi lưu.');let raw;if(p.action==='cloudPatch'){raw=JSON.stringify(applyPatch_(old.data?JSON.parse(old.data):null,p.patch));}else raw=p.workspace;const data=JSON.stringify(huyValidateWorkspace_(raw));if(byteSize_(data)>HUY_MAX_BYTES)fail_('Bản dự án vượt 4 MB UTF-8.');if(old.data===data&&!old.history)return meta_(old);
 const o=old.data===data?{...old}:{revision:Utilities.getUuid(),updatedAt:new Date().toISOString(),data,operationId:op||null,operationHash:fingerprint};
 delete o.history;
 const text=JSON.stringify(o);
 if(byteSize_(text)>HUY_ENVELOPE_BYTES)fail_('Bản lưu vượt giới hạn Drive.');if(file)file.setContent(text);else folder.createFile(name,text,MimeType.PLAIN_TEXT);return meta_(o);});}
function huyValidateWorkspace_(raw) {
  if (typeof raw !== 'string' || raw.length > 4000000) fail_('Bản dự án vượt giới hạn 4 MB ký tự. Hãy xuất JSON để lưu trên máy.');
  let o;try{o=JSON.parse(raw);}catch(_){fail_('Bản dự án không hợp lệ.');}const validName=s=>typeof s==='string'&&s.length>0&&s.length<=128&&s!=='.'&&s!=='..'&&!/[\\/:*?"<>|\u0000-\u001f]/.test(s)&&!/[. ]$/.test(s)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s);
  const path=s=>typeof s==='string'&&s.length<=1024&&(!s||s.split('/').every(validName));
  if(!o||o.schema!==1||!Array.isArray(o.tabs)||!o.tabs.length||o.tabs.length>1000||!Array.isArray(o.folders)||o.folders.length>1000||!path(o.cwd))fail_('Bản dự án không hợp lệ.');
  const dirs=new Set(), names=new Set();
  function addDir(p){if(!path(p))fail_('Đường dẫn thư mục không hợp lệ.');while(p){dirs.add(p);p=p.includes('/')?p.slice(0,p.lastIndexOf('/')):'';if(dirs.size>1000)fail_('Quá nhiều thư mục.');}}
  o.folders.forEach(addDir);addDir(o.cwd);
  const tabs=o.tabs.map(t=>{if(!t||!validName(t.name)||!path(t.folder)||!['cpp','py'].includes(t.kind)||typeof t.code!=='string'||typeof t.input!=='string'||!(t.kind==='cpp'?['98','11','14','17']:['3.11','3.12']).includes(t.version))fail_('Tệp dự án không hợp lệ.');addDir(t.folder);const key=('/'+(t.folder?t.folder+'/':'')+t.name).toLowerCase();if(names.has(key))fail_('Tên tệp bị trùng.');names.add(key);return {name:t.name,folder:t.folder,kind:t.kind,code:t.code,input:t.input,version:t.version};});
  const lowDirs=new Set();for(const p of dirs){const k=('/'+p).toLowerCase();if(lowDirs.has(k)||names.has(k)||names.has(p.toLowerCase()))fail_('Tên thư mục bị trùng.');lowDirs.add(k);}
  if(!Number.isInteger(o.active)||o.active<0||o.active>=tabs.length)fail_('Tab đang mở không hợp lệ.');
  return {schema:1,tabs,folders:[...dirs].sort(),cwd:o.cwd,active:o.active};
}

// Owner-only maintenance. No web endpoint exposes this operation.
function xemTruocDonDep(){return cleanWorkspaces_(false);}
function donDepBanCu(){return cleanWorkspaces_(true);}
function cleanWorkspaces_(apply){
 const folder=DriveApp.getFolderById(props_().getProperty('HUYIDE_DRIVE_FOLDER_ID'));
 const files=folder.getFiles(),stats={checked:0,history:0,backups:0,skipped:0,apply};
 while(files.hasNext()){
  const file=files.next(),name=file.getName();
  if(!/^workspace-[a-f0-9]{64}\.json$/.test(name))continue;
  stats.checked++;
  try{locked_(()=>{
   const live=singleFile_(folder,name);
   if(!live||live.getId()!==file.getId())throw Error('duplicate');
   const old=JSON.parse(live.getBlob().getDataAsString('UTF-8'));
   if(!old.revision||!Number.isFinite(Date.parse(old.updatedAt)))throw Error('metadata');
   huyValidateWorkspace_(old.data);
   const history=old.history||[];
   if(!Array.isArray(history)||history.some(v=>!(Date.parse(v.updatedAt)<=Date.parse(old.updatedAt))))throw Error('newer history');
   if(old.history){
    delete old.history;
    if(apply){
     live.setContent(JSON.stringify(old));
     const check=JSON.parse(live.getBlob().getDataAsString('UTF-8'));
     if(check.revision!==old.revision||check.data!==old.data)throw Error('verify');
    }
    stats.history+=history.length;
   }
   const backup=singleFile_(folder,'backup-'+name);
   if(!backup)return;
   const b=JSON.parse(backup.getBlob().getDataAsString('UTF-8'));
   if(!b.sourceRevision||!b.revision||!(Date.parse(b.updatedAt)<=Date.parse(old.updatedAt)||b.data===old.data))throw Error('unconfirmed backup');
   huyValidateWorkspace_(b.data);
   if(apply)backup.setTrashed(true);
   stats.backups++;
  });}catch(e){stats.skipped++;console.warn('Skipped '+name);}
 }
 console.log(JSON.stringify(stats));return stats;
}
