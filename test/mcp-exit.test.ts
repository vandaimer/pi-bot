import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const helper=fileURLToPath(new URL('../desktop.mjs',import.meta.url));
for(const mode of ['success','failure','cancel']){
 test(`browser ${mode}: helper reaps MCP ignoring EOF and SIGTERM`,async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mcp-exit-')),cli=join(dir,'cua'),pidFile=join(dir,'pid');
  t.after(()=>{
   if(existsSync(pidFile)){
    const pid=Number(readFileSync(pidFile,'utf8'));
    if(pid>1)try{process.kill(pid,'SIGKILL')}catch{}
   }
   rmSync(dir,{recursive:true,force:true});
  });
  writeFileSync(cli,`#!${process.execPath}
   process.on('SIGTERM',()=>{});
   setInterval(()=>{},1000);
   require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
    const {id,method}=JSON.parse(line);if(!id)return;
    if(method==='initialize')require('node:fs').writeFileSync(__dirname+'/pid',String(process.pid));
    if('${mode}'==='cancel')return;
    const result=method==='tools/list'?{tools:[{name:'computer_window_open'}]}:
     {content:[{type:'text',text:JSON.stringify({success:true})}]};
    console.log(JSON.stringify({jsonrpc:'2.0',id,result}));
   });`,{mode:0o700});
  const child=spawn(process.execPath,[helper,'local:demo',cli,'browser'],{timeout:4000,killSignal:'SIGKILL'});
  const done=once(child,'close');
  child.stdin.end(mode==='failure'?'invalid':'https://example.org/');
  if(mode==='cancel'){
   while(!existsSync(pidFile)&&child.exitCode===null&&child.signalCode===null)await delay(10);
   assert.ok(child.kill('SIGTERM'));
  }
  assert.deepEqual(await done,[mode==='success'?0:mode==='failure'?1:143,null]);
  const pid=Number(readFileSync(pidFile,'utf8'));
  assert.ok(pid>1);
  assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
 });
}
