import {randomUUID} from 'node:crypto';
import type {Command} from './contract.ts';
import type {FeatureJob} from './features-adapter.ts';
export type Job=FeatureJob|{kind:'screen'}|{kind:'browser',url:string}|({kind:'act'}&Command);
export type Reply={state:string,stdout:string,stderr:string,exitCode:number,data:string};
export function empty(state:string):Reply{return {state,stdout:'',stderr:'',exitCode:-1,data:''}}
export function gate(bound:string,match:()=>boolean,execute:(job:Job,signal:AbortSignal)=>Promise<Reply>,choice?:{read:()=>boolean|null,save:(enabled:boolean)=>void},onRevoke?:(reason:'stop'|'invalid')=>void){
 let enabled=bound?(choice?choice.read():true):null,nonce:string=randomUUID(),busy:AbortController|undefined;
 const owns=(s:string)=>Boolean(bound)&&bound===s;
 let revoking=false;
 function revoke(reason:'stop'|'invalid'){
  if(revoking)return;
  revoking=true;nonce=randomUUID();
  try{busy?.abort(reason);onRevoke?.(reason)}finally{revoking=false}
 }
 function check(){
  try{if(enabled!==null&&match()&&(!choice||choice.read()===enabled))return true}catch{}
  revoke('invalid');return false;
 }
 function setControl(value:boolean){
  try{choice?.save(value);enabled=value}catch{enabled=null}
  if(enabled!==true)revoke(enabled===false?'stop':'invalid');else nonce=randomUUID();
 }
 function status(s:string){
  if(!owns(s))return {state:'disabled',activity:''};
  const state=!check()?'unavailable':!enabled?'stopped':'enabled';
  return {state,activity:busy?'busy':'idle'};
 }
 function access(s:string,op:string,key:string){
  if(!owns(s))return {...status(s),nonce:''};
  // Taking control persists even while the VM is offline. Never rewrite a lost or replaced grant.
  if(op==='stop'&&enabled===true&&(!choice||choice.read()===true))setControl(false);
  if(op==='enable'&&enabled===false&&!busy&&nonce===key&&check())setControl(true);
  return {...status(s),nonce};
 }
 async function run(s:string,job:Job,caller?:AbortSignal){
  if(caller?.aborted)return empty('revoked');
  const {state}=status(s);if(state!=='enabled')return empty(state);
  if(busy)return empty('busy');
  const active=new AbortController();busy=active;
  const cancel=()=>active.abort('cancelled');
  caller?.addEventListener('abort',cancel,{once:true});
  // Preserve the first interruption even if a later probe recovers before
  // the child exits. Neither case proves that the operation was rolled back.
  const interrupted=()=>empty(active.signal.reason==='invalid'?'access-unverified':'revoked');
  try{
   if(caller?.aborted)return empty('revoked');
   const result=await execute(job,active.signal);
   return active.signal.aborted||status(s).state!=='enabled'?interrupted():result;
  }catch{return active.signal.aborted?interrupted():empty('transport-error')}
  finally{caller?.removeEventListener('abort',cancel);busy=undefined}
 }
 // A delayed preflight belongs to one control interval. Both stop and
 // handback rotate the nonce, even if access is enabled again on completion.
 function interval(){const started=nonce;return ()=>started===nonce}
 return {status,access,run,interval};
}
