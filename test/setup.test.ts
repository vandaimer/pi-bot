import {cli} from './mock-runtime.ts';
import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chmodSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync,symlinkSync,unlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const {paths,readBinding}=await import('../binding.ts');
const {choice}=await import('../choice.ts');
const {empty,gate}=await import('../gate.ts');

const session='00000000-0000-7000-8000-000000000001',ref='local:demo';
const meta={name:'demo',runtime_type:'qemu',os_type:'linux',host:'127.0.0.1',status:'running',create_id:'private-id',created_at:'start',token:'private-token'};
const script=fileURLToPath(new URL('../scripts/setup.ts',import.meta.url));
function fixture(t:TestContext){
 const home=mkdtempSync(join(tmpdir(),'space-setup-'));
 t.after(()=>rmSync(home,{recursive:true,force:true}));
 const config=paths(home),{root,stateDir}=config,cliPath=join(home,'.local/bin/cua');
 const metadata=join(stateDir,'demo.json'),pin=join(root,'space-pin.json'),consent=join(root,'space-consent.json');
 mkdirSync(join(home,'inventory/demo'),{recursive:true});
 mkdirSync(stateDir,{recursive:true});mkdirSync(dirname(cliPath),{recursive:true});
 writeFileSync(cliPath,cli,{mode:0o700});
 writeFileSync(metadata,JSON.stringify(meta));
 function run(expected:number,...args:string[]){
  const child=spawnSync(process.execPath,[script,...args],{env:{HOME:home,PATH:dirname(cliPath)},encoding:'utf8'});
  const output=child.stdout+child.stderr;
  for(const secret of [session,ref,home,meta.create_id,meta.token])assert.ok(!output.includes(secret));
  assert.equal(child.status,expected,output);
  return output;
 }
 const bind=(expected=0)=>run(expected,'bind',session,ref,'--grant-agent');
 return {home,config,root,cliPath,metadata,pin,consent,bind,run};
}
test('setup is explicit, private, non-overwriting and scoped to the current creation and generation',async t=>{
 const {config,root,metadata,pin,consent,bind,run}=fixture(t);
 assert.equal(readBinding(config).session,'');
 bind();assert.equal(statSync(root).mode&0o777,0o700);
 for(const path of [pin,consent]){
  assert.equal(statSync(path).mode&0o777,0o600);
  const text=readFileSync(path,'utf8');assert.ok(!text.includes(meta.create_id)&&!text.includes(meta.token));
 }
 const loaded=readBinding(config),saved=choice(root);
 const agent=gate(loaded.session,loaded.match,async()=>empty('finished'),saved);
 assert.equal(agent.status(session).state,'enabled');
 assert.equal(agent.status('other').state,'disabled');
 agent.access(session,'stop','');bind(1);assert.equal(agent.status(session).state,'stopped');
 writeFileSync(metadata,JSON.stringify({...meta,create_id:'replacement'}));
 assert.equal(agent.status(session).state,'unavailable');
 writeFileSync(metadata,JSON.stringify(meta));assert.equal(agent.status(session).state,'stopped');
 run(0,'revoke');assert.equal(loaded.match(),false);assert.equal(saved.read(),null);
 run(0,'revoke');bind();assert.equal(readBinding(config).match(),true);
 assert.equal(loaded.match(),false);assert.throws(()=>saved.save(true));
 assert.equal((await agent.run(session,{kind:'screen'})).state,'unavailable');
 run(0,'uninstall');run(0,'uninstall');assert.ok(!existsSync(root));assert.ok(existsSync(metadata));
});
test('setup refuses unsafe targets, missing explicit grant, wrong metadata and missing executable',t=>{
 const {root,metadata,cliPath,bind,run}=fixture(t);
 for(const bad of ['local:../demo','demo','remote:demo','local:--flag','local:demo/file','local:demo\n'])run(2,'bind',session,bad,'--grant-agent');
 run(2,'bind',session,ref);run(2,'bind','not-a-session',ref,'--grant-agent');
 for(const changes of [{host:'localhost'},{name:'other'},{status:'offline'},{created_at:{}},{create_id:''}]){
  writeFileSync(metadata,JSON.stringify({...meta,...changes}));bind(1);
 }
 writeFileSync(metadata,JSON.stringify(meta));chmodSync(cliPath,0o600);bind(1);
 assert.ok(!existsSync(root));
});
test('lost consent and unsafe files fail closed; cleanup never follows links or recursively removes unrelated data',t=>{
 const {config,root,metadata,pin,consent,bind,run}=fixture(t);bind();
 const loaded=readBinding(config),agent=gate(session,loaded.match,async()=>empty('finished'),choice(root));
 chmodSync(pin,0o644);assert.equal(agent.status(session).state,'unavailable');chmodSync(pin,0o600);
 unlinkSync(consent);assert.equal(agent.status(session).state,'unavailable');assert.equal(choice(root).read(),null);
 symlinkSync(metadata,consent);assert.equal(choice(root).read(),null);
 const other=join(root,'untouched');writeFileSync(other,'keep');run(1,'uninstall');
 assert.ok(existsSync(metadata)&&existsSync(other));assert.equal(loaded.match(),false);
});

