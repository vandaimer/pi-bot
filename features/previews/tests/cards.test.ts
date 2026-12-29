import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewServer} from '../server.ts';
const {previews}=previewServer({spaceRef:'local:demo',cliPath:''});
function fixture(ready=true){
 let count=0,stops=0;
 function start(){count++;const end=Promise.withResolvers<void>();let done=false;
  return {ready:Promise.resolve(ready),ended:end.promise,stop:()=>{if(!done){done=true;stops++;end.resolve()}}};
 }
 return {start,get stats(){return [count,stops]}};
}
const open={action:'open' as const,port:5173},list={action:'list' as const},close={action:'close' as const,port:5173};
const status=()=>({state:'enabled'});
test('previewCards only acts on live identities, not an expired or replaced port',async t=>{
 t.mock.timers.enable({apis:['Date'],now:1000});
 const f=fixture(),p=previews('bound',status,f.start,async()=>true,()=>55001);t.after(p.dispose);
 const first=await p.run('bound',open);
 const {cards:[card]}=await p.previewCards('bound','list');
 assert.deepEqual(card,{id:card.id,guest:5173,local:55001,expiresAt:first.links[0].expiresAt});
 assert.ok(card.id&&!('id' in first.links[0]));
 for(const action of ['list','open','close'] as const){
  assert.deepEqual(await p.previewCards('other',action,card.id),{state:'unavailable',cards:[]});
 }
 assert.deepEqual(await p.previewCards('bound','open',card.id),{state:'ready',cards:[card]});
 assert.equal((await p.previewCards('bound','close',card.id)).state,'closed');
 await p.run('bound',open);
 for(const action of ['open','close'] as const)assert.equal((await p.previewCards('bound',action,card.id)).state,'not_open');
 const [next]=(await p.previewCards('bound','list')).cards;assert.notEqual(next.id,card.id);
 t.mock.timers.setTime(Date.parse(next.expiresAt));
 assert.deepEqual((await p.previewCards('bound','open',next.id)).cards,[]);
 assert.deepEqual((await p.previewCards('bound','list')).cards,[]);
 assert.deepEqual(f.stats,[2,2]);
});
test('previewCards rechecks HTTP and rejects revocation during Open',async t=>{
 const f=fixture(),hold=Promise.withResolvers<boolean>();let probes=0;
 const p=previews('bound',status,f.start,async()=>++probes===1||hold.promise);t.after(p.dispose);
 await p.run('bound',open);
 const [card]=(await p.previewCards('bound','list')).cards;
 const result=p.previewCards('bound','open',card.id);
 p.revoke();hold.resolve(true);
 assert.deepEqual((await result).cards,[]);assert.equal(probes,2);assert.deepEqual(f.stats,[1,1]);
});
test('cards stay openable and report the last HTTP status independently',async t=>{
 let code=403;
 const f=fixture(),p=previews('bound',status,f.start,async()=>code);t.after(p.dispose);
 assert.equal((await p.run('bound',open)).state,'ready');
 const [card]=(await p.previewCards('bound','list')).cards;
 assert.equal(card.httpStatus,403);
 for(code of [403,401,405,500,200]){
  assert.deepEqual(await p.previewCards('bound','open',card.id),{state:'ready',cards:[{...card,httpStatus:code}]});
 }
 assert.deepEqual(f.stats,[1,0]);
});
