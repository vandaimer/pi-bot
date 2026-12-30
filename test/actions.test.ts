import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dispatch} from '../features-worker.ts';

test('all action combinations: reject before calling any RPC or invoke exactly one',async()=>{
 for(let mask=0;mask<32;mask++){
  const calls:string[]=[];
  const record=(key:string)=>async()=>{calls.push(key);return {state:'ok'}};
  const result=await dispatch({
   command:mask&1?'pwd':undefined,
   browser:mask&2?'https://example.org':undefined,
   forward:mask&4?{action:'list'}:undefined,
   seconds:mask&8?10:undefined,
   attachment:mask&16?'deadbeef-x':undefined,
  },{attachment:record('attachment'),command:record('command'),browser:record('browser'),forward:record('forward')});
  const expected=new Map([[16,'attachment'],[1,'command'],[9,'command'],[2,'browser'],[4,'forward']]).get(mask);
  assert.deepEqual(calls,expected?[expected]:[],`mask ${mask}`);
  assert.equal(result.state,expected?'ok':'invalid_action');
 }
});
