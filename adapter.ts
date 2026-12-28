import {homedir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {paths,readBinding,validRef} from './binding.ts';
import {empty,type Job,type Reply} from './gate.ts';
const home=homedir();
const config=paths(home);
const {root,stateDir}=config;
// Resolve on a new binding, not on module import alone. Do not silently
// switch executables mid-session when PATH contents change.
export let cliPath='';
export {stateDir};
export let spaceRef='';
let current:ReturnType<typeof readBinding>|undefined;
// Load once per server start. Never retarget an existing gate or in-flight operation.
export function policy(){
 const pin=current=readBinding();
 cliPath=config.cliPath;
 spaceRef=pin.ref;
 function status(){
  if(current!==pin)return 'unavailable';
  const state=pin.status();
  if(state!=='ready')return state;
  if(!cliPath)cliPath=config.cliPath;
  return cliPath?'ready':'cliMissing';
 }
 return {session:pin.session,generation:pin.generation,status,match:()=>status()==='ready'};
}
// All CLI options are trusted constants. Guest scripts travel over stdin only.
export function plan(job:Job,output='',ref=spaceRef){
 if(!validRef(ref))throw Error('Unbound Space');
 const args=['--embedded','--state-dir',stateDir,'sb'];
 if(job.kind==='screen')return {args:[...args,'screenshot',ref,'-o',output],input:'',ms:15000};
 const seconds=job.seconds??30;
 if(!Number.isInteger(seconds)||seconds<1||seconds>120||!job.command.trim()||job.command.length>32768||job.command.includes('\0'))throw Error('Invalid request');
 return {args:[...args,'exec','-i','--cwd','/home/cua',ref,'--','/usr/bin/timeout','-k','2',String(seconds),'/bin/bash','--noprofile','--norc','-s'],input:job.command+'\n',ms:(seconds+6)*1000};
}
function cli(spec:ReturnType<typeof plan>,signal:AbortSignal):Promise<Reply>{
 return new Promise((resolve)=>{
  signal.throwIfAborted();
  if(!current?.match()){resolve(empty('unavailable'));return}
  const child=spawn(cliPath,spec.args,{cwd:home,shell:false,env:{HOME:home,PATH:'/usr/bin:/bin:'+join(home,'.local/bin'),LANG:'C.UTF-8',DO_NOT_TRACK:'1',XDG_RUNTIME_DIR:'/run/user/'+process.getuid!()}});
  const out:Buffer[]=[],err:Buffer[]=[];let total=0,reason='',force:ReturnType<typeof setTimeout>|undefined;
  const cancel=(why:string)=>{if(reason)return;reason=why;child.kill('SIGTERM');force=setTimeout(()=>child.kill('SIGKILL'),1500)};
  const abort=()=>cancel('revoked');signal.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>cancel('timeout'),spec.ms);
  function collect(dest:Buffer[],chunk:Buffer){total+=chunk.length;if(total>131072)cancel('output-limit');else dest.push(chunk)}
  child.stdout.on('data',b=>collect(out,b));child.stderr.on('data',b=>collect(err,b));
  child.on('error',()=>{reason='transport-error'});
  child.stdin.on('error',()=>cancel('input-error'));
  child.on('close',code=>{
   clearTimeout(timer);clearTimeout(force);signal.removeEventListener('abort',abort);
   if(reason||code===null){resolve(empty(reason||'transport-error'));return}
   const text=(chunks:Buffer[])=>Buffer.concat(chunks).toString('utf8').replace(/\x1b\[[0-9;]*m/g,'');
   resolve({...empty(code===124?'timeout':'finished'),exitCode:code,stdout:text(out),stderr:text(err)});
  });
  child.stdin.end(spec.input);
 });
}
export async function execute(job:Job,signal:AbortSignal){
 const pin=current;if(!pin?.match())return empty('unavailable');
 if(job.kind==='act')return cli(plan(job),signal);
 const dir=await mkdtemp(join(root,'shot-'));
 try{
  const file=join(dir,'screen.png');signal.throwIfAborted();
  if(current!==pin||!pin.match())return empty('unavailable');
  const result=await cli(plan(job,file),signal);
  if(result.exitCode!==0||signal.aborted)return empty('capture-failed');
  if((await stat(file)).size>5*1024*1024)return empty('image-too-large');
  const png=await readFile(file);
  if(png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')return empty('capture-failed');
  return {...empty('finished'),data:png.toString('base64')};
 }finally{await rm(dir,{recursive:true,force:true})}
}
export function streamProcess(script:string){
 if(!current?.match())throw Error('Unavailable Space');
 return spawn(cliPath,['--embedded','--state-dir',stateDir,'sb','exec','-i',spaceRef,'--','/usr/bin/python3','-I','-u','-c',script],{cwd:home,shell:false,env:{HOME:home,PATH:'/usr/bin:/bin:'+join(home,'.local/bin'),LANG:'C.UTF-8',DO_NOT_TRACK:'1',XDG_RUNTIME_DIR:'/run/user/'+process.getuid!()}});
}
