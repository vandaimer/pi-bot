export function plainText(value:string){
 if(typeof value!=='string'||!value||value.length>16384||value.includes('\0'))return false;
 const bytes=new TextEncoder().encode(value);
 return bytes.length<=16384&&new TextDecoder('utf-8',{ignoreBOM:true}).decode(bytes)===value;
}
export type Transfer=(op:'write'|'read'|'copy'|'copyTerminal',text:string)=>Promise<string>;
// One explicit button press, no fallback to simulated paste or automatic retries.
export async function exchange(op:'write'|'read',remote:Transfer,current:()=>boolean,local:Pick<Clipboard,'readText'|'writeText'>){
 try{
  if(!current()||!local)return false;
  if(op==='write'){
   const text=await local.readText();
   if(!current()||!plainText(text))return false;
   return await remote(op,text)==='ok'&&current();
  }
  if(!local.writeText)return false;
  const text=await remote(op,'');
  if(!current()||!plainText(text))return false;
  await local.writeText(text);return current();
 }catch{return false}
}

// One transfer per trusted shortcut. Prefer the native event (no clipboard
// permission). Only fall back when the browser swallowed that very gesture.
export function pasteGesture(focused:()=>boolean,send:(text:string,shift:boolean)=>void,
 notice:(message:string)=>void,read=()=>navigator.clipboard.readText()){
 let ticket=0,shift=false,delivered=false,timer:ReturnType<typeof setTimeout>|undefined;
 function cancel(){clearTimeout(timer);ticket++;shift=false;delivered=false}
 function deliver(text:string){
  if(!focused()||delivered)return;
  delivered=true;clearTimeout(timer);
  send(text,shift);
  timer=setTimeout(cancel,500);
 }
 async function fallback(id:number){
  if(id!==ticket||delivered||!focused())return;
  try{
   const text=await read();
   if(id===ticket)deliver(text);
  }catch{if(id===ticket&&!delivered&&focused())notice('Allow clipboard read access to paste.')}
 }
 return {cancel,key(terminal:boolean){
  cancel();shift=terminal;
  const id=ticket;timer=setTimeout(()=>void fallback(id),120);
 },native(text:string){
  if(!focused()||delivered)return;
  if(text)deliver(text);
  else{clearTimeout(timer);void fallback(ticket)}
 }};
}
