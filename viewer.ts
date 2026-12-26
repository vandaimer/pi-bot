import {execute} from './adapter.ts';

// Read-only fallback. Never issue external viewer tickets outside the manual lease.
async function fetchDesktop(){
 return (await execute({kind:'screen'},new AbortController().signal)).data;
}
export function ownerDesktop(pin:{session:string,match:()=>boolean},fetch=fetchDesktop){
 let busy=false;
 return async(session:string)=>{
  if(!session||session!==pin.session||busy)return '';
  busy=true;
  try{
   if(!pin.match())return '';
   const value=await fetch();
   return pin.match()?value:'';
  }catch{return ''}finally{busy=false}
 };
}
