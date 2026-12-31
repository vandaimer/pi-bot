import {test} from 'node:test';
import assert from 'node:assert/strict';
import {grants,resolveSent} from '../provenance.ts';
const source={conversation:'2',entry:4,name:'deadbeef-file'};
const view={conversation:{id:2}};
const subject={machine:'local',path:'/session/deadbeef-file'};
const message={id:4,conversationId:2,kind:'input',data:{author:{kind:'person'},mentions:[{type:'pi.files.file',outcome:'expanded',subject}]}};
test('claims are single-use, scoped to one worker and removed after errors',async()=>{
 const store=grants<typeof source>();let last='';
 await store.during(source,async ticket=>{
  assert.equal(grants().take(ticket),undefined);assert.equal(store.take('forged'),undefined);
  assert.equal(store.take(ticket),source);assert.equal(store.take(ticket),undefined);
 });
 await assert.rejects(store.during(source,async ticket=>{last=ticket;throw Error('interrupted')}));
 assert.ok(last);assert.equal(store.take(last),undefined);
});
test('server reconstructs a reference from paginated committed entries, not the caller',async()=>{
 const proof=await resolveSent(source,view,async max=>{
  if(max===undefined)return {items:[{id:7,conversationId:2,kind:'result'}],more:true};
  assert.equal(max,6);return {items:[message],more:false};
 },'input');
 assert.deepEqual(proof,subject);
});
test('reject missing, stale, inherited and subagent references before file I/O',async()=>{
 for(const invalid of [null,{conversation:{id:3}},{conversation:{id:2,owner:1}}]){
  assert.equal(await resolveSent(source,invalid,async()=>assert.fail('read denied conversation'),'input'),undefined);
 }
 for(const items of [[],[{...message,conversationId:1}],[message,{...message,id:9}],
  [{...message,data:{...message.data,author:{kind:'plugin'}}}], [{...message,data:{...message.data,mentions:[]}}]]){
  assert.equal(await resolveSent(source,view,async()=>({items,more:false}),'input'),undefined);
 }
});
