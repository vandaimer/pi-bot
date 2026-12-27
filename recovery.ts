type Pin={session:string,generation:string};
type Lookup=(session:string)=>Promise<readonly {workspace:string,archived:boolean}[]>;

// Each runtime owns a distinct pin object. Never apply an asynchronous answer to
// a replacement, even if the same session has since been authorized again.
export function recovery(current:()=>Pin|undefined,release:(session:string,generation:string)=>boolean){
 function removed(session:string){
  const pin=current();
  if(!pin?.session||pin.session!==session)return false;
  // release also compares the generation on disk, synchronously, before unlinking.
  return release(session,pin.generation);
 }
 async function check(lookup:Lookup,signal?:AbortSignal){
  const pin=current();
  if(!pin?.session||signal?.aborted)return 'unchecked';
  let rows;
  try{rows=await lookup(pin.session)}catch{return 'unchecked'}
  if(current()!==pin||signal?.aborted||!Array.isArray(rows))return 'unchecked';
  // Another Pi instance may share HOME. Absence in this store alone is
  // not proof of deletion; only SessionRemoved can trigger automatic cleanup.
  if(rows.length===0)return 'missing';
  const row=rows[0];
  if(rows.length!==1||row?.workspace!==pin.session||typeof row.archived!=='boolean')return 'unchecked';
  return row.archived?'archived':'live';
 }
 return {removed,check};
}

// A still-running turn may ask for another tool after unlink. Do not let the
// worker mistake a former PiBot chat for an ordinary chat during this load.
// This set grants nothing and is deliberately separate from persistent consent.
export function sessionFence(){
 const protectedChats=new Set<string>();
 return {
  remember(session:string){if(session)protectedChats.add(session)},
  status(session:string,result:{state:string,activity:string}){
   return result.state==='disabled'&&protectedChats.has(session)?{state:'unlinked',activity:''}:result;
  }
 };
}
