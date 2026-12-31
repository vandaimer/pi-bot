// Run against the packaged plugin in a disposable, loopback-only Pi Roam instance.
// This is an onboarding test. Never grant access, send input or invoke a real VM.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {globSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const captures=process.env.PIBOT_SCREENSHOTS;
const root=fileURLToPath(new URL('../',import.meta.url));
const temp=realpathSync(mkdtempSync(join(tmpdir(),'pibot-browser-')));
const home=join(temp,'home'),instance=join(temp,'instance'),src=join(temp,'plugin');
const env={HOME:home,TMPDIR:temp,LANG:'en_US.UTF-8',PATH:[dirname(process.execPath),'/usr/bin','/bin'].join(delimiter)};
function pi(...args){
 // The login URL is a secret even for a throwaway instance. Do not log CLI output.
 return execFileSync(process.env.PI_ROAM_BIN||'pi-roam',[...args,'--dir',instance],{env,cwd:home,encoding:'utf8',timeout:45000,stdio:['ignore','pipe','pipe']});
}
function stage(){
 const [{filename}]=JSON.parse(execFileSync('npm',['pack','--ignore-scripts','--json','--pack-destination',temp],{cwd:root,encoding:'utf8'}));
 mkdirSync(src);execFileSync('tar',['-xzf',join(temp,filename),'--strip-components=1'],{cwd:src});
 const bin=join(home,'.local/bin');mkdirSync(bin,{recursive:true,mode:0o700});
 writeFileSync(join(bin,'cua'),`#!/bin/sh
printf '%s\\n' "$*" >> "$HOME/requests"
[ "$*" = 'sb ls --local --json' ] || exit 1
cat "$HOME/inventory"
`,{mode:0o700});
 return JSON.parse(readFileSync(join(src,'plugin.json'),'utf8'));
}
function inventory(state){
 const vm=(name,state,status)=>({name,id:`local:${name}`,location:'local',kind:'vm',state,status});
 const rows=state?[vm('studio',state,state==='running'?'ready':state),vm('workshop','stopped','stopped')]:[];
 writeFileSync(join(home,'inventory'),JSON.stringify(rows));
}
let phase='package',browser,started=false,failed=false;
try{
 const manifest=stage();inventory();
 phase='server start';started=true;pi('start','--host','127.0.0.1','--port','0');
 const login=new URL(pi('login','--link').match(/http:\/\/\S+/)?.[0]??'');
 assert.equal(login.hostname,'127.0.0.1');
 phase='Chromium launch';
 browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,headless:true,args:['--disable-background-networking']});
 for(const path of globSync('features/*/tests/*.browser.mjs',{cwd:root})){
  phase=path;await (await import(new URL('../'+path,import.meta.url))).check(browser,src);
 }
 const page=await browser.newPage({viewport:{width:1270,height:800}});
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  return url.origin===login.origin||url.protocol==='data:'?route.continue():route.abort();
 });
 async function capture(name){
  if(!captures)return;
  const panel=page.locator('main').filter({hasText:'Local computer'}).last();
  await panel.screenshot({path:join(captures,name+'.png'),animations:'disabled'});
 }
 page.setDefaultTimeout(15000);
 const text=value=>page.getByText(value,{exact:true});
 const button=name=>page.getByRole('button',{name,exact:true});
 const app=id=>new URL('/?app='+id,login.origin).href;
 phase='sign-in and installation';
 await page.goto(login.href);
 await page.waitForURL(url=>url.origin===login.origin&&url.href!==login.href&&(!login.hash||url.hash!==login.hash));
 await page.goto(app('pi.chrome.plugins'));
 await page.locator('[data-chrome-add-plugin]').click();
 await page.getByPlaceholder(/npm:/).fill(src);
 await page.locator('[data-chrome-add-plugin-look]').click();
 await text(`${manifest.title} ${manifest.version}`).waitFor();
 await page.locator('[data-chrome-add-plugin-install]').click();
 await page.locator('[data-chrome-add-plugin-sheet]').waitFor({state:'detached'});
 await page.goto(app('pibot.space.computer'));
 phase='empty inventory and menu';
 await text('How to create a Space').waitFor();
 const menu=page.locator('summary[aria-label="Agents: PiBot"]');
 await menu.click();await text('No linked computer').waitFor();await page.keyboard.press('Escape');
 await text('No linked computer').waitFor({state:'hidden'});
 await capture('guide');
 console.log('PASS  Install packaged plugin, open guide, dismiss menu');
 phase='narrow guide';await page.setViewportSize({width:400,height:850});
 await page.locator('code').filter({hasText:'cua sb create'}).waitFor();
 assert.ok(await page.locator('main').filter({hasText:'Local computer'}).last().evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await capture('narrow');
 await page.setViewportSize({width:980,height:780});
 phase='inventory refresh';inventory('starting');await button('Refresh list').click();
 await text('Checking again every 5 seconds').waitFor();await text('Stopped').waitFor();
 await capture('waiting');
 console.log('PASS  Narrow guide, manual refresh, starting and stopped Spaces');
 phase='automatic refresh';
 const dir=join(home,'.cua/sandboxes');mkdirSync(dir,{recursive:true});
 writeFileSync(join(dir,'studio.json'),JSON.stringify({name:'studio',os_type:'linux',host:'127.0.0.1',create_id:'example',created_at:'start'}));
 inventory('running');await text('Linux · Running').waitFor();
 await capture('ready');
 phase='selection and Back';await text('studio').click();await button('Authorize and connect').waitFor();
 await capture('confirmation');
 await button('Back').click();await text('Linux · Running').waitFor();
 for(const name of ['space-pin.json','space-consent.json'])assert.ok(!existsSync(join(home,'.local/share/pibot/space-v1',name)));
 const requests=readFileSync(join(home,'requests'),'utf8').trim().split('\n');
 assert.ok(requests.length>=3&&requests.every(line=>line==='sb ls --local --json'));
 console.log('PASS  Automatic refresh, select, Back, inventory-only calls and no grant');
}catch{
 failed=true;console.error(`FAIL  ${phase} (private browser and CLI details omitted)`);
}finally{
 try{await browser?.close()}catch{failed=true}
 try{if(started)pi('stop');rmSync(temp,{recursive:true,force:true})}
 catch{failed=true;console.error('Cleanup failed. Check the disposable instance:',temp)}
 if(failed)process.exitCode=1;else console.log('PASS  Browser and temporary server cleanup');
}
