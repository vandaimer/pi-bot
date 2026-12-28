import {displayIssues} from './display-issues.ts';
import {connectInput,manualLabel} from './input-session.ts';
import {connection,inspectionFailure} from './connection.ts';
import {SegmentedControl} from '@earendil-works/elanor-react';
import styles from './panel.module.css';
import {attach,exchange,type Transfer} from "./manual.ts";
import {defineFacet,int,oneOf,Translations,type SessionId} from '@earendil-works/pi-roam/v1';
import {SessionFrame} from '@earendil-works/pi-roam/v1/web/coding';
import {homePart,type HomeTileProps,type PixelGlyph} from '@earendil-works/pi-roam/v1/web/home';
import {appView,homePath,usePageSlot,CheckRow,plugin,TerminalIcon,useHeld,useWorkspace,useAction,useMe} from '@earendil-works/pi-roam/v1/web';
import {SessionParts,sidePart} from '@earendil-works/pi-roam/v1/web/transcript';
import {type CSSProperties,createContext,useCallback,useContext,useLayoutEffect,useEffect,useRef,useState} from 'react';
import {switchesPage} from '@earendil-works/pi-roam/v1/web/harness';
import {setup,PiBotApp,type LobbyState,live,desktop,controls,names,Tools} from './contract.ts';
import {pibot} from './plugin.ts';
const pane=plugin('pibot.space').sidePart<undefined>('desktop');
const messages=pibot.messages({en:{app:'PiBot',title:'PiBot Space',tools:'PiBot',note:'Only the local Space bound to this session.',hidden:'PiBot disabled',status:'Status',screen:'Observe Space',act:'Execute in Space and forward local ports'}});
export default defineFacet((_host,self)=>{
 appView(self,{id:PiBotApp,title:messages.message('app'),icon:TerminalIcon,component:Computer});
 homePart(self,{slot:'tile',part:pibot.id('home-tile'),component:Tile});
 switchesPage(self,Tools,{makeRow:CheckRow,icon:TerminalIcon,title:messages.message('tools'),switches:names,note:messages.message('note'),hiddenLine:messages.message('hidden'),labels:{status:{label:messages.message('status')},screen:{label:messages.message('screen')},act:{label:messages.message('act')}}});
 self.contribute(SessionParts,[sidePart({token:pane,title:messages.message('title'),icon:TerminalIcon,component:Desktop,keepMounted:true})]);
 self.contribute(Translations,messages.translations);
});
const inApp=createContext(false);
const glyph:PixelGlyph={columns:7,cells:[
 [0,1,'blue'],[0,2,'blue'],[0,3,'cyan'],[0,4,'cyan'],[0,5,'cyan'],[1,0,'blue'],[1,6,'cyan'],
 [2,0,'blue'],[2,2,'yellow'],[2,4,'yellow'],[2,6,'cyan'],[3,0,'blue'],[3,6,'cyan'],
 [4,1,'blue'],[4,2,'blue'],[4,3,'cyan'],[4,4,'cyan'],[4,5,'cyan']]};
