// Install only the locked test toolchain, outside the checkout and plugin archive.
import {execFileSync} from 'node:child_process';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const base=mkdtempSync(join(tmpdir(),'pibot-host-'));
const plugin=join(base,'plugin');
const bin=join(base,'node_modules','.bin');
const env={...process.env,PATH:bin+delimiter+process.env.PATH};
const run=(cmd,args,cwd)=>execFileSync(cmd,args,{cwd,env,stdio:'inherit'});
try{
 const fixture=join(root,'.github','ci');
 for(const name of ['package.json','package-lock.json'])copyFileSync(join(fixture,name),join(base,name));
 const manifest=path=>JSON.parse(readFileSync(join(path,'package.json'),'utf8'));
 const version=manifest(root).devDependencies['@earendil-works/pi-roam'];
 assert.equal(manifest(fixture).dependencies['@earendil-works/pi-roam'],version,'Update the locked host fixture');
 run('npm',['ci','--ignore-scripts','--no-audit','--no-fund'],base);
 assert.equal(manifest(join(base,'node_modules','@earendil-works','pi-roam')).version,version);
 const [{filename}]=JSON.parse(execFileSync('npm',['pack','--json','--ignore-scripts','--pack-destination',base],{cwd:root,encoding:'utf8'}));
 mkdirSync(plugin);
 run('tar',['-xzf',join(base,filename),'--strip-components=1'],plugin);
 console.log(`Checking packaged sources against Pi Roam ${version}`);
 run(join(bin,'tsc'),['--project','tsconfig.json','--strict','--noEmit'],plugin);
 run(join(bin,'pi-roam'),['plugin','check','.'],plugin);
 console.log('PASS  Strict TypeScript and plugin loading');
 // Run from the checkout so the removal script can compare it to npm pack.
 run(process.execPath,['scripts/check-features.mjs'],root);
}finally{rmSync(base,{recursive:true,force:true})}
