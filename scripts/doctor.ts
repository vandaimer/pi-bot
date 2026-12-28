import {execFlag} from '../cua-cli.ts';
import {hostIssue} from '../host.ts';
import {accessSync,constants,lstatSync,statSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {checkSpace} from '../inventory.ts';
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
export async function doctor(ref?:string){
 const config=paths(),{root,cliPath,stateDir}=config;
 const [major,minor,patch]=process.versions.node.split('.').map(Number);
 let passed=true;
 function check(ok:boolean,label:string,hint:string){
  if(!ok)passed=false;
  console.log(ok?`OK: ${label}`:`FAIL: ${label}. ${hint}`);
 }
 if(hostIssue()){check(false,'POSIX host required','Run Pi Roam and Cua on the same host. An Ubuntu guest alone is not enough.');return false}
 check(major>26||major===26&&(minor>15||minor===15&&patch>=1),'Node.js 26.15.1+','Upgrade Node.js.');
 check((process.env.PATH??'').split(':').some(dir=>isAbsolute(dir)&&executable(join(dir,'pi-roam'))),'Pi Roam executable','Check PATH and Pi Roam installation.');
 check(executable(cliPath),'Cua Spaces executable','Install cua in ~/.local/bin or on the Pi server PATH. Check ownership and execute permissions.');
 if(executable(cliPath))check(!!await execFlag(cliPath,config.home),'Cua sb exec supports stdin and --cwd','Check cua sb exec --help. Update the CLI used by Pi Roam; desktop access alone does not establish command support.');
 let bound=false,verified=false;
 try{
  if(present(root)){
   privateRoot(root);
   bound=present(join(root,'space-pin.json'))||present(join(root,'space-consent.json'));
  }
  if(bound){
   const pin=readBinding();
   verified=pin.match()&&await checkSpace(config,pin.ref)==='ready'&&pin.match()&&(!ref||pin.ref===ref);
   check(verified,'Existing binding matches metadata and runtime','Check the original Space, consent and permissions. Do not replace the Space or overwrite the binding.');
   console.log('Existing state: do not bind again. Check status in the original session.');
  }else console.log('No binding found. Check separately for older controllers.');
 }catch{check(false,'Private binding directory','Verify ownership, directory type and mode 0700.');}
 if(ref&&!verified){
  let ready=false;
  try{ready=!!identity(stateDir,ref)&&await checkSpace(config,ref)==='ready'}catch{}
  check(ready,'Local Linux VM ready in Cua','Check the Space name, account and running state. Do not edit metadata.');
 }else if(!bound)console.log('Space not checked. Run doctor local:NAME to check its metadata.');
 console.log('Not checked: external tool versions, guest connectivity, desktop and session permissions.');
 return passed;
}
