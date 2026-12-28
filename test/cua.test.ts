import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {controls,connect} from '../desktop.mjs';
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
 let clip='';
 const tools=(browser?['window_open']:['screenshot','move_cursor','mouse_down','mouse_up','key_down','key_up','hotkey','scroll','clipboard_get','clipboard_set']).map(n=>({name:'computer_'+n}));
 require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
  const {id,method,params}=JSON.parse(line);if(!id)return;
  let result={};
  if(method==='tools/list')result={tools};
  if(method==='tools/call'){
   const {name,arguments:a}=params;
   if(!tools.some(t=>t.name===name)||a.sandbox!==ref)process.exit(2);
   if(browser&&a.path!=='https://example.org/')process.exit(3);
   if(name==='computer_clipboard_set')clip=a.text;
   result={content:[name==='computer_screenshot'?{type:'image',mimeType:'image/png',data:'${png}'}:{type:'text',text:JSON.stringify({success:true,content:clip})}]};
  }
  console.log(JSON.stringify({jsonrpc:'2.0',id,result}));
 });`,{mode:0o700});
 const helper=fileURLToPath(new URL('../desktop.mjs',import.meta.url));
 const child=spawn(process.execPath,[helper,ready.id,cli]);t.after(()=>{child.kill()});
 const output=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 child.stdin.write('f\n');assert.equal((await output.next()).value,png);
 child.stdin.write('[[5,1,0,0],[4,1,65],[4,0,65],[5,0,0,0]]\nw1:SGVsbG8=\nr2:\n');
 assert.equal((await output.next()).value,'w1:ok');assert.equal((await output.next()).value,'r2:SGVsbG8=');
 child.stdin.end();assert.equal((await once(child,'close'))[0],0);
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
