import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {EventEmitter} from 'node:events';
import {gate,empty} from '../gate.ts';
import {handover} from '../handover.ts';
import {stream} from '../stream.ts';
import {exchange,plainText,pasteGesture} from '../clipboard.ts';

const sample='Café 🐈\n$(not a command)\n\t"text"\n';
const encoded=Buffer.from(sample).toString('base64');
function drain(input:PassThrough){
 let result='';while(input.readableLength)result+=input.read().toString();return result;
}
async function fixture(t:TestContext){
 const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),kill(){}});
 t.after(()=>{child.emit('close')});
 let valid=true;
 const panel=handover(gate('a',()=>valid,async()=>empty('finished')),()=>stream(()=>child as any));
 const frame=panel.frame('a');child.stdout.write('iVBORw0KGgoAAAAA\n');await frame;
 assert.equal(await panel.clipboard('a','','read',''),'');
 panel.access('a','stop','');const key=panel.input('a','','claim');assert.ok(key);
 assert.equal(drain(child.stdin),'f\n');
 return {panel,key,child,unpin(){valid=false}};
}
test('one explicit transfer in either direction, without interpreting text as input or frame data',async t=>{
 const {panel,key,child}=await fixture(t);
 const write=panel.clipboard('a',key,'write',sample);
 assert.equal(drain(child.stdin),`w1:${encoded}\n`);
 child.stdout.write('w1:ok\n');assert.equal(await write,'ok');
 const read=panel.clipboard('a',key,'read','');
 assert.equal(await panel.clipboard('a',key,'read',''),'');
 const frame=panel.frame('a');assert.equal(drain(child.stdin),'r2:\nf\n');
 child.stdout.write('r2:'+encoded.slice(0,8));child.stdout.write(encoded.slice(8)+'\niVBORw0KGgoAAAAA\n');
 assert.equal(await frame,'iVBORw0KGgoAAAAA');assert.equal(await read,sample);
});
test('no clipboard without session, lease and bounded plain text',async t=>{
 const {panel,key,child}=await fixture(t);
 assert.equal(await panel.clipboard('b',key,'read',''),'');
 assert.equal(await panel.clipboard('a','wrong','write',sample),'');
 assert.equal(await panel.clipboard('a',key,'read',sample),'');
 assert.ok(plainText('á'.repeat(8192)));
 for(const value of ['','\0','\ud800','á'.repeat(8193)])assert.equal(await panel.clipboard('a',key,'write',value),'');
 assert.equal(child.stdin.read(),null);
 const read=panel.clipboard('a',key,'read','');child.stdout.write('r1:/w==\n');assert.equal(await read,'');
});
test('return, reacquisition and pin loss invalidate pending and late responses',async t=>{
 const {panel,key,child,unpin}=await fixture(t);
 const read=panel.clipboard('a',key,'read','');
 const handback=panel.access('a','enable',panel.access('a','read','').nonce);
 assert.equal(await read,'');assert.equal(await panel.clipboard('a',key,'read',''),'');
 assert.equal(drain(child.stdin),'r1:\n[]\nclear\ndrain\n');
 child.stdout.write('drained\n');assert.equal((await handback).state,'enabled');
 panel.access('a','stop','');const other=panel.input('a','','claim');
 const next=panel.clipboard('a',other,'read','');child.stdout.write('r1:'+encoded+'\nr2:eA==\n');
 assert.equal(await next,'x');
 const last=panel.clipboard('a',other,'read','');unpin();child.stdout.write('r3:'+encoded+'\n');
 assert.equal(await last,'');
});
test('browser checks focus before and after each await and never retries denied access',async()=>{
 let focus=false,reads=0,local='',guest='',requests=0;
 const clipboard={readText:async()=>{reads++;return sample},writeText:async(s:string)=>{local=s}};
 const call=(op:'write'|'read')=>exchange(op,async(op,s)=>{requests++;if(op==='read')return guest;guest=s;return 'ok'},()=>focus,clipboard);
 assert.equal(await call('write'),false);assert.equal(reads,0);
 focus=true;const pending=call('write');focus=false;assert.equal(await pending,false);assert.equal(requests,0);
 focus=true;assert.ok(await call('write'));assert.equal(guest,sample);
 const receive=call('read');focus=false;assert.equal(await receive,false);assert.equal(local,'');
 focus=true;assert.ok(await call('read'));assert.equal(local,sample);
 clipboard.readText=async()=>{reads++;throw Error('denied')};
 assert.equal(await call('write'),false);assert.equal(reads,3);assert.equal(requests,3);
});

