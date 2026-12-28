import {randomInt} from 'node:crypto';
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
export type Entry={guest:number,url:string,expiresAt:string};
export type Operation={action:'open'|'list'|'close',port?:number};
export type ForwardResult={state:string,links:Entry[]};
export type Handle={ready:Promise<boolean>,stop:()=>void,ended:Promise<void>};
// Do not follow redirects, forward cookies, use a proxy or return any guest response content.
export function checkHttp(local:number,signal:AbortSignal){
 return new Promise<boolean>(resolve=>{
  const req=request({host,port:local,path:'/',method:'HEAD',signal,agent:false},res=>{
   const code=res.statusCode??0;res.destroy();resolve(code>=200&&code<500);
  });
  const timer=setTimeout(()=>req.destroy(),1200);
  req.once('close',()=>{clearTimeout(timer);resolve(false)});req.once('error',()=>resolve(false));req.end();
 });
}
type Tunnel={handle:Handle,local:number,link:Entry,cancel:AbortController,expires:number,live:boolean,timer:ReturnType<typeof setTimeout>};

// Read live adapter values at use time, not when this module is loaded.
export function previewServer(target:{readonly cliPath:string,readonly spaceRef:string}){
 function forwardPlan(guest:number,local:number,ref=target.spaceRef){
  if(!validRef(ref))throw Error('No local Space');
  if(!allowed(guest)||!Number.isInteger(local)||local<49152||local>65535)throw Error('Invalid preview port');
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
  const child=require('node:child_process').spawn(process.argv[1],process.argv.slice(2),{stdio:['ignore','inherit','ignore']});
  let stopping=false;
  function stop(){if(stopping)return;stopping=true;child.kill('SIGINT');setTimeout(()=>child.kill('SIGKILL'),3000).unref()}
  process.on('SIGINT',stop);process.on('SIGTERM',stop);
  process.stdin.on('end',stop);process.stdin.resume();setTimeout(stop,3600000).unref();
  child.once('error',()=>process.exit(1));child.once('close',()=>process.exit());`;
  const child=spawn(process.execPath,['--input-type=commonjs','-e',watchdog,target.cliPath,...forwardPlan(guest,local)],{cwd:home,shell:false,stdio:['pipe','pipe','ignore'],env:cuaEnv(home)});
  child.stdin.on('error',()=>{});
  let done=false,stopping=false,buf='';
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
  return {ready:ready.promise,ended:ended.promise,stop};
 }
 function previews(bound:string,status:(session:string)=>{state:string},start=launch,probe=checkHttp,portNumber=()=>randomInt(49152,65536),lifetime=ttl){
  const active=new Map<number,Tunnel>();let closed=false;
  function access(s:string){
   if(!bound||s!==bound)return 'disabled';
   if(closed)return 'unavailable';
   let state='unavailable';
   try{state=status(s).state}catch{}
   if(state!=='enabled')revoke();
   else for(const t of active.values())if(Date.now()>=t.expires)drop(t);
   return state==='stopped'?'manual_control':state;
  }
  function drop(t:Tunnel){
   if(t.cancel.signal.aborted)return;
   // Reserve the slot until the child actually exits, even across a quick hand-back.
   t.live=false;clearTimeout(t.timer);t.cancel.abort();t.handle.stop();
  }
  function revoke(){for(const t of active.values())drop(t)}
  function dispose(){closed=true;revoke();clearInterval(watch)}
  const watch=setInterval(()=>{if(active.size)access(bound)},1000);watch.unref();
  function result(state:string,links:Entry[]=[]):ForwardResult{return {state,links}}
  async function open(s:string,guest:number,signal?:AbortSignal):Promise<ForwardResult>{
   const local=portNumber(),expires=Date.now()+lifetime;
   const handle=start(guest,local);
   const link={guest,url:`http://${host}:${local}/`,expiresAt:new Date(expires).toISOString()};
   const t:Tunnel={handle,local,link,expires,cancel:new AbortController(),live:false,timer:setTimeout(()=>drop(t),lifetime)};
   t.timer.unref();active.set(guest,t);
   void handle.ended.then(()=>{
    active.delete(guest);clearTimeout(t.timer);t.live=false;t.cancel.abort();
   });
   // The caller owns only this pending launch, never a published tunnel.
   const cancelled=Promise.withResolvers<boolean>();
   function cancel(){drop(t);cancelled.resolve(false)}
   signal?.addEventListener('abort',cancel,{once:true});
   if(signal?.aborted)cancel();
   const wait=(work:Promise<boolean>)=>signal?Promise.race([work,cancelled.promise]):work;
   try{
    if(!await wait(handle.ready))return result(t.cancel.signal.aborted?'revoked':'forward_failed');
    for(let i=0;i<3;i++){
     if(access(s)!=='enabled'||t.cancel.signal.aborted)return result('revoked');
     const ok=await wait(probe(local,t.cancel.signal));
     if(access(s)!=='enabled'||t.cancel.signal.aborted)return result('revoked');
     if(ok){t.live=true;return result('ready',[link])}
     if(i<2)await delay(200,undefined,{signal:t.cancel.signal});
    }
    return result('http_unavailable');
   }catch{return result(t.cancel.signal.aborted?'revoked':'forward_failed')}
   finally{signal?.removeEventListener('abort',cancel);if(!t.live)drop(t)}
  }
  async function run(s:string,{action,port}:Operation,signal?:AbortSignal):Promise<ForwardResult>{
   if(signal?.aborted)return result('revoked');
   const state=access(s);if(state!=='enabled')return result(state);
   if(action==='list')return result('listed',[...active.values()].filter(t=>t.live).map(t=>t.link));
   if(port===undefined||!allowed(port))return result('unsupported_port');
   const old=active.get(port);
   if(action==='close'){
    if(!old)return result('not_open');drop(old);
    return result(await Promise.race([old.handle.ended.then(()=>'closed'),delay(1800,'closing',{ref:false})]));
   }
   if(action!=='open')return result('invalid_action');
   if(old){
    if(old.cancel.signal.aborted)return result('closing');
    if(!old.live)return result('opening');
    // Cancel just this recheck, not the shared link.
    const check=signal?AbortSignal.any([signal,old.cancel.signal]):old.cancel.signal;
    const ok=await probe(old.local,check).catch(()=>false);
    if(access(s)!=='enabled'||old.cancel.signal.aborted){drop(old);return result('revoked')}
    if(signal?.aborted)return result('revoked');
    if(!ok){drop(old);return result('http_unavailable')}
    return result('ready',[old.link]);
   }
   if(active.size>=3)return result('limit');
   try{return await open(s,port,signal)}catch{return result('forward_failed')}
  }
  return {run,revoke,dispose};
 }
 return {forwardPlan,confirmed,launch,previews};
}
