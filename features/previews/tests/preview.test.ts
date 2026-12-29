import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewServer} from '../server.ts';
import {portList} from '../ports.ts';
import {previewGuidance,forwardHint} from '../worker.ts';

test('planning and confirmation read the current local binding, never a cached name',()=>{
 const target={spaceRef:'',cliPath:''};
 const {forwardPlan,confirmed}=previewServer(target);
 const reply=JSON.stringify({name:'local:demo',guest_port:8000,local_addr:'127.0.0.1:50000'});
 assert.throws(()=>forwardPlan(8000,50000));
 target.spaceRef='local:demo';
 assert.equal(forwardPlan(8000,50000)[3],target.spaceRef);
 assert.ok(confirmed(reply,8000,50000));
 target.spaceRef='local:replacement';
 assert.equal(confirmed(reply,8000,50000),false);
 assert.equal(forwardPlan(8000,50000)[3],target.spaceRef);
});

test('discovery and port errors advertise the same policy without suggesting blocked ports',()=>{
 for(const text of [previewGuidance.description,previewGuidance.instructions,forwardHint('unsupported_port','open')]){
  assert.ok(text?.includes(portList));
 }
 assert.match(previewGuidance.direction('guest'),/tools\.guest\.act/);
 assert.match(forwardHint('http_unavailable','open',22)!,/127\.0\.0\.1:PORT\//);
});

test('only matching allowed ports extend the legacy ephemeral plan',()=>{
 const {forwardPlan}=previewServer({spaceRef:'local:demo',cliPath:''});
 assert.equal(forwardPlan(8000,8000).at(-1),'8000:8000');
 for(const [guest,local] of [[8000,5173],[22,22],[8765,8765],[8000,0]]){
  assert.throws(()=>forwardPlan(guest,local));
 }
 assert.match(forwardHint('auth_required','open',8000)!,/401.*manual sign-in.*not verified/);
 assert.match(forwardHint('head_unsupported','open',8000)!,/405.*unverified/);
 assert.match(forwardHint('port_in_use','open',8000)!,/same free port.*Never stop host/);
 assert.match(forwardHint('http_403','open',8000)!,/403.*Host or origin.*Never bypass.*127\.0\.0\.1:8000/);
 assert.match(forwardHint('http_502','open',8000)!,/502.*separate act/);
 assert.equal(forwardHint('http_403 private','open',8000),undefined);
});
