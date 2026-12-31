import {resolveSent,attachmentBytes} from './features-server.ts';
import {MachineConnections} from '@earendil-works/pi-roam/v1/server/environments';
import {ThisDevice,type MachineId} from '@earendil-works/pi-roam/v1/environments';
import {INPUT_ENTRY} from '@earendil-works/pi-roam/v1/harness';
import {withTicks,callerKeyOf,type ThingId} from '@earendil-works/pi-roam/v1';
import {pluginFile} from '@earendil-works/chord/plugins';
import {choice} from './choice.ts';
import {allow,contribute,untilAborted,constant,defineFacet,deny} from '@earendil-works/pi-roam/v1';
import {switchesValue} from '@earendil-works/pi-roam/v1/harness';
import {sessionOf,type SessionId,type Ctx,type PiRoamPrincipal} from '@earendil-works/pi-roam/v1';
import {SessionRemoved} from '@earendil-works/pi-roam/v1/server/sessions';
import {recovery,sessionFence} from './recovery.ts';
import {AgentConversation,SessionWorkspace} from '@earendil-works/pi-roam/v1/sessions';
import {onboarding} from './onboarding.ts';
import {admitOwner,Things,makeWorkspace} from '@earendil-works/pi-roam/v1/server';
import {serveToolSwitches} from '@earendil-works/pi-roam/v1/server/harness';
import {claims,attachments,previewCards,setup,preview,live,desktop,controls,space,Tools,names} from './contract.ts';
import {pibot} from './plugin.ts';
import {execute,policy,spaceRef} from './adapter.ts';
import {runtime} from './runtime.ts';
const switches=pibot.thingValue(Tools,'switches',switchesValue(names));
export default defineFacet(host=>{
 serveToolSwitches(host,Tools,names,switches);
 const wizard=onboarding();
 let pin=policy(pluginFile('desktop.mjs')),saved=choice(),app=runtime(pin,execute,saved),disposed=false;
 const fence=sessionFence();
 fence.remember(pin.session);
 function reload(){
  app.dispose();pin=policy(pluginFile('desktop.mjs'));saved=choice();app=runtime(pin,execute,saved);fence.remember(pin.session);
 }
 const sessions=recovery(()=>disposed?undefined:pin,(session,generation)=>{
  // Do not automatically unlink a missing, unsafe or unrelated consent file.
  // A confirmed removal still invalidates all capabilities of this runtime.
  if(saved.read()===null||!wizard.revoke(session,generation)){app.dispose();return false}
  reload();return true;
 });
 function check(ctx:Ctx<PiRoamPrincipal>){
  return sessions.check(async session=>{
   const things=await ctx.get(Things,{});
   return things.archivedOf({workspaces:[session as SessionId]},ctx);
  },ctx.abortSignal);
 }
 async function inspect(ctx:Ctx<PiRoamPrincipal>){
  const start=pin,status=await check(ctx);
  if(!pin.session)return wizard.list();
  if(status==='live')await start.refresh();
  const availability=start!==pin?'unchecked':status==='live'?pin.status():status;
  const state=availability==='ready'?'bound':availability;
  return {state,ref:spaceRef,generation:pin.generation,session:pin.session as SessionId,spaces:[]};
 }
 host.serve(setup,()=>({inspect:(_,ctx)=>inspect(ctx),revoke:async({session,generation},ctx)=>{
  if(disposed||ctx.principal?.kind!=='person'||session!==pin.session||generation!==pin.generation||!wizard.revoke(session,generation))return {state:'revokeFailed',spaces:[]};
  reload();return inspect(ctx);
 },connect:async({ref,ticket,consent},ctx)=>{
  const who=ctx.principal;
  if(disposed||pin.session||who?.kind!=='person')return inspect(ctx);
  const session=await wizard.connect(ref,ticket,consent==='persistent-agent-access',async()=>{
   const things=await ctx.get(Things,{});
   const made=await makeWorkspace(things,SessionWorkspace,{workspace:await things.pi({},ctx),name:'PiBot · '+ref.slice(6),
    input:{shared:false,location:null,nameFromFirstMessage:false},by:{kind:'person',person:who.person}},ctx);
   const created=sessionOf(made.workspace);
   fence.remember(created);
   if(disposed||ctx.abortSignal?.aborted)throw Error('Cancelled');
   return created;
  },()=>!disposed&&!ctx.abortSignal?.aborted);
  if(!session||disposed)return {state:'failed',spaces:[]};
  reload();return inspect(ctx);
 }}),{admit:admitOwner,untraced:true});
 contribute(host,pibot.id('preview-lifetime'),self=>{
  self.contribute(SessionRemoved,async session=>{wizard.sessionRemoved(session);sessions.removed(session)});
  self.onLive(async ctx=>{try{await untilAborted(ctx)}finally{disposed=true;app.dispose()}});
 });
 host.serve(preview,(_params,_principal,{session})=>({forward:(args,ctx)=>app.forward(session,args,ctx.abortSignal)}),
  {admit:(_params,p)=>constant(p.kind==='worker'?allow({session:p.session}):deny('Worker only')),untraced:true});
 host.serve(previewCards,()=>({
  binding:async({session},ctx)=>{
   const bound=pin;
   if(disposed||session!==bound.session||await check(ctx)!=='live'||bound!==pin)return '';
   return bound.generation;
  },
  manage:({session,generation,action,id},ctx)=>
   app.previewCards(session,generation,action,id,async()=>await check(ctx)==='live',ctx.abortSignal)
 }),{admit:admitOwner,untraced:true});
 host.serve(live,()=>({frame:async({session})=>{
  const active=app,bound=pin;
  if(session!==bound.session)return {data:'',issue:'access'};
  await bound.refresh();
  if(active!==app)return {data:'',issue:'access'};
  const data=await active.panel.frame(session,bound.refresh);
  return {data,issue:data?'':active.panel.issue(session)};
 },input:async({session,key,body})=>app.panel.input(session,key,body),
  clipboard:({session,key,op,text})=>app.panel.clipboard(session,key,op,text)}),{admit:admitOwner,untraced:true});
 host.serve(desktop,()=>({open:async({session})=>{const active=app;if(session===pin.session)await pin.refresh(true);return active.show(session)}}),{admit:admitOwner,untraced:true});
 host.serve(controls,()=>({access:({session,op,nonce},ctx)=>app.access(session,op,nonce,ctx.abortSignal)}),{admit:admitOwner,untraced:true});
 let importing=false;
 host.serve(attachments,(_params,_principal,{session},self)=>{
  const keep=self.registry(MachineConnections);
  return {send:async({ticket},ctx)=>{
   const active=app,same=active.agent.interval(),denied={state:'attachment_unavailable'};
   const valid=()=>!disposed&&active===app&&same()&&!ctx.abortSignal?.aborted&&active.agent.status(session).state==='enabled';
   if(session!==pin.session)return denied;
   if(importing)return {state:'busy'};
   importing=true;
   try{
    if(await check(ctx)!=='live')return denied;
    await pin.refresh(true);
    const status=active.agent.status(session);
    if(status.state!=='enabled')return {state:status.state};
    if(status.activity==='busy')return {state:'busy'};
    if(!valid())return denied;
    const {source}=await (await ctx.get(claims,{session})).take({ticket},ctx);
    if(!source||!valid())return denied;
    const feed=withTicks(await ctx.get(AgentConversation,{session,conversation:source.conversation}),'read');
    if(!feed||!valid())return denied;
    const sent=await resolveSent(source,feed.view.value,max=>feed.entries({limit:50,order:'descending',
     maxEntry:max as import('@earendil-works/pi-durable').EntryId|undefined},ctx),INPUT_ENTRY);
    if(!sent||!valid())return denied;
    const {machine,path}=sent;
    const things=await ctx.get(Things,{});
    const answer=await things.answerOf({workspace:session,thing:machine as ThingId,callerKey:callerKeyOf({kind:'server'})},ctx);
    if(answer?.kind!==ThisDevice.name||!valid())return denied;
    const at=await keep.value.reach(machine as MachineId,answer.kind,ctx);
    if(!at||!valid())return denied;
    const file=await attachmentBytes(at.uploads,session,path,ctx.abortSignal??new AbortController().signal);
    if(!valid())return denied;
    const {state,data}=await active.run(session,{kind:'upload',...file},ctx.abortSignal);
    return data&&valid()?{state,guestPath:data}:{state:data?'revoked':state};
   }catch{return denied}finally{importing=false}
  }};
 },{admit:(_params,p)=>constant(p.kind==='worker'?allow({session:p.session}):deny('Worker only')),untraced:true});
 host.serve(space,(_params,_principal,{session})=>({
  status:async()=>{if(session===pin.session)await pin.refresh();return fence.status(session,app.agent.status(session))},
  screen:async(_,ctx)=>{const {state,data}=await app.run(session,{kind:'screen'},ctx.abortSignal);return {state,data}},
  browser:async({url},ctx)=>{
   const {state,exitCode,stdout,stderr}=await app.run(session,{kind:'browser',url},ctx.abortSignal);
   return {state,exitCode,stdout,stderr};
  },
  act:async(args,ctx)=>{const {state,exitCode,stdout,stderr}=await app.run(session,{kind:'act',...args},ctx.abortSignal);return {state,exitCode,stdout,stderr}},
 }),{admit:(_params,p)=>constant(p.kind==='worker'?allow({session:p.session}):deny('Worker only')),untraced:true});
});
