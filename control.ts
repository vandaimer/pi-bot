import {randomUUID} from 'node:crypto';

// One lease per VM, not per viewer. A lost tab cannot keep a key or button pressed.
export type EventRow = number[];
export function control(send:(rows:EventRow[])=>boolean,onRelease=()=>{},idleReset=()=>send([])){
 let owner='',expires=0,duration=3200;
 const keys=new Set<number>();let buttons=0,idleAt=0;
 function forget(){keys.clear();buttons=idleAt=0}
 function release(){forget();if(owner){send([]);onRelease()}owner='';expires=0}
 function expire(){
  if(!owner)return;
  const now=Date.now();
  if(now>=expires)return release();
  // Heartbeats renew ownership, not held input. A queued reset preserves clipboard work.
  if((keys.size||buttons)&&now>=idleAt){forget();if(!idleReset())release()}
 }
 function request(token:string,body:string,ttl=3200){
  expire();
  if(body==='claim'&&!owner&&!token){owner=randomUUID();duration=ttl;expires=Date.now()+duration;return owner}
  if(!owner||token!==owner)return '';
  if(body==='release'){release();return ''}
  if(body==='reset'){forget();if(!send([])){release();return ''}}
  else if(body!=='ping'){
   try{
    const rows=body.length<=4096?JSON.parse(body):null;
    if(!Array.isArray(rows)||!rows.length||rows.length>64||!rows.every(valid)||!send(rows)){release();return ''}
    for(const [type,a,b] of rows){
     if(type===5)buttons=a&7; // Wheel bits are impulses, not held buttons.
     else if(a)keys.add(b);else keys.delete(b);
    }
    idleAt=Date.now()+3000;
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