test('isolated fake CLI: real loopback survives takeover but not close, offline or unlink',t=>{
 const {home,cliPath,bind}=fixture(t);
 bind();
 const script=`
 import assert from 'node:assert/strict';
 import {unlinkSync,writeFileSync} from 'node:fs';
 const offline=process.env.HOME+'/inventory/demo/fixture';
 import {setTimeout as delay} from 'node:timers/promises';
 import {policy,execute} from './adapter.ts';
 import {runtime} from './runtime.ts';
 import {choice} from './choice.ts';
 import {checkHttp} from './forward.ts';
 const pin=policy(),s=pin.session;await pin.refresh();
 assert.equal(s,'${session}');
 const app=runtime(pin,execute,choice());
 let guest=5173;
 const run=action=>app.ports.run(s,{action,port:guest});
 try{
  for(const cause of ['close','takeover','offline','revoke']){
   // The socket can close just before the child exit notification arrives.
   let opened=await run('open');
   // A local dev server may already own the fixture port. Never contact it.
   while(opened.state==='port_in_use'&&guest<5183){guest++;opened=await run('open')}
   for(let i=0;i<20&&opened.state==='closing';i++){await delay(20);opened=await run('open')}
   assert.equal(opened.state,'ready');
   const port=Number(new URL(opened.links[0].url).port);assert.equal(port,guest);
   assert.deepEqual((await app.ports.run(s,{action:'list'})).links,opened.links);
   if(cause==='close')assert.equal((await run('close')).state,'closed');
   if(cause==='takeover'){
    const manage=(action,id)=>app.previewCards(s,pin.generation,action,id,async()=>true);
    const [card]=(await manage('list')).cards;
    assert.equal(app.panel.access(s,'stop','').state,'stopped');
    assert.equal((await run('close')).state,'manual_control');
    assert.deepEqual((await manage('list')).cards,[card]);
    assert.equal((await manage('open',card.id)).state,'ready');
    assert.equal(await checkHttp(port,new AbortController().signal),true);
    assert.equal((await manage('close',card.id)).state,'closed');
   }
   if(cause==='offline'){writeFileSync(offline,'inactive');await pin.refresh(true)}
   if(cause==='revoke')unlinkSync(process.env.HOME+'/.local/share/pibot/space-v1/space-pin.json');
   const alive=()=>checkHttp(port,new AbortController().signal);
   for(let i=0;i<80&&await alive();i++)await delay(25);
   assert.equal(await alive(),false,cause);
   if(cause==='takeover'){
    app.panel.access(s,'enable',app.panel.access(s,'read','').nonce);
    assert.equal((await run('close')).state,'not_open');
   }
   if(cause==='offline'){assert.equal((await run('open')).state,'unavailable');unlinkSync(offline);await pin.refresh(true)}
   if(cause==='revoke')assert.equal((await run('open')).state,'unavailable');
  }
 }finally{app.dispose()}`;
 const result=spawnSync(process.execPath,['--input-type=module','-e',script],{
  cwd:new URL('../',import.meta.url),env:{HOME:home},encoding:'utf8',timeout:4400});
 assert.equal(result.status,0,result.stderr);
});

