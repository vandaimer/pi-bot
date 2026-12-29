import {useRef,useState} from 'react';
import type {SessionId} from '@earendil-works/pi-roam/v1';
import {useAction,useHeld} from '@earendil-works/pi-roam/v1/web';
import {privateAccess} from './contract.ts';
import {ownerDestination} from './private-access.ts';
import styles from './panel.module.css';

const empty=[] as const;
type Choice={guest:number,expiresAt:string};
function local(){
 return window.top===window&&['localhost','127.0.0.1','[::1]'].includes(location.hostname);
}
// Mounted only in the owner's app. No link in React state, DOM, storage or chat.
export function PrivateAccess({session,generation}:{session:SessionId,generation:string}){
 const hold=useHeld(privateAccess,{},empty),api=hold.kind==='ready'?hold.held:undefined;
 const {run,pending}=useAction(api);
 const dialog=useRef<HTMLDialogElement>(null);
 const [choices,setChoices]=useState<readonly Choice[]>([]),[message,setMessage]=useState('');
 async function list(){
  if(!api||pending)return;
  setChoices([]);setMessage('Checking previews…');
  if(!dialog.current?.open)dialog.current?.showModal();
  const result=await run(ctx=>api.plain.list({session,generation},ctx));
  if(result.kind!=='done'){setMessage('Cannot check previews.');return}
  setChoices(result.value);
  setMessage(result.value.length?'':'No eligible previews. Forward the guest Pi Roam on the same local port first.');
 }
 async function signIn({guest,expiresAt}:Choice){
  if(!api||pending||!local()||!dialog.current?.open)return;
  setMessage('Requesting a new guest login…');
  const result=await run(ctx=>api.plain.issue({session,generation,guest,expiresAt},ctx));
  if(!dialog.current?.open)return;
  if(result.kind==='done'&&ownerDestination(result.value,guest)&&Date.parse(expiresAt)>Date.now()&&local()&&!document.hidden){
   location.assign(result.value);
   return;
  }
  setMessage('Could not open the guest login. Check the guest, port and preview, then refresh.');
 }
 if(!local()||!api)return null;
 return <>
  <button className={styles.go} disabled={pending} onClick={list}>Guest login</button>
  <dialog ref={dialog} className={styles.card} aria-label="Guest Pi Roam login">
   <h2>Sign in to guest Pi Roam</h2>
   <p>Only for a trusted disposable guest running the default Pi Roam. Use a separate browser profile on the Pi server. PiBot still has guest access.</p>
   <p>This creates a new owner link, invalidates the previous link and opens it in this tab. The browser may retain it. Closing a preview does not sign you out.</p>
   {choices.map(({guest,expiresAt})=><button key={guest} className={styles.row} disabled={pending} onClick={()=>signIn({guest,expiresAt})}>Create login &amp; open 127.0.0.1:{guest}</button>)}
   <p role="status">{message}</p>
   <div className={styles.actions}><button disabled={pending} onClick={list}>Refresh</button><button onClick={()=>dialog.current?.close()}>Close</button></div>
  </dialog>
 </>;
}
