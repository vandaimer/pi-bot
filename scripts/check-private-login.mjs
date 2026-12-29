// Optional Linux integration test: real Pi Roam and Chromium, synthetic Cua and RPC.
// A second loopback address lets the relay and disposable server use the same
// port without a VM. Never print CLI output, login URLs, traces or exceptions.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {request} from 'node:http';
import {connect,createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {chromium} from 'playwright-core';
import {issueLogin} from '../private-login.ts';

const home=mkdtempSync(join(tmpdir(),'pibot-test-login-'));
const env={HOME:home,PATH:`${dirname(process.execPath)}:/usr/bin:/bin`,LANG:'en_US.UTF-8',TMPDIR:home};
function pi(...args){
 return execFileSync(process.env.PI_ROAM_BIN||'pi-roam',args,{
  env,cwd:home,stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:45000,
 });
}
const port=5182,front='127.0.0.2',back='127.0.0.1';
const sockets=new Set(),servers=[];
let connections=0;
function relay(local){
 return new Promise((resolve,reject)=>{
  const server=createServer(client=>{
   connections++;
   const guest=connect(port,back);
   for(const socket of [guest,client]){
    sockets.add(socket);socket.on('error',()=>socket.destroy());socket.on('close',()=>sockets.delete(socket));
   }
   client.pipe(guest).pipe(client);client.on('close',()=>guest.destroy());
  });
  servers.push(server);server.on('error',reject);
  server.listen(local,front,()=>resolve(server.address().port));
 });
}
function head(local){
 return new Promise((resolve,reject)=>{
  const req=request({host:front,port:local,method:'HEAD',headers:{host:`localhost:${local}`}},res=>{
   res.resume();resolve(res.statusCode);
  });
  req.on('error',reject);req.setTimeout(3000,()=>req.destroy());req.end();
 });
}
let phase='start',browser,started=false;
try{
 pi('start','--host',back,'--port',String(port));started=true;
 phase='relay';
 if(await head(await relay(port))!==200||await head(await relay(0))!==403)throw Error();
 phase='owner issuance';
 const entry={guest:port,url:`http://${back}:${port}/`,expiresAt:new Date(Date.now()+300000).toISOString()};
 const app={
  forward:async()=>({state:'listed',links:[entry]}),
  run:async(_session,{command})=>{
   if(command!=='pi-roam login --link')throw Error();
   return {state:'finished',exitCode:0,stdout:pi('login','--link'),stderr:''};
  },
 };
 const login=new URL(await issueLogin(app,'test',port,entry.expiresAt,async()=>true));
 if(login.origin!==`http://${back}:${port}`)throw Error();
 // Test harness only: route localhost through the second loopback listener.
 login.hostname='localhost';
 phase='browser';
 browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,headless:true,
  args:['--disable-background-networking',`--host-resolver-rules=MAP localhost ${front}`]});
 const page=await browser.newPage();page.setDefaultTimeout(15000);
 await page.route('**/*',r=>new URL(r.request().url()).origin===login.origin?r.continue():r.abort());
 const baseline=connections;let frames=0;
 page.on('websocket',ws=>ws.on('framereceived',()=>frames++));
 phase='sign-in';await page.goto(login.href);
 await page.waitForURL(u=>u.origin===login.origin&&u.hash!==login.hash);
 phase='authenticated page and WebSocket';await page.goto(login.origin+'/?app=pi.chrome.plugins');
 await page.locator('[data-chrome-add-plugin]').waitFor();
 if(!frames||connections===baseline)throw Error();
 console.log('PASS  Same-port HTTP 200, changed port 403, disposable sign-in, Plugins and WebSocket');
}catch{console.error('FAIL  '+phase);process.exitCode=1}
finally{
 try{await browser?.close()}catch{process.exitCode=1}
 for(const socket of sockets)socket.destroy();for(const server of servers)server.close();
 if(started)try{pi('stop')}catch{process.exitCode=1}
 rmSync(home,{recursive:true,force:true});
}
