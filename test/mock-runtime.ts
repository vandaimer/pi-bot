// A real executable in a throwaway HOME. No module hooks, CLI lookups or VM.
export const cli=`#!${process.execPath}
const {readdirSync,readFileSync,existsSync,lstatSync}=require('node:fs');
const {join,basename,dirname}=require('node:path');
const home=process.env.HOME;
if(!basename(home).startsWith('space-setup-'))process.exit(1);
const [sb,cmd,arg,json]=process.argv.slice(2);
if(sb!=='sb')process.exit(1);
if(cmd==='exec'&&arg==='--help'){console.log('  -i, --stdin\\n      --cwd <CWD>');process.exit(0)}
if(cmd==='port-forward'){
 const [guest_port,port]=process.argv.at(-1).split(':').map(Number);
 const host='127.0.0.1';
 if(json!=='local:demo'||!Number.isInteger(guest_port)||guest_port<5173||guest_port>5183)process.exit(2);
 require('node:http').createServer((req,res)=>res.end('demo')).listen(port,host,()=>{
  console.log(JSON.stringify({name:'local:demo',guest_port,local_addr:host+':'+port}));
 });
 setTimeout(()=>process.exit(1),3500).unref();
}else{
 if(json!=='--json'||!(cmd==='ls'&&arg==='--local'||cmd==='info'&&arg.startsWith('local:')))process.exit(1);
 const dir=join(home,'.cua/sandboxes'),items=[];
 for(const file of existsSync(dir)?readdirSync(dir).sort():[]){
  if(!file.endsWith('.json')||!lstatSync(join(dir,file)).isFile())continue;
  const m=JSON.parse(readFileSync(join(dir,file),'utf8'));
  const path=join(home,'inventory',m.name),flag=join(path,'fixture');
  const state=existsSync(flag)?readFileSync(flag,'utf8'):existsSync(path)||m.status!=='running'?m.status:'unverified';
  items.push({name:m.name,id:'local:'+m.name,kind:m.runtime_type==='runc'?'container':'vm',location:m.host==='127.0.0.1'?'local':'direct',state:state==='inactive'?'stopped':state,status:state==='running'?'ready':state});
 }
 console.log(JSON.stringify(cmd==='info'?items.find(row=>row.id===arg):items));
}`;
