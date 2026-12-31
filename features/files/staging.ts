import {mkdtemp,open,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Provisional per-file ceiling; callers can impose a smaller upstream limit.
export const maxFileBytes=25*1024*1024;
type StagedFile={readonly path:string; readonly name:string; readonly bytes:number};

// Server only. The caller must pass the same cancellation signal to the source
// and consumer, await all use of path and recheck consent before publication.
// Only prepare a reversible result here. Commit delivery outside this helper;
// cancellation or cleanup failure can still reject after consume returns.
export async function withStagedFile<T>(name:string,source:AsyncIterable<Uint8Array>,
 signal:AbortSignal,consume:(file:StagedFile)=>Promise<T>,limit=maxFileBytes):Promise<T>{
 signal.throwIfAborted();
 if(!Number.isSafeInteger(limit)||limit<0||limit>maxFileBytes)throw Error('Invalid file limit');
 validateName(name);
 const dir=await mkdtemp(join(tmpdir(),'pibot-file-'));
 try{
  // The untrusted display name never becomes a host path or CLI operand.
  const path=join(dir,'payload');
  const handle=await open(path,'wx',0o600);
  let bytes=0;
  try{
   signal.throwIfAborted();
   for await(const chunk of source){
    signal.throwIfAborted();
    if(!(chunk instanceof Uint8Array))throw Error('Expected binary data');
    if(chunk.byteLength>limit-bytes)throw Error('File exceeds size limit');
    bytes+=chunk.byteLength;
    await handle.writeFile(chunk,{signal});
    signal.throwIfAborted();
   }
  }finally{await handle.close()}
  signal.throwIfAborted();
  const result=await consume({name,path,bytes});
  signal.throwIfAborted();
  return result;
 }finally{await rm(dir,{recursive:true,force:true})}
}

export function validateName(name:string){
 if(typeof name!=='string'||!name.isWellFormed()||!name.trim()||name!==name.trim()||name==='.'||name==='..'||
    /[\\/:\p{Cc}\p{Bidi_Control}]/u.test(name)||Buffer.byteLength(name)>255)throw Error('Invalid filename');
}
