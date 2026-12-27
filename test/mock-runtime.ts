// Setup tests and CLI subprocesses only. Refuse non-fixture homes.
import {registerHooks} from 'node:module';
const target=new URL('../qemu.ts',import.meta.url).href;
registerHooks({load(url,ctx,next){
 if(url!==target)return next(url,ctx);
 return {shortCircuit:true,format:'module',source:`
  import {existsSync,readFileSync} from 'node:fs';
  import {join,basename,dirname} from 'node:path';
  import {tmpdir} from 'node:os';
  export function qemuStatus(dir,ref){
   const home=dirname(dirname(dir));
   if(dirname(home)!==tmpdir()||!basename(home).startsWith('space-setup-'))throw Error('Not a setup fixture');
   const path=join(dir,'..','vmm','qemu',ref.slice(6));
   if(!existsSync(path))return 'runtime';
   const file=join(path,'fixture');
   return existsSync(file)?readFileSync(file,'utf8'):'ready';
  }`};
}});
