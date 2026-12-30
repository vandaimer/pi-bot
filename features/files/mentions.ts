// Only the latest local human input. Never search text, inherited history or
// older messages for a matching file. The tool supplies no machine or path.
type Mention={type:string;outcome:string;subject:unknown};
export function sentFile(mentions:readonly Mention[],attachment:string){
 if(!/^[a-f0-9]{8}-[^/\\]+$/u.test(attachment))return;
 const matches=mentions.flatMap(({type,outcome,subject})=>{
  if(type!=='pi.files.file'||(outcome!=='expanded'&&outcome!=='cut')||!subject||typeof subject!=='object')return [];
  if(!('machine' in subject)||typeof subject.machine!=='string'||!('path' in subject)||typeof subject.path!=='string')return [];
  return subject.path.endsWith('/'+attachment)?[{machine:subject.machine,path:subject.path}]:[];
 });
 return matches.length===1?matches[0]:undefined;
}
