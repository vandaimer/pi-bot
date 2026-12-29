import {randomUUID} from 'node:crypto';
import {request} from 'node:http';
import {spawn} from 'node:child_process';
import {homedir} from 'node:os';
import {cuaEnv} from '../../cua-cli.ts';
import {setTimeout as delay} from 'node:timers/promises';
import {validRef} from '../../binding.ts';
import {allowed} from './ports.ts';
export {allowed};
const host='127.0.0.1';
export const ttl=60*60*1000;
export type Entry={guest:number,url:string,expiresAt:string,httpStatus?:number};
export type Operation={action:'open'|'list'|'close',port?:number};
export type ForwardResult={state:string,links:Entry[]};
export type Handle={readonly busy?:boolean,ready:Promise<boolean>,stop:()=>void,ended:Promise<void>};
// Do not follow redirects, forward cookies, use a proxy or return any guest response content.
function headStatus(local:number,signal:AbortSignal){
 return new Promise<number>(resolve=>{
  const req=request({host,port:local,path:'/',method:'HEAD',signal,agent:false},res=>{
   const code=res.statusCode??0;res.destroy();resolve(code);
  });
  const timer=setTimeout(()=>req.destroy(),1200);
  req.once('close',()=>{clearTimeout(timer);resolve(0)});req.once('error',()=>resolve(0));req.end();
 });
}
// A final HTTP response establishes reachability, not application access.
// Keep the entry identity stable across rechecks for owner actions.
function responded(reply:number|boolean,link?:Entry){
 if(typeof reply==='boolean')return reply;
 if(!Number.isInteger(reply)||reply<200||reply>599)return false;
 if(link)link.httpStatus=reply;
 return true;
}
export async function checkHttp(local:number,signal:AbortSignal){
 return responded(await headStatus(local,signal));
}
type Tunnel={id:string,handle:Handle,dropped:boolean,local:number,link:Entry,cancel:AbortController,expires:number,live:boolean,timer:ReturnType<typeof setTimeout>};

