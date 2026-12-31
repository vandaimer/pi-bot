import {randomUUID} from 'node:crypto';
import {basename} from 'node:path';
import {validateName,maxFileBytes} from './staging.ts';

// The transcript retains a receipt, not the payload. Owner reads never run a
// guest command again. The cache belongs to one binding, not to the process.
export function deliveries(){
 const pending=new Map<string,{data:string;expires:number;session:string;timer:ReturnType<typeof setTimeout>}>();
 const remove=(id:string)=>{const item=pending.get(id);if(item)clearTimeout(item.timer);pending.delete(id)};
 function put(session:string,path:string|undefined,data:string){
  const name=path===undefined?'screenshot.png':basename(path);
  validateName(name);
  const bytes=Buffer.byteLength(data,'base64');
  if(bytes>maxFileBytes)throw Error('Oversized file');
  const id=randomUUID();
  const timer=setTimeout(()=>remove(id),15*60*1000);timer.unref();
  while(pending.size>=4)remove(pending.keys().next().value!);
  pending.set(id,{data,session,timer,expires:Date.now()+900000});
  return {id,name,bytes};
 }
 function lookup(session:string,id:string){
  const item=pending.get(id);
  if(item?.session===session&&item.expires>Date.now())return item;
 }
 function part(session:string,id:string,index?:number){
   const item=lookup(session,id);if(!item)return {};
   const ttl=Math.max(0,item.expires-Date.now());
   if(index===undefined)return {ttl};
   const width=256*1024,start=index*width;
   return {ttl,data:item.data.slice(start,start+width),more:start+width<item.data.length};
  }
 return {put,read(session:string,id:string){return lookup(session,id)?.data},
  async authorizedPart(session:string,id:string,index:number|undefined,live:()=>Promise<boolean>){
   if(!lookup(session,id)||!await live())return {};
   return part(session,id,index);
  },
  clear(){for(const id of pending.keys())remove(id)}};
}
