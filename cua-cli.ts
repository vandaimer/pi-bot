import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {homedir} from 'node:os';
import {accessSync,constants,statSync,type Stats} from 'node:fs';
import {delimiter,isAbsolute,join} from 'node:path';

// Locate the binary without executing candidates. Ignore relative PATH
// entries and executables or directories writable by other users.
export function findCua(home:string,search:string){
 const folders=new Set([join(home,'.local/bin'),...search.split(delimiter).filter(isAbsolute)]);
 const trusted=(s:Stats)=>(s.uid===0||s.uid===process.getuid!())&&(s.mode&0o022)===0;
 for(const name of ['cua','cua-spaces'])for(const folder of folders){
  const file=join(folder,name);
  try{
   const entry=statSync(file);
   if(!entry.isFile()||!trusted(entry)||!trusted(statSync(folder)))continue;
   accessSync(file,constants.X_OK);return file;
  }catch{/* Not installed here, or not accessible to this account. */}
 }
 return '';
}

// Same user and default local daemon selection across all operations. Never
// forward credentials, a daemon override, or a target from the caller.
// Read once: a live binding must not move when the process environment changes.
const customHome=process.env.CUA_HOME;
export function cuaHome(home:string){
 return home===homedir()&&customHome&&isAbsolute(customHome)?customHome:undefined;
}
export function cuaEnv(home:string){
 const {XDG_RUNTIME_DIR,TMPDIR}=process.env;
 return {HOME:home,CUA_HOME:cuaHome(home),PATH:[join(home,'.local/bin'),'/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin'].join(delimiter),
  LANG:'C.UTF-8',DO_NOT_TRACK:'1',XDG_RUNTIME_DIR,TMPDIR};
}

// Probe the selected binary, never a VM or the user's command. Only accept
// option declarations: examples may mention flags the CLI does not have.
export async function execFlag(path:string,home:string,signal?:AbortSignal){
 try{
  const {stdout}=await promisify(execFile)(path,['sb','exec','--help'],{
   env:cuaEnv(home),cwd:home,timeout:2500,killSignal:'SIGKILL',maxBuffer:65536,signal,encoding:'utf8'});
  if(!/^[ \t]*(?:-\w,[ \t]+)?--cwd(?:\s|$)/m.test(stdout))return '';
  if(/^[ \t]*(?:-\w,[ \t]+)?--stdin(?:\s|$)/m.test(stdout))return '--stdin';
  if(/^[ \t]*-i(?:,|\s|$)/m.test(stdout))return '-i';
  return '';
 }catch{return ''}
}
