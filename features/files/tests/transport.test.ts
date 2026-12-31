import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {rmSync,symlinkSync} from 'node:fs';
import {dirname} from 'node:path';
import {filePlan,type FileJob} from '../transport.ts';
import {gate,empty} from '../../../gate.ts';
import {plan} from '../../../adapter.ts';

// Exercise the exact guest program locally, without Cua or a binding.
function run(job:FileJob){
 const {program,input,decode}=filePlan(job);
 const result=spawnSync('python3',['-I','-c',program],{input,encoding:'utf8',timeout:2000});
 return result.status===0?decode(result.stdout):undefined;
}
test('binary and empty round trips; no shell, host path or user data in argv',t=>{
 for(const bytes of [randomBytes(180000),Buffer.alloc(0)]){
  const job={kind:'upload',name:'ação $(echo) |.png',bytes} as const;
  const spec=plan(job,'','local:test');
  assert.ok(!spec.args.join(' ').includes(job.name));
  const path=run(job);assert.ok(path);assert.match(path,/^\/tmp\/pibot-[\da-f-]{36}\//);
  t.after(()=>rmSync(dirname(path),{recursive:true,force:true}));
  assert.equal(run({kind:'download',path}),bytes.toString('base64'));
  symlinkSync(path,path+'.link');assert.equal(run({kind:'download',path:path+'.link'}),undefined);
 }
});
test('reject malformed replies, wrong acknowledgments and invalid paths',()=>{
 const put=(name:string)=>filePlan({kind:'upload',name,bytes:Buffer.of(1)});
 assert.throws(()=>filePlan({kind:'download',path:'/tmp/\ud800'}));
 assert.throws(()=>put('../x'));assert.throws(()=>filePlan({kind:'download',path:'x'}));
 assert.equal(put('a').decode('stored:unknown'),undefined);
 const get=filePlan({kind:'download',path:'/tmp/a'});
 assert.equal(get.decode('0'.repeat(64)+':AQ=='),undefined);
 assert.equal(get.decode('truncated'),undefined);
});
test('file jobs share the session fence and takeover discards data',async()=>{
 let calls=0;
 const g=gate('bound',()=>true,async()=>{calls++;g.access('bound','stop','');return {...empty('finished'),data:'secret'}});
 const job={kind:'download',path:'/tmp/a'} as const;
 assert.equal((await g.run('other',job)).state,'disabled');assert.equal(calls,0);
 const result=await g.run('bound',job);assert.equal(result.data,'');assert.equal(result.state,'revoked');
});
