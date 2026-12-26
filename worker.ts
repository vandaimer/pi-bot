import {agentTool,defineFacet,lit,obj,opt,str} from '@earendil-works/pi-roam/v1';
import {chord} from '@earendil-works/pi-roam/v1/worker';
import {answered,defineTool,switchedTools,switchesTools} from '@earendil-works/pi-roam/v1/worker/harness';
import {preview,Act,ActResult,names,space,Status,Tools} from './contract.ts';
// Keep the panel protocol stable; name the handover explicitly for the agent.
export function agentState<T extends {state:string}>(result:T){
 return result.state==='stopped'?{...result,state:'manual_control'}:result;
}
const Result=obj({state:str(),image:opt(obj({type:lit('image'),data:str(),mimeType:str()}))});
export default defineFacet((_host,self)=>{
 switchesTools(self,Tools,{
  description:'PiBot Space: the only PiBot computer is the owner-pinned local Space, a Cua Ubuntu VM. Main agent of the bound session only.',
  instructions:'Use act({command:"..."}) for all project work, file operations and Playwright IN THE SPACE. Do not use any host tools, host paths, libvirt or the old desktop. No fallback. For requested local website links use act({forward:{action:"open",port:5173}}) with the actual guest port for non-sensitive development sites only. Return only a fresh ready link, never public tunnels or host shell commands. Use screen for a current PNG. For manual_control, address the person directly: “You are in control. Select Return control to PiBot when you want me to continue.” The Space is not disabled. Do not retry until asked; check status again on a new request. Never replay interrupted operations. If unavailable, stop. No credentials. Check exitCode; never blindly repeat a failed or interrupted action.',
  names,scope:'main',seed:'PiBot',
 });
 switchedTools(self,Tools,[
  defineTool({scope:'main',name:agentTool(Tools.name,'status'),description:'Check Space consent and pinned local metadata, without running a command.',parameters:obj({}),structuredOutputSchema:Status,replay:'safe',
   execute:async (_args,_api,context)=>answered(agentState(await chord(async ctx=>(await ctx.get(space,{})).status({},ctx),context)))}),
  defineTool({scope:'main',name:agentTool(Tools.name,'screen'),description:'Observe the current Cua Space desktop. Use image(result.image) if present.',parameters:obj({}),structuredOutputSchema:Result,
   execute:async (_args,_api,context)=>{
    const {state,data}=await chord(async ctx=>(await ctx.get(space,{})).screen({},ctx),context);
    if(!data)return answered(agentState({state}));
    const image={type:'image' as const,mimeType:'image/png',data};
    return {output:[image],structuredOutput:{state,image}};
   }}),
  defineTool({scope:'main',name:agentTool(Tools.name,'act'),description:'Choose exactly one: forward or command. forward:{action:"open"|"list"|"close",port?:number} manages local HTTP links for non-sensitive guest sites only. Open/close take the guest port, e.g. 5173. Unauthenticated server loopback only; other local processes can connect. Never reuse expired or closed URLs. Max 3 links, 60 min. Closing leaves the guest app running. command: run a Bash script ONLY in the pinned local Space. Starts in /home/cua each time. command: script (heredocs supported); seconds: 1–120, default 30. Output cap 128 KiB. No host paths. Return stdout, stderr, exitCode. Stopping cannot guarantee detached jobs terminate.',parameters:Act,structuredOutputSchema:ActResult,
   execute:async ({command,seconds,forward},_api,context)=>{
    if(forward!==undefined){
     if(command!==undefined||seconds!==undefined)return answered({state:'invalid_action'});
     return answered(await chord(async ctx=>(await ctx.get(preview,{})).forward(forward,ctx),context));
    }
    if(command===undefined)return answered({state:'invalid_action'});
    const args=seconds===undefined?{command}:{command,seconds};
    return answered(agentState(await chord(async ctx=>(await ctx.get(space,{})).act(args,ctx),context)));
   }}),
 ]);
});
