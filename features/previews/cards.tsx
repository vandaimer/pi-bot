import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {PreviewCard} from './contract.ts';
import styles from './cards.module.css';

type Manage=(action:'list'|'open'|'close',id?:string)=>Promise<{state:string,cards:PreviewCard[]}|undefined>;
export function CardList({manage}:{manage:Manage}){
 const [cards,setCards]=useState<PreviewCard[]>([]),[message,notify]=useState('');
 const [busy,setBusy]=useState(false),generation=useRef(0);
 useLayoutEffect(()=>{
  setCards([]);notify('');setBusy(false);
  return ()=>{generation.current++};
 },[manage]);
 useEffect(()=>{
  if(busy)return;
  let stale=false,pending=false;
  async function poll(){
   if(pending||document.hidden)return;
   pending=true;
   try{
    const reply=await manage('list');
    if(!stale)setCards(reply?.state==='listed'?reply.cards:[]);
   }catch{if(!stale)setCards([])}finally{pending=false}
  }
  void poll();const timer=setInterval(poll,5000);
  document.addEventListener('visibilitychange',poll);
  return ()=>{stale=true;clearInterval(timer);document.removeEventListener('visibilitychange',poll)};
 },[manage,busy]);
 useEffect(()=>{
  if(!cards.length)return;
  const expires=Math.min(...cards.map(card=>Date.parse(card.expiresAt)));
  const timer=setTimeout(()=>setCards(items=>items.filter(item=>Date.parse(item.expiresAt)>Date.now())),Math.max(0,expires-Date.now()));
  return ()=>clearTimeout(timer);
 },[cards]);
 async function act(action:'open'|'close',card:PreviewCard){
  if(busy)return;
  const current=generation.current;
  // Reserve a tab on the click, not after the asynchronous server recheck.
  const tab=action==='open'?window.open('about:blank','_blank'):null;
  if(action==='open'&&!tab){notify('Allow pop-ups to open a local preview.');return}
  setBusy(true);notify('');
  try{
   if(tab)tab.opener=null;
   const reply=await manage(action,card.id);
   if(current!==generation.current||!reply)throw Error();
   const {state,cards}=reply;
   if(!tab){
    if(state!=='closed'&&state!=='closing')throw Error();
    setCards(items=>items.filter(item=>item.id!==card.id));
    return;
   }
   const fresh=cards[0];
   if(state!=='ready'||fresh?.id!==card.id||fresh.local!==card.local||!(Date.parse(fresh.expiresAt)>Date.now()))throw Error();
   const link=tab.document.createElement('a');
   link.rel='noreferrer noopener';link.href=`http://127.0.0.1:${fresh.local}/`;link.click();
  }catch{
   tab?.close();
   if(current===generation.current)notify('Preview unavailable. Check the current list.');
  }finally{if(current===generation.current)setBusy(false)}
 }
 const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
 const live=cards.filter(card=>Date.parse(card.expiresAt)>Date.now());
 if(!live.length&&!message)return null;
 return <details className={styles.previewCards}>
  <summary>Local previews ({live.length})</summary>
  {live.map(card=><div key={card.id}>
   <strong>VM :{card.guest} → 127.0.0.1:{card.local}</strong>
   {card.httpStatus!==undefined&&<span>HEAD / · HTTP {card.httpStatus}</span>}
   <time dateTime={card.expiresAt}>Expires {new Date(card.expiresAt).toLocaleTimeString()}</time>
   <button disabled={busy||!local} onClick={()=>void act('open',card)}>Open</button>
   <button disabled={busy} onClick={()=>void act('close',card)}>Stop forwarding</button>
  </div>)}
  {!!live.length&&<small>{local?'Use a separate browser profile.':'Open from the Pi server via localhost.'} Stopping leaves the VM app and logins active.</small>}
  {message&&<div role="status">{message}<button onClick={()=>notify('')}>Dismiss</button></div>}
 </details>;
}
