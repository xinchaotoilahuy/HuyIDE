'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {repoValid}=require('../desktop-downloads.js');
let repo=process.argv[2];
if(!repo){try{const remote=execFileSync('git',['remote','get-url','origin'],{cwd:path.resolve(__dirname,'..'),encoding:'utf8'}).trim();const m=remote.match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i);repo=m?.[1];}catch{}}
if(!repoValid(repo)){console.error('Usage: npm run configure:release -- OWNER/REPO (or set GitHub origin)');process.exit(1);}
fs.writeFileSync(path.join(__dirname,'../desktop-release.json'),JSON.stringify({repository:repo},null,2)+'\n');console.log('Release repository:',repo);
