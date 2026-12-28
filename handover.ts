import {stream} from './stream.ts';
import type {gate} from './gate.ts';
export function handover(agent:ReturnType<typeof gate>,start=stream){
 let feed:ReturnType<typeof stream>|undefined,draining:Promise<void>|undefined;
 // A side panel and the full app may observe at once; share the in-flight
 // frame, never a cached screenshot or a manual input lease.
 let pending:{feed:ReturnType<typeof stream>,frame:Promise<string>}|undefined;
 let returning=false,cancelled=false;
 function revoke(){
  cancelled=true;
  pending=undefined;
  const old=feed;feed=undefined;
  if(old){draining=old.ended;old.release();old.close()}
 }
 function observe(v:ReturnType<typeof agent.status>){
  // An unrelated session must neither acquire nor interrupt the owner's lease.
  if(v.state==='unavailable')revoke();
  if(v.state==='enabled')feed?.release();
  return v.state==='stopped'||v.state==='enabled';
 }
 function manual(s:string){
  const v=agent.status(s);observe(v);
  return !returning&&v.state==='stopped'&&v.activity==='idle'&&feed&&!feed.closed?feed:undefined;
 }
 type View=ReturnType<typeof agent.access>;
 function access(s:string,op:'read'|'stop',nonce:string):View;
 function access(s:string,op:string,nonce:string,signal?:AbortSignal,refresh?:()=>Promise<void>|undefined):View|Promise<View>;
 function access(s:string,op:string,nonce:string,signal?:AbortSignal,refresh?:()=>Promise<void>|undefined){
  function apply(action:string){const v=agent.access(s,action,nonce);observe(v);return v}
  if(op==='stop'&&returning&&agent.status(s).state==='stopped')cancelled=true;
  if(op!=='enable')return apply(op);
  const before=apply('read');
  if(returning||signal?.aborted||before.state!=='stopped'||before.activity!=='idle'||nonce!==before.nonce)return before;
  if(!feed&&!draining)return apply('enable');
  // Consent stays manual while the helper drains. A stop, disconnect,
  // invalidation or a different control interval must win over a late ACK.
  const same=agent.interval(),current=feed,exit=draining;
  returning=true;cancelled=false;
  return (async()=>{
   try{
    if(!current){await exit;return apply('read')}
    const clean=await current.handback();
    if(clean&&!cancelled&&!signal?.aborted&&same())await refresh?.();
    return apply(clean&&!cancelled&&!signal?.aborted&&same()?'enable':'read');
   }finally{if(draining===exit)draining=undefined;returning=false}
  })();
 }
 return {
  revoke,access,
  issue(s:string){return observe(agent.status(s))?feed?.issue||'helper':'access'},
  async frame(s:string,refresh?:()=>Promise<void>|undefined){
   if(!observe(agent.status(s)))return '';
   try{
    // A closing helper may still be releasing held input. Never let it
    // send releases into a new controller's desktop.
    if(feed?.closed||draining){
     const same=agent.interval(),exit=feed?.ended??draining;
     await exit;
     if(draining===exit)draining=undefined;
     if(!same()||!observe(agent.status(s)))return '';
    }
    if(!feed||feed.closed)feed=start();
    const current=feed;
    if(pending?.feed!==current)pending={feed:current,frame:current.frame()};
    const request=pending;
    let frame='';
    // Consume every probe result, including a brief outage during a long pull.
    const watch=refresh?setInterval(async()=>{
     try{await refresh()}catch{if(current===feed)revoke();return}
     if(current===feed&&pending===request)observe(agent.status(s));
    },900):undefined;
    watch?.unref();
    try{frame=await request.frame}finally{clearInterval(watch);if(pending===request)pending=undefined}
    return observe(agent.status(s))&&current===feed&&!current.closed?frame:'';
   }catch{return ''}
  },
  input(s:string,key:string,body:string){return manual(s)?.input(key,body)??''},
  async clipboard(s:string,key:string,op:'read'|'write'|'copy'|'copyTerminal',text:string){
   const current=manual(s);if(!current)return '';
   try{
    const value=await current.clipboard(key,op,text);
    return manual(s)===current&&current.owns(key)?value:'';
   }catch{return ''}
  }
 };
}
