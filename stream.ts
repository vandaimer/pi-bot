import {displayIssues} from './display-issues.ts';
import {streamProcess} from './adapter.ts';
import {control} from './control.ts';
import {plainText} from './clipboard.ts';
export function stream(start=streamProcess){
 const done=Promise.withResolvers<void>();
 let owner='',cleanupOnly=false,cleanExit:boolean|undefined;
 let drain:ReturnType<typeof Promise.withResolvers<boolean>>|undefined;
 // A handback retires the input token immediately. Keep only the right to
 // release held input until the helper acknowledges reset or exits.
 function finishDrain(ok:boolean){cleanupOnly=false;drain?.resolve(ok);drain=undefined}
 function release(){cleanupOnly=false;lease.release()}
 function handback(){
  if(cleanExit!==undefined)return Promise.resolve(cleanExit);
  if(drain)return drain.promise;
  cleanupOnly=lease.owns(owner);
  lease.release();
  const request=drain=Promise.withResolvers<boolean>();
  if(!closed&&!send('drain'))close();
  const timer=setTimeout(close,4500);
  return request.promise.finally(()=>clearTimeout(timer));
 }
 const child=start(()=>cleanupOnly||lease.owns(owner));let issue='helper',closed=false,buf='',last=Date.now(),waiting:((value:string)=>void)|undefined;
 let seq=0,pending:{id:string,finish:(value:string)=>void}|undefined;
 const lease=control(rows=>send(JSON.stringify(rows)),()=>{
  pending?.finish('');send('clear');
 },()=>send('barrier'));
 function send(s:string,transfer=false){
  if(closed||!child.stdin.writable)return false;
  // write(false) has still queued the bytes; do not retry an accepted transfer.
  return child.stdin.write(s+'\n')||transfer;
 }
 function close(){
  if(closed)return;closed=true;clearInterval(timer);pending?.finish('');waiting?.('');waiting=undefined;buf='';
  child.stdin.end('[]\n');
  const stop=setTimeout(()=>child.kill('SIGTERM'),5500),kill=setTimeout(()=>child.kill('SIGKILL'),7000);
  stop.unref();kill.unref();void done.promise.then(()=>{clearTimeout(stop);clearTimeout(kill)});
 }
 const timer=setInterval(()=>{lease.expire();if(Date.now()-last>10000){issue='timeout';close()}},400);
 child.on('error',close);child.on('close',code=>{cleanExit=code===0;finishDrain(cleanExit);done.resolve();close()});child.stdin.on('error',close);child.stderr.resume();
 async function clipboard(key:string,op:'read'|'write'|'copy'|'copyTerminal',text:string){
  if(closed||!lease.owns(key)||pending||!((op==='read'||op==='copy'||op==='copyTerminal')?text==='':op==='write'&&plainText(text)))return '';
  const id=({read:'r',write:'w',copy:'c',copyTerminal:'t'}[op])+(++seq);
  const value=await new Promise<string>(resolve=>{
   // Invalidate queued helper work as well as ignoring a late reply. A
   // delayed copy shortcut must not fire once the transfer has timed out.
   const timeout=setTimeout(()=>{if(pending?.id===id)lease.release()},2500);
   pending={id,finish:value=>{clearTimeout(timeout);pending=undefined;resolve(value)}};
   if(!send(id+':'+Buffer.from(text).toString('base64'),true))close();
  });
  if(!value||closed||!lease.owns(key))return '';
  if(op==='write')return value==='ok'?'ok':'';
  const decoded=Buffer.from(value,'base64').toString('utf8');
  return plainText(decoded)&&Buffer.from(decoded).toString('base64')===value?decoded:'';
 }
 // Frame and clipboard replies can arrive fragmented, coalesced or out of order.
 child.stdout.setEncoding('latin1');child.stdout.on('data',chunk=>{
  if(closed)return;buf+=chunk;
  let end:number;
  while((end=buf.indexOf('\n'))!==-1){
   const line=buf.slice(0,end).replace(/\r$/,'');buf=buf.slice(end+1);
   if(line==='drained'&&drain){finishDrain(true);continue}
   if(line.startsWith('!')&&Object.hasOwn(displayIssues,line.slice(1))){issue=line.slice(1);close();return}
   const reply=line.length<=21900&&/^([rwct]\d{1,16}):([A-Za-z0-9+/]*={0,2})$/.exec(line);
   if(reply){if(pending?.id===reply[1])pending.finish(reply[2]);continue}
   if(!waiting||line.length>3000000||!/^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(line)){close();return}
   waiting(line);waiting=undefined;
  }
  if(buf.length>3000000)close();
 });
 return {ended:done.promise,get issue(){return closed?issue:''},get closed(){return closed},close,release,handback,owns:lease.owns,clipboard,
  input:(key:string,body:string)=>{
   if(closed||drain)return '';
   if(body==='barrier')return lease.owns(key)&&send('barrier')?key:'';
   if(body==='reset'&&lease.owns(key))pending?.finish('');
   const result=lease.request(key,body);
   if(body==='claim'&&result)owner=result;
   return result;
  },
  frame:async()=>{
   if(closed||waiting)return '';
   last=Date.now();return new Promise<string>(resolve=>{waiting=resolve;if(!send('f'))close()});
  }};
}
