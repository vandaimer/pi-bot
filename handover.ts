import {stream} from './stream.ts';
import type {gate} from './gate.ts';
export function handover(agent:ReturnType<typeof gate>,start=stream){
 let feed:ReturnType<typeof stream>|undefined;
 // A side panel and the full app may observe at once; share the in-flight
 // frame, never a cached screenshot or a manual input lease.
 let pending:{feed:ReturnType<typeof stream>,frame:Promise<string>}|undefined;
 function revoke(){
  pending=undefined;
  const old=feed;feed=undefined;
  old?.release();old?.close();
 }
 function observe(v:ReturnType<typeof agent.status>){
  // An unrelated session must neither acquire nor interrupt the owner's lease.
  if(v.state==='unavailable')revoke();
  if(v.state==='enabled')feed?.release();
  return v.state==='stopped'||v.state==='enabled';
 }
 function manual(s:string){
  const v=agent.status(s);observe(v);
  return v.state==='stopped'&&v.activity==='idle'&&feed&&!feed.closed?feed:undefined;
 }
 return {
  revoke,
  access(s:string,op:string,nonce:string){
   const v=agent.access(s,op,nonce);observe(v);return v;
  },
  issue(s:string){return observe(agent.status(s))?feed?.issue||'helper':'access'},
  async frame(s:string){
   if(!observe(agent.status(s)))return '';
   try{
    if(!feed||feed.closed)feed=start();
    const current=feed;
    if(pending?.feed!==current)pending={feed:current,frame:current.frame()};
    const request=pending;
    let frame='';
    try{frame=await request.frame}finally{if(pending===request)pending=undefined}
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