test('doctor checks prerequisites through Cua without running guest commands, creating state or leaking metadata',t=>{
 const {home,root,cliPath,metadata,run}=fixture(t);
 assert.match(run(1,'doctor'),/FAIL: Pi Roam/);
 symlinkSync(cliPath,join(dirname(cliPath),'pi-roam'));
 assert.match(run(0,'doctor'),/Space not checked/);
 assert.match(run(0,'doctor',ref),/VM ready in Cua/);
 run(2,'doctor','local:../demo');run(2,'doctor',ref,'--grant-agent');
 writeFileSync(metadata,JSON.stringify({...meta,status:'offline'}));
 assert.match(run(1,'doctor',ref),/FAIL: Local Linux/);
 chmodSync(cliPath,0o600);assert.match(run(1,'doctor'),/FAIL: Cua/);
 assert.ok(!existsSync(root));
});
test('doctor detects stale or partial state without changing consent',t=>{
 const {root,cliPath,metadata,run,bind,consent,pin}=fixture(t);
 symlinkSync(cliPath,join(dirname(cliPath),'pi-roam'));bind();
 choice(root).save(false);const before=readFileSync(consent);
 assert.match(run(0,'doctor',ref),/Existing binding matches/);
 writeFileSync(metadata,JSON.stringify({...meta,create_id:'other'}));
 assert.match(run(1,'doctor'),/FAIL: Existing binding/);
 unlinkSync(pin);run(1,'doctor');assert.deepEqual(readFileSync(consent),before);
 chmodSync(root,0o755);assert.match(run(1,'doctor'),/FAIL: Private binding/);
});

const {onboarding}=await import('../onboarding.ts');
test('app requires Cua readiness, fresh candidate, explicit grant and one session; revocation checks generation',async t=>{
 const {home,config,metadata,root,run}=fixture(t),wizard=onboarding(config);
 const dir=join(home,'inventory/demo');rmSync(dir,{recursive:true});
 assert.deepEqual((await wizard.list()),{state:'waiting',spaces:[],unavailable:[{ref,reason:'unverified'}]});assert.match(run(1,'doctor',ref),/FAIL: Local Linux/);
 mkdirSync(dir);const {ticket}=(await wizard.list()).spaces[0];let made=0;
 const create=async()=>{made++;return session};
 assert.equal(await wizard.connect(ref,ticket,false,create),'');assert.equal(made,0);
 writeFileSync(metadata,JSON.stringify({...meta,create_id:'new'}));
 assert.equal(await wizard.connect(ref,ticket,true,create),'');assert.equal(made,0);
 writeFileSync(metadata,JSON.stringify(meta));
 const {ticket:fresh}=(await wizard.list()).spaces[0];
 const result=wizard.connect(ref,fresh,true,create);
 assert.equal(await wizard.connect(ref,fresh,true,create),'');assert.equal(await result,session);
 assert.equal(made,1);assert.equal((await wizard.list()).state,'existing');
 const pin=readBinding(config);assert.equal(pin.match(),true);
 assert.equal(wizard.revoke(session,'old'),false);assert.equal(pin.match(),true);
 assert.equal(wizard.revoke(session,pin.generation),true);assert.equal(pin.match(),false);
 assert.equal((await wizard.list()).state,'choose');writeFileSync(join(root,'..','space-pin.json'),'legacy');
 assert.equal((await wizard.list()).state,'existing');
});
test('app revalidates the selected VM after creating the private session',async t=>{
 const {config,metadata,root}=fixture(t),wizard=onboarding(config);
 const {ticket}=(await wizard.list()).spaces[0];
 const grant=await wizard.connect(ref,ticket,true,async()=>{unlinkSync(metadata);return session});
 assert.equal(grant,'');assert.equal(existsSync(root),false);
});

test('terminal setup cannot bypass missing runtime or legacy binding checks',t=>{
 const {home,root,bind}=fixture(t);
 const dir=join(home,'inventory/demo');rmSync(dir,{recursive:true});
 bind(1);assert.ok(!existsSync(root));
 mkdirSync(dir);mkdirSync(dirname(root),{recursive:true});
 const legacy=join(dirname(root),'space-consent.json');writeFileSync(legacy,'legacy');
 bind(1);assert.ok(!existsSync(root));assert.equal(readFileSync(legacy,'utf8'),'legacy');
});

