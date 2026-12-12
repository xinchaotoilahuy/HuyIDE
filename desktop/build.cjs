'use strict';
const fs=require('node:fs'),{spawnSync}=require('node:child_process');
const os=process.argv[2],arch=process.argv[3]||process.arch;if(!['win','mac','linux'].includes(os)||!['x64','arm64'].includes(arch))throw Error('Invalid target');
const signed=os==='mac'&&!!process.env.CSC_LINK;
if(signed&&!['APPLE_ID','APPLE_APP_SPECIFIC_PASSWORD','APPLE_TEAM_ID'].every(k=>process.env[k]))throw Error('Mac signing requires notarization secrets too');
process.env.HUYIDE_MAC_SIGNED=String(signed);
require('./prepare.cjs');
const config=JSON.parse(JSON.stringify(require('../package.json').build));
if(signed){delete config.mac.identity;config.mac.notarize=true;config.mac.hardenedRuntime=true;config.forceCodeSigning=true;}
// Use the pinned npm dependency directly, avoiding npx network fallback.
const pkgPath=require.resolve('electron-builder/package.json'),pkg=require(pkgPath);const p=require('node:path').resolve(require('node:path').dirname(pkgPath),typeof pkg.bin==='string'?pkg.bin:pkg.bin['electron-builder']);fs.writeFileSync('desktop/build-config.json',JSON.stringify(config));
const result=spawnSync(process.execPath,[p,'--config','desktop/build-config.json','--'+os,'--'+arch,'--publish','never'],{stdio:'inherit',env:process.env});if(result.error)throw result.error;process.exitCode=result.status??1;