// Read live adapter values at use time, not when this module is loaded.
export function previewServer(target:{readonly cliPath:string,readonly spaceRef:string}){
 function forwardPlan(guest:number,local:number,ref=target.spaceRef){
  if(!validRef(ref))throw Error('No local Space');
  if(!allowed(guest)||!Number.isInteger(local)||(local!==guest&&(local<49152||local>65535)))throw Error('Invalid preview port');
  return ['sb','port-forward','--json',ref,`${guest}:${local}` ];
 }
 function confirmed(text:string,guest:number,local:number,ref=target.spaceRef){
  try{
   const parsed=JSON.parse(text);
   return parsed?.guest_port===guest&&validRef(ref)&&parsed.name===ref&&parsed.local_addr===`${host}:${local}`;
  }catch{return false}
 }
 function launch(guest:number,local:number):Handle{
  const home=homedir();
  // A separate Node watchdog survives a server crash and limits orphaned
  // tunnels even on systems without GNU timeout. No shell or public URL.
  const watchdog=`
  const child=require('node:child_process').spawn(process.argv[1],process.argv.slice(2),{stdio:['ignore','inherit','inherit']});
  let stopping=false;
  function stop(){if(stopping)return;stopping=true;child.kill('SIGINT');setTimeout(()=>child.kill('SIGKILL'),3000).unref()}
  process.on('SIGINT',stop);process.on('SIGTERM',stop);
  process.stdin.on('end',stop);process.stdin.resume();setTimeout(stop,3600000).unref();
  child.once('error',()=>process.exit(1));child.once('close',()=>process.exit());`;
  const child=spawn(process.execPath,['--input-type=commonjs','-e',watchdog,target.cliPath,...forwardPlan(guest,local)],{cwd:home,shell:false,stdio:['pipe','pipe','pipe'],env:cuaEnv(home)});
  child.stdin.on('error',()=>{});
  // The CLI owns the bind: don't probe an existing host service or race a
  // separate availability check. Recognize only common bind errors; discard
  // stderr, including any guest-controlled text. Unknown failures stay generic.
  let done=false,stopping=false,buf='',busy=false,tail='',remaining=8192;
  child.stderr.setEncoding('utf8');child.stderr.on('data',data=>{
   if(!remaining||busy)return;
   const text=tail+data.slice(0,remaining);remaining=Math.max(0,remaining-data.length);
   if(/EADDRINUSE|address already in use|os error 98\b|os error 48\b/i.test(text))busy=true;
   tail=text.slice(-32);
  });
  child.stderr.once('error',stop);
  const ready=Promise.withResolvers<boolean>(),ended=Promise.withResolvers<void>();
  function stop(){if(done||stopping)return;stopping=true;ready.resolve(false);child.stdin.end()}
  const timer=setTimeout(()=>{ready.resolve(false);stop()},8000);
  child.stdout.setEncoding('utf8');child.stdout.on('data',data=>{
   if(stopping||done)return;
   buf+=data;if(buf.length>8192){stop();return}
   if(confirmed(buf,guest,local)){clearTimeout(timer);ready.resolve(true)}
  });
  function finish(){done=true;clearTimeout(timer);ready.resolve(false);ended.resolve()}
  child.stdout.once('error',stop);
  child.on('error',()=>{if(child.pid===undefined)finish();else ready.resolve(false)});child.once('close',finish);
  return {ready:ready.promise,ended:ended.promise,stop,get busy(){return busy}};
 }
 function previews(bound:string,status:(session:string)=>{state:string},start=launch,
  probe:(local:number,signal:AbortSignal)=>Promise<number|boolean>=headStatus,
  // Preserve the browser Host and Origin for strict loopback servers. No
  // silent fallback to a different port or rewriting of request headers.
  portNumber=(guest:number)=>guest,lifetime=ttl){
  const active=new Map<number,Tunnel>();let closed=false,controlEpoch=0;
  function access(s:string,owner=false){
   if(!bound||s!==bound)return 'disabled';
   if(closed)return 'unavailable';
   let state='unavailable';
   try{state=status(s).state}catch{}
   if(state!=='enabled'&&state!=='stopped'){revoke();return state}
   for(const t of active.values())if(Date.now()>=t.expires||(state==='stopped'&&!t.live))drop(t);
   return state==='stopped'&&!owner?'manual_control':'enabled';
  }
  function drop(t:Tunnel){
   if(t.cancel.signal.aborted)return;
   // Reserve the slot until the child actually exits, even across a quick hand-back.
   t.dropped=true;t.live=false;clearTimeout(t.timer);t.cancel.abort();t.handle.stop();
  }
  // Only published tunnels belong to the owner. Invalidate agent rechecks
  // even when control returns before the HTTP request completes.
  function takeover(){
   controlEpoch++;
   for(const t of active.values())if(!t.live)drop(t);
  }
  function revoke(){for(const t of active.values())drop(t)}
  function dispose(){closed=true;revoke();clearInterval(watch)}
  const watch=setInterval(()=>{if(active.size)access(bound)},1000);watch.unref();
  function result(state:string,links:Entry[]=[]):ForwardResult{return {state,links}}
  async function open(s:string,guest:number,signal?:AbortSignal):Promise<ForwardResult>{
   const local=portNumber(guest),expires=Date.now()+lifetime;
   const handle=start(guest,local);
   const link={guest,url:`http://${host}:${local}/`,expiresAt:new Date(expires).toISOString()};
   const t:Tunnel={id:randomUUID(),handle,dropped:false,local,link,expires,cancel:new AbortController(),live:false,timer:setTimeout(()=>drop(t),lifetime)};
   t.timer.unref();active.set(guest,t);
   void handle.ended.then(()=>{
    active.delete(guest);clearTimeout(t.timer);t.live=false;t.cancel.abort();
   });
   // The caller owns only this pending launch, never a published tunnel.
   const cancelled=Promise.withResolvers<boolean>();
   function cancel(){drop(t);cancelled.resolve(false)}
   signal?.addEventListener('abort',cancel,{once:true});
   if(signal?.aborted)cancel();
   const wait=(work:Promise<number|boolean>)=>signal?Promise.race([work,cancelled.promise]):work;
   try{
    if(!await wait(handle.ready)){
     // A normal CLI failure also resolves ended (and aborts HTTP probes).
     if(t.dropped||signal?.aborted||access(s)!=='enabled')return result('revoked');
     return result(handle.busy?'port_in_use':'forward_failed');
    }
    for(let i=0;i<3;i++){
     if(access(s)!=='enabled'||t.cancel.signal.aborted)return result('revoked');
     const reply=await wait(probe(local,t.cancel.signal));
     if(access(s)!=='enabled'||t.cancel.signal.aborted)return result('revoked');
     if(responded(reply,link)){t.live=true;return result('ready',[link])}
     if(i<2)await delay(200,undefined,{signal:t.cancel.signal});
    }
    return result('http_unavailable');
   }catch{return result(t.cancel.signal.aborted?'revoked':'forward_failed')}
   finally{signal?.removeEventListener('abort',cancel);if(!t.live)drop(t)}
  }
  async function run(s:string,{action,port}:Operation,signal?:AbortSignal,expected?:Tunnel):Promise<ForwardResult>{
   if(signal?.aborted)return result('revoked');
   const state=access(s,!!expected);if(state!=='enabled')return result(state);
   if(action==='list')return result('listed',[...active.values()].filter(t=>t.live).map(t=>t.link));
   if(port===undefined||!allowed(port))return result('unsupported_port');
   const old=active.get(port);
   // Owner actions must not create tunnels or target a replacement on the same port.
   if(expected&&(old!==expected||!expected.live))return result('not_open');
   if(action==='close'){
    if(!old)return result('not_open');drop(old);
    return result(await Promise.race([old.handle.ended.then(()=>'closed'),delay(1800,'closing',{ref:false})]));
   }
   if(action!=='open')return result('invalid_action');
   if(old){
    if(old.cancel.signal.aborted)return result('closing');
    if(!old.live)return result('opening');
    // Cancel just this recheck, not the shared link.
    const epoch=controlEpoch;
    const check=signal?AbortSignal.any([signal,old.cancel.signal]):old.cancel.signal;
    const reply=await probe(old.local,check).catch(()=>false);
    if(access(s,!!expected)!=='enabled'||old.cancel.signal.aborted||(!expected&&epoch!==controlEpoch))return result('revoked');
    if(signal?.aborted)return result('revoked');
    if(!responded(reply,old.link)){drop(old);return result('http_unavailable')}
    return result('ready',[old.link]);
   }
   if(active.size>=3)return result('limit');
   try{return await open(s,port,signal)}catch{return result('forward_failed')}
  }
  function card({id,local,link:{guest,expiresAt,httpStatus}}:Tunnel){return {id,guest,local,expiresAt,...(httpStatus===undefined?{}:{httpStatus})}}
  async function previewCards(s:string,action:Operation['action'],id?:string,signal?:AbortSignal){
   if(signal?.aborted||access(s,true)!=='enabled')return {state:'unavailable',cards:[]};
   const live=[...active.values()].filter(t=>t.live);
   if(action==='list')return {state:'listed',cards:live.map(card)};
   const t=live.find(item=>item.id===id);
   if(!t||(action!=='open'&&action!=='close'))return {state:'not_open',cards:[]};
   const {state}=await run(s,{action,port:t.link.guest},signal,t);
   if(action==='close')return {state,cards:[]};
   if(state!=='ready'||signal?.aborted||access(s,true)!=='enabled'||!t.live)return {state:'unavailable',cards:[]};
   return {state,cards:[card(t)]};
  }
  return {run,previewCards,takeover,revoke,dispose};
 }
 return {forwardPlan,confirmed,launch,previews};
}
