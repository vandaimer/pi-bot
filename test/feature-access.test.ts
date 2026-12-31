import {test} from 'node:test';
import assert from 'node:assert/strict';
import {featureAccess} from '../feature-access.ts';
import {gate,empty} from '../gate.ts';

function fixture(){
 let calls=0;
 const agent=gate('bound',()=>true,async()=>{calls++;return empty('finished')});
 const current={app:{agent,run:agent.run},pin:{session:'bound',match:()=>true,refresh:async()=>{}},disposed:false};
 const access=featureAccess(()=>current,async()=> 'live');
 return {access,current,agent,get calls(){return calls}};
}
test('feature leases close on takeover even after control returns',async()=>{
 const f=fixture();
 assert.equal(await f.access.acquire('other',{}),undefined);
 const lease=await f.access.acquire('bound',{});assert.ok(lease?.valid());
 const {nonce}=f.agent.access('bound','stop','');f.agent.access('bound','enable',nonce);
 assert.equal(lease.valid(),false);assert.equal((await lease.run({kind:'screen'})).state,'revoked');
 assert.equal(f.calls,0);
 const fresh=await f.access.acquire('bound',{});assert.ok(fresh?.valid());
 assert.equal((await fresh.run({kind:'screen'})).state,'finished');assert.equal(f.calls,1);
});
test('replacement, cancellation and disposal invalidate gate access',async()=>{
 for(const reason of ['abort','replace','dispose']){
  const f=fixture(),controller=new AbortController();
  const lease=await f.access.acquire('bound',{abortSignal:controller.signal});assert.ok(lease?.valid());
  if(reason==='abort')controller.abort();
  if(reason==='replace')f.current.app={...f.current.app};
  if(reason==='dispose')f.current.disposed=true;
  assert.equal((await lease.run({kind:'screen'})).state,'revoked');assert.equal(f.calls,0);
 }
});

test('a transient identity failure invalidates an existing lease, even after recovery',async()=>{
 let ready=true;
 const f=fixture();
 const agent=gate('bound',()=>ready,async()=>empty('finished'));
 f.current.app={agent,run:agent.run};
 const lease=await f.access.acquire('bound',{});assert.ok(lease?.valid());
 ready=false;assert.equal(await f.access.live('bound',{}),false);
 ready=true;assert.equal(lease.valid(),false);
});
