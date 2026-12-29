import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('private issuance is not a worker method and is owner admitted and untraced',()=>{
 const source=readFileSync(new URL('../server.ts',import.meta.url),'utf8');
 assert.match(source,/host\.serve\(privateAccess,[\s\S]*?\}\),\{admit:admitOwner,untraced:true\}\);\s*host\.serve\(preview,/);
 assert.match(source,/active.run\(session,\{kind:'act',command:'pi-roam login --link',seconds:10/);
 assert.doesNotMatch(readFileSync(new URL('../worker.ts',import.meta.url),'utf8'),/privateAccess|issueLogin/);
});
