import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handover} from '../handover.ts';
import {gate,empty} from '../gate.ts';
import {stream} from '../stream.ts';
import {PassThrough} from 'node:stream';
import {EventEmitter} from 'node:events';
test('frame pull, manual lease and return respect the session and gate',async()=>{
 const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),kill(){}});
 const g=gate('a',()=>true,async()=>empty('finished'));
 const panel=handover(g,()=>stream(()=>child as any));
 assert.equal(await panel.frame('b'),'');const p=panel.frame('a');child.stdout.write('iVBORw0KGgoAAAAA\n');assert.equal(await p,'iVBORw0KGgoAAAAA');
 assert.equal(panel.input('b','','claim'),'');assert.equal(panel.input('a','','claim'),'');
 panel.access('a','stop','');const k=panel.input('a','','claim');assert.ok(k);
 assert.equal(panel.input('a',k,'[[5,1,1,1]]'),k);
 panel.access('a','enable',g.access('a','read','').nonce);assert.equal(panel.input('a',k,'ping'),'');
 panel.access('a','stop','');assert.equal(panel.input('a',k,'ping'),'');assert.ok(panel.input('a','','claim'));
 child.emit('close');
});
test('lost binding closes the feed and discards late frames even after recovery',async()=>{
 let valid=true,closed=0,released=0;
 const g=gate('a',()=>valid,async()=>empty('finished'));
 const late=Promise.withResolvers<string>();
 const panel=handover(g,()=>({closed:false,frame:()=>late.promise,close:()=>{closed++},release:()=>{released++}} as any));
 const pending=panel.frame('a');assert.equal(await panel.frame('b'),'');assert.equal(closed,0);
 valid=false;assert.equal(panel.input('a','','claim'),'');valid=true;
 late.resolve('stale');assert.equal(await pending,'');panel.revoke();
 assert.equal(closed,1);assert.equal(released,1);
});

test('app and side panel share only a pending frame for the authorized session',async()=>{
 let pulls=0;
 const frame=Promise.withResolvers<string>();
 const g=gate('a',()=>true,async()=>empty('finished'));
 const panel=handover(g,()=>({closed:false,frame:()=>{pulls++;return frame.promise},release(){},close(){}} as any));
 const first=panel.frame('a'),second=panel.frame('a');assert.equal(await panel.frame('b'),'');
 frame.resolve('jpeg');assert.deepEqual(await Promise.all([first,second]),['jpeg','jpeg']);assert.equal(pulls,1);
 await panel.frame('a');assert.equal(pulls,2);panel.revoke();
});

test('desktop failures expose only fixed stage codes; no session or input fallback',async()=>{
 for(const [line,expected] of [['!service','service'],['!connect','connect'],['!raw private data','helper'],['!__proto__','helper']]){
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),kill(){}});
  const panel=handover(gate('a',()=>true,async()=>empty('finished')),()=>stream(()=>child as any));
  const request=panel.frame('a');child.stdout.write(line+'\n');assert.equal(await request,'');
  assert.equal(panel.issue('a'),expected);assert.equal(panel.issue('b'),'access');
  panel.access('a','stop','');assert.equal(panel.input('a','','claim'),'');
 }
});
