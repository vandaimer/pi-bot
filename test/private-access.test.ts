import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {empty} from '../gate.ts';
import {createServer} from 'node:http';
import {candidates,issueLogin,loginPage} from '../private-login.ts';
import {ownerDestination} from '../private-access.ts';

const live=async()=>true;
const url='http://127.0.0.1:8000/_pi-roam/sign-in/owner/#'+'a'.repeat(42)+'A';
const stdout='Open '+url+'\nIt works once, for 10 minutes. `pi-roam login` makes a new one.\n';
function fixture(){
 const entry={guest:8000,url:'http://127.0.0.1:8000/',expiresAt:new Date(Date.now()+60000).toISOString()};
 const calls:unknown[]=[];
 const list={state:'listed',links:[entry]};
 const reply={...empty('finished'),stdout,exitCode:0};
 const app={forward:async(session:string,op:unknown)=>{assert.equal(session,'one');assert.deepEqual(op,{action:'list'});return list},
  run:async(session:string,job:unknown)=>{calls.push([session,job]);return reply}};
 const issue=(signal?:AbortSignal)=>issueLogin(app,'one',8000,entry.expiresAt,live,signal,async()=>true);
 return {entry,calls,list,reply,app,issue};
}
test('private issuance is not a worker method and is owner admitted and untraced',()=>{
 const source=readFileSync(new URL('../server.ts',import.meta.url),'utf8');
 assert.match(source,/host\.serve\(privateAccess,[\s\S]*?\}\),\{admit:admitOwner,untraced:true\}\);\s*host\.serve\(preview,/);
 assert.doesNotMatch(readFileSync(new URL('../worker.ts',import.meta.url),'utf8'),/privateAccess|issueLogin/);
});
test('listing does not issue; explicit owner action runs only the fixed command',async()=>{
 const {app,entry,calls,issue}=fixture();
 assert.deepEqual(await candidates(app,'one',live),[entry]);assert.equal(calls.length,0);
 assert.equal(await issue(),url);
 assert.deepEqual(calls,[['one',{kind:'act',command:'pi-roam login --link',seconds:10}]]);
});
test('stale, unavailable, mismatched and expiring tunnels cannot trigger issuance',async()=>{
 for(const change of [{guest:8080},{guest:22,url:'http://127.0.0.1:22/'},{url:'http://127.0.0.1:50000/'},{url:'http://localhost:8000/'},{expiresAt:'invalid'},{expiresAt:new Date(Date.now()+5000).toISOString()}]){
  const {entry,calls,issue}=fixture();Object.assign(entry,change);
  assert.equal(await issue(),'');assert.equal(calls.length,0);
 }
 const {app,calls,issue,list}=fixture();
 assert.equal(await issueLogin(app,'one',8000,'stale',live),'');
 assert.equal(await issue(AbortSignal.abort()),'');list.state='manual_control';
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
   list.links=mode==='replacement'?[{...entry}]:mode==='revoked'?[]:[entry];return reply;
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
 assert.equal(await issueLogin(app,'one',8000,entry.expiresAt,live,undefined,async()=>false),'');
 assert.equal(calls.length,0);
});

test('archiving blocks private listing, issuance and delivery during a request',async()=>{
 const {app,entry,calls,reply}=fixture();
 let active=false;
 const check=async()=>active;
 const request=()=>issueLogin(app,'one',8000,entry.expiresAt,check,undefined,async()=>true);
 assert.deepEqual(await candidates(app,'one',check),[]);
 assert.equal(await request(),'');assert.equal(calls.length,0);
 active=true;
 app.run=async()=>{active=false;return reply};
 assert.equal(await request(),'');assert.equal(active,false);
});

test('a forbidden HEAD / does not exclude a live preview from owner sign-in',async()=>{
 const {app,entry,issue,calls}=fixture();
 Object.assign(entry,{httpStatus:403});
 assert.deepEqual(await candidates(app,'one',live),[entry]);
 assert.equal(calls.length,0);
 // The separate sign-in page preflight succeeds in this fixture.
 assert.equal(await issue(),url);
 assert.equal(calls.length,1);
});
