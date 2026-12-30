import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,symlink,rm,link} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {attachmentBytes} from '../attachment.ts';
import {sentFile} from '../mentions.ts';
const leaf='abcdef12-a.png';
test('resolve only one expanded or cut native attachment by prefixed name',()=>{
 const subject={machine:'local',path:'/root/chat/'+leaf};
 const m={subject,type:'pi.files.file',outcome:'expanded'};
 assert.deepEqual(sentFile([m],leaf),subject);assert.deepEqual(sentFile([{...m,outcome:'cut'}],leaf),subject);
 for(const row of [{...m,outcome:'failed'},{...m,type:'text'},{...m,subject:null}])assert.equal(sentFile([row],leaf),undefined);
 for(const name of [subject.path,'a.png','abcdef12-../a.png'])assert.equal(sentFile([m],name),undefined);
 assert.equal(sentFile([m,m],leaf),undefined);
});
test('read only bounded regular local uploads, not siblings, links or cancelled reads',async t=>{
 const root=await mkdtemp(join(tmpdir(),'uploads-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const folder=join(root,'chat'),path=join(folder,leaf);await mkdir(folder);
 const bytes=Buffer.of(1,0,255);await writeFile(path,bytes);
 const c=new AbortController();const read=(session:string,p:string)=>attachmentBytes(root,session,p,c.signal);
 assert.deepEqual(await read('chat',path),{name:'a.png',bytes});
 await assert.rejects(read('other',path));await assert.rejects(read('chat',folder+'/../chat/'+leaf));
 await symlink(path,path+'x');await assert.rejects(read('chat',path+'x'));
 await symlink(folder,join(root,'alias'));await assert.rejects(read('alias',join(root,'alias',leaf)));
 await link(path,path+'y');await assert.rejects(read('chat',path));
 c.abort();await assert.rejects(read('chat',path),{name:'AbortError'});
});
