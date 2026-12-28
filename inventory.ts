import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {cuaEnv} from './cua-cli.ts';
import {validRef,type paths} from './binding.ts';

type Config=ReturnType<typeof paths>;
const run=promisify(execFile);
export async function query(config:Config,ref?:string):Promise<unknown>{
 if(ref!==undefined&&!validRef(ref))throw Error('Invalid Space');
 const args=ref===undefined?['ls','--local']:['info',ref];
 const {stdout}=await run(config.cliPath,['sb',...args,'--json'],{
  cwd:config.home,env:cuaEnv(config.home),timeout:4000,killSignal:'SIGKILL',maxBuffer:2*1024*1024,encoding:'utf8'});
 return JSON.parse(stdout);
}
export function candidate(value:unknown){
 if(!value||typeof value!=='object')return;
 const {name,id,location,kind,state,status}=value as Record<string,unknown>;
 if(location!=='local'||kind!=='vm'||typeof name!=='string'||id!=='local:'+name||!validRef(id))return;
 const reason=state==='running'&&status==='ready'?'ready':
  state==='stopped'||state==='offline'||status==='stopped'?'stopped':
  state==='creating'?'creating':state==='starting'||state==='booting'||status==='starting'?'starting':'unverified';
 return {ref:id,reason} as const;
}
export async function checkSpace(config:Config,ref:string){
 try{
  const row=candidate(await query(config,ref));
  if(row?.ref===ref)return row.reason==='ready'?'ready':row.reason==='stopped'?'inactive':'unverified';
 }catch{/* Never expose CLI output or retain a previous successful check. */}
 return 'unverified';
}
