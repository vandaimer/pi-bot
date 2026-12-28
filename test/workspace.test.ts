import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspaceView} from '../workspace-view.ts';
import type {LobbyState} from '../contract.ts';

const session='example' as LobbyState['session'];
test('only a bound session renders chat; recovery keeps the badge, never chat',()=>{
 for(const state of ['bound','inactive','unchecked','archived','missing','unexpected']){
  const view=workspaceView({state,session,spaces:[]});
  assert.equal(view.session,state==='bound'?session:undefined,state);
  assert.ok(view.badge,state);
  assert.equal(view.guideState,undefined);
  assert.equal(view.delay,['archived','missing'].includes(state)?5000:15000,state);
 }
});
test('refresh cadence follows readiness rather than the presence of the optional guide',()=>{
 assert.equal(workspaceView().delay,0);
 assert.equal(workspaceView({state:"cliMissing",spaces:[]}).guideState,"cliMissing");
 for(const state of ['empty','choose','unsupportedHost','cliMissing'])assert.equal(workspaceView({state,spaces:[]}).delay,0);
 assert.equal(workspaceView({state:'unreachable',spaces:[]}).delay,15000);
 for(const reason of ['starting','creating','stopped'] as const){
  const view=workspaceView({state:'waiting',spaces:[],unavailable:[{ref:'local:example',reason}]});
  assert.equal(view.watching,reason!=='stopped');assert.equal(view.delay,reason==='stopped'?0:5000);
 }
});
