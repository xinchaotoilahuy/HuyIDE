'use strict';
const fs=require('node:fs'),{spawnSync}=require('node:child_process');
const tests=['test_local.cjs','test_sw.cjs','desktop/test.cjs','desktop/test-download-ui.cjs','desktop/test-release-errors.cjs','desktop/test-native-update.cjs','desktop/test-native-ui.cjs'];
if(['Code.gs','Bcrypt.gs','test_backend.cjs'].every(x=>fs.existsSync(x)))tests.unshift('test_backend.cjs');else console.log('SKIP: private Apps Script source not included in this public repository.');
for(const file of tests){const r=spawnSync(process.execPath,[file],{stdio:'inherit'});if(r.error)throw r.error;if(r.status!==0)process.exit(r.status??1);}
