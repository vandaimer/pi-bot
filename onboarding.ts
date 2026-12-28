import {hostIssue} from './host.ts';
import {qemuStatus} from './qemu.ts';
import {randomUUID} from 'node:crypto';
import {accessSync,constants,lstatSync,mkdirSync,readdirSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {metadata,fingerprint,identity,paths,privateRoot,readBinding,validRef,validSession} from './binding.ts';

// Keep CLI setup and owner UI on the same exclusive, consent-first commit path.
export function grantAccess(session:string,ref:string,config=paths(),expected?:string){
 if(hostIssue())throw Error('Requires a Linux Pi server');
 const {root,cliPath,stateDir}=config;
 if(!validSession(session)||!validRef(ref)||!statSync(cliPath).isFile())throw Error('Invalid target');
 accessSync(cliPath,constants.X_OK);
 if(['space-pin.json','space-consent.json'].some(file=>exists(join(root,file))))throw Error('Binding already exists');
 if(qemuStatus(stateDir,ref)!=='ready'||['space-pin.json','space-consent.json'].some(file=>exists(join(root,'..',file))))throw Error('Missing VM runtime or existing legacy controller');
 const hash=identity(stateDir,ref);
 if(!hash||(expected!==undefined&&expected!==hash))throw Error('Space changed');
 const raw=JSON.stringify({session,ref,hash,generation:randomUUID()})+'\n';
 mkdirSync(root,{recursive:true,mode:0o700});privateRoot(root);
 const options={flag:'wx',mode:0o600};
 writeFileSync(join(root,'space-consent.json'),raw,options);
 writeFileSync(join(root,'space-pin.json'),raw,options);
}
function exists(file:string){
 try{lstatSync(file);return true}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return false;throw e}
}
export function onboarding(config=paths(),now=Date.now){
 const {root,stateDir}=config;
 function discover(){
  const spaces:{ref:string,hash:string}[]=[];
  const issue=hostIssue();if(issue)return {state:issue,spaces};
  try{
   if(exists(root))privateRoot(root);
   if(['space-pin.json','space-consent.json'].some(f=>exists(join(root,f))||exists(join(root,'..',f))))return {state:'existing',spaces};
   if(!config.cliPath)return {state:'cliMissing',spaces};
  }catch{return {state:'setup',spaces}}
  let records=false;
  const unavailable:{ref:string,reason:'creating'|'starting'|'stopped'|'runtime'|'inactive'|'unverified'|'unknown'}[]=[];
  try{
   for(const name of readdirSync(stateDir).sort()){
    if(!name.endsWith('.json'))continue;
    records=true;
    const ref='local:'+name.slice(0,-5);if(!validRef(ref))continue;
    try{
     const m=metadata(stateDir,ref);
     if(m.name!==ref.slice(6)||m.runtime_type!=='qemu'||m.os_type!=='linux'||m.host!=='127.0.0.1')continue;
     const hash=fingerprint(m,ref);
     if(!hash){
      const reason=m.status==='creating'?'creating':m.status==='starting'||m.status==='booting'?'starting':m.status==='stopped'||m.status==='offline'?'stopped':'unknown';
      unavailable.push({ref,reason});continue;
     }
     const reason=qemuStatus(stateDir,ref);
     if(reason!=='ready'){unavailable.push({ref,reason});continue}
     spaces.push({ref,hash});
    }catch{/* skip unreadable, invalid or linked metadata */}
   }
  }catch(e){return {state:(e as NodeJS.ErrnoException).code==='ENOENT'?'empty':'setup',spaces}}
  return {state:spaces.length?'choose':unavailable.length?'waiting':records?'incompatible':'empty',spaces,unavailable};
 }
 // A choice is valid only for this process and this exact VM. Authorization
 // consumes the entire set, including choices displayed by another open tab.
 const offers=new Map<string,{hash:string,ticket:string,expires:number}>();
 function list(){
  const {state,spaces,unavailable}=discover();
  const available=new Set(spaces.map(x=>x.ref));
  for(const key of offers.keys())if(!available.has(key))offers.delete(key);
  return {state,unavailable:unavailable??[],spaces:spaces.map(({ref,hash})=>{
   let offer=offers.get(ref);
   if(!offer||offer.hash!==hash||offer.expires<=now()){
    offer={hash,ticket:randomUUID(),expires:now()+300_000};offers.set(ref,offer);
   }
   return {ref,ticket:offer.ticket};
  })};
 }
 let pending=false;
 async function connect(ref:string,ticket:string,consent:boolean,create:()=>Promise<string>){
  const offer=offers.get(ref);
  if(pending||!consent||!offer||offer.ticket!==ticket)return '';
  offers.clear();
  const ready=()=>offer.expires>now()&&discover().spaces.some(x=>x.ref===ref&&x.hash===offer.hash);
  if(!ready())return '';
  pending=true;
  try{
   const session=await create();
   if(!ready())return '';
   grantAccess(session,ref,config,offer.hash);return session;
  }catch{return ''}finally{offers.clear();pending=false}
 }
 function revoke(session:string,generation:string){
  const pin=readBinding(config);
  if(!pin.session||pin.session!==session||pin.generation!==generation)return false;
  offers.clear();
  try{
   unlinkSync(join(root,'space-pin.json'));
   unlinkSync(join(root,'space-consent.json'));return true;
  }catch{return false}
 }
 return {list,connect,revoke};
}
