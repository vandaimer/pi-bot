import {filePlan,browserUrl} from './features-server.ts';
import {choice} from './choice.ts';
import {checkSpace} from './inventory.ts';
import {cuaEnv,execFlag} from './cua-cli.ts';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {spawn,type ChildProcessWithoutNullStreams} from 'node:child_process';
import {paths,readBinding,validRef} from './binding.ts';
import {empty,type Job,type Reply} from './gate.ts';
const home=homedir();
const config=paths(home);
const {root}=config;
// Resolve on a new binding, not on module import alone. Do not silently
// switch executables mid-session when PATH contents change.
export let cliPath='';

export let spaceRef='';
let current:ReturnType<typeof readBinding>|undefined;
// Load once per server start. Never retarget an existing gate or in-flight operation.
let desktopPath='';
export function policy(helper=''){
 desktopPath=helper;
 const pin=current=readBinding();
 cliPath=config.cliPath;
 spaceRef=pin.ref;
 // Never spawn per mouse event. Refresh on demand and coalesce concurrent
 // readers. Expired checks fail closed even if a subsequent CLI call hangs.
 let last=-Infinity,state='unverified',pending:Promise<void>|undefined;
 function refresh(force=false){
  if(current!==pin||!pin.match())return;
  if(pending)return pending;
  if(!force&&performance.now()-last<850)return;
  const path=config.cliPath;
  if(!path||cliPath&&path!==cliPath){state='cliMissing';return}
  cliPath=path;
  pending=checkSpace({...config,cliPath:path},pin.ref).then(result=>{
   state=result;last=performance.now();
  }).finally(()=>{pending=undefined});
  return pending;
 }
 function status(){
  if(current!==pin||!pin.match())return 'unavailable';
  void refresh();
  if(!cliPath||state==='cliMissing')return 'cliMissing';
  return performance.now()-last<2500?state:'unverified';
 }
 return {session:pin.session,generation:pin.generation,refresh,status,match:()=>status()==='ready'};
}
// All CLI options are trusted constants. Guest scripts travel over stdin only.
export function plan(job:Job,output='',ref=spaceRef,stdin:'--stdin'|'-i'='--stdin'){
 if(!validRef(ref))throw Error('Unbound Space');
 if(job.kind==='browser'){
  const url=browserUrl(job.url);
  if(!url)throw Error('Invalid URL');
  return {args:[desktopPath,ref,cliPath,'browser'],input:url,ms:15000,browser:true};
 }
 const args=['sb'];
 if(job.kind==='screen')return {args:[...args,'screenshot',ref,'-o',output],input:'',ms:15000};
 if(job.kind==='upload'||job.kind==='download'){
  const file=filePlan(job);
  return {args:[...args,'exec',stdin,'--cwd','/home/cua',ref,'--','/usr/bin/timeout','-k','2','60','/usr/bin/python3','-I','-c',file.program],
   input:file.input,ms:66000,file};
 }
 const seconds=job.seconds??30;
 if(!Number.isInteger(seconds)||seconds<1||seconds>120||!job.command.trim()||job.command.length>32768||job.command.includes('\0'))throw Error('Invalid request');
 return {args:[...args,'exec',stdin,'--cwd','/home/cua',ref,'--','/usr/bin/timeout','-k','2',String(seconds),'/bin/bash','--noprofile','--norc','-s'],input:job.command+'\n',ms:(seconds+6)*1000};
}
function cli(spec:ReturnType<typeof plan>,signal:AbortSignal):Promise<Reply>{
 return new Promise((resolve)=>{
  signal.throwIfAborted();
  if(!current?.match()){resolve(empty('unavailable'));return}
  if(spec.browser&&!desktopPath){resolve(empty('unavailable'));return}
  const child=spawn(spec.browser?process.execPath:cliPath,spec.args,{cwd:home,shell:false,env:cuaEnv(home)});
  const out:Buffer[]=[],err:Buffer[]=[];let total=0,reason='',force:ReturnType<typeof setTimeout>|undefined;
  const cancel=(why:string)=>{if(reason)return;reason=why;child.kill('SIGTERM');force=setTimeout(()=>child.kill('SIGKILL'),1500)};
  const abort=()=>cancel('revoked');signal.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>cancel('timeout'),spec.ms);
  function collect(dest:Buffer[],chunk:Buffer){total+=chunk.length;if(total>(spec.file?.limit??131072))cancel('output-limit');else dest.push(chunk)}
  child.stdout.on('data',b=>collect(out,b));child.stderr.on('data',b=>collect(err,b));
  child.on('error',()=>{reason='transport-error'});
  child.stdin.on('error',()=>cancel('input-error'));
  child.on('close',code=>{
   clearTimeout(timer);clearTimeout(force);signal.removeEventListener('abort',abort);
   if(reason||code===null){resolve(empty(reason||'transport-error'));return}
   if(spec.file){
    if(code===124){resolve(empty('timeout'));return}
    const data=code===0?spec.file.decode(Buffer.concat(out).toString('utf8')):undefined;
    resolve(data===undefined?empty('transfer-failed'):{...empty('finished'),exitCode:0,data});return;
   }
   if(spec.browser){resolve({...empty(code===0?'finished':'browser-unconfirmed'),exitCode:code});return}
   const text=(chunks:Buffer[])=>Buffer.concat(chunks).toString('utf8').replace(/\x1b\[[0-9;]*m/g,'');
   resolve({...empty(code===124?'timeout':'finished'),exitCode:code,stdout:text(out),stderr:text(err)});
  });
  child.stdin.end(spec.input);
 });
}
export async function execute(job:Job,signal:AbortSignal){
 const pin=current;if(!pin?.match())return empty('unavailable');
 if(job.kind==='browser')return cli(plan(job),signal);
 if(job.kind!=='screen'){
  const path=cliPath,flag=await execFlag(path,home,signal);
  signal.throwIfAborted();
  if(current!==pin||path!==cliPath||!pin.match())return empty('unavailable');
  if(!flag)return empty('exec-unsupported');
  return cli(plan(job,'',pin.ref,flag),signal);
 }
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
export function streamProcess(ownsLease:()=>boolean){
 if(!current?.match()||!desktopPath||!validRef(spaceRef))throw Error('Unavailable Space');
 const pin=current;
 const child=spawn(process.execPath,[desktopPath,spaceRef,cliPath],
  {cwd:home,shell:false,env:cuaEnv(home),stdio:['pipe','pipe','pipe','ipc']});
 // A failed MCP channel cannot release a held modifier. Authorize a single
 // cleanup connection only while the original manual grant is still valid.
 let stage='release';
 child.on('message',message=>{
  const allowed=!!stage&&message===stage&&ownsLease()&&current===pin&&pin.match()&&choice(root).read()===false;
  stage=allowed&&stage==='release'?'confirm':'';
  if(child.connected)child.send(allowed,()=>{});
 });
 return child as ChildProcessWithoutNullStreams;
}
