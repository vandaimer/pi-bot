import {gate,empty,type Job} from './gate.ts';
import {handover} from './handover.ts';
import {previews,type Operation} from './forward.ts';
import {ownerDesktop} from './viewer.ts';

// One lifetime for all capabilities derived from the same binding.
export function runtime(pin:{session:string,generation?:string,match:()=>boolean,refresh?:(force:boolean)=>Promise<void>|undefined},execute:Parameters<typeof gate>[2],
 consent:Parameters<typeof gate>[3]){
 let disposed=false;
 const match=()=>!disposed&&pin.match();
 function revoke(reason:'stop'|'invalid'){
  if(reason==='stop')ports.takeover();
  else{ports.revoke();panel.revoke()}
 }
 const agent:ReturnType<typeof gate>=gate(pin.session,match,async(job,signal)=>{
  // Don't wait for the next tool call or the command timeout to notice revocation.
  const watch=setInterval(()=>agent.status(pin.session),500);watch.unref();
  try{return await execute(job,signal)}finally{clearInterval(watch)}
 },consent,revoke);
 const panel=handover(agent);
 const ports=previews(pin.session,agent.status);
 const show=ownerDesktop({session:pin.session,match});
 // Keep the original runtime across awaits. Never admit an old request to
 // a replacement binding or after a takeover, even a brief one.
 async function run(session:string,job:Job,signal?:AbortSignal){
  const same=agent.interval();
  if(session===pin.session)await pin.refresh?.(true);
  if(disposed||signal?.aborted||!same())return empty('revoked');
  return agent.run(session,job,signal);
 }
 async function forward(session:string,op:Operation,signal?:AbortSignal){
  const same=agent.interval();
  if(session===pin.session)await pin.refresh?.(op.action==='open');
  if(disposed||signal?.aborted||!same())return {state:'revoked',links:[]};
  return ports.run(session,op,signal);
 }
 async function previewCards(session:string,generation:string,action:Operation['action'],id:string|undefined,live:()=>Promise<boolean>,signal?:AbortSignal){
  // A read-only owner poll can cross a desktop handoff without hiding live cards.
  const same=action==='list'?()=>true:agent.interval(),denied={state:'unavailable',cards:[]};
  if(disposed||!generation||generation!==pin.generation||!session||session!==pin.session||signal?.aborted||!await live())return denied;
  if(disposed||signal?.aborted||!same())return denied;
  await pin.refresh?.(action==='open');
  if(disposed||signal?.aborted||!same())return denied;
  return ports.previewCards(session,action,id,signal);
 }
 // A hidden panel stops polling. On resume, join the same readiness probe
 // as the first frame instead of treating an expired cache as a failed VM.
 // Takeover is immediate; handback must confirm input cleanup first.
 async function access(session:string,op:string,nonce:string,signal?:AbortSignal){
  if(op==='read'&&session===pin.session)await pin.refresh?.(false);
  return panel.access(session,op,nonce,signal,()=>pin.refresh?.(false));
 }
 function dispose(){
  disposed=true;
  agent.status(pin.session); // abort an in-flight command without changing saved consent
  ports.dispose();panel.revoke();
 }
 return {agent,panel,ports,show,dispose,run,forward,previewCards,access};
}
