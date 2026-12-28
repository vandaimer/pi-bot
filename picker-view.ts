import {unavailableHint} from './connection.ts';
import type {LobbyState} from './contract.ts';
import type {workspaceView} from './workspace-view.ts';

type Reason=NonNullable<LobbyState['unavailable']>[number]['reason'];
const spaceIssues={
 creating:['Creating','Waiting for Cua to finish creating this VM.'],
 starting:['Starting','Waiting for Cua to report this Space as running.'],
 stopped:['Stopped','Start this Space in Cua, then refresh the list.'],
 inactive:['VM not running','Start the original Space in Cua, then refresh.'],
 unverified:['VM status unverified','Check the VM and its permissions in Cua, then refresh.'],
 runtime:['VM files unavailable','PiBot cannot verify the original Space. Check the account, home directory and permissions.'],
 recordMissing:['Record not found','Cua reports this VM ready, but PiBot cannot find its creation record. Check that Pi Roam and Cua use the same account and CUA_HOME.'],
 recordDenied:['Record access denied','Cua reports this VM ready, but Pi Roam cannot read its creation record. Check the account and file permissions.'],
 recordInvalid:['Unreadable record','PiBot could not read a regular JSON file for this VM. Do not edit the record or recreate the VM.'],
 recordMismatch:['Name mismatch','The name in the creation record does not match the Space selected by Cua.'],
 guestOS:['Guest OS not verified','PiBot expected os_type=linux in the VM record. This check is about the guest, not the Mac.'],
 guestAddress:['Guest address not verified','Cua reports a ready local VM, but its record does not specify 127.0.0.1. PiBot cannot verify this address yet. Do not edit the record.'],
 creationId:['Instance identity unavailable','Cua reports a ready VM, but PiBot cannot verify a creation ID or a compatible instance token. Keep the VM and check the Cua version. Do not share the record.'],
 creationTime:['Creation time unavailable','Cua reports a ready VM, but its record lacks a valid created_at. Keep the existing VM.'],
 unknown:['Identity not verified','Keep the existing Space. PiBot cannot verify its creation identity.']
} satisfies Record<Reason,[string,string]>;
const help:Record<string,string>={
 unsupportedHost:'This beta can’t connect to local Spaces on this operating system.',
 empty:'No compatible Spaces found. Start an existing Space or create a new one in Cua, then refresh this list.',
 waiting:'Spaces found, but none are ready to connect. Check the status below.',
 cliMissing:'PiBot can’t find the Cua CLI. Install cua for the account running Pi Roam, then refresh.',
 incompatible:'Cua records found, but none match a local Ubuntu VM. Containers and remote Spaces are not supported. Check the VM name and metadata permissions.',
 setup:'Check cua sb ls --local --json and the private binding directory. Check the account and permissions.',
 existing:'This computer already has a binding. Review or revoke it before connecting another Space.',
 unavailable:unavailableHint,
 unreachable:'Connection check failed. PiBot will retry automatically. No action was repeated.',
 revokeFailed:'Unable to confirm revocation. Check the binding before continuing.',
 failed:'The selection may have expired or the Space may have changed. Refresh the list before trying again.'
};

// No tickets, consent generations, sessions or RPC clients cross into the picker.
export function pickerView(info:LobbyState|undefined,view:ReturnType<typeof workspaceView>,service:string,active:boolean){
 if(view.unsupported)return {kind:'unsupported',title:'Unsupported host',message:help.unsupportedHost} as const;
 const {badge,watching}=view;
 function message(){
  if(service==='failed'||service==='unavailable')return 'PiBot service unavailable.';
  if(!info)return 'Checking for a linked computer…';
  return badge?.hint??(Object.hasOwn(help,info.state)?help[info.state]:undefined)??'Select a running Space below, or create a new one in Cua and refresh the list.';
 }
 return {
  kind:'list',title:badge?.title??(info?'Choose your Space':'Checking connection…'),message:message(),
  recovery:badge?{label:info?.state==='unchecked'?'Last linked to':'Still linked to',name:info?.ref?.slice(6)}:undefined,
  choices:info?.spaces.map(({ref})=>ref)??[],
  issues:info?.unavailable?.map(({ref,reason})=>{
   const [label,detail]=spaceIssues[reason];return {ref,label,detail};
  })??[],
  watching:active&&watching,canRefresh:service==='ready'&&!!info,
 } as const;
}
