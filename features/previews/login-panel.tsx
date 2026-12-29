import {useRef,useState} from 'react';
import styles from '../../panel.module.css';

type Choice={id:string,guest:number,expiresAt:string};
type Props={pending:boolean,load:()=>Promise<readonly Choice[]|undefined>,open:(choice:Choice,visible:()=>boolean)=>Promise<boolean>};
export function LoginPanel({pending,load,open}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const [choices,setChoices]=useState<readonly Choice[]>([]),[message,setMessage]=useState('');
 async function list(){
  if(pending)return;
  setChoices([]);setMessage('Checking previews…');
  if(!dialog.current?.open)dialog.current?.showModal();
  const result=await load();
  if(!result){setMessage('Cannot check previews.');return}
  setChoices(result);
  setMessage(result.length?'':'No eligible previews. Forward the guest Pi Roam on the same local port first.');
 }
 async function signIn(choice:Choice){
  const visible=()=>dialog.current?.open===true;
  if(pending||!visible())return;
  setMessage('Requesting a new guest login…');
  if(!await open(choice,visible)&&visible())setMessage('Could not open the guest login. Check the guest, port and preview, then refresh.');
 }
 return <>
  <button className={styles.go} disabled={pending} onClick={list}>Guest login</button>
  <dialog ref={dialog} className={styles.card} aria-label="Guest Pi Roam login">
   <h2>Sign in to guest Pi Roam</h2>
   <p>Only for a trusted disposable guest running the default Pi Roam. Use a separate browser profile on the Pi server. PiBot still has guest access.</p>
   <p>This creates a new owner link, invalidates the previous link and opens it in this tab. The browser may retain it. Closing a preview does not sign you out.</p>
   {choices.map(choice=><button key={choice.id} className={styles.row} disabled={pending} onClick={()=>signIn(choice)}>Create login &amp; open 127.0.0.1:{choice.guest}</button>)}
   <p role="status">{message}</p>
   <div className={styles.actions}><button disabled={pending} onClick={list}>Refresh</button><button onClick={()=>dialog.current?.close()}>Close</button></div>
  </dialog>
 </>;
}
