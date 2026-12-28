// Offline preflight. Never spawn a binary, print identifiers or modify state.
import {accessSync,constants,lstatSync,statSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {qemuStatus} from '../qemu.ts';
import {identity,paths,privateRoot,readBinding} from '../binding.ts';

function executable(path:string){
 try{
  if(!statSync(path).isFile())return false;
  accessSync(path,constants.X_OK);return true;
 }catch{return false}
}
function present(path:string){
 try{lstatSync(path);return true}catch(e){
  if((e as NodeJS.ErrnoException).code==='ENOENT')return false;
  throw e;
 }
}
export function doctor(ref?:string){
 const {root,cliPath,stateDir}=paths();
 const [major,minor,patch]=process.versions.node.split('.').map(Number);
 let passed=true;
 function check(ok:boolean,label:string,hint:string){
  if(!ok)passed=false;
  console.log(ok?`OK: ${label}`:`FAIL: ${label}. ${hint}`);
 }
 if(process.platform!=='linux'){check(false,'Linux host required','Run Pi Roam and Cua on the same Linux host. An Ubuntu guest alone is not enough.');return false}
 check(major>26||major===26&&(minor>15||minor===15&&patch>=1),'Node.js 26.15.1+','Upgrade Node.js.');
 check((process.env.PATH??'').split(':').some(dir=>isAbsolute(dir)&&executable(join(dir,'pi-roam'))),'Pi Roam executable','Check PATH and Pi Roam installation.');
 check(executable('/usr/bin/timeout'),'Host timeout','Install GNU coreutils.');
 check(executable(cliPath),'Cua Spaces executable','Install cua in ~/.local/bin or on the Pi server PATH. Check ownership and execute permissions.');
 const runtime=(target:string)=>check(qemuStatus(stateDir,target)==='ready','Local QEMU process verified','Start the original Space and verify runtime access under the same Linux account.');
 let bound=false;
 try{
  if(present(root)){
   privateRoot(root);
   bound=present(join(root,'space-pin.json'))||present(join(root,'space-consent.json'));
  }
  if(bound){
   const pin=readBinding();
   check(pin.match()&&(!ref||pin.ref===ref),'Existing binding matches metadata and runtime','Check the original Space, consent and permissions. Do not replace the Space or overwrite the binding.');
   if(!ref&&pin.ref)runtime(pin.ref);
   console.log('Existing state: do not bind again. Check status in the original session.');
  }else console.log('No binding found. Check separately for older controllers.');
 }catch{check(false,'Private binding directory','Verify ownership, directory type and mode 0700.');}
 if(ref){
  let ready=false;
  try{ready=!!identity(stateDir,ref)}catch{}
  if(ready)runtime(ref);
  check(ready,'Local Linux QEMU metadata reports running','Check the Space name, account and running state. Do not edit metadata.');
 }else if(!bound)console.log('Space not checked. Run doctor local:NAME to check its metadata.');
 console.log('Offline only: versions of external tools, guest connectivity, desktop and session permissions not verified.');
 return passed;
}
