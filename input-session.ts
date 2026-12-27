// A reload can leave the old tab's 3.2 s lease alive. Only retry ownership,
// never a keystroke, pointer event, clipboard operation or agent command.
type Request=(key:string,body:string)=>Promise<string>;
type Connect=(key:string,lost:()=>void)=>()=>void;
export function connectInput(request:Request,connect:Connect,unavailable:()=>void){
 const delays=[300,600,1000,1500,1000];
 let stopped=false,attempt=0,owner='',detach:(()=>void)|undefined;
 let timer:ReturnType<typeof setTimeout>|undefined;
 async function send(key:string,body:string){try{return await request(key,body)}catch{return ''}}
 function release(){
  clearTimeout(timer);
  const key=owner;owner='';
  detach?.();detach=undefined;
  if(key)void send(key,'release');
 }
 function retry(){
  release();
  const delay=delays[attempt++];
  if(delay===undefined){stopped=true;unavailable();return}
  timer=setTimeout(claim,delay);
 }
 async function ping(key:string){
  const result=await send(key,'ping');
  if(stopped||owner!==key)return;
  if(result!==key){retry();return}
  attempt=0;
  timer=setTimeout(()=>void ping(key),1000);
 }
 async function claim(){
  if(stopped)return;
  const key=await send('','claim');
  if(stopped){if(key)void send(key,'release');return}
  if(!key){retry();return}
  owner=key;
  detach=connect(key,()=>{if(!stopped&&owner===key)retry()});
  timer=setTimeout(()=>void ping(key),1000);
 }
 void claim();
 return ()=>{stopped=true;release()};
}

export function manualLabel(image:string){
 if(image==='manual')return 'You are in control';
 if(image==='blocked'||image==='failed'||image==='preview')return 'PiBot paused · input unavailable';
 return 'PiBot paused · reconnecting controls…';
}
