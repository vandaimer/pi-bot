export const unavailableHint='Unable to verify the original Space. Check that it is running. If you recreated the VM, do not reuse the previous binding.';

// A ready Cua VM is not proof of a live desktop or permission to act.
export function connection(state:string){
 switch(state){
  case 'bound':return {label:'VM running',title:'VM verified. Open Split or Desktop to check the display and who has control.'};
  case 'cliMissing':return {label:'Cua not found',title:'PiBot can’t find the Cua CLI',hint:'Install cua for the account running Pi Roam, then retry. Restart Pi Roam if its PATH changed.'};
  case 'inactive':return {label:'VM offline',title:'Your computer is offline',hint:'Start the original computer in Cua. PiBot will check again while this page is open.'};
  case 'runtime':return {label:'Files unavailable',title:'PiBot can’t read the VM files',hint:'Check that Pi Roam runs under the account that owns this computer.'};
  case 'unverified':return {label:'Not verified',title:'PiBot can’t verify this computer',hint:'The VM may be running. Check its status in Cua and make sure Pi Roam can query the same Space.'};
  case 'archived':return {label:'Archived',title:'Session archived',hint:'Restore this session in Pi Roam to continue. You don’t need to link the computer again.'};
  case 'missing':return {label:'Session missing',title:'Session not found',hint:'Check that you opened the right Pi instance. If you deleted the session, unlink this computer before choosing another one.'};
  case 'unchecked':return {label:'Not verified',title:'PiBot can’t verify the session',hint:'Retry the connection. If this continues, check that the original session is still available in Pi Roam.'};
  default:return {label:'Unavailable',title:'Connection unavailable',hint:'Check that the original computer is running in Cua. If you replaced it, don’t reuse the old link.'};
 }
}

// A lost inspection reply proves neither unlinking nor a failed authorization.
// Retain only the last known binding identifiers, never offers or a live view.
export function inspectionFailure<S extends string>(previous?:{session?:S,ref?:string,generation?:string}){
 if(!previous?.session)return {state:'unreachable',spaces:[]};
 const {session,ref,generation}=previous;
 return {state:'unchecked',session,ref,generation,spaces:[]};
}