test('connection choices expire, cannot be replayed after revocation and never expose the VM fingerprint',async t=>{
 const {config}=fixture(t);let now=0,made=0;
 const wizard=onboarding(config,()=>now),create=async()=>{made++;return session};
 const first=(await wizard.list()).spaces[0];assert.match(first.ticket,/^[a-f0-9-]{36}$/);
 now+=300_000;assert.equal(await wizard.connect(ref,first.ticket,true,create),'');assert.equal(made,0);
 const second=(await wizard.list()).spaces[0];assert.notEqual(first.ticket,second.ticket);
 assert.equal(await wizard.connect(ref,second.ticket,true,create),session);
 assert.ok(wizard.revoke(session,readBinding(config).generation));
 assert.notEqual((await wizard.list()).spaces[0].ticket,second.ticket);
 assert.equal(await wizard.connect(ref,second.ticket,true,create),'');assert.equal(made,1);
 assert.equal(readBinding(config).session,'');
});
test('an incomplete pin is not repaired by silently granting fresh consent',t=>{
 const {root,consent,pin,bind}=fixture(t);mkdirSync(root,{mode:0o700,recursive:true});
 writeFileSync(pin,'old',{mode:0o600});bind(1);assert.equal(readFileSync(pin,'utf8'),'old');assert.equal(existsSync(consent),false);
});

test('picker shows local VM issues alongside working Spaces without issuing tickets for unavailable entries',async t=>{
 const {config,metadata,root}=fixture(t),wizard=onboarding(config);
 const write=(name:string,status:string,extra={})=>writeFileSync(join(config.stateDir,name+'.json'),JSON.stringify({...meta,name,status,...extra}));
 write('new','creating');write('boot','starting');write('down','stopped');write('missing','running');write('other','unrecognized');
 write('remote','running',{host:'example.invalid'});write('container','starting',{runtime_type:'runc'});
 symlinkSync(metadata,join(config.stateDir,'link.json'));
 const list=(await wizard.list());assert.equal(list.state,'choose');assert.deepEqual(list.spaces.map(x=>x.ref),[ref]);
 assert.deepEqual(list.unavailable.map(x=>[x.ref,x.reason]),[['local:boot','starting'],['local:down','stopped'],['local:missing','unverified'],['local:new','creating'],['local:other','unverified']]);
 for(const row of list.unavailable){
  assert.deepEqual(Object.keys(row).sort(),['reason','ref']);
  assert.equal(await wizard.connect(row.ref,list.spaces[0].ticket,true,async()=>assert.fail()),'');
 }
 assert.equal(existsSync(root),false);assert.ok(!JSON.stringify(list).includes(meta.token));
 mkdirSync(join(config.stateDir,'..','../inventory/new'));write('new','running');
 assert.ok((await wizard.list()).spaces.some(x=>x.ref==='local:new'));
});
test('a Space that stops after listing loses its offer and cannot be selected until refreshed',async t=>{
 const {config,metadata}=fixture(t),wizard=onboarding(config),old=(await wizard.list()).spaces[0];
 writeFileSync(metadata,JSON.stringify({...meta,status:'stopped'}));assert.equal((await wizard.list()).spaces.length,0);
 writeFileSync(metadata,JSON.stringify(meta));assert.equal(await wizard.connect(ref,old.ticket,true,async()=>assert.fail()),'');
 assert.notEqual((await wizard.list()).spaces[0].ticket,old.ticket);
});

