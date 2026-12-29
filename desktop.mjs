// A private, stdio-only Cua CLI per desktop. No global target, native SDK,
// shell, browser ticket or MCP endpoint reachable from the web panel.
import {spawn} from 'node:child_process';
import {isAbsolute} from 'node:path';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';

const displayTools=['screenshot','move_cursor','mouse_down','mouse_up','key_down','key_up','hotkey','scroll','clipboard_get','clipboard_set'];
const permissions='computer:screenshot,computer:click,computer:key,computer:hotkey,computer:scroll,computer:clipboard';
class DisplayError extends Error{}
// Track even initializing and release-only connections until the child closes.
const sessions=new Set();
let stopping=false;
export async function connect(cli,ref,browser=false){
 if(stopping)throw new DisplayError('connect');
 if(!isAbsolute(cli)||!/^local:[a-z][a-z0-9-]{0,62}$/.test(ref))throw new DisplayError('target');
 const tools=browser?['window_open']:displayTools;
 const child=spawn(cli,['mcp','--permissions',browser?'computer:window':permissions,'--sandbox',ref],{stdio:['pipe','pipe','ignore'],shell:false});
 let count=0,ended=false,buffer='';const pending=new Map();
 const closed=Promise.withResolvers();let force;
 function kill(){child.kill('SIGKILL')}
 function close(){
  if(ended)return closed.promise;
  ended=true;
  for(const entry of pending.values())entry.reject(new DisplayError('connect'));
  pending.clear();child.stdin.end();child.kill('SIGTERM');
  force=setTimeout(kill,500);
  return closed.promise;
 }
 const session={close,kill};sessions.add(session);
 child.once('close',()=>{
  close();clearTimeout(force);sessions.delete(session);closed.resolve();
 });
 child.on('error',close);child.stdin.on('error',close);child.stdout.on('error',close);
 child.stdout.setEncoding('utf8');child.stdout.on('data',part=>{
  if(ended)return;buffer+=part;
  let end;
  while((end=buffer.indexOf('\n'))!==-1){
   if(end>3050000)return close();
   const line=buffer.slice(0,end);buffer=buffer.slice(end+1);
   let message;try{message=JSON.parse(line)}catch{return close()}
   if(message?.jsonrpc!=='2.0')return close();
   if(message.id===undefined)continue;
   const entry=pending.get(message.id);if(!entry)return close();
   pending.delete(message.id);
   if(message.error||!message.result||message.result.isError)entry.reject(new Error());
   else entry.resolve(message.result);
  }
  if(buffer.length>3050000)close();
 });
 function write(message){child.stdin.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n')}
 async function request(method,params){
  if(ended)throw new DisplayError('connect');
  const id=++count,reply=Promise.withResolvers();pending.set(id,reply);
  const timer=setTimeout(()=>{reply.reject(new DisplayError('timeout'));close()},4000);
  try{write({method,params,id});return await reply.promise}finally{clearTimeout(timer);pending.delete(id)}
 }
 try{
  await request('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'pibot',version:'1'}});
  write({method:'notifications/initialized'});
  const list=await request('tools/list',{});
  if(!tools.every(name=>list.tools?.some(t=>t.name==='computer_'+name)))throw new DisplayError('service');
 }catch(error){close();throw error}
 async function call(name,args={}){
  if(!tools.includes(name))throw new DisplayError('target');
  const result=await request('tools/call',{name:'computer_'+name,arguments:{...args,sandbox:ref}});
  const item=result.content?.[0];
  if(name==='screenshot'){
   if(item?.type!=='image'||item.mimeType!=='image/png'||typeof item.data!=='string')throw new DisplayError('format');
   return item.data;
  }
  if(item?.type!=='text')throw Error();
  const reply=JSON.parse(item.text);if(reply?.success!==true)throw Error();
  return reply.content;
 }
 return {call,close};
}

const names=new Map(Object.entries({
 Backspace:0xff08,Tab:0xff09,Enter:0xff0d,Escape:0xff1b,Insert:0xff63,Delete:0xffff,
 Home:0xff50,End:0xff57,Page_Up:0xff55,Page_Down:0xff56,Arrow_Left:0xff51,
 Arrow_Up:0xff52,Arrow_Right:0xff53,Arrow_Down:0xff54,Shift_Left:0xffe1,Shift_Right:0xffe2,
 Control_Left:0xffe3,Control_Right:0xffe4,Alt_Left:0xffe9,Alt_Right:0xffea,Meta_Left:0xffeb,
 Meta_Right:0xffec,Caps_Lock:0xffe5,Space:32
}).map(([name,n])=>[n,'KEY_'+name.toUpperCase()]));
for(let i=1;i<=12;i++)names.set(0xffbd+i,'KEY_F'+i);

export function controls({call},wait=delay){
 let width=0,height=0,point={x:0,y:0};
 const keys=new Set(),buttons=new Set();
 async function frame(){
  const data=await call('screenshot');
  if(data.length>3000000)throw new DisplayError('size');
  const head=Buffer.from(data.slice(0,32),'base64');
  if(head.length!==24||head.subarray(0,16).toString('hex')!=='89504e470d0a1a0a0000000d49484452')throw new DisplayError('format');
  width=head.readUInt32BE(16);height=head.readUInt32BE(20);
  if(!width||!height||width>8192||height>8192)throw new DisplayError('format');
  return data;
 }
 async function key(sym,down){
  const key=names.get(sym)??(sym<=255?String.fromCodePoint(sym):'');if(!key)return;
  if(down)keys.add(sym);
  await call(down?'key_down':'key_up',{key});
  if(!down)keys.delete(sym);
 }
 async function button(button,down){
  if(down)buttons.add(button);
  await call(down?'mouse_down':'mouse_up',{...point,button});
  if(!down)buttons.delete(button);
 }
 async function reset(){
  // Dispatch all releases before waiting; a stuck reply must not block others.
  await Promise.allSettled([...Array.from(buttons,b=>button(b,false)),...Array.from(keys,k=>key(k,false))]);
  if(keys.size||buttons.size)throw new DisplayError('input');
 }
 async function cleanup(reconnect){
  try{await reset();return}catch{}
  // No replay of input, clipboard, or pointer movement on a fresh connection.
  const backup=await reconnect();if(!backup)throw new DisplayError('input');
  try{
   const results=await Promise.allSettled([...Array.from(buttons,button=>backup.call('mouse_up',{...point,button})),
    ...Array.from(keys,sym=>backup.call('key_up',{key:names.get(sym)??String.fromCodePoint(sym)}))]);
   if(results.some(r=>r.status==='rejected'))throw new DisplayError('input');
  }finally{backup.close()}
 }
 async function input(rows,valid){
  if(!width||!height)throw Error();
  for(const [type,a,b,c] of rows){
   if(!valid())return;
   if(type===4){await key(b,!!a);continue}
   // Cua maps pixels of its latest screenshot back to the guest display.
   point={x:Math.round(b*(width-1)/65535),y:Math.round(c*(height-1)/65535)};
   await call('move_cursor',point);
   for(const [i,name] of ['left','middle','right'].entries()){
    const down=!!(a&(1<<i));
    if(valid()&&down!==buttons.has(name))await button(name,down);
   }
   if(valid()&&(a&24))await call('scroll',{direction:a&8?'up':'down',amount:1});
  }
 }
 async function clipboard(op,data,valid){
  if(op==='w'){
   const raw=Buffer.from(data,'base64');
   if(!raw.length||raw.length>16384||raw.includes(0))return '';
   await call('clipboard_set',{text:raw.toString()});return 'ok';
  }
  let text;
  if(op==='r')text=await call('clipboard_get');
  else{
   // MCP exposes no generation counter. Never export an unchanged selection.
   const before=await call('clipboard_get');if(!valid())return '';
   await call('hotkey',{keys:op==='t'?'ctrl+shift+c':'ctrl+c'});
   // Keep six reads and one shortcut, spacing later checks for slow apps.
   for(const ms of [55,55,80,120,180,240]){
    if(!valid())return '';
    await wait(ms);if(!valid())return '';
    const after=await call('clipboard_get');
    if(after!==before){text=after;break}
   }
  }
  return valid()&&typeof text==='string'&&Buffer.byteLength(text)<=16384?Buffer.from(text).toString('base64'):'';
 }
 return {input,reset,cleanup,clipboard,frame};
}

let stage='connect';
async function run(ref,cli,browser){
 const client=await connect(cli,ref,browser);
 if(browser){
  try{
   let text='';for await(const part of process.stdin){text+=part;if(text.length>4096)throw Error()}
   const url=new URL(text);
   if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error();
   await client.call('window_open',{path:url.href});
  }finally{client.close()}
  return;
 }
 stage='capture';
 const device=controls(client);
 let epoch=0,queue=Promise.resolve(),pending=0;
 const lines=createInterface({input:process.stdin});
 const output=line=>process.stdout.write(line+'\n');
 let failed=false;
 function fail(code){
  if(failed)return;
  failed=true;epoch++;output('!'+code);lines.close();
 }
 try{
  for await(const line of lines){
   if(line==='f'){
    // The parent permits one outstanding frame. A slow capture must not
    // block a blur, lease release, or cancellation of queued input.
    void device.frame().then(output).catch(error=>fail(error instanceof DisplayError?error.message:'capture'));
    continue;
   }
   if(line==='clear'||line==='[]'||line==='drain')epoch++;
   if(++pending>64)throw Error();
   const current=epoch,valid=()=>current===epoch;
   queue=queue.then(async()=>{
    pending--;
    if(!valid())return;
    if(line==='drain'){await device.reset();if(valid())output('drained');return}
    if(line==='clear'||line==='[]'||line==='barrier')return device.reset();
    if(line.startsWith('['))return device.input(JSON.parse(line),valid);
    const [tag,data]=line.split(':');
    const result=await device.clipboard(tag[0],data,valid).catch(()=>'');
    if(valid())output(tag+':'+result);
   }).catch(()=>fail('input'));
  }
 }finally{
  epoch++;await queue;
  try{
   await device.cleanup(async()=>{
    async function authorized(stage){
     if(!process.connected)return false;
     const answer=Promise.withResolvers();
     process.once('message',answer.resolve);
     process.send(stage,error=>{if(error)answer.resolve(false)});
     return await Promise.race([answer.promise,delay(500,false)])===true;
    }
    if(!await authorized('release'))return;
    const backup=await connect(cli,ref);
    if(await authorized('confirm'))return backup;
    backup.close();
   });
  }finally{client.close()}
 }
}
if(import.meta.main){
 async function finish(status){
  if(stopping)return;
  stopping=true;
  // Allow escalation and reaping before the adapter's 1500 ms hard stop.
  await Promise.race([Promise.all(Array.from(sessions,s=>s.close())),delay(1000)]);
  process.exit(status);
 }
 process.on('SIGTERM',()=>finish(143));
 process.on('exit',()=>{for(const session of sessions)session.kill()});
 run(process.argv[2],process.argv[3],process.argv[4]==='browser').then(()=>finish(0),error=>{
  if(stopping)return;
  const code=error instanceof DisplayError?error.message:stage;
  process.stdout.write('!'+code+'\n',()=>finish(1));
 });
}
