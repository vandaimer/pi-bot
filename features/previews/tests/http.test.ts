import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request} from 'node:http';
import {createServer as tcp,connect,type Server} from 'node:net';
import {checkHttp,previewServer} from '../server.ts';

const host='127.0.0.1';
const open={action:'open' as const,port:8000};
const {previews}=previewServer({spaceRef:'local:demo',cliPath:''});
const enabled=()=>({state:'enabled'});
async function listen(server:Server,port=0){
 await new Promise<void>((resolve,reject)=>{
  server.once('error',reject).listen(port,host,()=>{server.off('error',reject);resolve()});
 });
 const address=server.address();assert.ok(address&&typeof address!=='string');return address.port;
}

test('403 and other HTTP responses preserve the same tunnel and report status separately',async t=>{
 let code=403,stops=0;
 const server=createServer((req,res)=>{
  assert.equal(req.method,'HEAD');assert.equal(req.url,'/');
  res.writeHead(code,'fixture detail',{'X-Private':'fixture detail'});res.end();
 });
 const port=await listen(server);t.after(()=>{server.close()});
 const p=previews('s',enabled,()=>{
  const end=Promise.withResolvers<void>();
  return {ready:Promise.resolve(true),ended:end.promise,stop(){stops++;end.resolve()}};
 },undefined,()=>port);t.after(p.dispose);
 const first=await p.run('s',open);
 assert.equal(first.state,'ready');assert.equal(first.links[0].httpStatus,403);
 const {url,expiresAt}=first.links[0];
 for(code of [403,401,404,405,502,302,200,403]){
  assert.equal(await checkHttp(port,new AbortController().signal),true);
  const links=[{guest:8000,url,expiresAt,httpStatus:code}];
  assert.deepEqual(await p.run('s',open),{state:'ready',links});
  assert.deepEqual(await p.run('s',{action:'list'}),{state:'listed',links});
  assert.equal(stops,0);
 }
 assert.equal((await p.run('s',{...open,action:'close'})).state,'closed');
 assert.equal(stops,1);
});

test('a strict app behind a byte-only TCP tunnel sees the original Host and WebSocket Origin',async t=>{
 // A synthetic guest has a logical allowed port and an ephemeral transport
 // endpoint. Only the test's own loopback listeners receive any traffic.
 let expected='';
 const guest=createServer((req,res)=>{
  res.writeHead(req.headers.host===expected?200:403);res.end();
 });
 guest.on('upgrade',(req,socket)=>{
  if(req.headers.host!==expected||req.headers.origin!==`http://${expected}`||req.headers.cookie!=='fixture=yes'){
   socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return;
  }
  socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n\r\n');
 });
 const endpoint=await listen(guest);t.after(()=>{guest.close()});
 const tunnel=tcp(socket=>{
  const upstream=connect(endpoint,host);
  upstream.on('error',()=>socket.destroy());socket.on('error',()=>upstream.destroy());
  socket.pipe(upstream).pipe(socket);
 });
 t.after(()=>{if(tunnel.listening)tunnel.close()});
 let port=0;
 for(let candidate=4173;candidate<=4183;candidate++){
  try{port=await listen(tunnel,candidate);break}
  catch(err){if((err as NodeJS.ErrnoException).code!=='EADDRINUSE')throw err}
 }
 if(!port)return t.skip('No free allowed fixture port');
 expected=`${host}:${port}`;
 assert.equal(await checkHttp(endpoint,new AbortController().signal),true,'even a refused request proves reachability');
 const p=previews('s',enabled,(guestPort,local)=>{
  assert.equal(guestPort,port);assert.equal(local,guestPort);
  return {ready:Promise.resolve(true),ended:new Promise<void>(resolve=>tunnel.once('close',resolve)),stop(){tunnel.close()}};
 });t.after(p.dispose);
 const result=await p.run('s',{action:'open',port});assert.equal(result.state,'ready');assert.equal(result.links[0].httpStatus,200);
 const url=new URL(result.links[0].url);assert.equal(url.host,expected);
 await new Promise<void>((resolve,reject)=>{
  const req=request(url,{agent:false,headers:{Origin:url.origin,Cookie:'fixture=yes',Connection:'Upgrade',Upgrade:'websocket',
   'Sec-WebSocket-Version':'13','Sec-WebSocket-Key':'dGhlIHNhbXBsZSBub25jZQ=='}});
  req.once('upgrade',(_res,socket)=>{socket.destroy();resolve()});
  req.once('response',res=>{res.destroy();reject(Error(`Upgrade refused: ${res.statusCode}`))});
  req.once('error',reject);req.end();
 });
 assert.equal((await p.run('s',{action:'close',port})).state,'closed');
});
