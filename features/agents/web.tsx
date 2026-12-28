import {useEffect,useRef} from 'react';
import styles from '../../panel.module.css';

export function Agents({space}:{space?:string}){
 const menu=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  const outside=(e:Event)=>{if(menu.current?.open&&!menu.current.contains(e.target as Node))menu.current.open=false};
  document.addEventListener('pointerdown',outside);document.addEventListener('focusin',outside);
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside)};
 },[]);
 return <details className={styles.agents} ref={menu} onKeyDown={e=>{
  if(e.key==='Escape'&&e.currentTarget.open){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();e.stopPropagation()}
 }}>
  <summary aria-label="Agents: PiBot" title="Agents">
   <svg className={styles.mark} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="2" y="4" width="20" height="15" rx="5"/><path d="M9 10v3m6-3v3M9 22h6"/></svg>
   <strong>PiBot</strong><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none"/></svg>
  </summary>
  <section className={styles.agentList} aria-label="Agents"><strong>Agents</strong>
   <ul><li aria-current="true"><div><b>PiBot</b><span>{space?`Linked computer · ${space}`:'No linked computer'}</span></div><b aria-label="Current agent">✓</b></li></ul>
   {space&&<p>Ask PiBot to open a website or work on files. Choose Split to watch, or Take control in the desktop toolbar to pause PiBot.</p>}
  </section>
 </details>;
}
