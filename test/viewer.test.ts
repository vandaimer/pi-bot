import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ownerDesktop} from '../viewer.ts';

test('preview never runs for other sessions or returns stale images',async()=>{
 let calls=0,valid=true;
 const show=ownerDesktop({session:'a',match:()=>valid},async()=>{calls++;valid=false;return 'png'});
 assert.equal(await show('b'),'');assert.equal(calls,0);
 assert.equal(await show('a'),'');assert.equal(calls,1);
 assert.equal(await show('a'),'');assert.equal(calls,1);
});
test('only one owner preview in flight; no error details escape',async()=>{
 const show=ownerDesktop({session:'a',match:()=>true},async()=>{throw Error('private')});
 assert.equal(await show('a'),'');
 const get=ownerDesktop({session:'a',match:()=>true},async()=>'png');
 const req=get('a');assert.equal(await get('a'),'');assert.equal(await req,'png');
});
