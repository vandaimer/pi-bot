import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {LobbyState} from '../contract.ts';
import {workspaceView} from '../workspace-view.ts';
import {pickerView} from '../picker-view.ts';

function list(info?:LobbyState,service='ready',active=true){
 const model=pickerView(info,workspaceView(info),service,active);
 assert.equal(model.kind,'list');return model;
}
test('the picker sees display data only; the workspace retains grants and tickets',()=>{
 const model=list({state:'choose',spaces:[{ref:'local:demo',ticket:'private-ticket'}],generation:'private-generation'});
 assert.deepEqual(model.choices,['local:demo']);assert.doesNotMatch(JSON.stringify(model),/private-/);
 const recovery=list({state:'unchecked',spaces:[],ref:'local:demo',session:'private-session' as LobbyState['session']});
 assert.deepEqual(recovery.recovery,{label:'Last linked to',name:'demo'});
 assert.doesNotMatch(JSON.stringify(recovery),/private-/);
});
test('waiting, unavailable and loading remain distinct',()=>{
 const info={state:'waiting',spaces:[],unavailable:[{ref:'local:demo',reason:'starting' as const}]};
 assert.equal(list(info).issues[0]?.label,'Starting');assert.equal(list(info).watching,true);
 assert.equal(list(info,'ready',false).watching,false);
 assert.equal(list(info,'failed').canRefresh,false);assert.match(list(info,'failed').message,/unavailable/);
 assert.equal(list().canRefresh,false);assert.match(list().message,/Checking/);
 assert.equal(list({state:'empty',spaces:[]}).canRefresh,true);
});
test('unsupported hosts have neither selection nor refresh controls',()=>{
 const info={state:'unsupportedHost',spaces:[]};
 const model=pickerView(info,workspaceView(info),'ready',true);
 assert.equal(model.kind,'unsupported');assert.ok(!('choices' in model||'canRefresh' in model));
});

test('the picker and unavailable desktop share the original VM warning',async()=>{
 const {unavailableHint}=await import('../connection.ts');
 assert.match(unavailableHint,/original Space/);
 assert.equal(list({state:'unavailable',spaces:[]}).message,unavailableHint);
});
