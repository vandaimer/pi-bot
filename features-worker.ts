import type {Context,FacetHost,PiRoamPrincipal} from '@earendil-works/pi-roam/v1';
import type {CodeModeTool} from '@earendil-works/pi-roam/v1/worker/harness';
export {dispatch,forwardHint,previewGuidance} from './features-actions.ts';
import {installFiles} from './features/files/worker.ts'; // @feature files
import {guidance} from './features/files/guidance.ts'; // @feature files

type Guide={action:string;description:string;direction?:(namespace:string)=>string;blocked?:string};
const guides:Guide[]=[
 guidance, // @feature files
];
export function featureGuidance(namespace:string){
 return {
  actions:guides.map(g=>', '+g.action).join(''),
  description:guides.map(g=>' '+g.description).join(''),
  direction:guides.map(g=>g.direction?' '+g.direction(namespace):'').join(''),
  blocked:guides.map(g=>g.blocked??'').join(''),
 };
}
export function installWorkerFeatures(host:FacetHost<PiRoamPrincipal>){
 const files=installFiles(host); // @feature files
 return (api:Parameters<CodeModeTool['execute']>[1],ctx:Context)=>({
  ...files(api,ctx), // @feature files
 });
}