test('stale running metadata cannot authorize or retain access to a missing Cua VM',async t=>{
 const {config,root,bind,run,cliPath}=fixture(t),wizard=onboarding(config);
 const file=join(config.stateDir,'..','../inventory/demo/fixture');
 symlinkSync(cliPath,join(dirname(cliPath),'pi-roam'));
 const offer=(await wizard.list()).spaces[0];
 writeFileSync(file,'inactive');
 assert.equal(await wizard.connect(ref,offer.ticket,true,async()=>assert.fail()),'');
 for(const reason of ['inactive','unverified']){
  writeFileSync(file,reason);
  assert.deepEqual((await wizard.list()),{state:'waiting',spaces:[],unavailable:[{ref,reason:reason==='inactive'?'stopped':reason}]});
  bind(1);assert.match(run(1,'doctor',ref),/FAIL: Local Linux/);
 }
 unlinkSync(file);
 const fresh=(await wizard.list()).spaces[0];
 assert.equal(await wizard.connect(ref,fresh.ticket,true,async()=>{writeFileSync(file,'inactive');return session}),'');
 assert.ok(!existsSync(root));unlinkSync(file);bind();
 const loaded=readBinding(config),saved=choice(root);saved.save(false);
 const {checkSpace}=await import('../inventory.ts');
 writeFileSync(file,'inactive');assert.equal(await checkSpace(config,ref),'inactive');
 assert.equal(readBinding(config).generation,loaded.generation);assert.equal(saved.read(),false);
 unlinkSync(file);assert.equal(loaded.match(),true);assert.equal(saved.read(),false);
 writeFileSync(file,'unverified');assert.ok(wizard.revoke(session,loaded.generation));
});

test('one picker detects a new cua CLI and a newly created Space without restarting',async t=>{
 const {config,metadata,cliPath,root}=fixture(t),wizard=onboarding(config);
 unlinkSync(cliPath);unlinkSync(metadata);rmSync(config.stateDir,{recursive:true});
 assert.equal((await wizard.list()).state,'cliMissing');
 writeFileSync(cliPath,cli,{mode:0o700});
 assert.equal((await wizard.list()).state,'empty');mkdirSync(config.stateDir);
 writeFileSync(metadata,JSON.stringify({...meta,runtime_type:'runc'}));assert.equal((await wizard.list()).state,'incompatible');
 writeFileSync(metadata,JSON.stringify(meta));const {ticket}=(await wizard.list()).spaces[0];
 assert.equal(config.cliPath,cliPath);unlinkSync(cliPath);
 assert.equal(await wizard.connect(ref,ticket,true,async()=>assert.fail()),'');assert.ok(!existsSync(root));
});
test('CLI discovery supports cua on the server PATH and the legacy binary, ignoring insecure paths',async t=>{
 const {home,cliPath}=fixture(t);unlinkSync(cliPath);
 const bin=join(home,'tools');mkdirSync(bin);const current=join(bin,'cua');
 writeFileSync(current,'fixture',{mode:0o700});const legacy=join(dirname(cliPath),'cua-spaces');
 writeFileSync(legacy,cli,{mode:0o700});
 assert.equal(paths(home,'tools:.').cliPath,legacy);assert.equal(paths(home,bin).cliPath,current);
 chmodSync(bin,0o777);assert.equal(paths(home,bin).cliPath,legacy);chmodSync(bin,0o700);
 chmodSync(current,0o777);assert.equal(paths(home,bin).cliPath,legacy);
 assert.equal((await onboarding(paths(home)).list()).state,'choose');
});

test('a linked account can recover after installing a missing cua binary',t=>{
 const {home,bind,cliPath}=fixture(t);bind();unlinkSync(cliPath);
 const code=`import {policy} from './adapter.ts';import {writeFileSync} from 'node:fs';import assert from 'node:assert/strict';
 const loaded=policy();assert.equal(loaded.status(),'cliMissing');assert.equal(loaded.match(),false);
 writeFileSync(process.env.HOME+'/.local/bin/cua',${JSON.stringify(cli)},{mode:0o700});
 await loaded.refresh();assert.equal(loaded.status(),'ready');assert.equal(loaded.match(),true);`;
 const result=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:new URL('../',import.meta.url),env:{HOME:home,PATH:dirname(cliPath)},encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
});

test('inventory rejects duplicates, malformed output, failures and mismatched info without leaking CLI text',async t=>{
 const {cliPath,config,root}=fixture(t),wizard=onboarding(config);
 const row={name:'demo',id:ref,kind:'vm',location:'local',state:'running',status:'ready',runtime_type:'vz'};
 function fake(output:string,code=0){
  writeFileSync(cliPath,`#!${process.execPath}\nconsole.error('secret');console.log(${JSON.stringify(output)});process.exitCode=${code}`);
 }
 for(const [text,code] of [['secret',0],['{}',0],[JSON.stringify([row,row]),0],[JSON.stringify([row]),1]] as const){
  fake(text,code);assert.deepEqual(await wizard.list(),{state:'setup',spaces:[],unavailable:[]});
 }
 fake(JSON.stringify([row]));const offer=(await wizard.list()).spaces[0];
 fake(JSON.stringify({...row,id:'local:other',name:'other'}));
 assert.equal(await wizard.connect(ref,offer.ticket,true,async()=>assert.fail()),'');assert.ok(!existsSync(root));
});

