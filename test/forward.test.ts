import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {allowed,forwardPlan,confirmed,previews,checkHttp} from '../forward.ts';
function fixture(ready=true){
 let count=0,stops=0;
 function start(){count++;const end=Promise.withResolvers<void>();let done=false;
  return {ready:Promise.resolve(ready),ended:end.promise,stop:()=>{if(!done){done=true;stops++;end.resolve()}}};
 }
 return {start,get stats(){return [count,stops]}};
}
const open={action:'open' as const,port:5173},list={action:'list' as const},close={action:'close' as const,port:5173};
const status=()=>({state:'enabled'});
test('no caller-controlled destination, CLI arguments, reserved ports or public flag',()=>{
 for(const port of [0,22,443,3211,3212,5900,9222,65536,NaN,5173.1,'5173:80' as any]){
  assert.equal(allowed(port),false);assert.throws(()=>forwardPlan(port,51000,'local:demo'));
 }
 assert.deepEqual(forwardPlan(5173,50000,'local:demo').slice(-5),['sb','port-forward','--json','local:demo','5173:50000']);
 assert.throws(()=>forwardPlan(5173,80,'local:demo'));
});
test('strictly check the CLI response; never use an arbitrary URL',()=>{
 const ok={guest_port:5173,name:'local:demo',local_addr:'127.0.0.1:50000',url:'https://example.invalid'};
 assert.equal(confirmed(JSON.stringify(ok),5173,50000,'local:demo'),true);
 for(const patch of [{guest_port:3211},{name:'other'},{local_addr:'0.0.0.0:50000'},{local_addr:'127.0.0.1:50001'}])assert.equal(confirmed(JSON.stringify({...ok,...patch}),5173,50000,'local:demo'),false);
 assert.equal(confirmed('{',5173,50000,'local:demo'),false);
});
test('bound agent only; reuse, list, close, and pause agent access on manual control',async t=>{
 const f=fixture();let state='enabled';const p=previews('owner',()=>({state}),f.start,async()=>true,()=>55001);t.after(p.dispose);
 assert.equal((await p.run('other',open)).state,'disabled');assert.equal((await p.run('owner',{action:'open'})).state,'unsupported_port');
 const first=await p.run('owner',open);assert.equal(first.links[0].url,'http://127.0.0.1:55001/');
 assert.deepEqual(await p.run('owner',open),first);assert.deepEqual((await p.run('owner',list)).links,first.links);
 assert.equal((await p.run('other',list)).links.length,0);assert.deepEqual(f.stats,[1,0]);
 assert.equal((await p.run('owner',close)).state,'closed');assert.equal((await p.run('owner',close)).state,'not_open');
 await p.run('owner',open);state='stopped';assert.equal((await p.run('owner',list)).state,'manual_control');
 assert.deepEqual(f.stats,[2,1]);assert.equal((await p.run('owner',open)).state,'manual_control');
 assert.equal((await p.run('owner',close)).state,'manual_control');
});
test('never issue a link for a failed or non-HTTP endpoint',async t=>{
 for(const ready of [true,false]){
  const f=fixture(ready);const p=previews('a',status,f.start,async()=>false);t.after(p.dispose);
  assert.deepEqual(await p.run('a',open),{state:ready?'http_unavailable':'forward_failed',links:[]});assert.deepEqual(f.stats,[1,1]);
 }
});
test('takeover during HTTP validation drops the link even if control returns',async t=>{
 const f=fixture(),hold=Promise.withResolvers<boolean>();const p=previews('a',status,f.start,()=>hold.promise);t.after(p.dispose);
 const promise=p.run('a',open);await Promise.resolve();assert.equal((await p.run('a',open)).state,'opening');p.takeover();hold.resolve(true);
 assert.equal((await promise).state,'revoked');assert.deepEqual(f.stats,[1,1]);
});
test('a stale agent recheck cannot close a published tunnel across takeover and handback',async t=>{
 t.mock.timers.enable({apis:['setInterval']});
 const f=fixture(),hold=Promise.withResolvers<boolean>();let state='enabled',probes=0;
 const p=previews('a',()=>({state}),f.start,async()=>++probes===1||hold.promise);t.after(p.dispose);
 const first=await p.run('a',open),pending=p.run('a',open);
 state='stopped';p.takeover();t.mock.timers.tick(3000);
 assert.equal((await p.previewCards('a','list')).cards.length,1);
 state='enabled';hold.resolve(false);
 assert.equal((await pending).state,'revoked');
 assert.deepEqual((await p.run('a',list)).links,first.links);assert.deepEqual(f.stats,[1,0]);
});
test('cap, expiry and plugin unload stop the owned children',async()=>{
 const f=fixture();const p=previews('a',status,f.start,async()=>true,undefined,50);
 for(const port of [5173,5174,5175])assert.equal((await p.run('a',{action:'open',port})).state,'ready');
 assert.equal((await p.run('a',{action:'open',port:5176})).state,'limit');await delay(80);assert.deepEqual(f.stats,[3,3]);
 await p.run('a',open);p.dispose();assert.deepEqual(f.stats,[4,4]);assert.equal((await p.run('a',open)).state,'unavailable');
});
test('real loopback HTTP probe sends HEAD, no cookies and never follows a redirect',async()=>{
 const seen:string[]=[];const server=createServer((req,res)=>{seen.push(`${req.method} ${req.url} ${req.headers.cookie??'-'}`);res.writeHead(302,{Location:'/never'});res.end()});
 await new Promise<void>((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 try{const a=server.address();assert.ok(a&&typeof a!=='string');assert.equal(await checkHttp(a.port,new AbortController().signal),true);assert.deepEqual(seen,['HEAD / -'])}
 finally{server.close()}
});
test('no forwarding without a valid local binding',()=>{
 for(const ref of ['', 'cloud:demo','local:../demo','local:demo:80']){
  assert.throws(()=>forwardPlan(5173,50000,ref));
  assert.equal(confirmed(JSON.stringify({name:ref,guest_port:5173,local_addr:'127.0.0.1:50000'}),5173,50000,ref),false);
 }
});
test('revoked children remain counted and cannot be reused until exit',async t=>{
 const end=Promise.withResolvers<void>();let stopped=0;
 const p=previews('a',status,()=>({ready:Promise.resolve(true),ended:end.promise,stop:()=>{stopped++}}),async()=>true);t.after(p.dispose);
 for(const port of [5173,5174,5175])assert.equal((await p.run('a',{action:'open',port})).state,'ready');
 assert.equal((await p.run('other',close)).state,'disabled');assert.equal(stopped,0);
 p.revoke();p.revoke();assert.equal(stopped,3);
 assert.deepEqual((await p.run('a',list)).links,[]);
 assert.equal((await p.run('a',open)).state,'closing');
 assert.equal((await p.run('a',{action:'open',port:5176})).state,'limit');
 end.resolve();await end.promise;assert.equal((await p.run('a',close)).state,'not_open');
});
test('pin loss during reuse revokes all links even if the next check succeeds',async t=>{
 const f=fixture(),hold=Promise.withResolvers<boolean>();let valid=true,recheck=false;
 const p=previews('a',()=>{if(!valid)throw Error();return status()},f.start,()=>recheck?hold.promise:Promise.resolve(true));t.after(p.dispose);
 await p.run('a',open);await p.run('a',{action:'open',port:5174});
 recheck=true;const pending=p.run('a',open);valid=false;hold.resolve(true);
 assert.deepEqual(await pending,{state:'revoked',links:[]});valid=true;
 assert.deepEqual((await p.run('a',list)).links,[]);assert.deepEqual(f.stats,[2,2]);
});
test('watchdog catches idle pin loss and pending CLI confirmation cannot restore access',async t=>{
 t.mock.timers.enable({apis:['setInterval']});
 const ready=Promise.withResolvers<boolean>(),f=fixture();let valid=true;
 const p=previews('a',()=>({state:valid?'enabled':'unavailable'}),()=>({...f.start(),ready:ready.promise}),async()=>true);t.after(p.dispose);
 const pending=p.run('a',open);valid=false;t.mock.timers.tick(1001);valid=true;ready.resolve(true);
 assert.deepEqual(await pending,{state:'revoked',links:[]});assert.deepEqual(f.stats,[1,1]);
});
test('an expired preview cannot be listed while its timer is delayed',async t=>{
 t.mock.timers.enable({apis:['Date']});
 const f=fixture(),p=previews('a',status,f.start,async()=>true);t.after(p.dispose);
 const {links}=await p.run('a',open);t.mock.timers.setTime(Date.parse(links[0].expiresAt));
 assert.deepEqual((await p.run('a',list)).links,[]);assert.deepEqual(f.stats,[1,1]);
});
test('an exited tunnel cannot return a late URL or remove a replacement',async t=>{
 const exit=Promise.withResolvers<void>(),late=Promise.withResolvers<boolean>();
 let local=51000;
 const p=previews('a',status,(_guest,port)=>({ready:Promise.resolve(true),ended:port===51000?exit.promise:new Promise<void>(()=>{}),stop(){}}),
  port=>port===51000?late.promise:Promise.resolve(true),()=>local++);t.after(p.dispose);
 const pending=p.run('a',open);await Promise.resolve();exit.resolve();await exit.promise;
 const replacement=await p.run('a',open);late.resolve(true);
 assert.deepEqual(await pending,{state:'revoked',links:[]});
 assert.equal(replacement.links[0].url,'http://127.0.0.1:51001/');
 assert.deepEqual((await p.run('a',list)).links,replacement.links);
});

test('preview guidance matches enforcement; 8765 is rejected before launch',async()=>{
 const {portList,previewHint}=await import('../preview-ports.ts');
 const advertised=new Set<number>();
 for(const part of portList.split(', ')){
  const [a,b=a]=part.split('-').map(Number);
  for(let n=a;n<=b;n++)advertised.add(n);
 }
 for(let port=1;port<=65535;port++)assert.equal(allowed(port),advertised.has(port));
 assert.ok(allowed(8000)&&allowed(5173));assert.match(previewHint('open'),/8000/);
 assert.match(previewHint('close'),/List previews/);
 const f=fixture(),p=previews('owner',status,f.start,async()=>true);
 try{
  assert.equal((await p.run('owner',{action:'open',port:8765})).state,'unsupported_port');
  assert.deepEqual(f.stats,[0,0]);
  assert.equal((await p.run('owner',{action:'open',port:8000})).state,'ready');
 }finally{p.dispose()}
});
test('HTTP failures require a separate guest check, not a port change',async()=>{
 const {forwardHint}=await import('../preview-ports.ts');
 assert.match(forwardHint('http_unavailable','open')!,/separate act.*HEAD.*Do not cycle ports/);
 assert.match(forwardHint('unsupported_port','open')!,/8000/);
 for(const state of ['manual_control','disabled','revoked','ready'])assert.equal(forwardHint(state,'open'),undefined);
});

test('expiry closes a real loopback socket; reopening and revoking close the replacement too',async t=>{
 // A synthetic transport binds real ephemeral listeners, never a guest or Cua.
 async function listener(){
  const server=createServer((_req,res)=>res.end('fixture'));
  await new Promise<void>((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(()=>{if(server.listening)server.close()});
  const address=server.address();assert.ok(address&&typeof address!=='string');
  const ended=new Promise<void>(resolve=>server.once('close',resolve));
  return {port:address.port,handle:{ready:Promise.resolve(true),ended,stop:()=>server.close()}};
 }
 const first=await listener(),second=await listener();let current=first;
 const p=previews('a',status,()=>current.handle,checkHttp,()=>current.port,450);t.after(p.dispose);
 const alive=(port:number)=>checkHttp(port,new AbortController().signal);
 const initial=await p.run('a',open);assert.equal(initial.state,'ready');
 await first.handle.ended;assert.equal(await alive(first.port),false);
 assert.deepEqual((await p.run('a',list)).links,[]);
 current=second;const replacement=await p.run('a',open);
 assert.equal(replacement.state,'ready');assert.notEqual(initial.links[0].url,replacement.links[0].url);
 p.revoke();await second.handle.ended;assert.equal(await alive(second.port),false);
 assert.deepEqual((await p.run('a',list)).links,[]);
});

test('runtime passes the caller signal through to the preview operation',async t=>{
 const {runtime}=await import('../runtime.ts');
 const app=runtime({session:'a',match:()=>true},async()=>assert.fail(),undefined);t.after(app.dispose);
 const caller=new AbortController();
 t.mock.method(app.ports,'run',async(_s:string,_op:unknown,signal?:AbortSignal)=>{
  assert.equal(signal,caller.signal);return {state:'ready',links:[]};
 });
 assert.equal((await app.forward('a',open,caller.signal)).state,'ready');
});

for(const stage of ['CLI','HTTP'])test(`caller cancellation while waiting for ${stage} stops only the pending launch`,async t=>{
 const f=fixture(),caller=new AbortController(),hold=Promise.withResolvers<boolean>(),checking=Promise.withResolvers<AbortSignal>();
 const p=previews('a',status,()=>({...f.start(),ready:stage==='CLI'?hold.promise:Promise.resolve(true)}),
  (_,signal)=>{checking.resolve(signal);return hold.promise});t.after(p.dispose);
 assert.deepEqual(await p.run('a',open,AbortSignal.abort()),{state:'revoked',links:[]});
 assert.deepEqual(f.stats,[0,0]);
 const pending=p.run('a',open,caller.signal);
 if(stage==='HTTP')await checking.promise;
 caller.abort();assert.deepEqual(f.stats,[1,1]);
 if(stage==='HTTP')assert.ok((await checking.promise).aborted);
 assert.deepEqual(await pending,{state:'revoked',links:[]});
 hold.resolve(true);assert.deepEqual((await p.run('a',list)).links,[]);
});

test('aborting after publication or during reuse leaves a shared preview intact',async t=>{
 const f=fixture(),first=new AbortController(),second=new AbortController();let reuse=false;
 const p=previews('a',status,f.start,(_,signal)=>reuse?
  new Promise<boolean>(resolve=>signal.addEventListener('abort',()=>resolve(false))):Promise.resolve(true));t.after(p.dispose);
 const link=await p.run('a',open,first.signal);assert.equal(link.state,'ready');first.abort();
 reuse=true;const pending=p.run('a',open,second.signal);second.abort();
 assert.deepEqual(await pending,{state:'revoked',links:[]});
 assert.deepEqual((await p.run('a',list)).links,link.links);assert.deepEqual(f.stats,[1,0]);
});
