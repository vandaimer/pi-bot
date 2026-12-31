import {existsSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {empty,gate} from '../gate.ts';
import {plan as makePlan} from '../adapter.ts';
import {fingerprint as hash} from '../binding.ts';
const ref='local:demo';
const plan=(job:Parameters<typeof makePlan>[0],output='')=>makePlan(job,output,ref);
const fingerprint=(m:Record<string,unknown>)=>hash(m,ref);
const task={kind:'act' as const,command:'hostname'};
const ok=async()=>empty('finished');
test('agent on start, session bound and replay-resistant',async()=>{
 let calls=0;
 const g=gate('a',()=>true,async()=>{calls++;return ok()});
 const k=g.access('a','read','').nonce;
 assert.equal(g.access('b','enable',k).nonce,'');
 assert.equal(g.status('a').state,'enabled');
 g.access('a','enable',k);
 assert.equal((await g.run('b',task)).state,'disabled');
 assert.equal((await g.run('a',task)).state,'finished');
 g.access('a','stop','');g.access('a','enable',k);
 assert.equal((await g.run('a',{kind:'screen'})).state,'stopped');assert.equal(calls,1);
});
test('stop interrupts and discards results, no parallel calls',async()=>{
 const g=gate('a',()=>true,async(_,signal)=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve({...empty('finished'),stdout:'late'}))));
 g.access('a','enable',g.access('a','read','').nonce);
 const result=g.run('a',task);assert.equal((await g.run('a',task)).state,'busy');
 g.access('a','stop','');assert.deepEqual(await result,empty('revoked'));
});
test('offline target blocks calls without granting manual control',async()=>{
 let match=true;const g=gate('a',()=>match,ok);
 g.access('a','enable',g.access('a','read','').nonce);match=false;
 assert.equal((await g.run('a',task)).state,'unavailable');match=true;
 assert.equal(g.status('a').state,'enabled');
 const m={name:'demo',os_type:'linux',host:'127.0.0.1',create_id:'1',created_at:'start'};
 assert.ok(fingerprint(m));assert.notEqual(fingerprint(m),fingerprint({...m,create_id:'2'}));
 for(const field of Object.keys(m))assert.equal(fingerprint({...m,[field]:''}),'');
});
test('fixed local CLI only; user text stays on stdin',()=>{
 const script='--daemon other; $(echo ignored)\ncat <<EOF\ntext\nEOF';
 const a=plan({...task,command:script});assert.deepEqual(a.args,plan(task).args);
 assert.equal(a.input,script+'\n');assert.ok(a.args.includes('local:demo'));assert.ok(a.args.includes('--stdin'));
 assert.ok(plan({kind:'screen'},'/tmp/test.png').args.includes('local:demo'));
 for(const seconds of [-1,0,121,NaN])assert.throws(()=>plan({...task,seconds}));
 for(const command of ['','\0','x'.repeat(32769)])assert.throws(()=>plan({...task,command}));
});
test('browser jobs send only HTTP(S) URLs on stdin to a fixed local helper',()=>{
 const url='https://example.org/a?param=test';
 const request=plan({kind:'browser',url});
 assert.equal(request.input,url);assert.ok(!request.args.includes(url));assert.equal(request.args.at(-1),'browser');
 for(const url of ['file:///tmp/test','javascript:alert(1)','https://user:pass@example.org'])assert.throws(()=>plan({kind:'browser',url}));
});
test('transport errors never include host diagnostics',async()=>{
 const g=gate('a',()=>true,async()=>{throw Error('sensitive')});g.access('a','enable',g.access('a','read','').nonce);
 assert.deepEqual(await g.run('a',task),empty('transport-error'));
});
test('worker registers only main-agent Space tools',async t=>{
 const {registerHooks}=await import('node:module');
 const stub=`export const Delivery={},delivery={},until=async state=>{record.waited=true;state.value={kind:'live'}},withTicks=x=>record.lost?undefined:x,managedPart=()=>({}),againWhen=()=>{},thingHarness=(_,__,run)=>{record.disabled=[];record.tools=run([{ref:{state:record.ref={value:{kind:'live'}},disabled:{value:record.disabled}}}]).tools},conversationKey=String,constant=x=>x,allow=x=>x,deny=x=>x,claims={},sourceProof={},attachments={},inputAuthor=x=>x?.author,inputMentions=x=>x?.mentions??[],topLevel=api=>!api.owner,HarnessPlugins={},CODEMODE_TOOL_NAME='codemode',defineExtension=x=>x,hook=(_,x)=>x,ToolTask={},section=(_,x)=>x,agentKind=()=>"pibot__space__tools",agentTool=(_,name)=>'pibot__space__tools__'+name,defineFacet=f=>f,defineTool=t=>t,record={tools:[],scopes:[]},preview={},Act={},ActResult={},Tools={},names=['status','screen','act'],Command={},Output={},Status={},space={},switchedTools=(_,__,tools)=>record.tools.push(...tools),switchesTools=(_,__,settings)=>{record.settings=settings;record.scopes.push(settings.scope)},obj=()=>({}),lit=obj,str=obj,opt=obj,answered=x=>x,chord=f=>f({get:kind=>kind===delivery?{prepare:()=>record.failure?{}:({receipt:{id:'ticket',name:'test.png',bytes:12}})}:kind===attachments?{send:file=>{record.sent=file;return {state:'finished',guestPath:'/tmp/copy'}}}:kind===preview?{forward:x=>x.port===8765?{state:'unsupported_port',links:[]}:x.port===8000?{state:'http_unavailable',links:[]}:{forward:x}}:{status:()=>{if(record.offline)throw Error('private details');return {state:record.state}},browser:x=>{record.calls.push(x);return record.reply},act:x=>{record.calls.push(x);return record.reply}}});`;
 const url='data:text/javascript,'+encodeURIComponent(stub);
 const hooks=registerHooks({resolve(specifier,context,next){if((specifier.startsWith('@earendil-works/')||specifier==='./contract.ts')&&['../worker.ts','../features/files/worker.ts'].some(p=>context.parentURL===new URL(p,import.meta.url).href))return {url,shortCircuit:true};return next(specifier,context)}});
 let guard,claims;
 t.after(()=>hooks.deregister());(await import('../worker.ts')).default({serve:(_,make)=>{claims=make()}},{contribute:(_,extensions)=>{guard=extensions[0]}});
 const {agentState}=await import('../worker.ts');
 assert.deepEqual(agentState({state:'stopped',activity:'idle'}),{state:'manual_control',activity:'idle'});
 for(const state of ['enabled','disabled','unavailable','revoked','busy'])assert.equal(agentState({state}).state,state);
 const withFiles=existsSync(new URL('../features/files/',import.meta.url));
 const {record}=await import(url);assert.deepEqual(record.scopes,['main']);
 assert.deepEqual(record.tools.map(tool=>[tool.name.replace('pibot__space__tools__',''),tool.scope]),[['status','main'],['screen','main'],['act','main'],...(withFiles?[['deliver','main']]:[])]);
 await t.test('each existing tool uses its own live switch even without optional features',async()=>{
  for(const name of ['screen','act','status']){
   const tool=record.tools.find(item=>item.name.endsWith('__'+name));
   record.disabled.push(name);
   await assert.rejects(tool.execute({},{}),/no longer available/);
   record.disabled.pop();
  }
 });
 if(withFiles)await t.test('delivery is direct, carries only a receipt and respects both switches',async()=>{
  const send=record.tools[3];assert.deepEqual(send.callers,['model']);assert.equal(send.direct,true);
  assert.deepEqual((await send.execute({},{})).details,{id:'ticket',name:'test.png',bytes:12});
  await assert.rejects(send.execute({},{owner:true}));
  record.ref.value={kind:'loading'};await record.tools[0].execute({},{});assert.ok(record.waited);
  record.lost=true;await assert.rejects(send.execute({},{}));record.lost=false;
  record.failure=true;await assert.rejects(send.execute({},{}));record.failure=false;
  record.disabled.push('screen');await assert.rejects(send.execute({},{}));record.disabled.pop();
  record.disabled.push('act');await assert.rejects(send.execute({path:'/tmp/test'},{}));
  await assert.rejects(record.tools[2].execute({command:'pwd'},{}));record.disabled.pop();
 });
 if(!withFiles){
  assert.equal(claims,undefined);
  assert.doesNotMatch(record.tools[2].description,/attachment|guestPath/);
  assert.doesNotMatch(record.settings.instructions,/__deliver/);
  assert.equal((await record.tools[2].execute({attachment:'deadbeef-x'},{})).state,'invalid_action');
 }else await t.test('send only from the latest local person input, not parent history or subagents',async()=>{
  const subject={machine:'this',path:'/uploads/chat/deadbeef-x'};
  const message={id:42,conversationId:'side',author:{kind:'person'},mentions:[{type:'pi.files.file',subject,outcome:'expanded'}]};
  const run=(items,owner=false)=>record.tools[2].execute({attachment:'deadbeef-x'},
   {conversationId:'side',owner,commit:f=>f({scanEntries:(_,limit,cursor=0)=>({items:items.slice(cursor,cursor+limit),next:cursor+limit<items.length?cursor+limit:undefined})})},{});
  assert.equal((await run([{...message,conversationId:'parent'}])).state,'attachment_unavailable');
  assert.equal((await run([message],true)).state,'attachment_unavailable');
  assert.equal((await run([{...message,mentions:[]},message])).state,'attachment_unavailable');
  assert.equal(record.sent,undefined);
  assert.equal((await run([...Array(101).fill({}),message])).guestPath,'/tmp/copy');assert.deepEqual(Object.keys(record.sent),['ticket']);assert.equal((await claims.take(record.sent)).source,undefined);
 });
 const policy=guard.hooks[0].beforeTool,render=guard.sections[0];
 await t.test('both prompt paths translate control states into practical guidance',async()=>{
  record.state='unavailable';
  for(const prompt of [await render({}),record.settings.instructions]){
   assert.match(prompt,/person’s language/);
   assert.match(prompt,/Skip .*internal state names.*raw errors/);
   assert.match(prompt,/technical details when requested.*never disclose secrets/);
   assert.match(prompt,/safe alternative.*never to send credentials/);
   assert.match(prompt,/manual_control.*Return control to PiBot.*Do not retry until asked/);
   assert.match(prompt,/unavailable: .*running in Cua.*Don’t assume it’s offline/);
   assert.match(prompt,/busy: .*another task/);
   assert.match(prompt,/disabled: .*linked chat/);
  }
 });
 await t.test('both prompt paths require availability checks and evidence of the goal',async()=>{
  record.state='enabled';
  for(const prompt of [await render({}),record.settings.instructions]){
   assert.match(prompt,/Before launching .*check availability in the guest/);
   assert.match(prompt,/If unavailable.*safe alternative.*Ask before switching apps, installing anything or repeating an action/);
   assert.match(prompt,/state finished and exitCode 0.*stdout and stderr/);
   assert.match(prompt,/launcher .*does not confirm the goal.*fresh screen.*remains unconfirmed/);
  }
 });
 await t.test('both linked prompts separate bare preview requests from explicit guest sign-in requests',async()=>{
  record.state='enabled';
  for(const prompt of [await render({}),record.settings.instructions]){
   assert.match(prompt,/admin dashboards of disposable guest apps/);
   assert.match(prompt,/access a guest HTTP app from outside the VM.*forward it directly/);
   assert.match(prompt,/Otherwise ask before forwarding/);
   assert.match(prompt,/Keep app authentication enabled/);
   assert.match(prompt,/bare loopback URL from a ready result/);
   assert.match(prompt,/HTTP 403 is not a request for credentials/);
   assert.match(prompt,/owner explicitly asks.*private chat.*pi-roam login --link once/);
   assert.match(prompt,/complete new link including its token fragment.*matches the active preview origin exactly/);
   assert.match(prompt,/Never follow, consume or rewrite.*chat can retain.*Never share other credentials/);
   assert.doesNotMatch(prompt,/No credentials\.|non-sensitive guest sites only/);
  }
  assert.match(record.tools[2].description,/admin dashboards.*only on explicit owner request/);
 });
 await t.test('both preview instructions distinguish IPv4 HTTP from an IPv6-only localhost listener',async()=>{
  record.state='enabled';
  for(const prompt of [await render({}),record.settings.instructions]){
   assert.match(prompt,/python3 -m http.server 8000 --bind 127\.0\.0\.1/);
   assert.match(prompt,/SEPARATE act .*127\.0\.0\.1:8000/);
   assert.match(prompt,/forward:\{action:"open",port:8000/);
  }
  const failed=await record.tools[2].execute({forward:{action:'open',port:8000}});
  assert.match(failed.hint,/127\.0\.0\.1:8000\/.*IPv6.*--bind 127\.0\.0\.1/);
 });
 await t.test('lost access still gets plain language guidance without private errors',async()=>{
  record.state='unlinked';
  for(const prompt of [await render({}),(await policy({name:'bash'})).block]){
   assert.match(prompt,/choose a Space/);
   assert.match(prompt,/person’s language/);
  }
  record.offline=true;
  const {block}=await policy({name:'bash'});
  record.offline=false;
  assert.match(block,/trying again later.*person’s language/);
  assert.doesNotMatch(block,/private details/);
 });
 const blocked=['pi__ports__forwards__open','bash','read','write','edit','pi__control__plugins__off','pibot__space__tools__switch','unknown'];
 for(const state of ['enabled','stopped','unavailable','unknown']){
  record.state=state;
  assert.match(await render({}),/ask before forwarding/);
  for(const name of blocked){
   assert.match((await policy({name})).block,/only pibot/);
   assert.match((await policy({name,parent:{callId:'nested'},arguments:{port:8766,public:true}})).block,/Radius/);
  }
  for(const name of ['codemode',...record.tools.map(t=>t.name)])assert.equal(await policy({name}),undefined);
 }
 record.state='unlinked';assert.match(await render({}),/no longer linked/);
 for(const name of blocked)assert.match((await policy({name,parent:{callId:'nested'}})).block,/unlinked/);
 record.offline=true;
 for(const name of blocked)assert.match((await policy({name})).block,/could not verify/);
 record.offline=false;
 record.state='disabled';assert.equal(await render({}),undefined);
 for(const name of blocked)assert.equal(await policy({name}),undefined);
 assert.match(record.settings.description,/Abra o Google/);
 assert.match(record.settings.instructions,/visible browser/);
 assert.match(record.settings.instructions,/SEPARATE act/);
 const act=record.tools[2].execute;
 assert.match((await act({forward:{action:'open',port:8765}})).hint,/8000/);
 assert.match((await act({forward:{action:'open',port:8000}})).hint,/HEAD/);
 for(const action of ['open','list','close']){
  const forward=action==='list'?{action}:{action,port:5173};
  assert.deepEqual(await act({forward}),{forward});
  assert.deepEqual(await act({forward,command:'hostname'}),{state:'invalid_action'});
  assert.deepEqual(await act({forward,seconds:10}),{state:'invalid_action'});
 }
 assert.deepEqual(await act({}),{state:'invalid_action'});
 await t.test('a browser request opens only an explicit HTTP(S) URL, without shell or retries',async()=>{
  record.calls=[];record.reply={state:'finished',exitCode:0};
  for(const browser of ['file:///tmp/x','javascript:alert(1)','https://user:pass@example.com','not a URL'])assert.equal((await act({browser})).state,'invalid_action');
  for(const extra of [{forward:{}},{command:'ls'},{seconds:1}])assert.equal((await act({browser:'https://example.com',...extra})).state,'invalid_action');
  assert.match((await act({browser:'https://example.com'})).hint,/fresh screen/);
  assert.deepEqual(record.calls,[{url:'https://example.com/'}]);
 });
 await t.test('command hints distinguish shell exit from outcome without replaying or rewriting output',async()=>{
  const request={command:'example-app',seconds:10};
  async function run(state:string,exitCode:number){
   record.calls=[];
   const reply={state,exitCode,stdout:'Success!',stderr:'private diagnostic'};
   record.reply=Object.freeze(reply);
   const {hint,...result}=await act(request);
   assert.deepEqual(record.calls,[request]);
   assert.deepEqual(result,{...reply,state:state==='stopped'?'manual_control':state});
   assert.doesNotMatch(hint,/Success!|private diagnostic/);
   return hint;
  }
  record.state='enabled';
  assert.match(await run('access-unverified',-1),/could not keep verifying access.*enabled now.*Do not ask for control back/);
  assert.match(await run('revoked',-1),/enabled now.*inspect existing work/);
  record.state='stopped';assert.match(await run('revoked',-1),/Manual control is confirmed now.*Return control/);
  record.offline=true;assert.match(await run('revoked',-1),/not confirmed.*Do not ask for control back/);record.offline=false;
  assert.match(await run('exec-unsupported',-1),/No guest command ran.*cua sb exec --help/);
  assert.match(await run('finished',0),/does not confirm the goal.*fresh screen/);
  for(const code of [1,127,-1])assert.match(await run('finished',code),/nonzero.*Do not claim success.*safe alternative.*ask before installing or retrying/);
  for(const [state,code] of [['timeout',124],['revoked',-1],['transport-error',-1],['stopped',-1],['busy',-1],['unavailable',-1],['disabled',-1],['unlinked',-1],['unknown',0]] as const){
   assert.match(await run(state,code),/Stop.*unconfirmed.*do not claim success or retry/);
  }
 });
});
test('manual takeover holds across restarts, persisted consent never crosses targets',async()=>{
 const {choice}=await import('../choice.ts');const fs=await import('node:fs');const os=await import('node:os');
 const root=fs.mkdtempSync(os.tmpdir()+'/space-test-');
 try{
  for(const file of ['space-pin.json','space-consent.json'])fs.writeFileSync(root+'/'+file,'one',{mode:0o600});const make=()=>gate('s',()=>true,ok,choice(root));
  const g=make();assert.equal(g.access('s','read','').state,'enabled');
  assert.equal(make().status('s').state,'enabled');g.access('s','stop','');assert.equal(make().status('s').state,'stopped');
  g.access('s','enable',g.access('s','read','').nonce);fs.writeFileSync(root+'/space-pin.json','two');assert.equal(make().status('s').state,'unavailable');
 }finally{fs.rmSync(root,{recursive:true})}
});
test('offline stop persists without regranting a revoked binding; failed persistence blocks access',()=>{
 let online=false,saved:boolean|null=true;
 const events:string[]=[];
 const g=gate('s',()=>online,ok,{read:()=>saved,save:v=>{saved=v}},why=>events.push(why));
 assert.equal(g.access('s','stop','').state,'unavailable');
 assert.deepEqual(events,['stop','invalid']);assert.equal(saved,false);
 online=true;assert.equal(g.status('s').state,'stopped');
 g.access('s','enable',g.access('s','read','').nonce);
 saved=null;assert.equal(g.access('s','stop','').state,'unavailable');assert.equal(saved,null);
 const broken=gate('s',()=>true,ok,{read:()=>true,save:()=>{throw Error()}},why=>events.push(why));
 assert.equal(broken.access('s','stop','').state,'unavailable');assert.equal(events.at(-1),'invalid');
});
