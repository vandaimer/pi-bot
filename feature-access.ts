import type {Ctx,PiRoamPrincipal} from '@earendil-works/pi-roam/v1';
import type {runtime} from './runtime.ts';
import type {policy} from './adapter.ts';
import {empty,type Job} from './gate.ts';

type Context=Ctx<PiRoamPrincipal>;
type Current={app:ReturnType<typeof runtime>;pin:ReturnType<typeof policy>;disposed:boolean};
export type FeatureAccess=ReturnType<typeof featureAccess>;

// Give features a revocable gate, never the runtime, raw CLI or consent mutators.
export function featureAccess(current:()=>Current,check:(ctx:Context)=>Promise<string>){
 async function live(session:string,ctx:Context,force=false){
  const {pin,app,disposed}=current();
  if(disposed||session!==pin.session||await check(ctx)!=='live'||app!==current().app)return false;
  await pin.refresh(force);
  const now=current();
  if(now.disposed||now.app!==app||ctx.abortSignal?.aborted)return false;
  // status() also invalidates the interval and aborts active work on a failed pin.
  const state=app.agent.status(session).state;
  return state==='enabled'||state==='stopped';
 }
 async function acquire(session:string,ctx:Context,force=true){
  const {app}=current(),same=app.agent.interval();
  if(!await live(session,ctx,force)||app!==current().app||!same())return;
  const status=app.agent.status(session);
  const state=status.state==='enabled'&&status.activity==='busy'?'busy':status.state;
  const valid=()=>state==='enabled'&&!current().disposed&&app===current().app&&same()&&
   !ctx.abortSignal?.aborted&&app.agent.status(session).state==='enabled';
  return {state,valid,run:async(job:Job)=>valid()?app.run(session,job,ctx.abortSignal):empty('revoked')};
 }
 return {acquire,live,bound:(session:string)=>!current().disposed&&!!session&&session===current().pin.session};
}
