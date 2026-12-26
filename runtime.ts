import {gate} from './gate.ts';
import {handover} from './handover.ts';
import {previews} from './forward.ts';
import {ownerDesktop} from './viewer.ts';

// One lifetime for all capabilities derived from the same binding.
export function runtime(pin:{session:string,match:()=>boolean},execute:Parameters<typeof gate>[2],
 consent:Parameters<typeof gate>[3]){
 let disposed=false;
 const match=()=>!disposed&&pin.match();
 function revoke(reason:'stop'|'invalid'){ports.revoke();if(reason!=='stop')panel.revoke()}
 const agent:ReturnType<typeof gate>=gate(pin.session,match,async(job,signal)=>{
  // Don't wait for the next tool call or the command timeout to notice revocation.
  const watch=setInterval(()=>agent.status(pin.session),500);watch.unref();
  try{return await execute(job,signal)}finally{clearInterval(watch)}
 },consent,revoke);
 const panel=handover(agent);
 const ports=previews(pin.session,agent.status);
 const show=ownerDesktop({session:pin.session,match});
 function dispose(){
  disposed=true;
  agent.status(pin.session); // abort an in-flight command without changing saved consent
  ports.dispose();panel.revoke();
 }
 return {agent,panel,ports,show,dispose};
}
