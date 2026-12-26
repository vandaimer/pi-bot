import {test} from 'node:test';
import assert from 'node:assert/strict';
import {control} from '../control.ts';
import {point} from '../manual.ts';

test('unauthorized input, contention, release and validation',()=>{
 const writes:number[][][]=[];const lease=control(rows=>{writes.push(rows);return true});
 const keys='[[4,1,65505]]';assert.equal(lease.request('',keys),'');
 const a=lease.request('','claim');assert.ok(a);assert.equal(lease.request('','claim'),'');
 assert.equal(lease.request('other',keys),'');assert.equal(lease.request('other','release'),'');
 assert.equal(lease.request(a,keys),a);lease.request(a,'release');assert.deepEqual(writes,[[[4,1,65505]],[]]);
 const b=lease.request('','claim');assert.ok(b&&b!==a);assert.equal(lease.request(a,keys),'');
 assert.equal(lease.request(b,'[[5,1,-1,70000]]'),'');assert.equal(lease.request(b,'ping'),'');
});
test('disconnect releases the input lease',t=>{
 t.mock.timers.enable({apis:['Date'],now:1000});let cleared=false;
 const lease=control(rows=>{cleared=!rows.length;return true});const a=lease.request('','claim');
 t.mock.timers.tick(2500);assert.equal(lease.request(a,'ping'),a);t.mock.timers.tick(3300);lease.expire();assert.ok(cleared);assert.ok(lease.request('','claim'));
});
test('proportional image fit, black bars and drag bounds',()=>{
 const img={naturalWidth:1280,naturalHeight:800,getBoundingClientRect:()=>({left:10,top:50,width:640,height:600})} as HTMLImageElement;
 assert.equal(point(img,120,70,false),undefined);assert.deepEqual(point(img,330,350,false),[32768,32768]);
 assert.deepEqual(point(img,700,25,true),[65535,0]);
});
