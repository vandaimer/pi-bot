import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('private issuance is not a worker method and is owner admitted and untraced',()=>{
 const source=readFileSync(new URL('../server.ts',import.meta.url),'utf8');
 assert.match(source,/host\.serve\(privateAccess,[\s\S]*?\}\),\{admit:admitOwner,untraced:true\}\);\s*host\.serve\(preview,/);
 assert.match(source,/active.run\(session,\{kind:'act',command:'pi-roam login --link',seconds:10/);
 assert.doesNotMatch(readFileSync(new URL('../worker.ts',import.meta.url),'utf8'),/privateAccess|issueLogin/);
});

import {runtime} from '../runtime.ts';
import {empty} from '../gate.ts';
test('a replaced owner selection cannot dispatch a command after the readiness await',async t=>{
 const ready=Promise.withResolvers<void>();let selected='old',launches=0;
 const app=runtime({session:'bound',match:()=>true,refresh:()=>ready.promise},async()=>{launches++;return empty('finished')},undefined);
 t.after(app.dispose);
 const pending=app.run('bound',{kind:'act',command:'fixture'},undefined,()=>selected==='old');
 selected='replacement';ready.resolve();
 assert.equal((await pending).state,'revoked');assert.equal(launches,0);
});
