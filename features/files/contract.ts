import {Session,Server,SessionId,int,method,obj,opt,str,bool} from '@earendil-works/pi-roam/v1';
import {ConversationKey} from '@earendil-works/pi-roam/v1/harness';
import {pibot} from '../../plugin.ts';

export const requestFields={attachment:opt(str({min:10,max:255}))};
export const resultFields={guestPath:opt(str())};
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
export const Delivery=obj({path:opt(str({min:1,max:4095}))});
export const delivery=pibot.remote('space-delivery',{
 version:1,params:{},hostAddress:()=>Server(),admission:obj({session:SessionId}),state:{},
 methods:{prepare:method(Delivery,obj({state:str(),receipt:opt(obj({id:str(),name:str(),bytes:int()}))}))}
});
export const receipt=pibot.remote('space-receipt',{
 version:1,params:{},hostAddress:()=>Server(),admission:obj({}),state:{},
 methods:{read:method(obj({session:SessionId,id:str({max:36}),index:opt(int({min:0,max:140}))}),obj({data:opt(str()),ttl:opt(int()),more:opt(bool())}))}
});
