import {type Context,type FacetHost,type PiRoamPrincipal,type Static,allow,deny,constant} from '@earendil-works/pi-roam/v1';
import {conversationKey,inputAuthor,inputMentions} from '@earendil-works/pi-roam/v1/harness';
import {chord} from '@earendil-works/pi-roam/v1/worker';
import {type CodeModeTool,topLevel} from '@earendil-works/pi-roam/v1/worker/harness';
import {claims,sourceProof,attachments} from './contract.ts';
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
