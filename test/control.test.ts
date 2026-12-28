import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {EventEmitter} from 'node:events';
import {stream} from '../stream.ts';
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
test('lost keyup resets held input once without ending a live lease',t=>{
 t.mock.timers.enable({apis:['Date'],now:1000});
 let resets=0;
 const lease=control(rows=>{assert.ok(rows.length);return true},()=>assert.fail(),()=>{resets++;return true});
 const a=lease.request('','claim');
 lease.request(a,'[[4,1,65505],[4,1,65],[4,0,65]]');
 t.mock.timers.tick(2000);assert.equal(lease.request(a,'ping'),a);
 t.mock.timers.tick(999);lease.expire();assert.equal(resets,0);
 t.mock.timers.tick(1);lease.expire();assert.equal(resets,1);
 assert.equal(lease.request(a,'ping'),a);t.mock.timers.tick(3000);
 assert.ok(lease.owns(a));assert.equal(resets,1);
});
test('drag activity postpones idle release; completed input never resets queued work',t=>{
 t.mock.timers.enable({apis:['Date'],now:1000});
 let resets=0;
 const lease=control(rows=>{if(!rows.length)resets++;return true});
 const a=lease.request('','claim');
 lease.request(a,'[[5,1,10,20]]');t.mock.timers.tick(2000);
 lease.request(a,'[[5,1,20,30]]');t.mock.timers.tick(1000);
 lease.expire();assert.equal(resets,0);
 t.mock.timers.tick(2000);lease.expire();assert.equal(resets,1);
 lease.request(a,'[[4,1,65],[4,0,65],[5,1,20,30],[5,0,20,30],[5,8,20,30]]');
 t.mock.timers.tick(3000);lease.expire();assert.equal(resets,1);
 lease.request(a,'[[4,1,65]]');lease.request(a,'reset');
 t.mock.timers.tick(3000);lease.expire();assert.equal(resets,2);
});
test('idle release queues a barrier behind clipboard work while frames and pings continue',async t=>{
 t.mock.timers.enable({apis:['Date','setInterval'],now:1000});
 const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),kill(){}});
 const s=stream(()=>child as any);t.after(()=>{child.emit('close')});
 const key=s.input('','claim');s.input(key,'[[4,1,65]]');
 t.mock.timers.tick(2000);assert.equal(s.input(key,'ping'),key);
 const frame=s.frame();child.stdout.write('iVBORw0KGgoAAAAA\n');await frame;
 const read=s.clipboard(key,'read','');t.mock.timers.tick(1200);
 assert.equal(child.stdin.read(child.stdin.readableLength).toString(),'[[4,1,65]]\nf\nr1:\nbarrier\n');
 child.stdout.write('r1:eA==\n');assert.equal(await read,'x');assert.ok(s.owns(key));
});
