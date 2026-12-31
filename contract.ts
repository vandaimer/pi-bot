import {CardBinding,CardGeneration,CardRequest,CardResponse,browserAddress,browserRequest,Links,PreviewRequest,PreviewResponse} from './features-contract.ts';
import {ConversationKey} from '@earendil-works/pi-roam/v1/harness';
import {Session,lit,arr,int,method,obj,oneOf,opt,Server,SessionId,str,type Static} from '@earendil-works/pi-roam/v1';
import {toolSwitches} from '@earendil-works/pi-roam/v1/harness';
import {pibot} from './plugin.ts';
// Keep the existing switch schema, including any per-session opt-outs.
export const names=['status','screen','act'] as const;
export const Tools=pibot.thing('tools',toolSwitches(names,'PiBot'));
export const Status=obj({state:str(),activity:str()});
export const Command=obj({command:str({min:1,max:32768}),seconds:opt(int({min:1,max:120}))});
export type Command=Static<typeof Command>;
export const Output=obj({state:str(),exitCode:int(),stdout:str(),stderr:str()});
export const Shot=obj({state:str(),data:str()});
export const space=pibot.remote('space',{
 version:2,params:{},hostAddress:()=>Server(),admission:obj({session:SessionId}),state:{},
 methods:{status:method(obj({}),Status),screen:method(obj({}),Shot),act:method(Command,Output),browser:method(browserRequest,Output)}
});
export const controls=pibot.remote('space-controls',{
 version:1,params:{},hostAddress:()=>Server(),admission:obj({}),state:{},
 methods:{access:method(obj({session:SessionId,op:oneOf('read','enable','stop'),nonce:str({max:64})}),obj({state:str(),activity:str(),nonce:str()}))}
});
// Private owner request, deliberately not a tool or a property of the agent's RPC.
export const desktop=pibot.remote('space-viewer',{
 version:2,params:{},hostAddress:()=>Server(),admission:obj({}),state:{},
 methods:{open:method(obj({session:SessionId}),str())}
});
export const live=pibot.remote('space-live',{
 version:3,params:{},hostAddress:()=>Server(),admission:obj({}),state:{},
 methods:{frame:method(obj({session:SessionId}),obj({data:str(),issue:str()})),input:method(obj({session:SessionId,key:str({max:64}),body:str({max:4096})}),str()),
  clipboard:method(obj({session:SessionId,key:str({max:64}),op:oneOf('read','write','copy','copyTerminal'),text:str({max:16384})}),str())}
});
export {PreviewRequest,PreviewResponse};
// One agent tool; keep the two wire contracts strict and independent.
export const Act=obj({attachment:opt(str({min:10,max:255})),browser:opt(browserAddress),command:opt(str({min:1,max:32768})),seconds:opt(int({min:1,max:120})),forward:opt(PreviewRequest)});
export const ActResult=obj({guestPath:opt(str()),state:str(),hint:opt(str()),exitCode:opt(int()),stdout:opt(str()),stderr:opt(str()),links:opt(Links)});
export const preview=pibot.remote('space-preview',{
 version:2,params:{},hostAddress:()=>Server(),admission:obj({session:SessionId}),state:{},
 methods:{forward:method(PreviewRequest,PreviewResponse)}
});
// Owner UI references an existing tunnel, never a caller-selected port or URL.
export const previewCards=pibot.remote('preview-cards',{
 version:2,params:{},hostAddress:()=>Server(),admission:obj({}),state:{},
 methods:{binding:method(CardBinding,CardGeneration),manage:method(CardRequest,CardResponse)}
});
export const PiBotApp=pibot.app('computer');
const Lobby=obj({state:str(),unavailable:opt(arr(obj({ref:str(),reason:oneOf('creating','starting','stopped','runtime','inactive','unverified','unknown','recordMissing','recordDenied','recordInvalid','recordMismatch','guestOS','guestAddress','creationId','creationTime')}))),spaces:arr(obj({ref:str(),ticket:str()})),session:opt(SessionId),ref:opt(str()),generation:opt(str())});
export type LobbyState=Static<typeof Lobby>;
export const setup=pibot.remote('owner-setup',{
 version:4,params:{},hostAddress:()=>Server(),admission:obj({}),state:{},
 methods:{inspect:method(obj({}),Lobby),revoke:method(obj({session:SessionId,generation:str({max:64})}),Lobby),connect:method(obj({ref:str({max:69}),ticket:str({max:64}),consent:lit('persistent-agent-access')}),Lobby)}
});
const Ticket=obj({ticket:str({min:36,max:36})});
export const sourceProof=obj({conversation:ConversationKey,entry:int({min:1}),name:str({min:10,max:255})});
export const claims=pibot.remote('attachment-claims',{
 version:1,params:{session:SessionId},hostAddress:({session})=>Session({session}),admission:obj({}),state:{},
 methods:{take:method(Ticket,obj({source:opt(sourceProof)}))}
});
export const attachments=pibot.remote('space-attachments',{
 version:2,params:{},hostAddress:()=>Server(),admission:obj({session:SessionId}),state:{},
 methods:{send:method(Ticket,obj({state:str(),guestPath:opt(str())}))}
});