test('copy shortcuts use a fresh selection, support terminal and discard stale replies',async t=>{
 const {panel,key,child}=await fixture(t);
 const copy=panel.clipboard('a',key,'copy','');
 assert.equal(drain(child.stdin),'c1:\n');
 child.stdout.write('c1:\n');assert.equal(await copy,'');
 const terminal=panel.clipboard('a',key,'copyTerminal','');
 assert.equal(drain(child.stdin),'t2:\n');
 child.stdout.write('c1:eA==\nt2:'+encoded+'\n');assert.equal(await terminal,sample);
 assert.equal(await panel.clipboard('a',key,'copy',sample),'');
});

test('native paste wins, swallowed shortcut falls back once, blur cancels delayed reads',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const sent:[string,boolean][]=[];let reads=0,focus=true;
 const paste=pasteGesture(()=>focus,(text,shift)=>sent.push([text,shift]),()=>assert.fail(),async()=>{reads++;return sample});
 paste.key(false);paste.native('native');t.mock.timers.tick(130);
 assert.equal(reads,0);assert.deepEqual(sent,[['native',false]]);
 paste.key(true);t.mock.timers.tick(130);await Promise.resolve();paste.native('late');
 assert.equal(reads,1);assert.deepEqual(sent,[['native',false],[sample,true]]);
 paste.key(false);t.mock.timers.tick(130);paste.cancel();await Promise.resolve();
 paste.key(false);focus=false;t.mock.timers.tick(130);await Promise.resolve();
 assert.equal(reads,2);assert.equal(sent.length,2);paste.cancel();
});

test('a clipboard timeout cancels queued helper work and invalidates the previous lease',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {panel,key,child}=await fixture(t);
 const copy=panel.clipboard('a',key,'copy','');
 assert.equal(drain(child.stdin),'c1:\n');t.mock.timers.tick(2500);
 assert.equal(await copy,'');assert.equal(drain(child.stdin),'[]\nclear\n');
 assert.equal(panel.input('a',key,'ping'),'');
 const next=panel.input('a','','claim');assert.ok(next&&next!==key);
 child.stdout.write('c1:eA==\n');assert.equal(panel.input('a',next,'ping'),next);
});

test('exchange rejects invalid clipboard text before writing to either destination',async()=>{
 for(const value of ['', 'a\0b', '\ud800', '🐈'.repeat(4097)]){
  const writes:string[]=[];
  const local={readText:async()=>value,writeText:async(text:string)=>{writes.push(text)}};
  for(const direction of ['read','write'] as const){
   const ok=await exchange(direction,async(op,text)=>{
    if(op==='read')return value;
    writes.push(text);return 'ok';
   },()=>true,local);
   assert.equal(ok,false);
  }
  assert.deepEqual(writes,[]);
 }
});

test('a newer gesture supersedes an in-flight fallback and owns the terminal modifier',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const sent:[string,boolean][]=[];
 const paste=pasteGesture(()=>true,(text,shift)=>sent.push([text,shift]),()=>assert.fail(),async()=>'stale');
 paste.key(false);t.mock.timers.tick(120);
 paste.key(true);await Promise.resolve();
 paste.native(sample);t.mock.timers.tick(500);
 assert.deepEqual(sent,[[sample,true]]);
});
