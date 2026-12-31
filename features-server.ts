import type {FacetHost,PiRoamPrincipal} from '@earendil-works/pi-roam/v1';
import type {FeatureAccess} from './feature-access.ts';
import {registerFiles} from './features/files/server.ts'; // @feature files

export function installServerFeatures(host:FacetHost<PiRoamPrincipal>,access:FeatureAccess){
 const cleanups:(void|(()=>void))[]=[
  registerFiles(host,access), // @feature files
 ];
 return ()=>{for(const clear of cleanups)clear?.()};
}