function Tile({onTile}:HomeTileProps){
 const me=useMe(),owner=me?.kind==='person'&&me.owner;
 useLayoutEffect(()=>{onTile(owner?{title:'PiBot',glyph,path:homePath([],PiBotApp)}:null)},[owner,onTile]);
 return null;
}
function Computer(){
 const me=useMe();
 return me?.kind==='person'&&me.owner?<Workspace/>:<p>Only the owner of this Pi can open PiBot.</p>;
}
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
};
const help:Record<string,string>={
 unsupportedHost:'This beta can’t connect to local Spaces on this operating system.',
 empty:'No compatible Spaces found. Start an existing Space or create a new one in Cua, then refresh this list.',
 waiting:'Spaces found, but none are ready to connect. Check the status below.',
 cliMissing:'PiBot can’t find the Cua CLI. Install cua for the account running Pi Roam, then refresh.',
 incompatible:'Cua records found, but none match a local Ubuntu VM. Containers and remote Spaces are not supported. Check the VM name and metadata permissions.',
 setup:'Check cua sb ls --local --json and the private binding directory. Check the account and permissions.',
 existing:'This computer already has a binding. Review or revoke it before connecting another Space.',
 unavailable:'Unable to verify the original Space. Check that it is running. If you recreated the VM, do not reuse the previous binding.',
 unreachable:'Connection check failed. PiBot will retry automatically. No action was repeated.',
 revokeFailed:'Unable to confirm revocation. Check the binding before continuing.',
 failed:'The selection may have expired or the Space may have changed. Refresh the list before trying again.'
};
const chatShare=plugin('pibot.space').pageSlot<number>('chat-share',{
 initial:38,stored:{version:1,schema:int({min:26,max:62})}
});
function Divider({width,save}:{width:number,save:(n:number)=>void}){
 const drag=useRef<number|null>(null);
 const clamp=(n:number)=>Math.max(26,Math.min(62,Math.round(n)));
 return <div role="separator" tabIndex={0} aria-label="Chat width" aria-orientation="vertical"
  aria-valuemin={26} aria-valuemax={62} aria-valuenow={width} aria-valuetext={`${width}%`}
  className={styles.divider} title="Drag to resize · Double-click to reset"
  onKeyDown={e=>{
   const n=({ArrowLeft:width-2,ArrowRight:width+2,Home:26,End:62,Enter:38} as Record<string,number>)[e.key];
   if(typeof n==='number'){e.preventDefault();save(clamp(n))}
  }}
  onDoubleClick={()=>save(38)}
  onPointerDown={e=>{
   if(!e.isPrimary||e.button!==0)return;
   e.currentTarget.setPointerCapture(e.pointerId);drag.current=width;
  }}
  onPointerMove={e=>{
   const parent=e.currentTarget.parentElement;
   if(!parent||!e.currentTarget.hasPointerCapture(e.pointerId))return;
   const rect=parent.getBoundingClientRect();
   drag.current=clamp(100*(e.clientX-rect.left)/rect.width);
   parent.style.setProperty('--share',`${drag.current}%`);
  }}
  onLostPointerCapture={e=>{
   const next=drag.current??width;drag.current=null;
   e.currentTarget.parentElement?.style.setProperty('--share',`${next}%`);save(next);
  }}/>
}
const modes=[
 {id:'chat',label:'Chat',title:'Hide desktop',path:'M3 4h18v13H9l-5 4v-4H3z M7 9h10M7 13h6'},
 {id:'split',label:'Split',title:'Show chat and desktop',path:'M3 4h18v16H3z M12 4v16'},
 {id:'desktop',label:'Desktop',title:'Hide chat',path:'M2 4h20v13H2z M12 17v4M8 21h8'}
] as const;
type Mode=typeof modes[number]['id'];
const displayMode=plugin('pibot.space').pageSlot<Mode>('display-mode',{
 initial:'split',stored:{version:1,schema:oneOf('chat','split','desktop')}
});
function Agents({space}:{space?:string}){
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
// Follow the same workspace as SessionFrame, including when chat is hidden.
// A reader losing access is a reason to recheck, never proof of deletion.
function BoundChat({session,recheck}:{session:SessionId,recheck:()=>void}){
 const held=useWorkspace(session,empty);
 useEffect(()=>{if(held.kind==='unavailable')recheck()},[held.kind,recheck]);
 if(held.kind==='unavailable')return <p role="status">Session unavailable. Checking access…</p>;
 return <inApp.Provider value={true}><SessionFrame session={session}/></inApp.Provider>;
}
function Workspace(){
 const [share,setShare]=usePageSlot(chatShare,'desktop');
 const hold=useHeld(setup,{},empty),api=hold.kind==='ready'?hold.held:undefined;
 const {overlap}=useAction(api);
 const [info,setInfo]=useState<LobbyState>(),[target,choose]=useState<LobbyState['spaces'][number]>(),[busy,setBusy]=useState(false);
 const [confirm,ask]=useState(false);
 const [reload,refresh]=useState(0);
 // The connect/revoke reply already carries the next view, including errors.
 const skipNextInspect=useRef(false);
 const recheck=useCallback(()=>refresh(n=>n+1),[]);
 const [mode,setMode]=usePageSlot(displayMode,'workspace');
 useEffect(()=>{
  if(!api||busy||confirm||target)return;
  if(skipNextInspect.current){skipNextInspect.current=false;return}
  let stale=false;
  const failed=()=>{if(!stale)setInfo(previous=>inspectionFailure(previous))};
  void overlap(ctx=>api.plain.inspect({},ctx)).then(r=>{
   if(r.kind!=='done')failed();else if(!stale)setInfo(r.value);
  },failed);
  return ()=>{stale=true};
 },[api,overlap,reload,confirm,busy,target]);
 const unsupported=info?.state==='unsupportedHost';
 const recovering=info?.state==='unreachable'||(!!info?.session&&info.state!=='bound');
 const watching=!target&&!busy&&!confirm&&info?.unavailable?.some(item=>item.reason==='creating'||item.reason==='starting');
 useEffect(()=>{
  if(!api||busy||confirm||target||unsupported)return;
  const visible=()=>{if(!document.hidden)recheck()};
  const delay=watching||info?.state==='archived'||info?.state==='missing'?5000:recovering||info?.state==='bound'?15000:0;
  const timer=delay?setTimeout(visible,delay):undefined;
  window.addEventListener('focus',visible);
  document.addEventListener('visibilitychange',visible);
  return ()=>{clearTimeout(timer);window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible)};
 },[watching,recovering,api,info,busy,confirm,target,recheck,unsupported]);
 async function disconnect(){
  const session=info?.session,generation=info?.generation;
  if(!api||!session||!generation||!confirm||busy)return;
  skipNextInspect.current=true;setBusy(true);
  try{
   const r=await overlap(ctx=>api.plain.revoke({session,generation},ctx));
   if(r.kind!=='done')throw Error();setInfo(r.value);
  }catch{setInfo({state:'revokeFailed',spaces:[]})}finally{ask(false);setBusy(false)}
 }
 async function connect(){
  if(!target||!api||busy)return;
  skipNextInspect.current=true;setBusy(true);
  try{
   const r=await overlap(ctx=>api.plain.connect({...target!,consent:'persistent-agent-access'},ctx));
   if(r.kind!=='done')throw Error();setInfo(r.value);
  }catch{setInfo({state:'failed',spaces:[]})}finally{choose(undefined);setBusy(false)}
 }
 const session=info?.state==='bound'&&info.session;
 const badge=info?.session?connection(info.state):undefined;
 return <main className={styles.app}>
  <header className={styles.head}>
   <Agents space={info?.ref?.slice(6)}/>
   {info?.ref&&<div className={styles.identity}>
    <span className={styles.machine} title={info.ref.slice(6)}>{info.ref.slice(6)}</span>
    {badge&&<span role="status" className={styles.badge} data-running={session?'yes':'no'} title={badge.title}><i aria-hidden="true"/> {badge.label}</span>}
   </div>}
   {session&&!confirm&&<SegmentedControl.Root<Mode> className={styles.modes} density="compact" aria-label="View" value={[mode]} onValueChange={([next])=>{if(next)setMode(next)}}>
    {modes.map(m=><SegmentedControl.Item value={m.id} key={m.id} title={m.title} aria-label={m.label}>
     <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><path d={m.path}/></svg>
     <span className={styles.modeText}>{m.label}</span>
    </SegmentedControl.Item>)}
   </SegmentedControl.Root>}
   {info?.session&&!confirm&&<button className={styles.disconnect} onClick={()=>ask(true)} title="Remove the link and revoke access without deleting the VM">Unlink</button>}
  </header>
  {confirm?<div className={styles.start}><section className={styles.card}>
   <h1>Unlink {info?.ref?.slice(6)}?</h1><p>The agent will lose access to this computer and local previews will close. Your chat and VM will stay intact. Processes already running in the VM may continue. Stop active tasks first. After a plugin reload, this chat may use normal Pi permissions.</p>
   <div className={styles.actions}><button disabled={busy} onClick={()=>ask(false)}>Cancel</button><button disabled={busy} onClick={()=>void disconnect()}>{busy?'Revoking…':'Revoke access'}</button></div>
  </section></div>:session?<div className={styles.layout} data-mode={mode} style={{'--share':`${share}%`} as CSSProperties}>
   <div className={styles.chat} hidden={mode==='desktop'}><BoundChat key={session} session={session} recheck={recheck}/></div>
   {mode==='split'&&<Divider width={share} save={setShare}/>}
   {mode!=='chat'&&<div className={styles.screen}><Panel key={session} session={session}/></div>}
  </div>:<div className={styles.start}><section className={styles.card}>
   <small><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M2 4h20v13H2z M12 17v4M8 21h8"/></svg> Local computer</small>
   <h1>{unsupported?'Unsupported host':target?'Connect to '+target.ref.slice(6)+'?':badge?.title??(info?'Choose your Space':'Checking connection…')}</h1>
   {target?<>
    <p>PiBot will create a private session. Until you revoke access, its agent can run commands, view the desktop and open local previews on this Space.</p>
    <p>Use a VM without credentials, personal folders or another controller. PiBot blocks other agent tools while linked. Keep host permissions off even after unlinking.</p>
    <div className={styles.actions}><button disabled={busy} onClick={()=>choose(undefined)}>Back</button><button className={styles.primary} disabled={busy} onClick={()=>void connect()}>{busy?'Connecting…':'Authorize and connect'}</button></div>
   </>:unsupported?<>
    <p role="status">{help[info!.state]}</p>
    <p>Run Pi Roam and Cua under the same account on Linux or macOS with a local Ubuntu VM.</p>
    <p>Keep your existing Space. Refreshing or reinstalling won’t change host support.</p>
    <a className={styles.go} href="https://github.com/vandaimer/pi-bot#requirements" target="_blank" rel="noopener noreferrer">View requirements ↗</a>
   </>:<>
    <p role="status">{hold.kind==='failed'||hold.kind==='unavailable'?'PiBot service unavailable.':!info?'Checking for a linked computer…':badge?.hint??help[info.state]??'Select a running Space below, or create a new one in Cua and refresh the list.'}</p>
    {badge&&<div className={styles.recovery}>
     <strong>{info?.state==='unchecked'?'Last linked to':'Still linked to'} {info?.ref?.slice(6)}</strong>
     <p>Retrying won’t create a new session or change permissions. Unlink only if you want to revoke access.</p>
     <small>Checking automatically while this page is visible.</small>
    </div>}
    {info?.spaces.map(item=><button key={item.ref} className={styles.row} onClick={()=>choose(item)}><i className={styles.dot}/><strong>{item.ref.slice(6)}</strong><span>Linux · Running</span><svg width="16" height="16" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 3l5 5-5 5"/></svg></button>)}
    {info?.unavailable?.map(({ref,reason})=><div key={ref} className={styles.issue}>
     <div><strong>{ref.slice(6)}</strong><span>{spaceIssues[reason][0]}</span></div>
     <p>{spaceIssues[reason][1]}</p>
    </div>)}
    {watching&&<small>Checking again every 5 seconds</small>}
    {info&&!info.session&&info.state!=='existing'&&<details key={info.state} className={styles.createHelp} open={info.state==='cliMissing'||info.state==='empty'||info.state==='incompatible'}>
     <summary>How to create a Space</summary>
     {info.state==='cliMissing'?<p>Follow the <a href="https://github.com/trycua/cua#readme" target="_blank" rel="noopener noreferrer">Cua installation guide</a>. Check <code>cua --version</code> on the Pi server. PiBot searches <code>~/.local/bin</code> and the server’s PATH. Restart Pi Roam if its PATH changed.</p>:<p>Create a separate Ubuntu desktop in Cua. Your existing Spaces stay intact.</p>}
     <ol>
      <li>On the Pi server, open a terminal as the user who runs Pi Roam.</li>
      <li>Choose an unused name in place of <code>my-space</code> and run this Cua command:</li>
     </ol>
     <code className={styles.example} dir="ltr">cua sb create ghcr.io/trycua/linux:24.04 --on local --kind vm --name my-space --wait desktop</code>
     <p>Once the desktop is ready, select <strong>Refresh list</strong> here. Connecting requires your approval.</p>
     <p>Already created one? Run <code>cua sb ls --local</code> under the same account. Check that it is an Ubuntu VM, not a container. You don’t need to recreate it to refresh.</p>
    </details>}
    <button className={badge?styles.primary:styles.refresh} disabled={!api||!info} onClick={()=>{if(!badge)setInfo(undefined);recheck()}}>{info?.session?'Retry connection':'Refresh list'}</button>
   </>}
  </section></div>}
 </main>;
}
function Desktop({session}:{session:SessionId}){
 const inside=useContext(inApp);const me=useMe();if(inside)return <p>Select Split or Desktop in the PiBot toolbar to view the Space.</p>;return me?.kind==='person'&&me.owner?<Panel key={session} session={session}/>:<p>Owner only.</p>;
}
const empty=[] as const;
function Panel({session}:{session:SessionId}){
 const hold=useHeld(controls,{},empty),held=hold.kind==='ready'?hold.held:undefined;
 const {overlap}=useAction(held);
 const [view,set]=useState({state:'connecting',activity:'',nonce:''});
 const rev=useRef(0),changing=useRef(false),box=useRef<HTMLDivElement>(null);
 const [pending,setPending]=useState(false),[active,setActive]=useState(false);
 const [full,setFull]=useState(false);
 async function request(op:'read'|'enable'|'stop'){
  if(!held||changing.current)return;
  if(op!=='read'){changing.current=true;setPending(true)}
  const id=++rev.current;
  try{
   const res=await overlap(ctx=>held.plain.access({op,nonce:op==='enable'?view.nonce:'',session},ctx));
   if(id===rev.current)set(res.kind==='done'?res.value:{state:'disconnected',nonce:'',activity:''});
  }catch{if(id===rev.current)set({state:'disconnected',nonce:'',activity:''})}
  finally{if(id===rev.current){changing.current=false;setPending(false)}}
 }
 useEffect(()=>{
  const el=box.current;if(!el)return;
  let visible=false;function update(){setActive(visible&&!document.hidden);setFull(document.fullscreenElement===el)}
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update()});observer.observe(el);
  document.addEventListener('visibilitychange',update);document.addEventListener('fullscreenchange',update);
  return()=>{observer.disconnect();document.removeEventListener('visibilitychange',update);document.removeEventListener('fullscreenchange',update)};
 },[]);
 useEffect(()=>{
  if(!held||!active)return;void request('read');const timer=setInterval(()=>void request('read'),1500);
  return ()=>{clearInterval(timer);rev.current++;changing.current=false;setPending(false)};
 },[held,active,session]);
 const [image,setImage]=useState('loading');
 const human=view.state==='stopped',available=!!held&&(human||view.state==='enabled'),busy=view.activity==='busy';
 const label=hold.kind==='failed'||hold.kind==='unavailable'||view.state==='disconnected'?'Disconnected':!held?'Connecting…':view.state==='disabled'?'Session not connected':view.state==='unavailable'?'Space unavailable':!available?'Connecting…':pending?'Switching control…':human?(busy?'Stopping…':manualLabel(image)):(busy?'PiBot is working':'PiBot has control');
 const expand=full?'Exit full screen':'Full screen';
 return <div ref={box} className={styles.panel}>
  <div className={styles.bar}>
   <div role="status" className={styles.status} data-online={available&&active&&(image==='live'&&!human||image==='manual')?'':undefined} title={label}>
    <i className={styles.dot} aria-hidden="true"/><span>{label}</span>
   </div>
   {available&&<button disabled={pending||(human&&busy)}
    title={human?'Allow PiBot to run commands and observe this VM until you take control again.':'Block new PiBot actions. Processes already running in the VM may continue.'}
    onClick={()=>void request(human?'enable':'stop')}>
    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={human?'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3':'M4 3l16 10-7 1-3 7z'}/></svg>
    {human?'Return control to PiBot':'Take control'}</button>}
   {document.fullscreenEnabled&&<button className={styles.expand} aria-label={expand} title={expand} onClick={()=>void (full?document.exitFullscreen():box.current?.requestFullscreen())?.catch(()=>{})}>
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={full?'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6':'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5'}/></svg>
   </button>}
  </div>
  {held&&!available&&view.state!=='connecting'&&<section className={styles.guide}>
   <strong>{view.state==='unavailable'?'Check your Space':'Work in PiBot'}</strong>
   <p>{view.state==='unavailable'?help.unavailable:'Open the app to choose a Space or resume the connected session.'}</p>
   <a className={styles.go} href={homePath([],PiBotApp)}>Open PiBot →</a>
  </section>}
  {available&&active&&<Surface report={setImage} key={human&&!busy&&!pending?'manual':'observe'} session={session} manual={human&&!busy&&!pending}/>}
 </div>;
}
function Surface({session,manual,report}:{session:SessionId,manual:boolean,report:(value:string)=>void}){
 const heldState=useHeld(live,{},empty),link=heldState.kind==='ready'?heldState.held:undefined;
 const {overlap:read}=useAction(link),{overlap:send}=useAction(link);
 const {overlap:transfer}=useAction(link);
 const [fallback,showFallback]=useState(false);
 const [hint,hintSet]=useState('');
 useEffect(()=>{if(hint){const t=setTimeout(()=>hintSet(''),2300);return()=>clearTimeout(t)}},[hint]);
 const [channel,channelSet]=useState<Transfer>();
 const backup=useHeld(desktop,{},empty),snap=backup.kind==='ready'?backup.held:undefined;
 const {overlap:capture}=useAction(snap);
 const el=useRef<HTMLDivElement>(null),img=useRef<HTMLImageElement>(null);
 const [displayError,setDisplayError]=useState('');
 const [signal,setSignal]=useState('loading'),[problem,problemSet]=useState(''),[retry,reconnect]=useState(0);
 useLayoutEffect(()=>{report(manual&&signal==='live'?(channel?'manual':problem?'blocked':'loading'):signal);return ()=>report('loading')},[report,signal,manual,channel,problem]);
 useEffect(()=>{
  if(!link)return;
  let dead=false,timer:ReturnType<typeof setTimeout>,failures=0;
  setSignal('loading');
  async function frame(){
   if(dead||!link)return;
   let data='',type='live',issue='transport';
   try{
    const result=await read(ctx=>link.plain.frame({session},ctx));
    if(result.kind==='done'){data=result.value.data;issue=result.value.issue}
   }catch{/* A failed panel RPC does not authorize input. */}
   if(dead)return;
   setDisplayError(!data&&Object.hasOwn(displayIssues,issue)?displayIssues[issue]+' ['+issue+']':'');
   try{
    if(!data&&snap){
     type='png';const result=await capture(ctx=>snap.plain.open({session},ctx));
     if(result.kind==='done')data=result.value;
    }
   }catch{/* Retry disconnected streams, never replay input. */}
   if(dead)return;
   if(data&&img.current){img.current.src=`data:image/png;base64,${data}`;setSignal(type)}else setSignal('offline');
   failures=data&&type==='live'?0:failures+1;
   if(failures>=3){if(!data)img.current?.removeAttribute('src');setSignal(data?'preview':'failed');return}
   timer=setTimeout(frame,type==='live'&&data?(manual?30:140):2000);
  }
  void frame();return()=>{dead=true;clearTimeout(timer)};
 },[link,read,capture,snap,session,retry,manual]);
 useEffect(()=>{
  problemSet('');channelSet(undefined);if(!link||!manual||signal!=='live')return;
  const surface=el.current,picture=img.current;
  if(!surface||!picture)return;
  async function input(key:string,body:string){
   if(!link)return '';
   try{const r=await send(ctx=>link.plain.input({session,key,body},ctx));return r.kind==='done'?r.value:''}catch{return ''}
  }
  return connectInput(input,(key,lost)=>{
   let current=true;
   const remote:Transfer=async (op,text)=>{
    if(!current)return '';
    const result=await transfer(ctx=>link.plain.clipboard({session,key,op,text},ctx));
    return current&&result.kind==='done'?result.value:'';
   };
   const detach=attach(surface,picture,async body=>current&&(await input(key,body))===key,lost,remote,(message,action)=>{
    if(current){hintSet(message);showFallback(action==='receive')}
   });
   channelSet(()=>remote);
   return ()=>{current=false;detach();channelSet(undefined);showFallback(false);hintSet('')};
  },()=>problemSet('Can’t connect the controls. Check for another open PiBot tab, then retry.'));
 },[link,send,transfer,session,manual,signal,retry]);
 const notice=heldState.kind==='failed'||heldState.kind==='unavailable'?'Display service unavailable.':signal==='loading'?'Connecting…':signal==='failed'?'No video. '+displayError:signal==='preview'?'Last snapshot · input unavailable. '+displayError:signal==='offline'?'Reconnecting…':signal==='png'?'Preview only · reconnecting':problem;
 return <>
 <div ref={el} tabIndex={manual?0:-1} aria-label="Space desktop" className={styles.surface} style={{touchAction:manual?'none':'auto'}}>
  <img ref={img} alt="" draggable={false}/>
  {hint&&!notice&&<div role="status" className={styles.overlay} data-hint="">{hint}</div>}
  {notice&&<div role="status" className={styles.overlay}>{notice} {(problem||signal==='failed'||signal==='preview')&&<button onClick={()=>reconnect(x=>x+1)}>Reconnect</button>}</div>}
 </div>
 {fallback&&manual&&signal==='live'&&channel&&<ClipboardBar remote={channel}/>}
 </>;
}
function ClipboardBar({remote}:{remote:Transfer}){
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
  <button onBlur={cancel} title="Replace the clipboard on this device with text copied in the Space" onClick={e=>void click(e,'read')}>Get text from Space</button>
  {notice&&<span role="status">{notice}</span>}
 </div>;
}
