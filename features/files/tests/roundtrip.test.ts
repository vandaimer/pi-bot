import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {gate,empty} from '../../../gate.ts';
import {attachmentBytes} from '../attachment.ts';
import {deliveries} from '../delivery.ts';
import {grants,resolveSent} from '../provenance.ts';
import {filePlan} from '../transport.ts';

// Synthetic transcript + real host files and guest Python, no live Cua binding.
test('thread upload → gate → guest program → owner receipt preserves every byte',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pibot-roundtrip-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const session='bound',name='abcd1234-sample.bin',source={entry:7,conversation:'2',name};
 const path=join(root,session,name),original=randomBytes(450000);
 await mkdir(join(root,session));await writeFile(path,original);
 const ticket=grants<typeof source>(),outbox=deliveries();t.after(outbox.clear);
 const runtime=gate(session,()=>true,async job=>{
  if(job.kind!=='upload'&&job.kind!=='download')throw Error('wrong job');
  const {program,input,decode}=filePlan(job);
  const result=spawnSync('python3',['-I','-c',program],{input,encoding:'utf8',timeout:2000});
  assert.equal(result.status,0);
  const data=decode(result.stdout);assert.notEqual(data,undefined);
  return {...empty('finished'),data:data!};
 });
 const guest=await ticket.during(source,async key=>{
  const claim=ticket.take(key);assert.ok(claim);
  const entry={id:7,conversationId:2,kind:'input',data:{author:{kind:'person'},mentions:[
   {type:'pi.files.file',outcome:'cut',subject:{machine:'local',path}}]}};
  const sent=await resolveSent(claim,{conversation:{id:2}},async()=>({items:[entry],more:false}),'input');
  assert.ok(sent);
  const file=await attachmentBytes(root,session,sent.path,new AbortController().signal);
  return runtime.run(session,{kind:'upload',...file});
 });
 assert.match(guest.data,/^\/tmp\/pibot-[\da-f-]{36}\/sample\.bin$/);
 t.after(()=>rm(dirname(guest.data),{recursive:true,force:true}));
 const reply=await runtime.run(session,{kind:'download',path:guest.data});
 assert.equal(reply.state,'finished');
 const card=outbox.put(session,guest.data,reply.data);assert.equal(card.name,'sample.bin');
 const chunks:Buffer[]=[];
 for(let i=0;i<4;i++){
  const part=await outbox.authorizedPart(session,card.id,i,async()=>true);
  assert.ok(part.data);chunks.push(Buffer.from(part.data,'base64'));
  if(!part.more)break;
 }
 assert.equal(chunks.length,3);assert.deepEqual(Buffer.concat(chunks),original);
});
