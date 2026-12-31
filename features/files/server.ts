import type {EntryId} from '@earendil-works/pi-durable';
import {allow,constant,deny,type FacetHost,type PiRoamPrincipal} from '@earendil-works/pi-roam/v1';
import {Things,admitOwner} from '@earendil-works/pi-roam/v1/server';
import {AgentConversation} from '@earendil-works/pi-roam/v1/sessions';
import type {FeatureAccess} from '../../feature-access.ts';
import {claims,attachments,delivery,receipt} from './contract.ts';
import {attachmentBytes} from './attachment.ts';
import {resolveSent} from './provenance.ts';
import {MachineConnections} from '@earendil-works/pi-roam/v1/server/environments';
import {ThisDevice,type MachineId} from '@earendil-works/pi-roam/v1/environments';
import {INPUT_ENTRY} from '@earendil-works/pi-roam/v1/harness';
import {withTicks,callerKeyOf,type ThingId} from '@earendil-works/pi-roam/v1';
import {deliveries} from './delivery.ts';

export function registerFiles(host:FacetHost<PiRoamPrincipal>,access:FeatureAccess){
 const outbox=deliveries();
 host.serve(delivery,(_params,_principal,{session})=>({prepare:async({path},ctx)=>{
  const denied={state:'delivery_unavailable'};
  // No asynchronous preparation: runtime.run performs the forced probe.
  const lease=await access.acquire(session,ctx,false);
  if(!lease)return denied;
  if(!lease.valid())return {state:lease.state==='enabled'?'revoked':lease.state};
  const result=await lease.run(path===undefined?{kind:'screen'}:{kind:'download',path});
  if(result.state!=='finished')return {state:result.state};
  if(!lease.valid())return denied;
  try{return {state:'finished',receipt:outbox.put(session,path,result.data)}}catch{return denied}
 }}),{admit:(_params,p)=>constant(p.kind==='worker'?allow({session:p.session}):deny('Worker only')),untraced:true});
 host.serve(receipt,()=>({read:({session,id,index},ctx)=>
  outbox.authorizedPart(session,id,index,()=>access.live(session,ctx))
 }),{admit:admitOwner,untraced:true});
 let importing=false;
 host.serve(attachments,(_params,_principal,{session},self)=>{
  const keep=self.registry(MachineConnections);
  return {send:async({ticket},ctx)=>{
   const denied={state:'attachment_unavailable'};
   if(!access.bound(session))return denied;
   if(importing)return {state:'busy'};
   importing=true;
   try{
    const lease=await access.acquire(session,ctx);
    if(!lease)return denied;
    if(!lease.valid())return {state:lease.state==='enabled'?'revoked':lease.state};
    const {valid}=lease;
    const {source}=await (await ctx.get(claims,{session})).take({ticket},ctx);
    if(!source||!valid())return denied;
    const feed=withTicks(await ctx.get(AgentConversation,{session,conversation:source.conversation}),'read');
    if(!feed||!valid())return denied;
    const sent=await resolveSent(source,feed.view.value,max=>feed.entries({limit:50,order:'descending',
     maxEntry:max as EntryId|undefined},ctx),INPUT_ENTRY);
    if(!sent||!valid())return denied;
    const {machine,path}=sent;
    const things=await ctx.get(Things,{});
    const answer=await things.answerOf({workspace:session,thing:machine as ThingId,callerKey:callerKeyOf({kind:'server'})},ctx);
    if(answer?.kind!==ThisDevice.name||!valid())return denied;
    const at=await keep.value.reach(machine as MachineId,answer.kind,ctx);
    if(!at||!valid())return denied;
    const file=await attachmentBytes(at.uploads,session,path,ctx.abortSignal??new AbortController().signal);
    if(!valid())return denied;
    const {state,data}=await lease.run({kind:'upload',...file});
    return data&&valid()?{state,guestPath:data}:{state:data?'revoked':state};
   }catch{return denied}finally{importing=false}
  }};
 },{admit:(_params,p)=>constant(p.kind==='worker'?allow({session:p.session}):deny('Worker only')),untraced:true});
 return outbox.clear;
}
