import {Panel} from './desktop-panel.tsx';
import {SpacePicker} from './space-picker.tsx';
import {pickerView} from './picker-view.ts';
import {installWebFeatures,Agents,SpaceGuide,CardList} from './features-web.tsx';
import {workspaceView} from './workspace-view.ts';
import {inspectionFailure} from './connection.ts';
import {SegmentedControl} from '@earendil-works/elanor-react';
import styles from './panel.module.css';
import {defineFacet,int,oneOf,Translations,type SessionId} from '@earendil-works/pi-roam/v1';
import {SessionFrame} from '@earendil-works/pi-roam/v1/web/coding';
import {homePart,type HomeTileProps,type PixelGlyph} from '@earendil-works/pi-roam/v1/web/home';
import {appView,homePath,usePageSlot,CheckRow,plugin,TerminalIcon,useHeld,useWorkspace,useAction,useMe} from '@earendil-works/pi-roam/v1/web';
import {SessionParts,sidePart} from '@earendil-works/pi-roam/v1/web/transcript';
import {type CSSProperties,createContext,useCallback,useContext,useLayoutEffect,useEffect,useRef,useState} from 'react';
import {switchesPage} from '@earendil-works/pi-roam/v1/web/harness';
import {previewCards,setup,PiBotApp,type LobbyState,names,Tools} from './contract.ts';
import {pibot} from './plugin.ts';
const pane=plugin('pibot.space').sidePart<undefined>('desktop');
const messages=pibot.messages({en:{app:'PiBot',title:'PiBot Space',tools:'PiBot',note:'Only the local Space bound to this session.',hidden:'PiBot disabled',status:'Status',screen:'Observe Space',act:'Execute in Space and forward local ports'}});
export default defineFacet((_host,self)=>{
 installWebFeatures(self,Tools.name);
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
 const paused=busy||confirm||!!target;
 const [reload,refresh]=useState(0);
 // The connect/revoke reply already carries the next view, including errors.
 const skipNextInspect=useRef(false);
 const recheck=useCallback(()=>refresh(n=>n+1),[]);
 const [mode,setMode]=usePageSlot(displayMode,'workspace');
 useEffect(()=>{
  if(!api||paused)return;
  if(skipNextInspect.current){skipNextInspect.current=false;return}
  let stale=false;
  const failed=()=>{if(!stale)setInfo(previous=>inspectionFailure(previous))};
  void overlap(ctx=>api.plain.inspect({},ctx)).then(r=>{
   if(r.kind!=='done')failed();else if(!stale)setInfo(r.value);
  },failed);
  return ()=>{stale=true};
 },[api,overlap,reload,paused]);
 const view=workspaceView(info);
 const {unsupported,session,badge,delay,guideState}=view;
 useEffect(()=>{
  if(!api||paused||unsupported)return;
  const visible=()=>{if(!document.hidden)recheck()};
  const timer=delay?setTimeout(visible,delay):undefined;
  window.addEventListener('focus',visible);
  document.addEventListener('visibilitychange',visible);
  return ()=>{clearTimeout(timer);window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible)};
 },[delay,api,info,paused,recheck,unsupported]);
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
  {session&&info?.generation&&!confirm&&<PreviewCards key={info.generation} session={session} binding={info.generation}/>}
  {confirm?<div className={styles.start}><section className={styles.card}>
   <h1>Unlink {info?.ref?.slice(6)}?</h1><p>The agent will lose access to this computer and local previews will close. Your chat and VM will stay intact. Processes already running in the VM may continue. Stop active tasks first. After a plugin reload, this chat may use normal Pi permissions.</p>
   <div className={styles.actions}><button disabled={busy} onClick={()=>ask(false)}>Cancel</button><button disabled={busy} onClick={()=>void disconnect()}>{busy?'Revoking…':'Revoke access'}</button></div>
  </section></div>:session?<div className={styles.layout} data-mode={mode} style={{'--share':`${share}%`} as CSSProperties}>
   <div className={styles.chat} hidden={mode==='desktop'}><BoundChat key={session} session={session} recheck={recheck}/></div>
   {mode==='split'&&<Divider width={share} save={setShare}/>}
   {mode!=='chat'&&<div className={styles.screen}><Panel key={session} session={session}/></div>}
  </div>:<div className={styles.start}><section className={styles.card}>
   <small><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M2 4h20v13H2z M12 17v4M8 21h8"/></svg> Local computer</small>
   {target?<>
    <h1>Connect to {target.ref.slice(6)}?</h1>
    <p>PiBot will create a private session. Until you revoke access, its agent can run commands, view the desktop and open local previews on this Space.</p>
    <p>Use a VM without credentials, personal folders or another controller. PiBot blocks other agent tools while linked. Keep host permissions off even after unlinking.</p>
    <div className={styles.actions}><button disabled={busy} onClick={()=>choose(undefined)}>Back</button><button className={styles.primary} disabled={busy} onClick={()=>void connect()}>{busy?'Connecting…':'Authorize and connect'}</button></div>
   </>:<SpacePicker
    model={pickerView(info,view,hold.kind,!paused)}
    guide={<SpaceGuide state={guideState}/>}
    select={ref=>choose(info?.spaces.find(item=>item.ref===ref))}
    refresh={()=>{if(!badge)setInfo(undefined);recheck()}}
   />}
  </section></div>}
 </main>;
}
function Desktop({session}:{session:SessionId}){
 const inside=useContext(inApp);
 const me=useMe();
 if(inside)return <p>Select Split or Desktop in the PiBot toolbar to view the Space.</p>;
 return me?.kind==='person'&&me.owner?<><PreviewCards key={`previews:${session}`} session={session}/><Panel key={session} session={session}/></>:<p>Owner only.</p>;
}
const empty=[] as const;

// The workspace knows the generation. The session side panel pins it once per mount.
function PreviewCards({session,binding}:{session:SessionId,binding?:string}){
 const hold=useHeld(previewCards,{},empty),api=hold.kind==='ready'?hold.held:undefined;
 const {overlap}=useAction(api);
 const [sideBinding,setSideBinding]=useState('');
 useEffect(()=>{
  if(binding||!api)return;
  let stale=false;
  void overlap(ctx=>api.plain.binding({session},ctx)).then(reply=>{
   if(!stale&&reply.kind==='done')setSideBinding(reply.value);
  },()=>{});
  return ()=>{stale=true};
 },[binding,api,session,overlap]);
 const generation=binding??sideBinding;
 const manage=useCallback(async(action:'open'|'close'|'list',id?:string)=>{
  if(!api||!generation)return;
  const reply=await overlap(ctx=>api.plain.manage({session,generation,action,id},ctx));
  return reply.kind==='done'?reply.value:undefined;
 },[api,generation,session,overlap]);
 return api&&generation?<CardList key={generation} manage={manage}/>:null;
}
