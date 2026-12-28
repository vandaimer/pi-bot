// Cua env.v1. Only the server starts this helper, with a pinned local ref.
// Keep SDK handles, media tickets and native callbacks out of Pi and the browser.
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';

const names=new Map(Object.entries({
 Backspace:0xff08,Tab:0xff09,Enter:0xff0d,Escape:0xff1b,Insert:0xff63,Delete:0xffff,
 Home:0xff50,End:0xff57,Page_Up:0xff55,Page_Down:0xff56,Arrow_Left:0xff51,
 Arrow_Up:0xff52,Arrow_Right:0xff53,Arrow_Down:0xff54,Shift_Left:0xffe1,Shift_Right:0xffe2,
 Control_Left:0xffe3,Control_Right:0xffe4,Alt_Left:0xffe9,Alt_Right:0xffea,Meta_Left:0xffeb,
 Meta_Right:0xffec,Caps_Lock:0xffe5,Space:32
}).map(([name,n])=>[n,'KEY_'+name.toUpperCase()]));
for(let i=1;i<=12;i++)names.set(0xffbd+i,'KEY_F'+i);

export function controls(client){
 const keys=new Set(),buttons=new Set();let position={x:0,y:0};
 const target={delivery:'DELIVERY_FOREGROUND'};
 const pointer=action=>client.pointerJson(JSON.stringify({target:{...target,space:'COORDINATE_SPACE_NORMALIZED'},...action}));
 async function key(sym,down){
  const named=names.get(sym);
  if(!named&&sym>255)return;
  if(down)keys.add(sym);
  await client.keyboardJson(JSON.stringify({target,[down?'down':'up']:{key:named?{named}:{character:String.fromCodePoint(sym)}}}));
  if(!down)keys.delete(sym);
 }
 async function button(name,down){
  if(down)buttons.add(name);
  await pointer({[down?'down':'up']:{position,button:name}});
  if(!down)buttons.delete(name);
 }
 async function reset(){
  for(const name of buttons)await button(name,false).catch(()=>{});
  for(const sym of keys)await key(sym,false).catch(()=>{});
 }
 async function input(rows,valid){
  for(const [type,a,b,c] of rows){
   if(!valid())return;
   if(type===4){await key(b,!!a);continue}
   position={x:b/65535,y:c/65535};await pointer({move:{position}});
   for(const [i,name] of ['MOUSE_BUTTON_LEFT','MOUSE_BUTTON_MIDDLE','MOUSE_BUTTON_RIGHT'].entries()){
    const down=!!(a&(1<<i));
    if(valid()&&down!==buttons.has(name))await button(name,down);
   }
   if(valid()&&(a&24))await pointer({scroll:{position,deltaY:a&8?-1:1,unit:'SCROLL_UNIT_LINE'}});
  }
 }
 async function clipboard(op,data,valid){
  if(op==='w'){
   const raw=Buffer.from(data,'base64');
   if(!raw.length||raw.length>16384||raw.includes(0))return '';
   await client.setClipboard(raw.toString());return 'ok';
  }
  let text;
  if(op==='r')text=await client.getClipboard();
  else{
   // Do not export stale text when Ctrl+C was an interrupt or no selection.
   const read=async()=>JSON.parse(await client.callJson('ComputerService/GetClipboard','{}',undefined));
   const before=await read();if(!valid())return '';
   await client.hotkey(op==='t'?['ctrl','shift','c']:['ctrl','c']);
   for(let i=0;i<6&&valid();i++){
    await delay(55);if(!valid())return '';
    const after=await read();
    if(after.generation!==before.generation||after.content?.text!==before.content?.text){text=after.content?.text;break}
   }
  }
  return valid()&&text&&Buffer.byteLength(text)<=16384?Buffer.from(text).toString('base64'):'';
 }
 return {input,reset,clipboard};
}

