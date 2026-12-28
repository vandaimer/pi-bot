import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from '../runtime.ts';
import {empty} from '../gate.ts';

for(const cause of ['takeover','pin loss','unload'])test(`${cause} cancels an active command and revokes previews`,async t=>{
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
  assert.ok(aborted&&!links);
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
