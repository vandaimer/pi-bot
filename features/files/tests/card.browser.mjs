// Real packaged component and React. Only the Pi Roam registry, identity and
// owner RPC are simulated. No live chat or guest is required.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

export async function check(browser,src){
 const stub=`
  export const receipt={},agentTool=(kind,verb)=>kind+'__'+verb;
  export const toolCard=(_,name,card)=>{window.card=card;window.tool=name};
  export const useMe=()=>({kind:'person',owner:window.owner});
  const api={plain:{read:({id,index})=>{
   window.reads++;
   const data=window.files[id],start=index*32;
   return {kind:'done',value:{ttl:60000,data:data.slice(start,start+32),more:start+32<data.length}};
  }}};
  const overlap=fn=>Promise.resolve(fn());
  export const useHeld=()=>({kind:'ready',held:api}),useAction=()=>({overlap});`;
 const fixture=`
  import {createRoot} from 'react-dom/client';
  import {registerCard} from './features/files/card.tsx';
  registerCard({},'test');
  const Card=window.card.result,root=createRoot(document.body);
  window.draw=owner=>{
   window.owner=owner;
   root.render(<main data-owner={String(owner)}>{Object.entries(window.files).map(([name,data])=>{
    const call={status:'done',session:'session',details:{id:name,name,bytes:atob(data).length}};
    return window.card.hasResult(call)?<Card key={name} call={call}/>:null;
   })}</main>);
  };`;
 const bundle=await build({tsconfigRaw:{},stdin:{contents:fixture,loader:'tsx',resolveDir:src},jsx:'automatic',bundle:true,write:false,
  nodePaths:[new URL('../../../node_modules/',import.meta.url).pathname,new URL('../../../../node_modules/',import.meta.url).pathname],
  plugins:[{name:'fixture',setup(builder){
   builder.onResolve({filter:/^(@earendil-works\/pi-roam\/|\.\/contract\.ts$)/},()=>({path:'host',namespace:'fixture'}));
   builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:stub}));
  }}]});
 const page=await browser.newPage();page.setDefaultTimeout(5000);
 try{
  await page.clock.install();
  await page.evaluate(()=>{
   window.reads=0;window.revoked=[];
   const revoke=URL.revokeObjectURL.bind(URL);
   URL.revokeObjectURL=url=>{window.revoked.push(url);revoke(url)};
   const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
   window.files={'sample.png':canvas.toDataURL().split(',')[1],'empty.zip':btoa('PK\u0005\u0006'+'\0'.repeat(18))};
  });
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  assert.equal(await page.evaluate(()=>window.tool),'test__deliver');
  await page.evaluate(()=>window.draw(false));await page.locator('[data-owner=false]').waitFor({state:'attached'});
  assert.equal(await page.evaluate(()=>window.reads),0);
  assert.equal(await page.locator('a').count(),0);
  await page.evaluate(()=>window.draw(true));await page.locator('img').evaluate(i=>i.decode());
  await page.locator('button').click();assert.equal(await page.locator('button').getAttribute('aria-pressed'),'true');
  for(const name of ['sample.png','empty.zip']){
   const event=page.waitForEvent('download');await page.locator('a').filter({hasText:name}).click();
   const file=await event;assert.equal(file.suggestedFilename(),name);
   assert.equal(readFileSync(await file.path()).toString('base64'),await page.evaluate(n=>window.files[n],name));
  }
  await page.clock.fastForward(61000);
  await page.waitForFunction(()=>window.revoked.length===2&&!document.querySelector('a'));
  console.log('PASS  Owner-only delivery card, zoom, exact downloads and URL expiry');
 }finally{await page.close()}
}
