import {request} from 'node:http';
import {allowed} from './ports.ts';
import type {Entry} from './server.ts';
import {ownerDestination} from './destination.ts';

// Core supplies a scoped view, not a session handle or the runtime.
type Access={
 list:()=>Promise<(Entry&{id:string})[]>;
 run:(id:string)=>Promise<{state:string,exitCode:number,stdout:string,stderr:string}>;
};
export async function candidates(access:Access){
 return (await access.list()).filter(({guest,url,expiresAt})=>allowed(guest)&&url===`http://127.0.0.1:${guest}/`&&Date.parse(expiresAt)>Date.now()+15000)
  .map(({id,guest,expiresAt})=>({id,guest,expiresAt}));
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
export async function issueLogin(access:Access,id:string,signal?:AbortSignal,probe=loginPage){
 try{
  const selected=async()=>!signal?.aborted&&(await candidates(access)).find(link=>link.id===id);
  const before=await selected();
  if(!before||!await probe(before.guest,signal)||!await selected()||signal?.aborted)return '';
  const guest=before.guest;
  const reply=await access.run(id);
  if(reply.state!=='finished'||reply.exitCode!==0||reply.stderr||signal?.aborted)return '';
  const lines=reply.stdout.split(/\r?\n/);
  if(lines.length!==3||lines[2]!==''||lines[1]!=='It works once, for 10 minutes. `pi-roam login` makes a new one.'||!lines[0]?.startsWith('Open '))return '';
  const url=lines[0].slice(5);
  if(!ownerDestination(url,guest))return '';
  return await selected()&&!signal?.aborted?url:'';
 }catch{return ''}
}