test('ready VM: report the exact identity failure without disclosing metadata or offering consent',async t=>{
 const {config,metadata,cliPath}=fixture(t),wizard=onboarding(config);
 const row={name:'demo',id:ref,kind:'vm',location:'local',state:'running',status:'ready'};
 writeFileSync(cliPath,`#!${process.execPath}\nconsole.log(JSON.stringify([${JSON.stringify(row)}]))`);
 for(const [changes,reason] of [[{host:'192.168.64.5'},'guestAddress'],[{os_type:'macos'},'guestOS'],[{name:'other'},'recordMismatch'],[{create_id:null},'creationId'],[{created_at:''},'creationTime']] as const){
  writeFileSync(metadata,JSON.stringify({...meta,...changes}));
  assert.deepEqual(await wizard.list(),{state:'waiting',spaces:[],unavailable:[{ref,reason}]});
 }
 writeFileSync(metadata,'{');assert.equal((await wizard.list()).unavailable[0].reason,'recordInvalid');
 unlinkSync(metadata);assert.equal((await wizard.list()).unavailable[0].reason,'recordMissing');
});

test('pre-existing Space without create_id: pin the instance and timestamp, never the name or raw token',async t=>{
 const {config,metadata,pin,consent}=fixture(t),wizard=onboarding(config);
 const token='19a045bcef962d78'.repeat(2);
 const original={...meta,create_id:undefined,env_token:token,created_at:'2026-03-08T11:24:30.000Z'};
 const write=(changes={})=>writeFileSync(metadata,JSON.stringify({...original,...changes}));
 write();const list=await wizard.list();assert.equal(list.state,'choose');
 assert.ok(!JSON.stringify(list).includes(token));
 const stale=list.spaces[0];write({env_token:'ab'.repeat(16)});
 assert.equal(await wizard.connect(ref,stale.ticket,true,async()=>assert.fail()),'');
 write();const fresh=(await wizard.list()).spaces[0];
 assert.equal(await wizard.connect(ref,fresh.ticket,true,async()=>session),session);
 for(const path of [pin,consent])assert.ok(!readFileSync(path,'utf8').includes(token));
 const loaded=readBinding(config);assert.equal(loaded.match(),true);
 for(const changes of [{env_token:'ab'.repeat(16)},{env_token:undefined},{created_at:'different'},{create_id:'new'}]){
  write(changes);assert.equal(loaded.match(),false);
 }
 write();assert.equal(readBinding(config).match(),true);
});
test('no downgrade of an established create_id pin and no name-only authorization',async t=>{
 const {config,metadata,bind}=fixture(t),wizard=onboarding(config);
 const env_token='abcd0123'.repeat(4);
 const write=(changes={})=>writeFileSync(metadata,JSON.stringify({...meta,create_id:null,env_token,...changes}));
 for(const changes of [{env_token:''},{env_token:'short'},{env_token:'0'.repeat(32)},{env_token:'z'.repeat(32)},{created_at:null},{create_id:123}]){
  write(changes);assert.deepEqual((await wizard.list()).spaces,[]);
 }
 write({create_id:meta.create_id});bind();const loaded=readBinding(config);assert.ok(loaded.match());
 write();assert.equal(loaded.match(),false);
});

test('removing a pending session during the final readiness query prevents both grant files',async t=>{
 const {config,pin,consent}=fixture(t),wizard=onboarding(config);
 const {ticket}=(await wizard.list()).spaces[0];
 const result=await wizard.connect(ref,ticket,true,async()=>{
  setImmediate(()=>wizard.sessionRemoved(session));return session;
 });
 assert.equal(result,'');assert.ok(!existsSync(pin)&&!existsSync(consent));
});
test('CLI bind refuses same-name replacement during info',t=>{
 const {cliPath,metadata,pin,consent,bind}=fixture(t);
 writeFileSync(cliPath,cli.replace('const home=',`require('node:fs').writeFileSync(${JSON.stringify(metadata)},JSON.stringify(${JSON.stringify({...meta,create_id:'other'})}));const home=`));
 bind(1);assert.ok(!existsSync(pin)&&!existsSync(consent));
});

