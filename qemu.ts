import {lstatSync,readFileSync,readlinkSync,realpathSync,statSync} from 'node:fs';
import {basename,dirname,isAbsolute,join} from 'node:path';

type Status='ready'|'runtime'|'inactive'|'unverified';
type Reader={
 uid():number;
 directory(path:string):boolean;
 file(path:string):string;
 link(path:string):string;
 real(path:string):string;
};

// Linux stat field 2 (comm) can contain spaces, newlines and parentheses.
// Compare field 22 (starttime) across the probe to detect PID reuse.
function lifetime(io:Reader,pid:number){
 let stat:string;
 try{stat=io.file(`/proc/${pid}/stat`)}catch(error){
  if((error as NodeJS.ErrnoException).code==='ENOENT')return null;
  throw error;
 }
 const end=stat.lastIndexOf(') ');
 if(!stat.startsWith(`${pid} (`)||end<0)return undefined;
 const fields=stat.slice(end+2).split(' ');
 if(!/^\d+$/.test(fields[19]??''))return undefined;
 if(/^[ZXxTt]$/.test(fields[0]!))return null;
 return /^[RSDI]$/.test(fields[0]!)?fields[19]:undefined;
}

// Cua 0.35.6, cua-vmm/src/qemu/{mod,args}.rs: QemuState.pid and
// a separate -pidfile argument. Never return state, argv or I/O errors.
export function createQemuStatus(io:Reader){
 return (stateDir:string,ref:string):Status=>{
  if(typeof ref!=='string'||!/^local:[a-z][a-z0-9-]{0,62}$/.test(ref))return 'unverified';
  try{
   const name=ref.slice(6),runtime=join(stateDir,'..','vmm','qemu',name);
   if(!io.directory(runtime))return 'runtime';
   const dir=io.real(runtime);
   const state=JSON.parse(io.file(join(dir,'state.json')));
   if(state?.name!==name)return 'unverified';
   const {pid,paused=false}=state;
   if(pid==null||paused===true)return 'inactive';
   if(paused!==false||!Number.isInteger(pid)||pid<=0||pid>0xffffffff)return 'unverified';
   const start=lifetime(io,pid);
   if(start===null)return 'inactive';
   if(start===undefined)return 'unverified';
   const proc=`/proc/${pid}`;
   const status=io.file(`${proc}/status`);
   const ids=/^Uid:[ \t]+(\d+)[ \t]+(\d+)[ \t]+(\d+)[ \t]+(\d+)$/m.exec(status);
   const uid=io.uid();
   if(!ids||ids.slice(1).some(id=>Number(id)!==uid))return 'unverified';
   const exe=io.link(`${proc}/exe`);
   if(!isAbsolute(exe)||!/^qemu-system-(x86_64|aarch64)$/.test(basename(exe)))return 'unverified';
   const recorded=io.file(join(dir,'qemu.pid'));
   // Cua tracks the host PID; QEMU writes getpid() in its innermost PID namespace.
   let writer=String(pid);
   if(/^NSpid:/m.test(status)){
    const chain=/^NSpid:[ \t]+([1-9]\d*(?:[ \t]+[1-9]\d*)*)$/m.exec(status)?.[1]?.split(/[ \t]+/);
    if(!chain||chain[0]!==writer)return 'unverified';
    writer=chain.at(-1)!;
   }
   if(recorded!==writer&&recorded!==`${writer}\n`)return 'unverified';
   const argv=io.file(`${proc}/cmdline`).split('\0');
   const i=argv.indexOf('-pidfile'),path=argv[i+1];
   if(i<1||i!==argv.lastIndexOf('-pidfile')||argv.at(-1)!==''||!path||!isAbsolute(path)||
      !path.endsWith('/qemu.pid')||io.real(dirname(path))!==dir)return 'unverified';
   const end=lifetime(io,pid);
   if(end===null)return 'inactive';
   return end===start&&io.real(runtime)===dir?'ready':'unverified';
  }catch{return 'unverified'}
 };
}

export const qemuStatus=createQemuStatus({
 uid:()=>process.getuid!(),
 directory(path){
  try{return statSync(path).isDirectory()}catch(error){
   if((error as NodeJS.ErrnoException).code==='ENOENT')return false;
   throw error;
  }
 },
 file(path){
  const info=lstatSync(path);
  if(!info.isFile()||info.size>1024*1024)throw Error('Invalid runtime file');
  return readFileSync(path,'utf8');
 },
 link:path=>readlinkSync(path),
 real:path=>realpathSync.native(path),
});
