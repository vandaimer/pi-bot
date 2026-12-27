import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {control} from '../control.ts';
import {connectInput,manualLabel} from '../input-session.ts';

test('reload waits for the old lease, clears held keys and reconnects without replay',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:1000});
 const writes:number[][][]=[];
 const lease=control(rows=>{writes.push(rows);return true});
 const old=lease.request('','claim');lease.request(old,'[[4,1,65]]');
 let active='';
 const stop=connectInput(async(k,b)=>lease.request(k,b),key=>{active=key;return ()=>{active=''}},()=>assert.fail());
 await flush();for(const ms of [300,600,1000]){t.mock.timers.tick(ms);await flush();assert.equal(active,'')}
 t.mock.timers.tick(1500);await flush();assert.ok(active&&old!==active&&lease.owns(active));
 assert.equal(lease.request(old,'ping'),'');assert.deepEqual(writes,[[[4,1,65]],[]]);
 stop();assert.equal(active,'');assert.ok(lease.request('','claim'));
});
test('never displaces another tab and stops retrying after a bounded wait',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:1000});
 const lease=control(()=>true),other=lease.request('','claim');let calls=0,failed=0;
 const stop=connectInput(async(k,b)=>{calls++;return lease.request(k,b)},()=>assert.fail(),()=>failed++);
 await flush();for(let i=0;i<15;i++){t.mock.timers.tick(1000);assert.equal(lease.request(other,'ping'),other);await flush()}
 assert.equal(calls,6);assert.equal(failed,1);stop();assert.ok(lease.owns(other));
});
test('a claim arriving after unmount is returned, never attached',async()=>{
 const held=Promise.withResolvers<string>(),calls:string[]=[];
 const stop=connectInput(async(k,b)=>{calls.push(`${b}:${k}`);return held.promise},()=>assert.fail(),()=>assert.fail());
 stop();held.resolve('late');await flush();assert.deepEqual(calls,['claim:','release:late']);
});
test('lost input renews only ownership; a late heartbeat cannot detach its replacement',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const late=Promise.withResolvers<string>(),calls:string[]=[];let lost=()=>{},n=0;
 const stop=connectInput(async(k,b)=>{calls.push(`${b}:${k}`);return b==='claim'?String(++n):b==='ping'?late.promise:''},(key,fail)=>{lost=fail;return ()=>{calls.push('detach:'+key)}},()=>assert.fail());
 await flush();t.mock.timers.tick(1000);await flush();lost();t.mock.timers.tick(300);await flush();late.resolve('');await flush();stop();
 assert.deepEqual(calls,['claim:','ping:1','detach:1','release:1','claim:','detach:2','release:2']);
});
test('only a connected input channel is labelled as human control',()=>{
 assert.equal(manualLabel('manual'),'You are in control');
 for(const state of ['loading','jpeg','offline','png'])assert.match(manualLabel(state),/reconnecting/);
 for(const state of ['failed','blocked','preview'])assert.match(manualLabel(state),/unavailable/);
});