test('preview watchdog closes the socket after parent death even if the CLI ignores SIGINT',async t=>{
 const {home,bind,cliPath}=fixture(t);bind();
 writeFileSync(cliPath,cli.replace('3500','12000').replace("const host=", "process.on('SIGINT',()=>{});const host="));
 const script=`
 import {policy} from './adapter.ts';import {launch} from './forward.ts';
 import {randomInt} from 'node:crypto';policy();
 for(let i=0;i<4;i++){
  const port=randomInt(49152,65536),handle=launch(5173,port);
  if(await handle.ready){process.stdout.write(String(port),()=>process.exit(0));break}
  handle.stop();await handle.ended;
 }`;
 const result=spawnSync(process.execPath,['--input-type=module','-e',script],{
  cwd:new URL('../',import.meta.url),env:{HOME:home},encoding:'utf8',timeout:6000});
 assert.equal(result.status,0,result.stderr);
 const {checkHttp}=await import('../forward.ts'),port=Number(result.stdout);
 const alive=()=>checkHttp(port,new AbortController().signal);
 assert.ok(await alive());
 for(let i=0;i<65&&await alive();i++)await new Promise(r=>setTimeout(r,80));
 assert.equal(await alive(),false);
});

test('exec probes the selected CLI, sends scripts once over supported stdin, and never retries unsupported commands',t=>{
 const {home,cliPath,bind,run}=fixture(t);bind();
 symlinkSync(cliPath,join(dirname(cliPath),'pi-roam'));
 for(const [help,flag] of [['  --stdin\n  --cwd <CWD>','--stdin'],['  -i  Stream stdin\n  --cwd <CWD>','-i'],['  --cwd <CWD>\nExample: docker exec -i','']]){
  const marker=join(home,'sent');
  writeFileSync(cliPath,cli.replace("if(cmd==='exec'",`if(cmd==='exec'){
   if(arg==='--help'){console.log(${JSON.stringify(help)});process.exit(0)}
   require('node:fs').appendFileSync(${JSON.stringify(marker)},arg+':'+readFileSync(0,'utf8'));process.exit(0);
  }
  if(cmd==='exec'`));
  const script=`import {policy,execute} from './adapter.ts';policy();
   const r=await execute({kind:'act',command:'pwd'},new AbortController().signal);console.log(r.state)`;
  const result=spawnSync(process.execPath,['--input-type=module','-e',script],{cwd:new URL('../',import.meta.url),env:{HOME:home},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);assert.equal(result.stdout.trim(),flag?'finished':'exec-unsupported');
  if(flag){assert.equal(readFileSync(marker,'utf8'),flag+':pwd\n');unlinkSync(marker)}
  else{assert.ok(!existsSync(marker));assert.match(run(1,'doctor'),/FAIL: Cua sb exec/)}
 }
});

test('a rejected CLI bind does not probe the host, retry another port or return stderr',t=>{
 const {home,bind,cliPath}=fixture(t);bind();
 writeFileSync(cliPath,cli.replace("if(cmd==='port-forward'){",`if(cmd==='port-forward'){
  if(process.argv.at(-1)!=='5173:5173')process.exit(2);
  console.error('private details: EADDRINUSE');process.exit(1);`));
 const script=`import assert from 'node:assert/strict';
 import {policy} from './adapter.ts';import {previews} from './forward.ts';
 const pin=policy();const p=previews(pin.session,()=>({state:'enabled'}),undefined,async()=>assert.fail('unexpected probe'));
 try{assert.deepEqual(await p.run(pin.session,{action:'open',port:5173},new AbortController().signal),{state:'port_in_use',links:[]})}
 finally{p.dispose()}`;
 const result=spawnSync(process.execPath,['--input-type=module','-e',script],{
  cwd:new URL('../',import.meta.url),env:{HOME:home},encoding:'utf8',timeout:4000});
 assert.equal(result.status,0,result.stderr);assert.equal(result.stderr,'');
});
