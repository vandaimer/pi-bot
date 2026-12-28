import {manualLabel} from './input-session.ts';

// Presentation only. The server still owns consent, and live input needs a lease.
type Status={state:string;activity:string};
function unavailable(service:string){return service==='failed'||service==='unavailable'}
export function desktopView(service:string,{state,activity}:Status,image:string,active:boolean,pending:boolean){
 const held=service==='ready';
 const human=state==='stopped',busy=activity==='busy';
 const available=held&&(human||state==='enabled');
 const visible=available&&active;
 const mode=visible?(human&&!busy&&!pending?'manual':'observe'):undefined;
 const guide=held&&!available&&state!=='connecting';
 const online=visible&&((image==='live'&&!human)||image==='manual');
 function status(){
  if(unavailable(service)||state==='disconnected')return 'Disconnected';
  if(!held)return 'Connecting…';
  if(state==='disabled')return 'Session not connected';
  if(state==='unavailable')return 'Space unavailable';
  if(!available)return 'Connecting…';
  if(pending)return 'Switching control…';
  if(human)return busy?'Stopping…':manualLabel(image);
  return busy?'PiBot is working':'PiBot has control';
 }
 return {label:status(),available,human,mode,guide,online,disabled:pending||(human&&busy)} as const;
}

export function surfaceNotice(service:string,signal:string,displayError:string,problem:string){
 if(unavailable(service))return 'Display service unavailable.';
 switch(signal){
  case 'loading':return 'Connecting…';
  case 'failed':return 'No video. '+displayError;
  case 'preview':return 'Last snapshot · input unavailable. '+displayError;
  case 'offline':return 'Reconnecting…';
  case 'png':return 'Preview only · reconnecting';
  default:return problem;
 }
}
