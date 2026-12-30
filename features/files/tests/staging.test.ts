import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {basename,dirname} from 'node:path';
import {withStagedFile,maxFileBytes} from '../staging.ts';

const {signal}=new AbortController();
async function* binary(){yield Uint8Array.of(0,255);yield Uint8Array.of(128)}
const never=async()=>assert.fail('unexpected consumer');

test('same name, separate private copies, exact limit and byte fidelity',async()=>{
 const paths:string[]=[];
 const result=await withStagedFile('ação 🐈.png',binary(),signal,async file=>{
  paths.push(file.path);
  assert.equal(file.name,'ação 🐈.png');assert.equal(file.bytes,3);
  assert.equal(basename(file.path),'payload');
  if(process.platform!=='win32')assert.equal((await stat(file.path)).mode&0o077,0);
  return withStagedFile(file.name,binary(),signal,async second=>{
   paths.push(second.path);assert.notEqual(file.path,second.path);
   return readFile(file.path);
  });
 },3);
 assert.deepEqual(result,Buffer.from([0,255,128]));
 for(const path of paths)await assert.rejects(stat(dirname(path)),{code:'ENOENT'});
});
test('bad metadata rejected before reading source',async()=>{
 async function* untouched(){assert.fail('unexpected read')}
 for(const name of ['','.', '..','../x','x\\y','a:b','a\0','a\nb','x\u202ey','é'.repeat(128)])
  await assert.rejects(withStagedFile(name,untouched(),signal,never),/Invalid filename/);
 for(const n of [-1,NaN,1.1,maxFileBytes+1])
  await assert.rejects(withStagedFile('x',untouched(),signal,never,n),/Invalid file limit/);
});
test('stop on cumulative overflow and close upstream',async()=>{
 let closed=false;
 async function* source(){try{yield* binary();assert.fail('overread')}finally{closed=true}}
 await assert.rejects(withStagedFile('x',source(),signal,never,2),/size limit/);
 assert.ok(closed);
});
test('aborted source cannot reach consumer',async()=>{
 const c=new AbortController();
 async function* source(){yield Uint8Array.of(1);c.abort()}
 await assert.rejects(withStagedFile('x',source(),c.signal,never),{name:'AbortError'});
});
test('remove staging after consumer failure or late cancellation',async()=>{
 for(const cancel of [true,false]){
  const c=new AbortController();let dir='';
  await assert.rejects(withStagedFile('empty',binaryEmpty(),c.signal,async file=>{
   dir=dirname(file.path);assert.equal(file.bytes,0);
   if(cancel)c.abort();else throw Error('failed');
  }),cancel?{name:'AbortError'}:/failed/);
  assert.ok(dir);await assert.rejects(stat(dir),{code:'ENOENT'});
 }
 async function* binaryEmpty(){}
});

test('partial files are removed on source failure, bad data, overflow and blocked read cancellation',async t=>{
 // Node runs this test file in an isolated process. Use a private temp root
 // to observe cleanup without inspecting transfers belonging to other tests.
 const {mkdtemp,readdir,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const root=await mkdtemp(join(tmpdir(),'staging-test-'));
 const key=process.platform==='win32'?'TEMP':'TMPDIR';
 const previous=process.env[key];process.env[key]=root;
 t.after(async()=>{
  if(previous===undefined)delete process.env[key];else process.env[key]=previous;
  await rm(root,{recursive:true,force:true});
 });
 async function* broken(){yield Uint8Array.of(1);throw Error('interrupted')}
 async function* invalid(){yield Uint8Array.of(1);yield 'invalid' as unknown as Uint8Array}
 for(const [source,reason] of [[broken(),/interrupted/],[invalid(),/binary data/],[binary(),/size limit/]] as const){
  await assert.rejects(withStagedFile('file',source,signal,never,2),reason);
  assert.deepEqual(await readdir(root),[]);
 }
 const c=new AbortController();
 async function* blocked(){
  yield Uint8Array.of(1);
  assert.equal((await readdir(root)).length,1);
  await new Promise<void>((_,reject)=>{
   c.signal.addEventListener('abort',()=>reject(c.signal.reason),{once:true});
   setImmediate(()=>c.abort());
  });
 }
 await assert.rejects(withStagedFile('file',blocked(),c.signal,never),{name:'AbortError'});
 assert.deepEqual(await readdir(root),[]);
});
