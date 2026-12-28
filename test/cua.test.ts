import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http2';
import {embedded,MediaOpenOptions} from '@trycua/cua';
import {controls,video} from '../desktop.mjs';
import {candidate} from '../inventory.ts';

const ready={name:'demo',id:'local:demo',kind:'vm',location:'local',state:'running',status:'ready'};
test('Cua owns runtime selection, not the host process table',()=>{
 for(const runtime_type of ['vz','lume','qemu',undefined])assert.deepEqual(candidate({...ready,runtime_type}),{ref:ready.id,reason:'ready'});
 for(const change of [{location:'direct'},{kind:'container'},{name:'other'},{id:'host'},{name:'../x',id:'local:../x'}])assert.equal(candidate({...ready,...change}),undefined);
 for(const change of [{state:'stopped'},{state:undefined},{status:'error'},{status:undefined}])assert.notEqual(candidate({...ready,...change})?.reason,'ready');
});
test('SDK serializes real env.v1 requests to a synthetic loopback guest only',async t=>{
 const calls:string[]=[];
 const server=createServer();
 server.on('session',s=>t.after(()=>{s.destroy()}));
 server.on('stream',(stream,headers)=>{
  calls.push(headers[':path']!);stream.resume();stream.on('end',()=>{
   stream.respond({':status':200,'content-type':'application/grpc'},{waitForTrailers:true});
   stream.on('wantTrailers',()=>stream.sendTrailers({'grpc-status':'0'}));
   stream.end(Buffer.alloc(5)); // Empty proto response, including no media ticket
  });
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>{server.close()});
 const addr=server.address();assert.ok(addr&&typeof addr!=='string');
 const client=await embedded().spacesd('http://127.0.0.1:'+addr.port,undefined);
 const device=controls(client);
 await device.input([[5,1,1,2],[5,0,1,2],[5,8,2,2],[4,1,65],[4,0,65],[4,1,0xffe1]],()=>true);
 await device.reset();
 await device.clipboard('w','YQ==',()=>true);
 await device.clipboard('c','',()=>true);
 const media=await video(client,MediaOpenOptions.create({requestJson:JSON.stringify({codecs:['MEDIA_CODEC_PNG'],policy:'SESSION_POLICY_VIEW_ONLY'})}));
 await assert.rejects(media.frame(),/format/);await media.close();
 for(const name of ['Pointer','Keyboard','SetClipboard','GetClipboard','Screenshot'])assert.ok(calls.includes('/cua.env.v1.ComputerService/'+name));
 assert.ok(calls.includes('/cua.env.v1.StreamService/OpenMedia'));
});
test('only newest PNG retained; release stops queued input and stale clipboard is denied',async()=>{
 let frames,closed=false;
 const media=await video({openMedia:async(_,sink)=>{frames=sink;return {isClosed:()=>false,close:()=>{closed=true}}}},{});
 const png=Buffer.from('89504e470d0a1a0a','hex');
 for(const n of [1,2])frames.onFrame({codec:'png',data:Uint8Array.of(...png,n).buffer});
 assert.deepEqual(await media.frame(),Buffer.of(...png,2));await media.close();assert.ok(closed);
 let valid=true;const sent=[];
 const device=controls({pointerJson:async body=>{sent.push(JSON.parse(body));valid=false},callJson:async()=>'{"generation":"1","content":{"text":"old"}}',hotkey:async()=>{}});
 await device.input([[5,1,65535,0],[4,1,65]],()=>valid);assert.equal(sent.length,1);
 assert.deepEqual(sent[0].move.position,{x:1,y:0});
 assert.equal(await device.clipboard('c','',()=>true),'');
});

test('slow media negotiation does not block first paint; oversized captures shrink on the same client',async()=>{
 const opening=Promise.withResolvers<any>(),sizes:number[]=[];
 const png=Buffer.from('89504e470d0a1a0a','hex');
 const media=await video({openMedia:()=>opening.promise,screenshot:async({maxDimension})=>{
  sizes.push(maxDimension);return {image:maxDimension>1100?Buffer.alloc(2250001):png};
 }},{});
 assert.deepEqual(await media.frame(),png);assert.deepEqual(await media.frame(),png);
 assert.deepEqual(sizes,[1600,1100,1100]);opening.resolve({close(){}});await media.close();
});
