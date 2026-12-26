import {randomUUID} from 'node:crypto';

// One lease per VM, not per viewer. A lost tab cannot keep a key or button pressed.
export type EventRow = number[];
export function control(send:(rows:EventRow[])=>boolean,onRelease=()=>{}){
 let owner='',expires=0,duration=3200;
 function release(){if(owner){send([]);onRelease()}owner='';expires=0}
 function expire(){if(owner&&Date.now()>=expires)release()}
 function request(token:string,body:string,ttl=3200){
  expire();
  if(body==='claim'&&!owner&&!token){owner=randomUUID();duration=ttl;expires=Date.now()+duration;return owner}
  if(!owner||token!==owner)return '';
  if(body==='release'){release();return ''}
  if(body==='reset'){if(!send([])){release();return ''}}
  else if(body!=='ping'){
   try{
    const rows=body.length<=4096?JSON.parse(body):null;
    if(!Array.isArray(rows)||!rows.length||rows.length>64||!rows.every(valid)||!send(rows)){release();return ''}
   }catch{release();return ''}
  }
  expires=Date.now()+duration;return owner;
 }
 return {request,expire,release,owns(token:string){expire();return !!owner&&token===owner}};
}
function valid(r:unknown){
 if(!Array.isArray(r)||!r.every(Number.isSafeInteger))return false;
 const [type,a,b,c]=r;
 if(type===4)return r.length===3&&(a===0||a===1)&&((b>=32&&b<=255)||(b>=0xfe00&&b<=0xffff));
 return type===5&&r.length===4&&a>=0&&a<32&&b>=0&&b<=65535&&c>=0&&c<=65535;
}
