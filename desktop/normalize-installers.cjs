'use strict';
const fs=require('node:fs'),path=require('node:path');
const version=require('../package.json').version;
const extensions={win:['exe'],mac:['dmg','zip'],linux:['AppImage','deb']};
const name=(os,arch,ext)=>`HuyIDE-${version}-${os}-${arch}.${ext}`;
const [os,arch]=process.argv.slice(2);
if(os==='--verify-all'){
 const dir=arch,expected=Object.entries(extensions).flatMap(([o,exts])=>['x64','arm64'].flatMap(a=>exts.map(e=>name(o,a,e))));
 const found=fs.readdirSync(dir).sort();if(JSON.stringify(found)!==JSON.stringify(expected.sort())||found.some(n=>!fs.statSync(path.join(dir,n)).isFile()||fs.statSync(path.join(dir,n)).size===0))throw Error('Missing or unexpected installers: '+found.join(', '));
 console.log('Verified 10 exact installer names.');
}else{
 if(!Object.hasOwn(extensions,os)||!['x64','arm64'].includes(arch))throw Error('Invalid build target');
 for(const ext of extensions[os]){
  const files=fs.readdirSync('dist').filter(n=>n.startsWith('HuyIDE-')&&n.endsWith('.'+ext)&&fs.statSync(path.join('dist',n)).isFile());
  if(files.length!==1||!fs.statSync(path.join('dist',files[0])).size)throw Error('Expected exactly one nonempty '+ext+' for '+os+' '+arch+': '+files.join(', '));
  const expected=name(os,arch,ext);if(files[0]!==expected)fs.renameSync(path.join('dist',files[0]),path.join('dist',expected));console.log(expected);
 }
}
