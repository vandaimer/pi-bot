import {constants} from 'node:fs';
import {open,realpath} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {maxFileBytes,validateName} from './staging.ts';

// Only the local machine's trusted uploads root and authenticated session.
// A native mention points at current bytes, not a send-time snapshot.
export async function attachmentBytes(root:string,session:string,path:string,signal:AbortSignal){
 signal.throwIfAborted();
 const leaf=basename(path),name=leaf.slice(9);
 validateName(name);
 if(!/^[a-f0-9]{8}-/.test(leaf)||!root.startsWith('/')||!session||session==='.'||session==='..'||session.includes('/'))throw Error('Not an upload');
 const folder=join(root,session);
 if(path!==join(folder,leaf)||await realpath(folder)!==join(await realpath(root),session))throw Error('Not a session file');
 const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const info=await file.stat();
  if(!info.isFile()||info.nlink!==1||info.size>maxFileBytes)throw Error('Not a bounded upload');
  const bytes=Buffer.alloc(info.size);
  for(let offset=0;offset<bytes.length;){
   signal.throwIfAborted();
   const {bytesRead}=await file.read(bytes,offset,Math.min(65536,bytes.length-offset),offset);
   if(!bytesRead)throw Error('Upload changed');
   offset+=bytesRead;
  }
  const end=await file.stat();signal.throwIfAborted();
  if(end.size!==info.size||end.ctimeMs!==info.ctimeMs)throw Error('Upload changed');
  return {name,bytes};
 }finally{await file.close()}
}
