'use strict';
// CI launches the actual Electron executable, requires a success marker, and preserves diagnostics even on failure.
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const packaged=process.argv.includes('--packaged'),root=path.resolve(__dirname,'..');
const log=path.resolve(root,packaged?'smoke-packaged.log':'smoke-source.log');
fs.rmSync(log,{force:true});
function executable(){if(!packaged)return require('electron');const dist=path.join(root,'dist');const dirs=fs.readdirSync(dist,{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>path.join(dist,x.name));for(const dir of dirs){const candidates=process.platform==='darwin'?[path.join(dir,'HuyIDE.app','Contents','MacOS','HuyIDE')]:[path.join(dir,process.platform==='win32'?'HuyIDE.exe':'huyide-desktop'),path.join(dir,'huyide')];for(const p of candidates)if(fs.existsSync(p)&&fs.statSync(p).isFile())return p;}throw Error('Packaged executable not found in '+dist);}
const exe=executable(),args=packaged?['--smoke-test']:[root,'--smoke-test'];
const env={...process.env,HUYIDE_SMOKE_LOG:log,ELECTRON_ENABLE_LOGGING:'1'};delete env.ELECTRON_RUN_AS_NODE;
console.log('Smoke:',exe,process.platform,process.arch);
const child=spawn(exe,args,{cwd:root,env,stdio:['ignore','pipe','pipe'],windowsHide:false});
const output=fs.createWriteStream(log+'.output');for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{output.write(b);process.stdout.write(b);});
const timeout=setTimeout(()=>{console.error('Smoke process timeout');child.kill();},330000);
child.on('error',e=>{clearTimeout(timeout);console.error(e);process.exitCode=1;output.end();});
child.on('close',(code,signal)=>{clearTimeout(timeout);output.end();const text=fs.existsSync(log)?fs.readFileSync(log,'utf8'):'';if(code!==0||!text.includes('HUYIDE_SMOKE_PASS')){console.error('Smoke did not pass:',code,signal,'\n'+text);process.exitCode=1;}else console.log('Verified smoke success marker.');});
