import {obj,str} from '@earendil-works/pi-roam/v1';
import {maxUrlLength} from './url.ts';

export const browserAddress=str({min:1,max:maxUrlLength});
export const browserRequest=obj({url:browserAddress});
