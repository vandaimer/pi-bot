import {createHash,randomUUID} from 'node:crypto';
import {maxFileBytes,validateName} from './staging.ts';

// Internal gate jobs only. No caller-supplied host path, CLI target or executable.
export type FileJob={kind:'upload';name:string;bytes:Uint8Array}|{kind:'download';path:string};
const encodedLimit=4*Math.ceil(maxFileBytes/3);
const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
// ASCII frames survive text-only CLI pipes. Never evaluate file names or bytes.
const program=`import sys,os,base64,hashlib,stat,shutil
op,path,expected,payload=sys.stdin.buffer.read().split(b'|',3)
path=base64.b64decode(path,validate=True)
limit=${maxFileBytes}
if op==b'put':
 data=base64.b64decode(payload,validate=True)
 if len(data)>limit or hashlib.sha256(data).hexdigest().encode()!=expected: sys.exit(2)
 folder=os.path.dirname(path)
 os.mkdir(folder,0o700)
 try:
  with open(folder+b'/.partial','xb') as f: f.write(data)
  os.rename(folder+b'/.partial',path)
 except BaseException:
  shutil.rmtree(folder,ignore_errors=True)
  raise
 print('stored:'+expected.decode())
elif op==b'get':
 fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
 with os.fdopen(fd,'rb') as f:
  info=os.fstat(fd)
  if not stat.S_ISREG(info.st_mode) or info.st_size>limit: sys.exit(2)
  data=f.read(limit+1)
  if len(data)!=info.st_size: sys.exit(2)
 print(hashlib.sha256(data).hexdigest()+':'+base64.b64encode(data).decode())
else: sys.exit(2)`;

export function filePlan(job:FileJob){
 const put=job.kind==='upload';
 if(put){
  validateName(job.name);
  if(!(job.bytes instanceof Uint8Array)||job.bytes.length>maxFileBytes)throw Error('Invalid attachment');
 }else if(job.kind!=='download'||typeof job.path!=='string'||!job.path.isWellFormed()||!job.path.startsWith('/')||
  Buffer.byteLength(job.path)>4095||/[\p{Cc}]/u.test(job.path))throw Error('Invalid guest path');
 const path=put?`/tmp/pibot-${randomUUID()}/${job.name}`:job.path;
 const hash=put?digest(job.bytes):'';
 const input=[put?'put':'get',Buffer.from(path).toString('base64'),hash,put?Buffer.from(job.bytes).toString('base64'):''].join('|');
 function decode(stdout:string){
  const line=stdout.endsWith('\n')?stdout.slice(0,-1):stdout;
  if(put)return line==='stored:'+hash?path:undefined;
  if(line[64]!==':'||line.length>65+encodedLimit)return;
  const encoded=line.slice(65),bytes=Buffer.from(encoded,'base64');
  if(bytes.length<=maxFileBytes&&bytes.toString('base64')===encoded&&digest(bytes)===line.slice(0,64))return encoded;
 }
 return {input,program,decode,limit:put?4096:encodedLimit+4096};
}

// The adapter supplies a validated, pinned reference and detected stdin flag.
export function guestPlan(job:FileJob,ref:string,stdin:string){
 const response=filePlan(job);
 return {args:['sb','exec',stdin,'--cwd','/home/cua',ref,'--','/usr/bin/timeout','-k','2','60','/usr/bin/python3','-I','-c',response.program],
  input:response.input,ms:66000,response};
}
