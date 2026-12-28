import {test} from 'node:test';
import assert from 'node:assert/strict';
import {desktopView,surfaceNotice} from '../desktop-view.ts';

test('manual mode requires a visible, idle, stopped panel and no transition',()=>{
 for(const service of ['ready','failed','loading'])for(const state of ['enabled','stopped','disabled','unavailable','unknown'])
 for(const activity of ['idle','busy'])for(const active of [false,true])for(const pending of [false,true]){
  const model=desktopView(service,{state,activity},'live',active,pending);
  const connected=service==='ready'&&['enabled','stopped'].includes(state);
  assert.equal(!!model.mode,connected&&active);
  assert.equal(model.mode==='manual',connected&&active&&state==='stopped'&&activity==='idle'&&!pending);
  if(!connected)assert.equal(model.online,false);
 }
});
test('busy agent can be stopped; handback must wait for idle',()=>{
 const busy=(state:string)=>desktopView('ready',{state,activity:'busy'},'live',true,false);
 assert.equal(busy('enabled').disabled,false);
 assert.equal(busy('stopped').disabled,true);
 assert.equal(busy('stopped').label,'Stopping…');
 assert.equal(busy('unavailable').guide,true);
});
test('a snapshot is not a live input connection',()=>{
 assert.equal(surfaceNotice('ready','preview','Timeout',''),'Last snapshot · input unavailable. Timeout');
 assert.equal(surfaceNotice('failed','live','',''),'Display service unavailable.');
 assert.equal(surfaceNotice('ready','live','','Lease lost'),'Lease lost');
});
