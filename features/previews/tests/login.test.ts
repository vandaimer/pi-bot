import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {candidates,issueLogin,loginPage} from '../login.ts';
import {ownerDestination} from '../destination.ts';

const url='http://127.0.0.1:8000/_pi-roam/sign-in/owner/#'+'a'.repeat(42)+'A';
const stdout='Open '+url+'\nIt works once, for 10 minutes. `pi-roam login` makes a new one.\n';
function fixture(){
 const entry={id:'first',guest:8000,url:'http://127.0.0.1:8000/',expiresAt:new Date(Date.now()+60000).toISOString()};
 const calls:unknown[]=[];
 const list={state:'listed',links:[entry]};
 const reply={state:'finished',stderr:'',stdout,exitCode:0};
 const app={list:async()=>list.links.map(link=>({...link})),run:async()=>{calls.push(true);return reply}};
 const issue=(signal?:AbortSignal)=>issueLogin(app,entry.id,signal,async()=>true);
 return {entry,calls,list,reply,app,issue};
}
test('listing does not issue; explicit owner action runs only the fixed command',async()=>{
 const {app,entry,calls,issue}=fixture();
 assert.deepEqual(await candidates(app),[{id:entry.id,guest:entry.guest,expiresAt:entry.expiresAt}]);assert.equal(calls.length,0);
 assert.equal(await issue(),url);
 assert.equal(calls.length,1);
});
test('stale, unavailable, mismatched and expiring tunnels cannot trigger issuance',async()=>{
 for(const change of [{guest:8080},{guest:22,url:'http://127.0.0.1:22/'},{url:'http://127.0.0.1:50000/'},{url:'http://localhost:8000/'},{expiresAt:'invalid'},{expiresAt:new Date(Date.now()+5000).toISOString()}]){
  const {entry,calls,issue}=fixture();Object.assign(entry,change);
  assert.equal(await issue(),'');assert.equal(calls.length,0);
 }
 const {app,calls,issue,list}=fixture();
 assert.equal(await issueLogin(app,'stale'),'');
 assert.equal(await issue(AbortSignal.abort()),'');list.links=[];
 assert.equal(await issue(),'');assert.equal(calls.length,0);
});
test('never pass through malformed destinations, diagnostics, additional lines or failures',async()=>{
 for(const bad of [url+'?',url+'\n',url.slice(0,-1),url.replace('8000','8080'),url.replace('127.0.0.1','localhost'),url.replace('8000','8000@evil.test'),url.replace('owner','invite'),url.replace('#','?'),url.replace('http:','https:')]){
  const {reply,issue}=fixture();assert.equal(ownerDestination(bad,8000),false);
  reply.stdout=stdout.replace(url,bad);assert.equal(await issue(),'');
 }
 for(const change of [{stderr:'private'},{stdout:'private\n'+stdout},{stdout:stdout+url},{state:'revoked'},{exitCode:1}]){
  const {reply,issue}=fixture();Object.assign(reply,change);assert.equal(await issue(),'');
 }
});
test('revocation, replacement and cancellation in flight discard the reply',async()=>{
 for(const mode of ['revoked','replacement','abort','throw']){
  const {app,list,issue,entry,reply}=fixture(),cancel=new AbortController();
  app.run=async()=>{
   if(mode==='throw')throw Error('private');
   if(mode==='abort')cancel.abort();
   list.links=mode==='replacement'?[{...entry,id:'replacement'}]:mode==='revoked'?[]:[entry];return reply;
  };
  assert.equal(await issue(cancel.signal),'');
 }
});

test('login preflight sends no credentials, refuses redirects, 403 and non-HTML',async t=>{
 let status=200,type='text/html; charset=utf-8';
 const server=createServer((req,res)=>{
  assert.equal(req.url,'/_pi-roam/sign-in/owner/');assert.equal(req.headers.cookie,undefined);
  res.writeHead(status,{'content-type':type});res.end();
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>{server.close()});
 const addr=server.address();assert.ok(addr&&typeof addr!=='string');
 assert.ok(await loginPage(addr.port));
 for(status of [302,403,500])assert.equal(await loginPage(addr.port),false);
 status=200;type='application/json';assert.equal(await loginPage(addr.port),false);
 const {app,entry,calls}=fixture();
 assert.equal(await issueLogin(app,entry.id,undefined,async()=>false),'');
 assert.equal(calls.length,0);
});

test('archiving blocks private listing, issuance and delivery during a request',async()=>{
 const {app,entry,calls,reply}=fixture();
 let active=false;
 app.list=async()=>active?[entry]:[];
 const request=()=>issueLogin(app,entry.id,undefined,async()=>true);
 assert.deepEqual(await candidates(app),[]);
 assert.equal(await request(),'');assert.equal(calls.length,0);
 active=true;
 app.run=async()=>{active=false;return reply};
 assert.equal(await request(),'');assert.equal(active,false);
});

test('a forbidden HEAD / does not exclude a live preview from owner sign-in',async()=>{
 const {app,entry,issue,calls}=fixture();
 Object.assign(entry,{httpStatus:403});
 assert.deepEqual(await candidates(app),[{id:entry.id,guest:entry.guest,expiresAt:entry.expiresAt}]);
 assert.equal(calls.length,0);
 // The separate sign-in page preflight succeeds in this fixture.
 assert.equal(await issue(),url);
 assert.equal(calls.length,1);
});
