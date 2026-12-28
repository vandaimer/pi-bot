import styles from '../../panel.module.css';

export function SpaceGuide({state}:{state:string|undefined}){
 if(!state||state==='existing')return null;
 return <details key={state} className={styles.createHelp} open={state==='cliMissing'||state==='empty'||state==='incompatible'}>
     <summary>How to create a Space</summary>
     {state==='cliMissing'?<p>Follow the <a href="https://github.com/trycua/cua#readme" target="_blank" rel="noopener noreferrer">Cua installation guide</a>. Check <code>cua --version</code> on the Pi server. PiBot searches <code>~/.local/bin</code> and the server’s PATH. Restart Pi Roam if its PATH changed.</p>:<p>Create a separate Ubuntu desktop in Cua. Your existing Spaces stay intact.</p>}
     <ol>
      <li>On the Pi server, open a terminal as the user who runs Pi Roam.</li>
      <li>Choose an unused name in place of <code>my-space</code> and run this Cua command:</li>
     </ol>
     <code className={styles.example} dir="ltr">cua sb create ghcr.io/trycua/linux:24.04 --on local --kind vm --name my-space --wait desktop</code>
     <p>Once the desktop is ready, select <strong>Refresh list</strong> here. Connecting requires your approval.</p>
     <p>Already created one? Run <code>cua sb ls --local</code> under the same account. Check that it is an Ubuntu VM, not a container. You don’t need to recreate it to refresh.</p>
    </details>;
}