const png=Buffer.from('89504e470d0a1a0a','hex');
const fits=frame=>frame.length<=2250000&&frame.subarray(0,8).equals(png);
export async function video(client,options,format=0){
 let media,latest,received=0,closed=false,dimension=1600;
 // A slow encoder negotiation must not block first paint or input. Start
 // with SDK capture, then consume the newest PNG as media becomes available.
 const opening=Promise.resolve().then(()=>client.openMedia(options,{
  onFrame(frame){
   if(!closed&&frame.codec==='png'&&frame.data.byteLength<=2250000){
    const data=Buffer.from(frame.data);
    if(fits(data)){latest=data;received=performance.now()}
   }
  },onEvent(){}
 },{signal:AbortSignal.timeout(3000)})).then(session=>{media=session}).catch(()=>{});
 return {
  async frame(){
   if(latest&&performance.now()-received<1000&&!media?.isClosed()){
    const frame=latest;latest=undefined;return frame;
   }
   for(;;){
    const shot=await client.screenshot({format,includeCursor:true,maxDimension:dimension},{signal:AbortSignal.timeout(3500)});
    const data=Buffer.from(shot.image);
    if(fits(data))return data;
    if(data.length<=2250000)throw new DisplayError('format');
    if(dimension===800)throw new DisplayError('size');
    dimension=dimension===1600?1100:800;
   }
  },
  async close(){closed=true;await opening;await media?.close()}
 };
}
class DisplayError extends Error{}
let stage='target';
async function run(ref){
 if(!/^local:[a-z][a-z0-9-]{0,62}$/.test(ref))throw Error();
 stage='sdk';
 const {Cua,CuaConfig,MediaOpenOptions,ImageFormat}=await import('@trycua/cua');
 stage='connect';
 const sandbox=await Cua.auto(CuaConfig.create({})).sandboxes().connect(ref);
 stage='target';
 if(sandbox.id()!==ref||sandbox.kind()!=='vm'||sandbox.location()!=='local')throw Error();
 stage='service';
 const client=await sandbox.spacesd(3000);
 stage='capture';
 const display=await video(client,MediaOpenOptions.create({maxFps:20,maxDimension:1600,audio:false,
  requestJson:JSON.stringify({codecs:['MEDIA_CODEC_PNG'],policy:'SESSION_POLICY_VIEW_ONLY'})}),ImageFormat.Png);
 const device=controls(client);
 let epoch=0,queue=Promise.resolve(),pending=0;
 const lines=createInterface({input:process.stdin});
 const output=line=>process.stdout.write(line+'\n');
 let failed=false;
 function fail(code){
  if(failed)return;
  failed=true;epoch++;output('!'+code);lines.close();
 }
 try{
  for await(const line of lines){
   if(line==='f'){
    // The parent permits one outstanding frame. A slow capture must not
    // block a blur, lease release, or cancellation of queued input.
    void display.frame().then(frame=>{
     if(!frame.length||frame.length>2250000)throw Error();
     output(frame.toString('base64'));
    }).catch(error=>fail(error instanceof DisplayError?error.message:'capture'));
    continue;
   }
   if(line==='clear'||line==='[]')epoch++;
   if(++pending>64)throw Error();
   const current=epoch,valid=()=>current===epoch;
   queue=queue.then(async()=>{
    pending--;
    if(!valid())return;
    if(line==='clear'||line==='[]')return device.reset();
    if(line.startsWith('['))return device.input(JSON.parse(line),valid);
    const [tag,data]=line.split(':');
    const result=await device.clipboard(tag[0],data,valid).catch(()=>'');
    if(valid())output(tag+':'+result);
   }).catch(()=>fail('input'));
  }
 }finally{epoch++;await queue;await device.reset();await display.close()}
}
// Node resolves symlinks for import.meta.url but not necessarily argv[1].
if(import.meta.main){
 run(process.argv[2]).then(()=>process.exit(),()=>process.stdout.write('!'+stage+'\n',()=>process.exit(1)));
}
