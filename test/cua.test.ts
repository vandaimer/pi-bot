import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {controls,connect} from '../desktop.mjs';
import {stream} from '../stream.ts';
import {handover} from '../handover.ts';
import {gate,empty} from '../gate.ts';
import {setTimeout as delay} from 'node:timers/promises';
import {candidate} from '../inventory.ts';

const ready={name:'demo',id:'local:demo',kind:'vm',location:'local',state:'running',status:'ready'};
test('Cua owns runtime selection, not the host process table',()=>{
 for(const runtime_type of ['vz','lume','qemu',undefined])assert.deepEqual(candidate({...ready,runtime_type}),{ref:ready.id,reason:'ready'});
 for(const change of [{location:'direct'},{kind:'container'},{name:'other'},{id:'host'},{name:'../x',id:'local:../x'}])assert.equal(candidate({...ready,...change}),undefined);
 for(const change of [{state:'stopped'},{state:undefined},{status:'error'},{status:undefined}])assert.notEqual(candidate({...ready,...change})?.reason,'ready');
});
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=';
test('CLI-only desktop: private MCP session, pinned ref, image, input, clipboard and separate URL launch',async t=>{
 const home=mkdtempSync(join(tmpdir(),'pibot-mcp-')),cli=join(home,'cua');
 t.after(()=>rmSync(home,{recursive:true,force:true}));
 writeFileSync(cli,`#!${process.execPath}
 const [cmd,p,permissions,s,ref]=process.argv.slice(2);
 const browser=permissions==='computer:window';
 if(cmd!=='mcp'||p!=='--permissions'||!browser&&permissions!=='computer:screenshot,computer:click,computer:key,computer:hotkey,computer:scroll,computer:clipboard'||s!=='--sandbox'||ref!=='local:demo')process.exit(1);
 let clip='',clicked=false;
 const tools=(browser?['window_open']:['screenshot','move_cursor','mouse_down','mouse_up','key_down','key_up','hotkey','scroll','clipboard_get','clipboard_set']).map(n=>({name:'computer_'+n}));
 require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
  const {id,method,params}=JSON.parse(line);if(!id)return;
  let result={};
  if(method==='tools/list')result={tools};
  if(method==='tools/call'){
   const {name,arguments:a}=params;
   if(!tools.some(t=>t.name===name)||a.sandbox!==ref)process.exit(2);
   if(browser&&a.path!=='https://example.org/')process.exit(3);
   if(process.env.LOG_CALLS){
    require('node:fs').appendFileSync(process.env.LOG_CALLS,name+' ');
    if(name==='computer_key_down'){
     if(!process.env.STALL)return process.exit(5);
     setInterval(()=>{if(require('node:fs').existsSync(process.env.STALL))process.exit(5)},5);
     return;
    }
   }
   if(name==='computer_mouse_down')clicked=true;
   if(name==='computer_clipboard_set'){if(!clicked)process.exit(4);clip=a.text}
   result={content:[name==='computer_screenshot'?{type:'image',mimeType:'image/png',data:'${png}'}:{type:'text',text:JSON.stringify({success:true,content:clip})}]};
  }
  console.log(JSON.stringify({jsonrpc:'2.0',id,result}));
 });`,{mode:0o700});
 const helper=fileURLToPath(new URL('../desktop.mjs',import.meta.url));
 const child=spawn(process.execPath,[helper,ready.id,cli]);t.after(()=>{child.kill()});
 const output=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 child.stdin.write('f\n');assert.equal((await output.next()).value,png);
 child.stdin.write('[[5,1,0,0],[4,1,65],[4,0,65],[5,0,0,0]]\nbarrier\nw1:SGVsbG8=\nr2:\n');
 assert.equal((await output.next()).value,'w1:ok');assert.equal((await output.next()).value,'r2:SGVsbG8=');
 child.stdin.write('drain\n');assert.equal((await output.next()).value,'drained');
 child.stdin.end();assert.equal((await once(child,'close'))[0],0);
 for(const allow of [false,true,'revoked']){
  const log=join(home,String(allow));
  const lost=spawn(process.execPath,[helper,ready.id,cli],{stdio:['pipe','pipe','pipe','ipc'],env:{LOG_CALLS:log}});
  t.after(()=>lost.kill());const done=once(lost,'close');
  let stage='release';lost.on('message',message=>{assert.equal(message,stage);lost.send(allow===true||allow==='revoked'&&stage==='release');stage='confirm'});
  const reply=createInterface({input:lost.stdout})[Symbol.asyncIterator]();
  lost.stdin.write('f\n');assert.equal((await reply.next()).value,png);
  lost.stdin.write('[[4,1,65505]]\n');assert.equal((await reply.next()).value,'!input');
  lost.stdin.end();assert.equal((await done)[0],allow===true?0:1);
  assert.equal(readFileSync(log,'utf8'),'computer_screenshot computer_key_down '+(allow===true?'computer_key_up ':''));
 }
 // The down request reached MCP, but its response is stuck at handback.
 // Force the transport failure only after consent and lease checks below.
 const log=join(home,'calls'),stall=join(home,'disconnect');
 const g=gate('a',()=>true,async()=>empty('finished'));
 const panel=handover(g,()=>stream(authorized=>{
  const helperChild=spawn(process.execPath,[helper,ready.id,cli],{stdio:['pipe','pipe','pipe','ipc'],env:{LOG_CALLS:log,STALL:stall}});
  t.after(()=>helperChild.kill());
  helperChild.on('message',()=>helperChild.send(authorized()));
  return helperChild;
 }));
 assert.equal(await panel.frame('a'),png);
 const manual=panel.access('a','stop',''),token=panel.input('a','','claim');
 assert.ok(panel.input('a',token,'[[4,1,65505],[4,1,97]]'));
 while(!readFileSync(log,'utf8').includes('computer_key_down'))await delay(5);
 const handback=panel.access('a','enable',manual.nonce);
 assert.equal(g.status('a').state,'stopped');assert.equal(panel.input('a',token,'ping'),'');
 writeFileSync(stall,'');assert.equal((await handback).state,'enabled');
 assert.equal(readFileSync(log,'utf8'),'computer_screenshot computer_key_down computer_key_up ');
 const launch=spawn(process.execPath,[helper,ready.id,cli,'browser']);launch.stdin.end('https://example.org/');
 assert.equal((await once(launch,'close'))[0],0);
 await assert.rejects(connect(cli,'host'));await assert.rejects(connect(cli,'direct:demo'));
 const session=await connect(cli,ready.id);try{await assert.rejects(session.call('window_open'));await assert.rejects(session.call('shell'))}finally{session.close()}
});
test('input maps to screenshot pixels; cancellation drops queued buttons; repeated copy never sends stale text',async()=>{
 const image=Buffer.from(png,'base64');image.writeUInt32BE(1200,16);image.writeUInt32BE(900,20);
 let valid=true;const sent=[];
 const device=controls({call:async(name,args)=>{
  if(name==='screenshot')return image.toString('base64');
  if(name==='clipboard_get')return 'stale';
  sent.push([name,args]);if(name==='move_cursor')valid=false;
 }});
 await device.frame();await device.input([[5,1,65535,0],[4,1,65]],()=>valid);
 assert.deepEqual(sent,[['move_cursor',{x:1199,y:0}]]);
 assert.equal(await device.clipboard('c','',()=>true),'');
});
test('invalid or unbounded desktop frames never enable control',async()=>{
 for(const body of ['bad','a'.repeat(3000001)]){
  const device=controls({call:async()=>body});await assert.rejects(device.frame());await assert.rejects(device.input([[4,1,65]],()=>true));
 }
});

