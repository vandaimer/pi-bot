import {test} from 'node:test';
import assert from 'node:assert/strict';
import {globSync,readFileSync} from 'node:fs';
import {isBuiltin} from 'node:module';
import {dirname,join} from 'node:path/posix';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const bridge='features-web.tsx';
const bridges=new Set([bridge,'features-contract.ts','features-worker.ts','features-server.ts','features-actions.ts','features-adapter.ts']);
const feature=(path:string)=>/^features\/([^/]+)\//.exec(path)?.[1];
const slotDependencies=new Set(['react','react/jsx-runtime','panel.module.css']);

// Literal imports in the project's TS/TSX dialect, not a parser or sandbox.
// Keep comments and example code inside strings out of the declaration scan.
function* imports(source:string){
 const literals:string[]=[];
 const code=source.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,text=>{
  if(text.startsWith('/'))return ' ';
  return `"${literals.push(text.slice(1,-1))-1}"`;
 });
 const declarations=/\b(?:import|export)\b\s*(?:(type)\s+)?((?:[\w$]+\s*,\s*)?(?:\{[^{}]*\}|\*(?:\s+as\s+[\w$]+)?|[\w$]+))\s*from\s*"(\d+)"/g;
 for(const [,type,clause,id] of code.matchAll(declarations)){
  const names=clause.slice(1,-1).split(',').map(s=>s.trim()).filter(Boolean);
  const inline=clause.startsWith('{')&&names.length>0&&names.every(s=>/^type\s+(?!as\b)/.test(s));
  yield {spec:literals[Number(id)],typeOnly:!!type||inline};
 }
 for(const [,id] of code.matchAll(/\bimport\s*"(\d+)"/g))yield {spec:literals[Number(id)],typeOnly:false};
 for(const match of code.matchAll(/\b(import|require)\s*\(\s*"(\d+)"\s*[,)]/g)){
  const spec=literals[Number(match[2])];
  // Direct type aliases and typeof import queries don't load a module.
  const typeOnly=match[1]==='import'&&/\b(?:type\s+[\w$]+\s*=|typeof)\s*$/.test(code.slice(0,match.index));
  if(!spec.includes('${'))yield {spec,typeOnly};
 }
}

