import {request} from 'node:http';
import {allowed,type Entry} from './forward.ts';
import type {runtime} from './runtime.ts';
import {ownerDestination} from './private-access.ts';

type App=Pick<ReturnType<typeof runtime>,'forward'|'run'>;
// Use only existing same-port tunnels. Never start, retarget or extend one.
type Live=()=>Promise<boolean>;
export async function candidates(app:App,session:string,live:Live,signal?:AbortSignal){
 if(!await live()||signal?.aborted)return [];
 const result=await app.forward(session,{action:'list'},signal);
 if(result.state!=='listed'||!await live()||signal?.aborted)return [];
 return result.links.filter(({guest,url,expiresAt})=>allowed(guest)&&url===`http://127.0.0.1:${guest}/`&&Date.parse(expiresAt)>Date.now()+15000);
}

// A root HEAD can succeed even on a rejected Host. Probe only the public
// login page, without the fragment, credentials, proxy or redirect handling.
// This rules out obvious mismatches, not a malicious or replaced guest.
export function loginPage(port:number,signal?:AbortSignal){
 return new Promise<boolean>(resolve=>{
  const req=request({host:'127.0.0.1',port,path:'/_pi-roam/sign-in/owner/',method:'GET',agent:false,signal},res=>{
   const html=/^text\/html(?:;|$)/i.test(res.headers['content-type']??'');
   resolve(res.statusCode===200&&html&&!res.headers.location);res.destroy();
  });
  const timer=setTimeout(()=>req.destroy(),2000);
  req.once('close',()=>{clearTimeout(timer);resolve(false)});
  req.once('error',()=>resolve(false));req.end();
 });
}

// A fresh link goes only to the owner's untraced RPC. The shared execution
// gate serializes with agent work and interrupts execution on takeover.
export async function issueLogin(app:App,session:string,guest:number,expiresAt:string,live:Live,signal?:AbortSignal,probe=loginPage){
 try{
  const selected=(links:Entry[])=>links.find(link=>link.guest===guest&&link.expiresAt===expiresAt);
  const before=selected(await candidates(app,session,live,signal));
  if(!before||!await probe(guest,signal)||selected(await candidates(app,session,live,signal))!==before)return '';
  const reply=await app.run(session,{kind:'act',command:'pi-roam login --link',seconds:10},signal);
  if(reply.state!=='finished'||reply.exitCode!==0||reply.stderr||signal?.aborted)return '';
  const lines=reply.stdout.split(/\r?\n/);
  if(lines.length!==3||lines[2]!==''||lines[1]!=='It works once, for 10 minutes. `pi-roam login` makes a new one.'||!lines[0]?.startsWith('Open '))return '';
  const url=lines[0].slice(5);
  if(!ownerDestination(url,guest))return '';
  // The runtime's list returns its live entry objects; a replacement tunnel
  // never qualifies, even on the same port within the same millisecond.
  return selected(await candidates(app,session,live,signal))===before?url:'';
 }catch{return ''}
}