test('lost MCP while dragging with a modifier: independent cleanup sends only releases',async()=>{
 const releases=[],sent=[];
 const device=controls({call:async name=>{
  if(name==='screenshot')return png;
  if(name.endsWith('_up')){sent.push(name);throw Error('offline')}
 }});
 await device.frame();await device.input([[4,1,65505],[5,1,0,0]],()=>true);
 await device.cleanup(async()=>({call:async(name,args)=>{releases.push([name,args])},close(){releases.push('closed')}}));
 assert.deepEqual(sent,['mouse_up','key_up']);
 assert.deepEqual(releases,[['mouse_up',{x:0,y:0,button:'left'}],['key_up',{key:'KEY_SHIFT_LEFT'}],'closed']);
});

test('slow terminal selection is picked up without repeating the shortcut',async()=>{
 let elapsed=0;
 const chords:string[]=[];
 const device=controls({call:async(name:string,args:{keys:string})=>{
  if(name==='hotkey'){chords.push(args.keys);return}
  assert.equal(name,'clipboard_get');
  return elapsed<450?'old':'seleção';
 }},async(ms:number)=>{elapsed+=ms});
 const result=await device.clipboard('t','',()=>true);
 assert.equal(result,Buffer.from('seleção').toString('base64'));
 assert.deepEqual(chords,['ctrl+shift+c']);
});
