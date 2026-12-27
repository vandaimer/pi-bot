import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connection,inspectionFailure} from '../connection.ts';

test('only a verified binding reports a running VM, not a live desktop',()=>{
 assert.equal(connection('bound').label,'VM running');
 assert.match(connection('bound').title,/check the display/);
 for(const state of ['inactive','runtime','unverified','archived','missing','unchecked','unavailable','unknown']){
  const view=connection(state);
  assert.notEqual(view.label,'VM running');assert.ok(view.hint);
 }
});
test('unknown identity is distinct from a stopped VM; restore archived sessions in place',()=>{
 assert.equal(connection('inactive').label,'VM offline');
 assert.equal(connection('unverified').label,'Not verified');
 assert.match(connection('archived').hint!,/Restore/);
});

test('inspection failures keep recovery identifiers but discard stale binding state and offers',()=>{
 const prior={session:'s',ref:'local:demo',generation:'g',state:'bound',spaces:[{ticket:'private'}]};
 const offline=inspectionFailure(prior);
 assert.deepEqual(offline,{state:'unchecked',session:'s',ref:'local:demo',generation:'g',spaces:[]});
 assert.deepEqual(inspectionFailure(offline),offline);
 assert.deepEqual(inspectionFailure(),{state:'unreachable',spaces:[]});
});
