'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const os=process.argv[2],arch=process.argv[3]||process.arch;
if(!['win','mac','linux'].includes(os)||!['x64','arm64'].includes(arch))throw Error('Invalid target');
const signed=os==='mac'&&!!process.env.CSC_LINK;
if(signed&&!['APPLE_ID','APPLE_APP_SPECIFIC_PASSWORD','APPLE_TEAM_ID'].every(k=>process.env[k]))throw Error('Mac signing requires notarization secrets too');
// Empty CI secrets are not certificate paths. Explicit ad-hoc identity for unsigned macOS.
for(const key of ['CSC_LINK','CSC_KEY_PASSWORD','APPLE_ID','APPLE_APP_SPECIFIC_PASSWORD','APPLE_TEAM_ID'])if(!process.env[key])delete process.env[key];
if(os==='mac')process.env.CSC_IDENTITY_AUTO_DISCOVERY='true';
process.env.HUYIDE_MAC_SIGNED=String(signed);
require('./prepare.cjs');
const pkg=require('../package.json'),config=JSON.parse(JSON.stringify(pkg.build));
if(signed){delete config.mac.identity;config.mac.notarize=true;config.mac.hardenedRuntime=true;config.forceCodeSigning=true;}
const pkgPath=require.resolve('electron-builder/package.json'),builder=require(pkgPath),cli=path.resolve(path.dirname(pkgPath),typeof builder.bin==='string'?builder.bin:builder.bin['electron-builder']);
function run(command,args){console.log('Build step:',path.basename(command),args.filter(a=>!a.includes('build-config')).join(' '));const result=spawnSync(command,args,{stdio:'inherit',env:process.env});if(result.error)throw result.error;if(result.status!==0)throw Error(path.basename(command)+' failed: '+(result.status??result.signal));}
fs.writeFileSync('desktop/build-config.json',JSON.stringify(config));
// Build signed bundles normally. For unsigned macOS, use Apple native disk-image tools
// after building the actual app, avoiding GUI/Finder-dependent DMG layout on CI.
const nativeMac=os==='mac'&&!signed;
run(process.execPath,[cli,'--config','desktop/build-config.json','--'+os,'--'+arch,'--publish','never',...(nativeMac?['--dir']:[])]);
if(nativeMac){
 const dist=path.resolve('dist'),apps=fs.readdirSync(dist,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>path.join(dist,e.name,'HuyIDE.app')).filter(p=>fs.existsSync(p));
 if(apps.length!==1)throw Error('Expected one macOS app bundle: '+apps.length);
 const app=apps[0],stem=path.join(dist,`HuyIDE-${pkg.version}-mac-${arch}`);
 run('/usr/bin/codesign',['--verify','--deep','--strict',app]);
 run('/usr/bin/ditto',['-c','-k','--sequesterRsrc','--keepParent',app,stem+'.zip']);
 // Exercise the real updater's staging and code-signature verification against the exact release ZIP.
 require('./mac-update.cjs').prepareMac({exe:path.join(app,'Contents','MacOS','HuyIDE'),current:pkg.version,version:pkg.version,archive:stem+'.zip'}).then(plan=>{fs.rmSync(plan.stage,{recursive:true,force:true});console.log('Verified macOS in-app update staging.');}).catch(e=>{console.error('macOS update staging:',e);process.exitCode=1;});
 const staging=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'huyide-dmg-'));
 try{run('/usr/bin/ditto',[app,path.join(staging,'HuyIDE.app')]);fs.symlinkSync('/Applications',path.join(staging,'Applications'));run('/usr/bin/hdiutil',['create','-ov','-volname','HuyIDE','-srcfolder',staging,'-format','UDZO',stem+'.dmg']);run('/usr/bin/hdiutil',['verify',stem+'.dmg']);}finally{fs.rmSync(staging,{recursive:true,force:true});}
}
