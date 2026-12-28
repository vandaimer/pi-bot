import {hostIssue} from './host.ts';
import {candidate,query,checkSpace} from './inventory.ts';
import {randomUUID} from 'node:crypto';
import {accessSync,constants,lstatSync,mkdirSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity,inspectIdentity,paths,privateRoot,readBinding,validRef,validSession} from './binding.ts';

// Keep CLI setup and owner UI on the same exclusive, consent-first commit path.
export async function grantAccess(session:string,ref:string,config=paths(),expected?:string,active=()=>true){
 if(hostIssue())throw Error('Unsupported consent store');
 const {root,cliPath,stateDir}=config;
 if(!validSession(session)||!validRef(ref)||!statSync(cliPath).isFile())throw Error('Invalid target');
 accessSync(cliPath,constants.X_OK);
 if(['space-pin.json','space-consent.json'].some(file=>exists(join(root,file))))throw Error('Binding already exists');
 const before=expected??identity(stateDir,ref);
 if(await checkSpace(config,ref)!=='ready'||['space-pin.json','space-consent.json'].some(file=>exists(join(root,'..',file))))throw Error('Missing VM runtime or existing legacy controller');
 const hash=identity(stateDir,ref);
 if(!active()||!hash||before!==hash)throw Error('Space changed');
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
 async function discover(){
  const spaces:{ref:string,hash:string}[]=[];
  const issue=hostIssue();if(issue)return {state:issue,spaces};
  try{
   if(exists(root))privateRoot(root);
   if(['space-pin.json','space-consent.json'].some(f=>exists(join(root,f))||exists(join(root,'..',f))))return {state:'existing',spaces};
   if(!config.cliPath)return {state:'cliMissing',spaces};
  }catch{return {state:'setup',spaces}}
  let records=false;
  const unavailable:{ref:string,reason:'creating'|'starting'|'stopped'|'unverified'|Exclude<ReturnType<typeof inspectIdentity>['reason'],''>}[]=[];
  try{
   const rows=await query(config);
   if(!Array.isArray(rows))throw Error();
   records=rows.length>0;
   const seen=new Set<string>();
   for(const row of rows){
    const vm=candidate(row);if(!vm)continue;
    const {ref,reason}=vm;
    if(seen.has(ref))throw Error('Ambiguous Space');seen.add(ref);
    if(reason!=='ready'){unavailable.push({ref,reason});continue}
    const {hash,reason:issue}=inspectIdentity(stateDir,ref);
    if(issue){unavailable.push({ref,reason:issue});continue}
    spaces.push({ref,hash});
   }
  }catch{return {state:'setup',spaces:[]}}
  return {state:spaces.length?'choose':unavailable.length?'waiting':records?'incompatible':'empty',spaces,unavailable};
 }
 // A choice is valid only for this process and this exact VM. Authorization
 // consumes the entire set, including choices displayed by another open tab.
 const offers=new Map<string,{hash:string,ticket:string,expires:number}>();
 async function list(){
  const {state,spaces,unavailable}=await discover();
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
 const removed=new Set<string>();
 function sessionRemoved(id:string){if(pending)removed.add(id)}
 async function connect(ref:string,ticket:string,consent:boolean,create:()=>Promise<string>,active=()=>true){
  const offer=offers.get(ref);
  if(pending||!consent||!offer||offer.ticket!==ticket)return '';
  offers.clear();
  pending=true;
  const valid=()=>active()&&offer.expires>now();
  try{
   if(!valid()||await checkSpace(config,ref)!=='ready'||!valid()||identity(stateDir,ref)!==offer.hash)return '';
   const session=await create();
   if(!valid())return '';
   await grantAccess(session,ref,config,offer.hash,()=>valid()&&!removed.has(session));return session;
  }catch{return ''}finally{offers.clear();removed.clear();pending=false}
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
 return {list,connect,revoke,sessionRemoved};
}
