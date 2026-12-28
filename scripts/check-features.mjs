// Build reduced compositions in disposable copies of the shipping package.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const temp=mkdtempSync(join(tmpdir(),'pibot-slots-'));
try{
 const [{filename}]=JSON.parse(execFileSync('npm',['pack','--ignore-scripts','--json','--pack-destination',temp],{cwd:root,encoding:'utf8'}));
 const slots=[['agents','Agents'],['space-guide','SpaceGuide']];
 for(const mask of [0,1,2,3]){
  const cwd=join(temp,String(mask));mkdirSync(cwd);
  execFileSync('tar',['-xzf',join(temp,filename),'--strip-components=1'],{cwd});
  const bridge=join(cwd,'features-web.tsx');
  let lines=readFileSync(bridge,'utf8').split('\n');
  for(const [index,[folder,slot]] of slots.entries()){
   if(!(mask&(1<<index)))continue;
   rmSync(join(cwd,'features',folder),{recursive:true});
   const reduced=lines.filter(line=>!line.includes(`from './features/${folder}/`)&&!line.startsWith(` ${slot}:`));
   if(lines.length-reduced.length!==2)throw Error(`Update the removal fixture for ${slot}`);
   lines=reduced;
  }
  writeFileSync(bridge,lines.join('\n'));
  console.log('Enabled:',slots.filter((_,i)=>!(mask&(1<<i))).map(([name])=>name).join(', ')||'core only');
  execFileSync('pi-roam',['plugin','check','.'],{cwd,stdio:'inherit'});
  execFileSync(process.execPath,['--test','test/architecture.test.ts','test/workspace.test.ts','test/picker.test.ts'],{cwd});
 }
}finally{rmSync(temp,{recursive:true,force:true})}
