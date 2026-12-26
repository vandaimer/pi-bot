import {choice} from './choice.ts';
import {allow,contribute,untilAborted,constant,defineFacet,deny} from '@earendil-works/pi-roam/v1';
import {switchesValue} from '@earendil-works/pi-roam/v1/harness';
import {sessionOf,type SessionId} from '@earendil-works/pi-roam/v1';
import {SessionWorkspace} from '@earendil-works/pi-roam/v1/sessions';
import {onboarding} from './onboarding.ts';
import {admitOwner,Things,makeWorkspace} from '@earendil-works/pi-roam/v1/server';
import {serveToolSwitches} from '@earendil-works/pi-roam/v1/server/harness';
import {setup,preview,live,desktop,controls,space,Tools,names} from './contract.ts';
import {pibot} from './plugin.ts';
import {execute,policy,spaceRef} from './adapter.ts';
import {runtime} from './runtime.ts';
const switches=pibot.thingValue(Tools,'switches',switchesValue(names));
export default defineFacet(host=>{
 serveToolSwitches(host,Tools,names,switches);
 const wizard=onboarding();
 let pin=policy(),app=runtime(pin,execute,choice()),disposed=false;
 function inspect(){
  if(!pin.session)return wizard.list();
  return {state:pin.match()?'bound':'unavailable',ref:spaceRef,generation:pin.generation,session:pin.session as SessionId,spaces:[]};
 }
 host.serve(setup,()=>({inspect:()=>inspect(),revoke:({session,generation},ctx)=>{
  if(disposed||ctx.principal?.kind!=='person'||session!==pin.session||generation!==pin.generation||!wizard.revoke(session,generation))return {state:'revokeFailed',spaces:[]};
  app.dispose();pin=policy();app=runtime(pin,execute,choice());return inspect();
 },connect:async({ref,ticket,consent},ctx)=>{
  const who=ctx.principal;
  if(disposed||pin.session||who?.kind!=='person')return inspect();
  const session=await wizard.connect(ref,ticket,consent==='persistent-agent-access',async()=>{
   const things=await ctx.get(Things,{});
   const made=await makeWorkspace(things,SessionWorkspace,{workspace:await things.pi({},ctx),name:'PiBot · '+ref.slice(6),
    input:{shared:false,location:null,nameFromFirstMessage:false},by:{kind:'person',person:who.person}},ctx);
   if(disposed||ctx.signal?.aborted)throw Error('Cancelled');
   return sessionOf(made.workspace);
  });
  if(!session||disposed)return {state:'failed',spaces:[]};
  app.dispose();pin=policy();app=runtime(pin,execute,choice());return inspect();
 }}),{admit:admitOwner,untraced:true});
 contribute(host,pibot.id('preview-lifetime'),self=>{
  self.onLive(async ctx=>{try{await untilAborted(ctx)}finally{disposed=true;app.dispose()}});
 });
 host.serve(preview,(_params,_principal,{session})=>({forward:args=>app.ports.run(session,args)}),
  {admit:(_params,p)=>constant(p.kind==='worker'?allow({session:p.session}):deny('Worker only')),untraced:true});
 host.serve(live,()=>({frame:({session})=>app.panel.frame(session),input:({session,key,body})=>app.panel.input(session,key,body),
  clipboard:({session,key,op,text})=>app.panel.clipboard(session,key,op,text)}),{admit:admitOwner,untraced:true});
 host.serve(desktop,()=>({open:({session})=>app.show(session)}),{admit:admitOwner,untraced:true});
 host.serve(controls,()=>({access:({session,op,nonce})=>{
   return app.panel.access(session,op,nonce);
  }}),{admit:admitOwner,untraced:true});
 host.serve(space,(_params,_principal,{session})=>({
  status:()=>app.agent.status(session),
  screen:async()=>{const {state,data}=await app.agent.run(session,{kind:'screen'});return {state,data}},
  act:async args=>{const {state,exitCode,stdout,stderr}=await app.agent.run(session,{kind:'act',...args});return {state,exitCode,stdout,stderr}},
 }),{admit:(_params,p)=>constant(p.kind==='worker'?allow({session:p.session}):deny('Worker only')),untraced:true});
});
