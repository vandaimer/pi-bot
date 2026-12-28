import type {ReactNode} from 'react';
import type {pickerView} from './picker-view.ts';
import styles from './panel.module.css';

type Props={model:ReturnType<typeof pickerView>;guide:ReactNode;select:(ref:string)=>void;refresh:()=>void};
export function SpacePicker({model,guide,select,refresh}:Props){
 const header=<><h1>{model.title}</h1><p role="status">{model.message}</p></>;
 if(model.kind==='unsupported')return <>
  {header}
  <p>Run Pi Roam and Cua under the same account on Linux or macOS with a local Ubuntu VM.</p>
  <p>Keep your existing Space. Refreshing or reinstalling won’t change host support.</p>
  <a className={styles.go} href="https://github.com/vandaimer/pi-bot#requirements" target="_blank" rel="noopener noreferrer">View requirements ↗</a>
 </>;
 const {recovery}=model;
 return <>
  {header}
  {recovery&&<div className={styles.recovery}>
   <strong>{recovery.label} {recovery.name}</strong>
   <p>Retrying won’t create a new session or change permissions. Unlink only if you want to revoke access.</p>
   <small>Checking automatically while this page is visible.</small>
  </div>}
  {model.choices.map(ref=><button key={ref} className={styles.row} onClick={()=>select(ref)}><i className={styles.dot}/><strong>{ref.slice(6)}</strong><span>Linux · Running</span><svg width="16" height="16" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 3l5 5-5 5"/></svg></button>)}
  {model.issues.map(({ref,label,detail})=><div key={ref} className={styles.issue}>
   <div><strong>{ref.slice(6)}</strong><span>{label}</span></div>
   <p>{detail}</p>
  </div>)}
  {model.watching&&<small>Checking again every 5 seconds</small>}
  {guide}
  <button className={recovery?styles.primary:styles.refresh} disabled={!model.canRefresh} onClick={refresh}>{recovery?'Retry connection':'Refresh list'}</button>
 </>;
}
