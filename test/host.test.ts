import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hostIssue} from '../host.ts';
import {grantAccess,onboarding} from '../onboarding.ts';

test('host support is independent of the browser and the guest OS',()=>{
 assert.equal(hostIssue('linux'),'');assert.equal(hostIssue('darwin'),'macHost');
 assert.equal(hostIssue('win32'),'unsupportedHost');assert.equal(hostIssue('unknown'),'unsupportedHost');
});
test('on a simulated Mac the picker explains the host requirement before CLI or VM discovery',async()=>{
 const original=Object.getOwnPropertyDescriptor(process,'platform')!;
 try{
  Object.defineProperty(process,'platform',{...original,value:'darwin'});
  const wizard=onboarding({root:'/unused',stateDir:'/unused',get cliPath():string{throw Error('unexpected CLI lookup')}});
  assert.deepEqual(wizard.list(),{state:'macHost',spaces:[],unavailable:[]});
  assert.equal(await wizard.connect('local:demo','stale',true,async()=>assert.fail()),'');
  assert.throws(()=>grantAccess('','local:demo'),/Linux Pi server/);
 }finally{Object.defineProperty(process,'platform',original)}
});
