import {test} from 'node:test';
import assert from 'node:assert/strict';
import {browserUrl} from '../url.ts';

test('canonical HTTP(S) only, without credentials',()=>{
 assert.equal(browserUrl('HTTPS://Example.org:443'),'https://example.org/');
 for(const input of ['bad','file:///x','javascript:alert(0)','https://user@example.org','https://:pass@example.org']){
  assert.equal(browserUrl(input),undefined);
 }
});
test('the wire limit applies after normalization',()=>{
 const base='http://example.org/';
 const exact=base.padEnd(4096,'x');
 assert.equal(browserUrl(exact),exact);
 assert.equal(browserUrl(exact+'x'),undefined);
 assert.equal(browserUrl(exact.slice(0,-1)+'é'),undefined);
});
