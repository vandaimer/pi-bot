import type {desktopView} from './desktop-view.ts';
import styles from './panel.module.css';

type Props={model:ReturnType<typeof desktopView>;full:boolean;canExpand:boolean;toggle:()=>void;expandScreen:()=>void};
export function DesktopBar({model,full,canExpand,toggle,expandScreen}:Props){
 const {available,human,label,online,disabled}=model;
 const expand=full?'Exit full screen':'Full screen';
 return (
  <div className={styles.bar}>
   <div role="status" className={styles.status} data-online={online?'':undefined} title={label}>
    <i className={styles.dot} aria-hidden="true"/><span>{label}</span>
   </div>
   {available&&<button disabled={disabled}
    title={human?'Allow PiBot to run commands and observe this VM until you take control again.':'Block new PiBot actions. Processes already running in the VM may continue.'}
    onClick={toggle}>
    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={human?'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3':'M4 3l16 10-7 1-3 7z'}/></svg>
    {human?'Return control to PiBot':'Take control'}</button>}
   {canExpand&&<button className={styles.expand} aria-label={expand} title={expand} onClick={expandScreen}>
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={full?'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6':'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5'}/></svg>
   </button>}
  </div>
 );
}
