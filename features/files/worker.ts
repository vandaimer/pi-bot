import {type Context,type FacetHost,type PiRoamPrincipal,type Static,allow,deny,constant} from '@earendil-works/pi-roam/v1';
import {conversationKey,inputAuthor,inputMentions} from '@earendil-works/pi-roam/v1/harness';
import {chord} from '@earendil-works/pi-roam/v1/worker';
import {type CodeModeTool,topLevel,defineTool} from '@earendil-works/pi-roam/v1/worker/harness';
import {claims,sourceProof,attachments,Delivery,delivery} from './contract.ts';
import {grants} from './provenance.ts';
import {sentFile} from './mentions.ts';

export function installFiles(host:FacetHost<PiRoamPrincipal>){
  const pending=grants<Static<typeof sourceProof>>();
  host.serve(claims,()=>({take:async({ticket})=>({source:pending.take(ticket)})}),{
    admit:(_params,p)=>constant(p.kind==='server'?allow({}):deny('Server only')),untraced:true,
  });
  return (api:Parameters<CodeModeTool['execute']>[1],context:Context)=>({
    attachment:async(name:string)=>{
      const denied={state:'attachment_unavailable'};
      if(!await topLevel(api,context))return denied;
      const conversationId=api.conversationId;
      const file=await api.commit(async tx=>{
        let cursor:Parameters<typeof tx.scanEntries>[2];
        do{
          const page=await tx.scanEntries({conversationId},100,cursor);
          const entry=page.items.find(e=>e.conversationId===conversationId&&inputAuthor(e)?.kind==='person');
          if(entry)return sentFile(inputMentions(entry),name)?{
            conversation:conversationKey(conversationId),entry:entry.id,name,
          }:undefined;
          cursor=page.next;
        }while(cursor);
        return undefined;
      },context);
      if(!file)return denied;
      return pending.during(file,async ticket=>{
        const reply=await chord(async ctx=>(await ctx.get(attachments,{})).send({ticket},ctx),context);
        return reply.state==='stopped'?{...reply,state:'manual_control'}:reply;
      });
    },
  });
}

// Only a model call retains a settled receipt in the originating transcript.
export const deliveryTool={
 verb:'deliver',
 build(name:string,can:(tool:'screen'|'act')=>boolean,wait:(ctx:Context)=>Promise<void>){
  return defineTool({
   name,direct:true,callers:['model'],scope:'main',parameters:Delivery,
   description:'Only on explicit request to share a file or screenshot in the linked PiBot chat. Give an absolute guest path, or omit path for a fresh screenshot. Owner-only, last four files, 15 minutes. Never send secrets. Do not retry automatically.',
   execute:async(args,api,context)=>{
    const allowed=()=>can('act')&&(args.path!==undefined||can('screen'));
    await wait(context);
    if(!await topLevel(api,context)||!allowed())throw Error('Delivery unavailable');
    const result=await chord(async ctx=>(await ctx.get(delivery,{})).prepare(args,ctx),context);
    if(!result.receipt||!allowed())throw Error('Delivery unconfirmed. Do not retry automatically.');
    return {output:[{type:'text' as const,text:'Prepared an owner-only file card for 15 minutes (last four files).'}],details:result.receipt};
   },
  });
 },
};
