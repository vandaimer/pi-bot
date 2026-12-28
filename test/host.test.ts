import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hostIssue} from '../host.ts';
test('requires private store ownership checks, not a particular host OS',()=>{
 assert.equal(hostIssue(true),'');assert.equal(hostIssue(false),'unsupportedHost');
});
