import {type Static,SessionId,arr,int,obj,oneOf,opt,str} from '@earendil-works/pi-roam/v1';

export const PreviewRequest=obj({action:oneOf('open','list','close'),port:opt(int({min:1,max:65535}))});
export const Links=arr(obj({guest:int(),url:str(),expiresAt:str(),httpStatus:opt(int({min:200,max:599}))}));
export const PreviewResponse=obj({state:str(),links:Links});

// Only the owner sees the identity of a particular tunnel lifetime.
const ownerBinding={session:SessionId,generation:str({min:1,max:64})};
const tunnelId=str({min:36,max:36});

const PreviewCard=obj({id:tunnelId,guest:int(),local:int(),expiresAt:str(),httpStatus:opt(int({min:200,max:599}))});
export type PreviewCard=Static<typeof PreviewCard>;
export const CardBinding=obj({session:SessionId});
export const CardGeneration=str({max:64});
export const CardRequest=obj({...ownerBinding,action:oneOf('list','open','close'),id:opt(tunnelId)});
export const CardResponse=obj({state:str(),cards:arr(PreviewCard)});
