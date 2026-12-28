import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {paths,readBinding} from '../binding.ts';
import {onboarding} from '../onboarding.ts';
import {recovery,sessionFence} from '../recovery.ts';

const session='00000000-0000-7000-8000-000000000001';
const generation='00000000-0000-7000-8000-000000000002';
const next='00000000-0000-7000-8000-000000000003';

test('live, archived, uncertain and canceled checks never release a binding',async()=>{
 const pin={session,generation};
 const {check}=recovery(()=>pin,()=>assert.fail('unexpected release'));
 for(const archived of [true,false]){
  assert.equal(await check(async workspace=>[{workspace,archived}]),archived?'archived':'live');
 }
 assert.equal(await check(async()=>{throw Error('offline')}),'unchecked');
 assert.equal(await check(async()=>[{workspace:next,archived:false}]),'unchecked');
 assert.equal(await check(async()=>undefined as never),'unchecked');
 const stop=new AbortController();
 assert.equal(await check(async()=>{stop.abort();return []},stop.signal),'unchecked');
});

test('permanent removal only releases the matching session once, including a concurrent startup check',async()=>{
 let pin:{session:string,generation:string}|undefined={session,generation};
 const calls:string[][]=[];
 const {check,removed}=recovery(()=>pin,(...args)=>{calls.push(args);pin=undefined;return true});
 const startup=check(async()=>[]);
 assert.equal(removed(next),false);
 assert.equal(removed(session),true);
 assert.equal(removed(session),false);
 assert.equal(await startup,'unchecked');
 await check(async()=>assert.fail('unbound'));
 assert.deepEqual(calls,[[session,generation]]);
});

test('an old response cannot revoke a replacement or outlive the server',async()=>{
 let pin:{session:string,generation:string}|undefined={session,generation};
 const {check}=recovery(()=>pin,()=>assert.fail('stale release'));
 const old=check(async()=>[]);pin={session,generation:next};
 assert.equal(await old,'unchecked');
 const pending=check(async()=>[]);pin=undefined;
 assert.equal(await pending,'unchecked');
});

test('a different Pi store cannot clear a binding and an old removal cannot revoke a later grant',async t=>{
 const home=mkdtempSync(join(tmpdir(),'space-recovery-'));
 t.after(()=>rmSync(home,{recursive:true,force:true}));
 const config=paths(home),wizard=onboarding(config);
 mkdirSync(config.root,{recursive:true,mode:0o700});
 function write(generation:string){
  const data=JSON.stringify({session,generation,ref:'local:demo',hash:'a'.repeat(64)});
  for(const name of ['space-pin.json','space-consent.json'])writeFileSync(join(config.root,name),data,{mode:0o600});
 }
 write(generation);
 let pin=readBinding(config);
 assert.equal(pin.match(),false);
 const {check,removed}=recovery(()=>pin,wizard.revoke);
 const stale=check(async()=>[]);write(next);
 assert.equal(await stale,'missing');assert.equal(removed(session),false);
 pin=readBinding(config);assert.equal(pin.generation,next);
 assert.equal(await check(async id=>{assert.equal(id,session);return []}),'missing');
 assert.equal(readBinding(config).generation,next);assert.equal(removed(session),true);
 assert.equal(readBinding(config).session,'');
 assert.equal((await wizard.list()).state,'cliMissing');
});

test('unlink and replacement never turn the previous chat into an ordinary host session during this load',()=>{
 const fence=sessionFence(),disabled={state:'disabled',activity:''};
 fence.remember(session);
 assert.equal(fence.status(next,disabled),disabled);
 for(const state of ['enabled','unavailable','stopped'])assert.equal(fence.status(session,{state,activity:'idle'}).state,state);
 assert.equal(fence.status(session,disabled).state,'unlinked');
 fence.remember(next);
 assert.equal(fence.status(session,disabled).state,'unlinked');
 assert.equal(fence.status(next,disabled).state,'unlinked');
 assert.equal(fence.status('unrelated',disabled),disabled);
});
