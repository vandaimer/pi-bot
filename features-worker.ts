import type {Static} from '@earendil-works/pi-roam/v1';
import type {Act,ActResult,Command,PreviewRequest} from './contract.ts';
import {browserUrl} from './features/browser/url.ts';

type Result=Static<typeof ActResult>;
type Actions={
 attachment?:(name:string)=>Promise<Result>;
 command:(args:Command)=>Promise<Result>;
 browser:(args:{url:string})=>Promise<Result>;
 forward:(args:Static<typeof PreviewRequest>)=>Promise<Result>;
};

// Select before invoking anything. The wire schema checks individual fields,
// but cannot tell us whether they describe exactly one action.
export async function dispatch(input:Static<typeof Act>,actions:Actions):Promise<Result>{
 const invalid={state:'invalid_action'};
 const {command,seconds,browser,forward}=input;
 const candidates=[
  input.attachment===undefined?undefined:()=>actions.attachment?.(input.attachment!)??invalid,
  command===undefined?undefined:()=>actions.command(seconds===undefined?{command}:{command,seconds}),
  browser===undefined?undefined:()=>{
   const url=browserUrl(browser);
   return url?actions.browser({url}):invalid;
  },
  forward===undefined?undefined:()=>actions.forward(forward),
 ].filter(run=>run!==undefined);
 if(candidates.length!==1||(seconds!==undefined&&command===undefined))return invalid;
 return candidates[0]();
}

export {allowed,portList} from './features/previews/ports.ts';
export {previewHint,forwardHint,previewGuidance} from './features/previews/worker.ts';
export {sentFile} from './features/files/mentions.ts';
export {grants} from './features/files/provenance.ts';
