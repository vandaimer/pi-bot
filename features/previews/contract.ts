import {SessionId,arr,int,obj,oneOf,opt,str} from '@earendil-works/pi-roam/v1';

export const PreviewRequest=obj({action:oneOf('open','list','close'),port:opt(int({min:1,max:65535}))});
export const Links=arr(obj({guest:int(),url:str(),expiresAt:str(),httpStatus:opt(int({min:200,max:599}))}));
export const PreviewResponse=obj({state:str(),links:Links});

// Only the owner sees the identity of a particular tunnel lifetime.
export const ownerBinding={session:SessionId,generation:str({min:1,max:64})};
export const tunnelId=str({min:36,max:36});
export const LoginList=obj(ownerBinding);
export const LoginChoices=arr(obj({id:tunnelId,guest:int(),expiresAt:str()}));
export const LoginIssue=obj({...ownerBinding,id:tunnelId});
export const LoginResult=str({max:160});
