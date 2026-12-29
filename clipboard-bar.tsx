import {useEffect,useRef,useState} from 'react';
import {exchange,type Transfer} from './clipboard.ts';
import styles from './panel.module.css';

export function ClipboardBar({remote}:{remote:Transfer}){
 const [notice,setNotice]=useState('');
 const current=useRef<AbortController|null>(null);
 function cancel(){current.current?.abort();current.current=null}
 useEffect(()=>{
  window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',cancel);
  return ()=>{cancel();window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',cancel)};
 },[remote]);
 async function click(e:React.MouseEvent<HTMLButtonElement>,op:'read'){
  if(!e.isTrusted||current.current)return;
  const button=e.currentTarget;button.focus({preventScroll:true});
  const task=current.current=new AbortController();
  const valid=()=>!task.signal.aborted&&button.isConnected&&document.activeElement===button&&!document.hidden&&document.hasFocus();
  setNotice('');
  const ok=await exchange(op,remote,valid,navigator.clipboard);
  if(valid())setNotice(!ok?'Check clipboard permission and text size (up to 16 KiB).':'Text copied to this device.');
  if(current.current===task)current.current=null;
 }
 return <div className={`${styles.bar} ${styles.clip}`}>
  <span>Terminal: Ctrl+Shift+C. To use the current VM clipboard:</span>
  <button onBlur={cancel} title="Replace the clipboard on this device with text copied in the Space" onClick={e=>void click(e,'read')}>Get text from Space</button>
  {notice&&<span role="status">{notice}</span>}
 </div>;
}
