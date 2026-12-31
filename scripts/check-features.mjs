// Exercise build-time web compositions in disposable copies of the shipping package.
import {execFileSync} from 'node:child_process';
import {existsSync,symlinkSync,globSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const bridge='features-web.tsx';
const checks=['architecture','workspace','picker','connection','recovery','desktop-view','clipboard','input-session','viewer']
 .map(name=>`test/${name}.test.ts`);
const entries=cwd=>globSync('features/*/web.tsx',{cwd}).sort();

// Deliberately narrow fixture: one named import and one slots property per line.
// Match the local binding, not a component name guessed from the folder.
function contributions(lines,paths){
 const start=lines.findIndex(line=>/^\s*const\s+slots\s*:\s*Slots\s*=\s*\{\s*$/.test(line));
 const end=lines.findIndex((line,i)=>i>start&&/^\s*};?\s*$/.test(line));
 if(start<0||end<0)throw Error(`Missing slots fixture in ${bridge}`);
 const found=new Map();
 const registrations=new Map();
 for(let i=start+1;i<end;i++){
  const line=lines[i].trim();
  if(!line||line.startsWith('//'))continue;
  const binding=line.match(/^(?:\w+\s*:\s*)?(\w+)\s*,?$/)?.[1];
  if(!binding||registrations.has(binding))throw Error(`Unsupported or duplicate slots registration: ${line}`);
  registrations.set(binding,i);
 }
 for(const [index,line] of lines.entries()){
  const match=line.match(/^\s*import\s*\{\s*(\w+)(?:\s+as\s+(\w+))?\s*}\s*from\s*['"]\.\/(features\/([^/]+)\/web\.tsx)['"];?\s*$/);
  if(!match)continue;
  const [,component,alias,path,folder]=match;
  if(!paths.includes(path)||found.has(path))throw Error(`Unexpected or duplicate import: ${path}`);
  const binding=alias??component;
  const registration=registrations.get(binding);
  if(registration===undefined)throw Error(`Missing unique slots registration for ${binding}`);
  registrations.delete(binding);
  found.set(path,{folder,importLine:index,registration});
 }
 if(registrations.size)throw Error(`Missing feature imports for: ${[...registrations.keys()].join(', ')}`);
 for(const path of paths)if(!found.has(path))throw Error(`Missing named import for ${path} in ${bridge}`);
 return [...found.values()];
}

const paths=entries(root);
if(!paths.length||paths.length>6)throw Error(`Expected 1–6 web contributions, got ${paths.length}; review the matrix budget (64 builds)`);
const temp=mkdtempSync(join(tmpdir(),'pibot-slots-'));
try{
 const [{filename}]=JSON.parse(execFileSync('npm',['pack','--ignore-scripts','--json','--pack-destination',temp],{cwd:root,encoding:'utf8'}));
 function unpack(mask){
  const cwd=join(temp,String(mask));mkdirSync(cwd);
  execFileSync('tar',['-xzf',join(temp,filename),'--strip-components=1'],{cwd});
  return cwd;
 }
 const intact=unpack(0);
 const shipped=entries(intact);
 for(const path of shipped)if(!paths.includes(path))throw Error(`Unexpected packaged contribution: ${path}`);
 for(const path of paths)if(!shipped.includes(path))throw Error(`Missing packaged contribution: ${path}`);
 for(const path of new Set([...checks,...globSync(['test/*.test.ts','features/*/tests/*.test.ts'],{cwd:root})])){
  if(!readFileSync(join(intact,path),'utf8').trim())throw Error(`Empty packaged test: ${path}`);
 }
 // Remove a whole cross-facet feature, not just its UI. Strip registration
 // lines only in the explicit bridge allowlist; never rewrite core or tests.
 const modules=[join(root,'node_modules'),join(root,'../node_modules')].find(dir=>
  existsSync(join(dir,'typescript/bin/tsc'))&&existsSync(join(dir,'@earendil-works/pi-roam/package.json')));
 if(!modules)throw Error('Use the pinned host and TypeScript from .github/ci');
 const legacy=new Set(['browser','previews']);
 const features=globSync('features/*',{cwd:root,withFileTypes:true}).filter(entry=>entry.isDirectory())
  .map(entry=>entry.name).filter(name=>!legacy.has(name)&&!paths.includes(`features/${name}/web.tsx`));
 for(const name of features){
  if(!/^[a-z][a-z0-9-]*$/.test(name))throw Error(`Invalid feature folder: ${name}`);
  const reduced=unpack(`without-${name}`);
  rmSync(join(reduced,'features',name),{recursive:true});
  let removed=0;
  for(const file of ['features-contract.ts','features-server.ts','features-worker.ts','features-actions.ts','features-adapter.ts',bridge]){
   const path=join(reduced,file);
   const lines=readFileSync(path,'utf8').split('\n');
   const kept=lines.filter(line=>!line.endsWith(`// @feature ${name}`));
   removed+=lines.length-kept.length;
   writeFileSync(path,kept.join('\n'));
  }
  if(!removed)throw Error(`No bridge registrations for ${name}`);
  console.log('Removed feature:',name);
  const options={cwd:reduced,stdio:'inherit'};
  const link=join(reduced,'node_modules');
  symlinkSync(modules,link,'dir');
  try{execFileSync(process.execPath,[join(modules,'typescript/bin/tsc'),'--project','tsconfig.json','--strict','--noEmit'],options)}
  finally{rmSync(link)}
  execFileSync('pi-roam',['plugin','check','.'],options);
  execFileSync('npm',['test'],options);
 }
 const lines=readFileSync(join(intact,bridge),'utf8').split('\n');
 const slots=contributions(lines,shipped);
 for(let mask=0;mask<2**slots.length;mask++){
  const cwd=mask===0?intact:unpack(mask);
  const removed=new Set(),enabled=[];
  for(const [index,{folder,importLine,registration}] of slots.entries()){
   if(mask&(1<<index)){
    rmSync(join(cwd,'features',folder),{recursive:true});
    removed.add(importLine);removed.add(registration);
   }else enabled.push(folder);
  }
  if(mask)writeFileSync(join(cwd,bridge),lines.filter((_,i)=>!removed.has(i)).join('\n'));
  console.log('Enabled:',enabled.join(', ')||'core only');
  const options={cwd,stdio:'inherit'};
  execFileSync('pi-roam',['plugin','check','.'],options);
  if(mask===0)execFileSync('npm',['test'],options);
  else execFileSync(process.execPath,['--test','--test-timeout=5000',...checks],options);
 }
}finally{rmSync(temp,{recursive:true,force:true})}
