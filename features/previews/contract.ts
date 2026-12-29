import {arr,int,obj,oneOf,opt,str} from '@earendil-works/pi-roam/v1';

export const PreviewRequest=obj({action:oneOf('open','list','close'),port:opt(int({min:1,max:65535}))});
export const Links=arr(obj({guest:int(),url:str(),expiresAt:str(),httpStatus:opt(int({min:200,max:599}))}));
export const PreviewResponse=obj({state:str(),links:Links});
