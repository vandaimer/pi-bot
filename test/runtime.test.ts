import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from '../runtime.ts';
import {empty} from '../gate.ts';

for(const cause of ['takeover','pin loss','unload'])test(`${cause} cancels an active command; only takeover preserves published previews`,async t=>{
 t.mock.timers.enable({apis:['setInterval']});
 let valid=true, aborted=false, links=true, panelOpen=true;
 const app=runtime({session:'bound',match:()=>valid},async(_,signal)=>{
  await new Promise<void>(resolve=>signal.addEventListener('abort',()=>{aborted=true;resolve()}));
  return {...empty('finished'),stdout:'stale'};
 },undefined);
 t.mock.method(app.ports,'revoke',()=>{links=false});
 t.mock.method(app.panel,'revoke',()=>{panelOpen=false});
 try{
  const pending=app.agent.run('bound',{kind:'act',command:'example'});
  app.panel.access('other','stop','');
  assert.ok(links&&panelOpen&&!aborted);
  if(cause==='takeover')app.panel.access('bound','stop','');
  else if(cause==='unload')app.dispose();
  else{valid=false;t.mock.timers.tick(501)}
  assert.ok(aborted);assert.equal(links,cause==='takeover');
  assert.equal(panelOpen,cause==='takeover','keep the observation feed only on manual takeover');
  const result=await pending;
  assert.equal(result.stdout,'');assert.notEqual(result.state,'finished');
 }finally{app.dispose()}
});

for(const cause of ['takeover and handback','handback','unload','cancel'])test(`pending readiness cannot admit stale actions after ${cause}`,async t=>{
 const ready=Promise.withResolvers<void>(),cancel=new AbortController();let calls=0;
 const app=runtime({session:'bound',match:()=>true,refresh:()=>ready.promise},async()=>{calls++;return empty('finished')},undefined);
 t.after(()=>app.dispose());t.mock.method(app.ports,'run',async()=>{calls++;return {state:'ready',links:[]}});
 if(cause==='handback')app.panel.access('bound','stop','');
 const action=app.run('bound',{kind:'browser',url:'https://example.org/'},cancel.signal);
 const preview=app.forward('bound',{action:'open',port:8000},cancel.signal);
 if(cause==='cancel')cancel.abort();
 else if(cause==='unload')app.dispose();
 else{
  const stopped=app.panel.access('bound','stop','');
  assert.equal(app.panel.access('bound','enable',stopped.nonce).state,'enabled');
 }
 ready.resolve();assert.equal((await action).state,'revoked');assert.equal((await preview).state,'revoked');assert.equal(calls,0);
});

for(const state of ['enabled','stopped','unavailable'])test(`resuming a hidden panel waits for readiness before reporting ${state}`,async t=>{
 const probe=Promise.withResolvers<void>();let fresh=false,checks=0;
 const app=runtime({session:'bound',match:()=>fresh,refresh:force=>{
  assert.equal(force,false);checks++;return probe.promise;
 }},async()=>empty('finished'),{read:()=>state!=='stopped',save:()=>assert.fail()});
 t.after(app.dispose);
 const revoke=t.mock.method(app.panel,'revoke',()=>{});
 assert.equal((await app.access('other','read','')).state,'disabled');
 const resume=app.access('bound','read','');
 assert.equal(checks,1);assert.equal(revoke.mock.callCount(),0);
 fresh=state!=='unavailable';probe.resolve();
 assert.equal((await resume).state,state);
 assert.equal(revoke.mock.callCount(),fresh?0:1);
});

test('takeover remains immediate during a slow panel refresh',async t=>{
 const probe=Promise.withResolvers<void>();let manual=false;
 const app=runtime({session:'bound',match:()=>true,refresh:()=>probe.promise},async()=>empty('finished'),
  {read:()=>!manual,save:enabled=>{manual=!enabled}});
 t.after(app.dispose);
 const resume=app.access('bound','read','');
 const stop=app.access('bound','stop','');assert.ok(manual);
 probe.resolve();assert.equal((await stop).state,'stopped');assert.equal((await resume).state,'stopped');
});

