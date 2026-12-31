export {browserUrl} from './features/browser/url.ts';
export * from './features/previews/server.ts';
import {guestPlan,type FileJob} from './features/files/transport.ts'; // @feature files
export type FeatureJob=never
 |FileJob // @feature files
;
export type ExtensionPlan={args:string[];input:string;ms:number;browser?:boolean;response?:{limit:number;decode:(stdout:string)=>string|undefined}};
export function featurePlan(job:FeatureJob,ref:string,stdin:string):ExtensionPlan{
 if(job.kind==='upload'||job.kind==='download')return guestPlan(job,ref,stdin); // @feature files
 throw Error('Unsupported job');
}
