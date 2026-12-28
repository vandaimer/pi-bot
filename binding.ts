import {hostIssue} from './host.ts';
import {findCua,cuaHome} from './cua-cli.ts';
import {createHash,createHmac} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';

// Importing the adapter (including in offline tests) never reads a binding.
export function paths(home=homedir(),search=home===homedir()?process.env.PATH??'':''){
 const root=join(home,'.local/share/pibot/space-v1');
 return {home,root,get cliPath(){return findCua(home,search)},stateDir:join(cuaHome(home)??join(home,'.cua'),'sandboxes')};
}
export function validSession(s:string){return typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)}
export function validRef(ref:string){return typeof ref==='string'&&/^local:[a-z][a-z0-9-]{0,62}$/.test(ref)}
// Cua 0.35.6 exposes only a reusable name as id. Keep the existing creation
// pin for Linux guests, never use these files to enumerate or infer liveness.
// Cua sandbox-core/state.rs: create_id identifies a create *attempt* and
// may be absent for pre-existing VMs. sandbox.rs mints 128-bit hex env
// tokens by default. Never export or persist the token as a PiBot field.
function noCreateId(m:Record<string,unknown>){
 return m.create_id==null||m.create_id==='';
}
function identityIssue(m:Record<string,unknown>,ref:string){
 if(!m||typeof m!=='object'||!validRef(ref)||m.name!==ref.slice(6))return 'recordMismatch';
 if(m.os_type!=='linux')return 'guestOS';
 if(m.host!=='127.0.0.1')return 'guestAddress';
 if(noCreateId(m)){
  if(typeof m.env_token!=='string'||!/^[a-f0-9]{32}$/.test(m.env_token)||/^0+$/.test(m.env_token))return 'creationId';
 }else if(typeof m.create_id!=='string'||!m.create_id.trim())return 'creationId';
 if(!(typeof m.created_at==='string'?m.created_at.trim():typeof m.created_at==='number'&&Number.isFinite(m.created_at)&&m.created_at>0))return 'creationTime';
 return '';
}
export function fingerprint(m:Record<string,unknown>,ref:string){
 if(identityIssue(m,ref))return '';
 if(noCreateId(m)){
  // Distinct domain: no existing create-id grant can silently switch modes.
  return createHmac('sha256',Buffer.from(m.env_token as string,'hex'))
   .update(JSON.stringify(['pibot:local-instance:v1',ref,m.created_at])).digest('hex');
 }
 return createHash('sha256').update(JSON.stringify([m.name,m.create_id,m.created_at])).digest('hex');
}
// Never forward filesystem errors, raw metadata or the fingerprint to the UI.
export function inspectIdentity(stateDir:string,ref:string){
 try{
  const m=metadata(stateDir,ref),reason=identityIssue(m,ref);
  return {reason,hash:reason?'':fingerprint(m,ref)} as const;
 }catch(error){
  const code=(error as NodeJS.ErrnoException).code;
  const reason=code==='ENOENT'?'recordMissing':code==='EACCES'||code==='EPERM'?'recordDenied':'recordInvalid';
  return {reason,hash:''} as const;
 }
}
export function metadata(stateDir:string,ref:string):Record<string,unknown>{
 if(!validRef(ref))throw Error('Invalid Space');
 const file=join(stateDir,ref.slice(6)+'.json');
 if(!lstatSync(file).isFile())throw Error('Invalid metadata');
 return JSON.parse(readFileSync(file,'utf8'));
}
export function identity(stateDir:string,ref:string){
 return fingerprint(metadata(stateDir,ref),ref);
}
export function privateRoot(root:string){
 const info=lstatSync(root);
 if(!info.isDirectory()||info.uid!==process.getuid!()||(info.mode&0o777)!==0o700)throw Error('Unsafe binding directory');
}
export function privateText(root:string,file:string){
 privateRoot(root);
 const path=join(root,file),info=lstatSync(path);
 if(!info.isFile()||info.uid!==process.getuid!()||(info.mode&0o777)!==0o600||info.nlink!==1||info.size>4096)throw Error('Unsafe binding file');
 return readFileSync(path,'utf8');
}
export function readBinding({root,stateDir}=paths()){
 try{
  const raw=privateText(root,'space-pin.json');
  const {session,ref,hash,generation}=JSON.parse(raw);
  if(!validSession(session)||!validRef(ref)||!validSession(generation)||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw Error();
  function status(){
   const issue=hostIssue();if(issue)return issue;
   try{
    const consent=privateText(root,'space-consent.json');
    if((consent!==raw&&consent!=='manual:'+raw)||privateText(root,'space-pin.json')!==raw||identity(stateDir,ref)!==hash)return 'unavailable';
    return 'ready';
   }catch{return 'unavailable'}
  }
  return {session:session as string,ref:ref as string,generation:generation as string,status,match:()=>status()==='ready'};
 }catch{return {session:'',ref:'',generation:'',status:()=>'unavailable',match:()=>false}}
}
