import {test} from 'node:test';
import assert from 'node:assert/strict';
import {globSync,readFileSync} from 'node:fs';
import {dirname,join} from 'node:path/posix';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const bridge='features-web.tsx';
const bridges=new Set([bridge,'features-contract.ts','features-worker.ts','features-server.ts']);
const feature=(path:string)=>/^features\/([^/]+)\//.exec(path)?.[1];
// Check relative imports, type imports, re-exports and literal dynamic imports.
// This is an ownership convention for reviewed sources, not a sandbox.
function violations(file:string,source:string){
 const errors:string[]=[];
 for(const [,spec] of source.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"`](.*?)['"`]/g)){
  const from=feature(file),to=spec.startsWith('.')?join(dirname(file),spec):spec;
  if(feature(to)&&feature(to)!==from&&!bridges.has(file))errors.push(`${file} bypasses composition: ${to}`);
  if(to.endsWith('/web.tsx')&&feature(to)&&file!==bridge&&feature(to)!==from)errors.push(`${file} cannot compose web slots`);
  if(to===bridge&&file!=='web.tsx')errors.push(`${file} cannot load web contributions`);
  if(from&&file.endsWith('/web.tsx')&&feature(to)!==from&&!['react','react/jsx-runtime','panel.module.css'].includes(to))errors.push(`${file} needs a narrower slot instead of ${to}`);
 }
 return errors;
}
test('optional web features receive data through slots, not core or sibling imports',()=>{
 const paths=globSync(['*.{ts,tsx,mjs}','features/**/*.{ts,tsx,mjs}','scripts/*.ts'],{cwd:root});
 assert.ok(paths.includes(bridge));
 for(const file of paths)assert.deepEqual(violations(file,readFileSync(join(root,file),'utf8')),[]);
});
test('boundary checks catch direct, type-only, sibling, bridge and host dependencies',()=>{
 for(const [file,source] of [
  ['web.tsx',`import type {A} from './features/a/web.tsx'`],
  ['features/a/web.tsx',`export {B} from '../b/web.tsx'`],
  ['features/a/web.tsx',`import('../../gate.ts')`],
  ['worker.ts',`import './features-web.tsx'`],
  ['features/a/web.tsx',`import fs from 'node:fs'`],
 ])assert.ok(violations(file,source).length,source);
});