// Facet entry points are also checked independently of current registrations.
function facet(path:string){
 const name=path.replace(/^features\/[^/]+\//,'').replace(/^features-/,'');
 if(path==='features-adapter.ts')return 'server';
 if(path==='features-actions.ts')return 'worker';
 if(name==='web.tsx'||path.endsWith('/card.tsx'))return 'web';
 if(name==='contract.ts')return 'contract';
 if(name==='server.ts')return 'server';
 if(name==='worker.ts')return 'worker';
}
function runtimeFacet(to:string){
 if(isBuiltin(to)||to.startsWith('node:')||to==='host.ts'||to==='desktop.mjs')return 'server';
 if(to==='@earendil-works/chord/plugins')return 'server';
 return /^@earendil-works\/pi-roam\/v1\/(server|worker|web)(?:\/|$)/.exec(to)?.[1]??facet(to);
}

// Removal fixtures can drop registration lines, never an implementation.
// Extend these deliberately small forms with a negative fixture when needed.
function registration(file:string,line:string,name:string){
 const code=line.slice(0,line.lastIndexOf('// @feature')).trim();
 if(/^import (?:\* as \w+|\{[\w, ]+\}) from '[^']+';$/.test(code))return code.includes(`'./features/${name}/`);
 if(file==='features-contract.ts')return /^\.\.\.\w+\.\w+,$/.test(code);
 if(file==='features-server.ts')return /^\w+\(host,access\),$/.test(code);
 if(file===bridge)return /^\w+\(self,kind\);$/.test(code);
 if(file==='features-worker.ts')return /^(?:\w+,|const \w+=\w+\(host\);|\.\.\.\w+\(api,ctx\),)$/.test(code);
 if(file==='features-adapter.ts')return /^(?:\|\w+|if\(job\.kind==='\w+'(?:\|\|job\.kind==='\w+')*\)return \w+\(job,ref,stdin\);)$/.test(code);
 if(file==='features-actions.ts')return /^(?:\w+\?:\(name:string\)=>Promise<Result>;|input\.(\w+)===undefined\?undefined:\(\)=>actions\.\1\?\.\(input\.\1!\)\?\?invalid,)$/.test(code);
 return false;
}

function violations(sources:Record<string,string>){
 const errors:string[]=[];
 const graph=new Map<string,string[]>();
 for(const [file,source] of Object.entries(sources)){
  const edges:string[]=[];
  graph.set(file,edges);
  const from=feature(file);
  if(bridges.has(file))for(const line of source.split('\n')){
   const tag=/\/\/ @feature ([\w-]+)$/.exec(line);
   if(tag&&!registration(file,line,tag[1]))errors.push(`${file} tagged implementation, not a registration: ${line}`);
  }
  // The graph alone cannot catch a handler pasted directly into a core file.
  if(!from&&!bridges.has(file)&&!file.includes('/')&&/\b(?:attachment|guestPath|sourceProof|attachmentBytes|resolveSent|fileReceipt|filePlan|FileJob|DeliveredFile|OwnerFile|deliveryTool|outbox|attachment_unavailable|delivery_unavailable)\b|['"](?:upload|download|deliver|space-attachments|attachment-claims|space-delivery|space-receipt)['"]/.test(source))
   errors.push(`${file} owns file feature behavior`);
  if(!bridges.has(file)&&/\/\/ @feature [\w-]+\s*$/m.test(source))errors.push(`${file} cannot opt out of removal checks`);
  for(const {spec,typeOnly} of imports(source)){
   const to=spec.startsWith('.')?join(dirname(file),spec):spec;
   // Ownership applies even to types. Runtime reachability does not.
   if(feature(to)&&feature(to)!==from&&!bridges.has(file))errors.push(`${file} bypasses composition: ${to}`);
   if(feature(to)&&to.endsWith('/web.tsx')&&file!==bridge&&feature(to)!==from)errors.push(`${file} cannot compose web slots`);
   if(from==='files'&&!file.includes('/tests/')&&!typeOnly&&!feature(to)&&!isBuiltin(to)&&!to.startsWith('@earendil-works/pi-roam/v1')&&to!=='react'&&to!=='plugin.ts')
    errors.push(`${file} imports core capability ${to}`);
   if(from==='files'&&!file.includes('/tests/')&&!typeOnly&&['node:child_process','child_process'].includes(to))errors.push(`${file} bypasses the gate`);
   if(from&&bridges.has(to))errors.push(`${file} imports composition: ${to}`);
   if(to===bridge&&file!=='web.tsx')errors.push(`${file} cannot load web contributions`);
   if(!typeOnly)edges.push(to);
  }
 }

 const done=new Set<string>();
 function checkCycles(file:string,path:string[]){
  if(done.has(file))return;
  if(path.includes(file)){
   errors.push(`runtime cycle: ${[...path.slice(path.indexOf(file)),file].join(' -> ')}`);
   return;
  }
  for(const to of graph.get(file)??[])checkCycles(to,[...path,file]);
  done.add(file);
 }
 for(const file of graph.keys())checkCycles(file,[]);

 for(const entry of graph.keys()){
  const side=facet(entry);
  if(!side)continue;
  const slot=side==='web'&&entry.endsWith('/web.tsx')&&feature(entry);
  const seen=new Set<string>();
  function visit(file:string,path:string[]){
   if(seen.has(file))return;
   seen.add(file);
   for(const to of graph.get(file)??[]){
    const target=runtimeFacet(to);
    const chain=[...path,to];
    if(target&&target!==side&&target!=='contract')errors.push(`${side} loads ${target}: ${chain.join(' -> ')}`);
    if(slot&&feature(to)!==slot&&!slotDependencies.has(to))errors.push(`needs a narrower slot: ${chain.join(' -> ')}`);
    visit(to,chain);
   }
  }
  visit(entry,[entry]);
 }
 return errors;
}

test('feature ownership, facet isolation and acyclic runtime imports',()=>{
 const paths=globSync(['*.{ts,tsx,mjs}','features/**/*.{ts,tsx,mjs}','scripts/*.ts'],{cwd:root});
 assert.ok(paths.includes(bridge));
 assert.deepEqual(violations(Object.fromEntries(paths.map(file=>[file,readFileSync(join(root,file),'utf8')]))),[]);
});

test('ownership includes type imports and re-exports, even in feature helpers',()=>{
 for(const [file,source] of [
  ['web.tsx',`import type {A} from './features/a/web.tsx'`],
  ['features/a/web.tsx',`export {B} from '../b/web.tsx'`],
  ['features/a/helper.ts',`export type {B} from '../b/types.ts'`],
  ['features/a/helper.ts',`import '../../features-server.ts'`],
  ['features/a/web.tsx',`import('../../gate.ts')`],
  ['worker.ts',`import './features-web.tsx'`],
  ['features/a/web.tsx',`import fs from 'node:fs'`],
 ])assert.ok(violations({[file]:source}).length,source);
});

test('web helper paths cannot escape a slot or load host dependencies',()=>{
 for(const dep of ['node:fs','fs/promises','@earendil-works/pi-roam/v1/server/sessions','./host.ts']){
  assert.match(violations({
   'web.tsx':`import {view} from './view.ts'`,
   'view.ts':`export * from './helper.ts'`,
   'helper.ts':`const load=()=>import('${dep}')`,
  }).join('\n'),/web loads server: web.tsx -> view.ts -> helper.ts ->/);
 }
 assert.match(violations({
  'features/a/web.tsx':`import './view.ts'`,
  'features/a/view.ts':`export * from '../../connection.ts'`,
 }).join('\n'),/narrower slot/);
});

test('worker and wire schema stay host-free; server cannot load worker code',()=>{
 for(const [entry,dep] of [
  ['worker.ts','node:child_process'],['features-worker.ts','./features-server.ts'],
  ['contract.ts','./server.ts'],['server.ts','./features-worker.ts'],
  ['features-server.ts','@earendil-works/pi-roam/v1/worker/harness'],
 ])assert.match(violations({[entry]:`import './helper.ts'`,'helper.ts':`require('${dep}')`}).join('\n'),/loads (server|worker)/);
});

test('cycles include mixed imports, literal dynamic imports and re-exports',()=>{
 assert.deepEqual(violations({
  'a.ts':`import{type T, value} from './b.ts'`,
  'b.ts':`export * from './c.ts'`,
  'c.ts':'const load=()=>import(`./a.ts`)',
 }),['runtime cycle: a.ts -> b.ts -> c.ts -> a.ts']);
});

test('shared policy, slot helpers and type-only back edges are allowed',()=>{
 assert.deepEqual(violations({
  'web.tsx':`import './features-web.tsx'`,
  'features-web.tsx':`export {Menu} from './features/a/web.tsx'`,
  'features/a/web.tsx':`import './view.ts'`,
  'features/a/view.ts':`import React from 'react'; import '../../panel.module.css'`,
  'worker.ts':`import './policy.ts'; import type {State} from './server.ts'`,
  'server.ts':`import './policy.ts'; import 'node:fs'`,
  'policy.ts':`export type {Task} from './worker.ts';
   import {type A, /* note */ type B as C} from './server.ts';
   export {type D} from './worker.ts';
   type State=import('./server.ts').State;
   // import 'node:http'
   const example="require('node:fs')";`,
 }),[]);
});


test('file integration cannot migrate back to core or spawn outside the shared gate',()=>{
 assert.match(violations({'features-server.ts':'const load=async()=>readFile(path); // @feature files'}).join(' '),/tagged implementation/);
 for(const source of ["const x=attachmentBytes(path)","const x='space-attachments'","const x={guestPath:path}"])
  assert.match(violations({'server.ts':source}).join(' '),/owns file feature/);
 for(const dep of ['../../adapter.ts','../../runtime.ts','node:child_process'])
  assert.match(violations({'features/files/server.ts':`import '${dep}'`}).join(' '),/core capability|bypasses the gate/);
 assert.match(violations({'worker.ts':'run(); // @feature files'}).join(' '),/cannot opt out/);
});
