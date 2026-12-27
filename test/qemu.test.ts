import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createQemuStatus} from '../qemu.ts';

const stateDir='/fixture/sandboxes',runtime='/fixture/vmm/qemu/demo';
const state=runtime+'/state.json',pidfile=runtime+'/qemu.pid';
const stat='/proc/42/stat',status='/proc/42/status',exe='/proc/42/exe',cmd='/proc/42/cmdline';
const argv=(...args:string[])=>['qemu','-name','private value',...args,''].join('\0');
const lifetime=(s='S',start=123)=>`42 (test ) name) ${s} ${'0 '.repeat(18)}${start} 0 0\n`;
function fixture(){
 const files:Record<string,string>={
  [state]:JSON.stringify({name:'demo',pid:42}),[pidfile]:'42\n',
  [stat]:lifetime(),[status]:'Name:\tqemu\nUid:\t1000\t1000\t1000\t1000\n',
  [exe]:'/usr/bin/qemu-system-x86_64',[cmd]:argv('-pidfile',pidfile),
 };
 const paths:Record<string,string>={[runtime]:runtime};
 const read=(path:string)=>{
  if(!(path in files))throw Object.assign(Error('private error'),{code:'ENOENT'});
  return files[path]!;
 };
 const io={uid:()=>1000,directory:(p:string)=>p in paths,file:read,link:read,real:(p:string)=>paths[p]??p};
 const probe=createQemuStatus(io);
 return {files,paths,io,check:(ref='local:demo')=>probe(stateDir,ref)};
}

test('matches Cua state, live process, owner, executable and pidfile',()=>{
 const {files,check}=fixture();
 assert.equal(check(),'ready');
 files[exe]='/opt/bin/qemu-system-aarch64';files[pidfile]='42';files[stat]=lifetime('R');
 assert.equal(check(),'ready');
});
test('allows a symlinked runtime directory and canonical QEMU arguments',()=>{
 const {files,paths,check}=fixture();
 const target='/fixture/run space';
 paths[runtime]=target;
 files[target+'/state.json']=files[state]!;files[target+'/qemu.pid']=files[pidfile]!;
 delete files[state];delete files[pidfile];
 assert.equal(check(),'ready');
 files[cmd]=argv('-pidfile',target+'/qemu.pid');
 assert.equal(check(),'ready');
});
test('distinguishes missing runtime, inactive state and invalid records',()=>{
 const {files,check}=fixture();
 assert.equal(check('local:missing'),'runtime');
 assert.equal(check('local:../demo'),'unverified');
 for(const row of [{name:'demo'},{name:'demo',pid:null},{name:'demo',pid:42,paused:true}]){
  files[state]=JSON.stringify(row);assert.equal(check(),'inactive');
 }
 for(const pid of [0,-1,'42',42.3,2**32,true,{}]){
  files[state]=JSON.stringify({name:'demo',pid});assert.equal(check(),'unverified');
 }
 for(const raw of ['{','null','{}','{"name":"other","pid":42}']){
  files[state]=raw;assert.equal(check(),'unverified');
 }
 delete files[state];assert.equal(check(),'unverified');
});
test('dead, zombie, stopped, reused and unreadable processes cannot pass',()=>{
 const {files,io,check}=fixture();
 delete files[stat];assert.equal(check(),'inactive');
 for(const s of ['Z','X','T','t']){files[stat]=lifetime(s);assert.equal(check(),'inactive')}
 files[stat]='42 (invalid) S';assert.equal(check(),'unverified');
 const read=io.file;
 let start=0;
 io.file=p=>p===stat?lifetime('S',++start):read(p);
 assert.equal(check(),'unverified');
 io.file=p=>{if(p===stat)throw Object.assign(Error('private'),{code:'EACCES'});return read(p)};
 assert.equal(check(),'unverified');
});
test('rejects foreign UID, misleading executable names and stale pidfiles',()=>{
 for(const [path,values] of Object.entries({
  [status]:['','Uid: 0 1000 1000 1000','Uid: 1000 0 1000 1000'],
  [exe]:['/bin/sh','/bin/not-qemu-system-x86_64','/bin/qemu-system-x86_64 (deleted)'],
  [pidfile]:['','43\n','42\n43'],
 })){
  const {files,check}=fixture();
  for(const value of values){files[path]=value;assert.equal(check(),'unverified')}
  delete files[path];assert.equal(check(),'unverified');
 }
});
test('only one exact NUL-delimited -pidfile pair identifies this runtime',()=>{
 const {files,check}=fixture();
 for(const raw of [argv(pidfile),argv('-pidfile='+pidfile),argv('-pidfile'),argv('-pidfile','qemu.pid'),
  argv('-pidfile',pidfile+'.old'),argv('-pidfile',runtime+'-other/qemu.pid'),
  argv('-pidfile',pidfile,'-pidfile',pidfile),argv('-pidfile',pidfile).slice(0,-1)]){
  files[cmd]=raw;assert.equal(check(),'unverified');
 }
});
test('requires the pidfile to match the innermost PID of the verified host process',()=>{
 const {files,check}=fixture();
 const base=files[status]!;
 files[pidfile]='1\n';
 for(const field of ['', 'NSpid: 43 1','NSpid: 42 1 7','NSpid: 42 bad 1','NSpid: 42']){
  files[status]=base+field+'\n';assert.equal(check(),'unverified');
 }
 files[status]=base+'NSpid:\t42\t9\t1\n';assert.equal(check(),'ready');
 for(const value of ['9','42','1\n42']){files[pidfile]=value;assert.equal(check(),'unverified')}
 files[status]=base+'NSpid:\t42\n';files[pidfile]='42';assert.equal(check(),'ready');
});
