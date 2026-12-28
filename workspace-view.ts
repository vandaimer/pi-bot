import type {LobbyState} from './contract.ts';
import {connection} from './connection.ts';

// Presentation only. A remembered session is useful for recovery, not proof
// of an active binding. The server remains the authority for every operation.
export function workspaceView(info?:LobbyState){
 const state=info?.state;
 const unsupported=state==='unsupportedHost';
 const session=state==='bound'?info?.session:undefined;
 const badge=info?.session?connection(info.state):undefined;
 const watching=!!info?.unavailable?.some(({reason})=>reason==='creating'||reason==='starting');
 const urgent=watching||state==='archived'||state==='missing';
 const monitor=!!info?.session||state==='unreachable'||state==='bound';
 const delay=unsupported?0:urgent?5000:monitor?15000:0;
 const guideState=info?.session?undefined:state;
 return {unsupported,session,badge,watching,delay,guideState};
}
