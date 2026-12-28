// Owner-run local setup only. Never change Pi Roam permissions.
import {doctor} from './doctor.ts';
import {grantAccess} from '../onboarding.ts';
import {rmdirSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {paths,privateRoot,validRef,validSession} from '../binding.ts';

const usage='Usage: node scripts/setup.ts doctor [local:NAME] | bind SESSION_UUID local:NAME --grant-agent | revoke | uninstall';
const args=process.argv.slice(2),[action,session,ref,grant]=args;
const {root}=paths();
const pin=join(root,'space-pin.json'),consent=join(root,'space-consent.json');
function optional(f:()=>void){try{f();return true}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return false;throw e}}
async function setup(){
 if(action==='doctor'&&(args.length===1||args.length===2&&validRef(session))){
  if(!await doctor(session))process.exitCode=1;
 }else if(action==='bind'&&args.length===4&&validSession(session)&&validRef(ref)&&grant==='--grant-agent'){
  await grantAccess(session,ref);
  console.log('Persistent agent control granted. Restart Pi Roam to load this binding.');
 }else if(args.length===1&&(action==='revoke'||action==='uninstall')){
  if(optional(()=>privateRoot(root))){
   optional(()=>unlinkSync(pin));optional(()=>unlinkSync(consent));
   if(action==='uninstall')optional(()=>rmdirSync(root));
  }
  console.log(action==='revoke'?'Binding revoked.':'Binding directory removed. Remove the plugin separately in Pi Roam.');
 }else{console.error(usage);process.exitCode=2}
}
try{await setup()}catch{
 console.error(action==='bind'?'Binding failed. Run node scripts/setup.ts doctor local:NAME. Check for partial or existing state before retrying.':'Cleanup incomplete. Check private directory permissions and remaining files.');
 process.exitCode=1;
}
