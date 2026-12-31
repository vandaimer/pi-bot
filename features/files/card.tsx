import {useEffect,useState} from 'react';
import {agentTool,type FacetSelf,type KindName,type SessionId} from '@earendil-works/pi-roam/v1';
import {useAction,useHeld,useMe} from '@earendil-works/pi-roam/v1/web';
import {toolCard,type ToolCall} from '@earendil-works/pi-roam/v1/web/transcript';
import {receipt} from './contract.ts';
import {picture} from './picture.ts';

const empty=[] as const;
export function registerCard(self:FacetSelf,kind:KindName){
 toolCard(self,agentTool(kind,'deliver'),{hasResult:call=>call.status==='done'&&!!fileReceipt(call),result:DeliveredFile});
}
function fileReceipt({details}:ToolCall){
 if(!details||typeof details!=='object'||Array.isArray(details))return;
 const {id,name,bytes}=details;
 if(typeof id==='string'&&typeof name==='string'&&typeof bytes==='number')return {id,name,bytes};
}
function DeliveredFile({call}:{call:ToolCall}){
 const file=fileReceipt(call),me=useMe();
 return file&&me?.kind==='person'&&me.owner?<OwnerFile key={file.id} session={call.session} {...file}/>:null;
}
function OwnerFile({session,id,name,bytes}:{session:SessionId;id:string;name:string;bytes:number}){
 const hold=useHeld(receipt,{},empty),api=hold.kind==='ready'?hold.held:undefined;
 const {overlap}=useAction(api);
 const [item,setItem]=useState<{url:string;image:boolean}|null>();
 const [large,zoom]=useState(false);
 useEffect(()=>{
  if(!api)return;
  let stale=false,url='',expiry:ReturnType<typeof setTimeout>,poll:ReturnType<typeof setTimeout>;
  const release=()=>{
   clearTimeout(expiry);clearTimeout(poll);
   if(url)URL.revokeObjectURL(url);
   url='';stale=true;
  };
  const expire=()=>{if(!stale){release();setItem(null)}};
  async function check(){
   if(stale||!api)return;
   const reply=await overlap(ctx=>api.plain.read({session,id},ctx));
   if(stale)return;
   if(reply.kind!=='done'||!reply.value.ttl){expire();return}
   poll=setTimeout(()=>void check().catch(expire),15000);
  }
  async function load(){
   if(!api)return;
   setItem(undefined);
   const parts:Uint8Array<ArrayBuffer>[]=[];
   let total=0;
   for(let index=0;index<=140;index++){
    const reply=await overlap(ctx=>api.plain.read({session,id,index},ctx));
    if(stale)return;
    if(reply.kind!=='done'||!reply.value.ttl||reply.value.data===undefined){expire();return}
    if(!index)expiry=setTimeout(expire,reply.value.ttl);
    const array=Uint8Array.from(atob(reply.value.data),c=>c.charCodeAt(0));
    parts.push(array);total+=array.length;
    if(!reply.value.more)break;
   }
   if(total!==bytes){expire();return}
   const type=picture(parts[0]!);
   url=URL.createObjectURL(new Blob(parts,{type:type||'application/octet-stream'}));
   setItem({url,image:!!type});
   poll=setTimeout(()=>void check().catch(expire),15000);
  }
  void load().catch(expire);
  return release;
 },[api,overlap,id,session,bytes]);
 if(!api||!item)return <p>{name} · {item===undefined&&api?'Loading…':'Expired or unavailable'}</p>;
 return <div style={{maxWidth:'100%',overflowWrap:'anywhere'}}>
  {item.image&&<button type="button" aria-label="Toggle image size" aria-pressed={large} onClick={()=>zoom(!large)}
   style={{display:'block',maxWidth:'100%',overflow:'auto',cursor:large?'zoom-out':'zoom-in'}}>
   <img alt={name} src={item.url} style={{display:'block',maxWidth:large?'none':'100%',maxHeight:large?'none':380}}/>
  </button>}
  <a href={item.url} download={name}>Download {name}</a> · {bytes.toLocaleString()} bytes
 </div>;
}
