import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliveries} from '../delivery.ts';
import {picture} from '../picture.ts';

test('owner receipts: bounded, isolated, expiring, no guest re-read',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const box=deliveries();t.after(box.clear);
 const shot=box.put('session',undefined,'AA==');
 assert.equal(shot.name,'screenshot.png');assert.equal(shot.bytes,1);
 assert.equal(box.read('other',shot.id),undefined);assert.equal(box.read('session',shot.id),'AA==');
 for(let i=0;i<4;i++)box.put('session','/tmp/zip.zip','AQ==');
 assert.equal(box.read('session',shot.id),undefined);
 const empty=box.put('session','/tmp/empty','');assert.equal(box.read('session',empty.id),'');
 t.mock.timers.tick(900000);assert.equal(box.read('session',empty.id),undefined);
 const final=box.put('session','/a','AA==');box.clear();assert.equal(box.read('session',final.id),undefined);
});
test('only known raster signatures enable image preview',()=>{
 assert.equal(picture(Buffer.from('89504e470d0a1a0a0000000d494844520000040000000300','hex')),'image/png');
 assert.equal(picture(Buffer.from('ffd8ffc00008080040005001','hex')),'image/jpeg');
 assert.equal(picture(Buffer.from('RIFF0000WEBPVP8X'+'\0'.repeat(14))),'image/webp');
 assert.equal(picture(Buffer.from('89504e470d0a1a0a0000000d494844520000200000002000','hex')),'');
 assert.equal(picture(Buffer.from('ffd8ffc0000808ffffffffff','hex')),'');
 for(const value of ['<svg/>','<html>','%PDF','PK',''])assert.equal(picture(Buffer.from(value)),'');
});
test('receipt chunks are independently decodable; polls have no bytes',async t=>{
 const box=deliveries();t.after(box.clear);
 const original=Buffer.alloc(300000,181);
 const {id}=box.put('session','/tmp/file',original.toString('base64'));
 const part=(session:string,id:string,index?:number)=>box.authorizedPart(session,id,index,async()=>true);
 assert.equal((await part('session',id)).data,undefined);
 assert.deepEqual(await part('other',id,0),{});
 const first=await part('session',id,0),second=await part('session',id,1);
 assert.deepEqual(await box.authorizedPart('session',id,1,async()=>false),{});
 assert.deepEqual(await box.authorizedPart('session',id,1,async()=>{box.clear();return true}),{});
 assert.equal(first.more,true);assert.equal(second.more,false);
 assert.deepEqual(Buffer.concat([first,second].map(x=>Buffer.from(x.data!,'base64'))),original);
});