test('observation is not takeover; a transient failed verification discards results without changing consent',async t=>{
 t.mock.timers.enable({apis:['setInterval']});
 const started=Promise.withResolvers<void>(),finish=Promise.withResolvers<void>();let valid=true,calls=0;
 const app=runtime({session:'bound',match:()=>valid},async()=>{
  calls++;started.resolve();await finish.promise;return {...empty('finished'),stdout:'late'};
 },{read:()=>true,save:()=>assert.fail('observation cannot change consent')});
 t.after(app.dispose);
 const task=app.run('bound',{kind:'act',command:'test'});await started.promise;
 assert.equal((await app.access('bound','read','')).state,'enabled');
 valid=false;t.mock.timers.tick(501);valid=true;finish.resolve();
 assert.deepEqual(await task,empty('access-unverified'));assert.equal(calls,1);
 assert.equal((await app.access('bound','read','')).state,'enabled');
});

test('caller cancellation during the CLI probe prevents dispatch without revoking consent',async t=>{
 const caller=new AbortController(),started=Promise.withResolvers<void>(),ready=Promise.withResolvers<void>();
 let launches=0;
 const app=runtime({session:'bound',match:()=>true},async(_,signal)=>{
  started.resolve();await ready.promise;signal.throwIfAborted();
  launches++;return empty('finished');
 },undefined);t.after(app.dispose);
 const result=app.run('bound',{kind:'act',command:'example'},caller.signal);
 await started.promise;caller.abort();ready.resolve();
 assert.equal((await result).state,'revoked');assert.equal(launches,0);
 assert.equal((await app.run('bound',{kind:'act',command:'example'})).state,'finished');assert.equal(launches,1);
});

test('previewCards requires the live bound session and fences mutations but not polling on handoff',async t=>{
 const ready=Promise.withResolvers<void>();
 const app=runtime({session:'bound',generation:'current',match:()=>true,refresh:()=>ready.promise},async()=>empty('finished'),undefined);
 t.after(app.dispose);
 const calls=t.mock.method(app.ports,'previewCards');
 for(const action of ['list','open','close'] as const){
  assert.equal((await app.previewCards('bound','old',action,undefined,async()=>assert.fail())).state,'unavailable');
  assert.equal((await app.previewCards('other','current',action,undefined,async()=>assert.fail())).state,'unavailable');
  assert.equal((await app.previewCards('bound','current',action,undefined,async()=>false)).state,'unavailable');
 }
 const poll=app.previewCards('bound','current','list',undefined,async()=>true);
 const pending=app.previewCards('bound','current','open',undefined,async()=>true);
 await Promise.resolve();
 const stop=app.panel.access('bound','stop','');app.panel.access('bound','enable',stop.nonce);
 ready.resolve();assert.equal((await pending).state,'unavailable');assert.equal(calls.mock.callCount(),1);
 assert.deepEqual(await poll,{state:'listed',cards:[]});
});

for(const cause of ['cancel','dispose'])test(`previewCards refuses ${cause} during refresh`,async t=>{
 const ready=Promise.withResolvers<void>(),started=Promise.withResolvers<void>(),signal=new AbortController();
 const app=runtime({session:'bound',generation:'g',match:()=>true,refresh:()=>{started.resolve();return ready.promise}},async()=>empty('finished'),undefined);
 t.after(app.dispose);
 const calls=t.mock.method(app.ports,'previewCards');
 const pending=app.previewCards('bound','g','list',undefined,async()=>true,signal.signal);
 await started.promise;
 if(cause==='cancel')signal.abort();else app.dispose();
 ready.resolve();assert.equal((await pending).state,'unavailable');assert.equal(calls.mock.callCount(),0);
});
