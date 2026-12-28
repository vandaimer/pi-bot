// RFB keysyms for the guest's US keyboard. Clipboard shortcuts require a trusted gesture.
const names:Record<string,number>={Backspace:0xff08,Tab:0xff09,Enter:0xff0d,Escape:0xff1b,Insert:0xff63,Delete:0xffff,Home:0xff50,End:0xff57,PageUp:0xff55,PageDown:0xff56,ArrowLeft:0xff51,ArrowUp:0xff52,ArrowRight:0xff53,ArrowDown:0xff54,Shift:0xffe1,Control:0xffe3,Alt:0xffe9,Meta:0xffeb,CapsLock:0xffe5,AltGraph:0xfe03};
function symbol(e:KeyboardEvent){
 if(e.key.length===1)return e.key.charCodeAt(0);
 if(/^F([1-9]|1[0-2])$/.test(e.key))return 0xffbd+Number(e.key.slice(1));
 const value=names[e.key]??0;
 return value+(e.location===2&&['Shift','Control','Alt','Meta'].includes(e.key)?1:0);
}
// object-fit: contain. Ignore padding, except when clamping an ongoing drag.
export function point(img:HTMLImageElement,x:number,y:number,drag:boolean){
 const r=img.getBoundingClientRect();const w=img.naturalWidth,h=img.naturalHeight;
 if(!w||!h||!r.width||!r.height)return;
 const scale=Math.min(r.width/w,r.height/h);
 const a=(x-r.left-r.width/2)/(w*scale)+0.5,b=(y-r.top-r.height/2)/(h*scale)+0.5;
 if(!drag&&(a<0||b<0||a>=1||b>=1))return;
 const unit=(n:number)=>Math.round(Math.max(0,Math.min(1,n))*65535);
 return [unit(a),unit(b)] as const;
}
// Focus controls input routing, not ownership. Release held guest keys/buttons on blur.
export function attach(el:HTMLElement,img:HTMLImageElement,call:(body:string)=>Promise<boolean>,stop:()=>void,remote:Transfer,notice:(message:string,action?:'receive')=>void){
 let buttons=0,pointer=-1,disposed=false;
 let queue:number[][]=[],sending=false,moving=false,scroll=0;
 let generation=0,busy=false;
 const paste=pasteGesture(()=>focused(),(text,shift)=>void shortcut('paste',shift,text),notice);
 const pressed=new Map<string,number>();
 const abort=new AbortController(),opts={signal:abort.signal};
 function reset(){
  generation++;paste.cancel();pressed.clear();buttons=0;scroll=0;queue=[];moving=false;
  const old=pointer;pointer=-1;
  if(old!==-1&&el.hasPointerCapture(old))el.releasePointerCapture(old);
  if(!disposed)void call('reset');
 }
 async function flush(){
  if(disposed||sending||busy||!queue.length)return;
  sending=true;
  const body=JSON.stringify(queue.splice(0,64));
  if(!queue.length)moving=false;
  const ok=await call(body);
  if(disposed)return;
  sending=false;if(!ok)return stop();void flush();
 }
 function emit(row:number[],move=false){
  if(disposed)return;
  if(moving&&move&&queue.length)queue[queue.length-1]=row;else queue.push(row);
  moving=move;if(queue.length>192)return stop();void flush();
 }

 const focused=()=>!disposed&&document.activeElement===el&&!document.hidden&&document.hasFocus();
 // Browser paste supplies text directly. Never read the personal clipboard on focus.
 async function shortcut(kind:'copy'|'paste',shift:boolean,text=''){
  if(!focused())return;
  if(busy){notice('Transfer in progress.');return}
  if(kind==='paste'&&!plainText(text)){notice('Paste plain text up to 16 KiB.');return}
  const epoch=generation,valid=()=>epoch===generation&&focused();
  busy=true;pressed.clear();
  const before=queue.splice(0);moving=false;
  try{
   while(sending&&valid())await new Promise(r=>setTimeout(r,5));
   while(before.length&&valid())if(!await call(JSON.stringify(before.splice(0,64))))return stop();
   if(!valid()||!await call('barrier')||!valid())return;
   if(kind==='paste'){
    const result=await remote('write',text);
    if(!valid())return;
    if(result!=='ok')throw Error();
    const chord=shift?[0xffe3,0xffe1,118]:[0xffe3,118];
    const rows=[...chord.map(k=>[4,1,k]),...chord.reverse().map(k=>[4,0,k])];
    if(!await call(JSON.stringify(rows)))return stop();
    if(valid())notice('Text sent to the VM');
   }else{
    const value=await remote(shift?'copyTerminal':'copy','');
    if(!valid())return;
    if(!value){notice('No new clipboard text detected. Get text from Space reads the current clipboard.','receive');return}
    if(!plainText(value))throw Error();
    await navigator.clipboard.writeText(value);
    if(valid())notice('Copied');
   }
  }catch{
   if(!valid())return;
   if(kind==='paste')notice('Could not paste into the Space.');
   else notice('Allow clipboard access in your browser or choose Get text from Space.','receive');
  }
  finally{busy=false;void flush()}
 }
 // The browser may dispatch paste to body or to a previous selection instead
 // of the focused non-editable surface. Never handle paste outside our focus.
 window.addEventListener('paste',e=>{
  if(!focused()||!e.isTrusted)return;
  e.preventDefault();e.stopPropagation();
  paste.native(e.clipboardData?.getData('text/plain')??'');
 },{...opts,capture:true});
 function key(e:KeyboardEvent){
  if(!focused())return;
  if(e.isTrusted&&e.type==='keydown'&&(e.ctrlKey||e.metaKey)&&!e.altKey){
   if(e.code==='KeyV'||e.key.toLowerCase()==='v'){
    e.stopPropagation();
    if(e.repeat)e.preventDefault();else paste.key(e.shiftKey);
    return; // let the browser dispatch a trusted paste event
   }
   if(e.code==='KeyC'||e.key.toLowerCase()==='c'){
    e.preventDefault();e.stopPropagation();if(!e.repeat)void shortcut('copy',e.shiftKey);return;
   }
  }
  e.preventDefault();e.stopPropagation();
  if(e.key==='Escape'&&e.shiftKey){stop();return}
  const down=e.type==='keydown',id=e.code||e.key;
  const sym=pressed.get(id)??(down?symbol(e):0);
  if(!sym||(sym>255&&sym<0xfe00)||e.repeat)return;
  if(down)pressed.set(id,sym);else pressed.delete(id);
  emit([4,down?1:0,sym]);
 }
 function mouse(e:PointerEvent){
  if(e.type==='pointerdown'&&e.isPrimary&&point(img,e.clientX,e.clientY,false))el.focus({preventScroll:true});
  if(!focused()||!e.isPrimary||(pointer!==-1&&pointer!==e.pointerId))return;
  const p=point(img,e.clientX,e.clientY,!!buttons);if(!p)return;
  e.preventDefault();e.stopPropagation();
  if(e.type==='pointerdown'){pointer=e.pointerId;el.setPointerCapture(pointer)}
  const b=pointer<0?0:(e.buttons&1)|((e.buttons&2)<<1)|((e.buttons&4)>>1);
  emit([5,b,...p],e.type==='pointermove'&&b===buttons);buttons=b;
  if(e.type==='pointerup'&&!buttons)pointer=-1;
 }
 for(const name of ['keydown','keyup'] as const)el.addEventListener(name,key,opts);
 for(const name of ['pointermove','pointerdown','pointerup'] as const)el.addEventListener(name,mouse,opts);
 el.addEventListener('contextmenu',e=>{if(focused())e.preventDefault()},opts);
 el.addEventListener('wheel',e=>{
  if(!focused())return;
  const p=point(img,e.clientX,e.clientY,false);if(!p)return;
  e.preventDefault();e.stopPropagation();scroll+=e.deltaY*(e.deltaMode===0?1:40);
  const n=Math.min(5,Math.floor(Math.abs(scroll)/80));
  for(let i=0;i<n;i++){emit([5,buttons|(scroll<0?8:16),...p]);emit([5,buttons,...p])}
  if(n)scroll%=80;
 },{...opts,passive:false});
 el.addEventListener('blur',reset,opts);window.addEventListener('blur',reset,opts);
 el.addEventListener('pointercancel',reset,opts);
 el.addEventListener('lostpointercapture',()=>{if(buttons)reset()},opts);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()},opts);
 return ()=>{abort.abort();reset();disposed=true};
}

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
