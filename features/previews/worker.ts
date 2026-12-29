import {allowed,portList} from './ports.ts';

export function previewHint(action:string){
 return `Allowed guest HTTP ports: ${portList}. `+(action==='open'?
  'Use a free allowed port (e.g. 8000 or 5173). For your own disposable test server, move it safely, verify HTTP there, then forward its actual port. Never proxy a blocked service or stop unrelated processes.':
  'List previews first and close the exact guest port returned.');
}
export function forwardHint(state:string,action:string,port?:number,httpStatus?:number){
 if(state==='unsupported_port')return previewHint(action);
 if(state==='ready'&&action==='open'&&httpStatus!==undefined&&Number.isInteger(httpStatus)&&httpStatus>=400&&httpStatus<=599){
  const detail=httpStatus===403?' Only this request was forbidden. It does not rule out a separately requested sign-in link.':'';
  return `Forwarding is active. HEAD / returned HTTP ${httpStatus}.${detail} Share the local URL and distinguish the HTTP response from tunnel status. Do not claim access, change ports or disable authentication.`;
 }
 if(state==='port_in_use')return 'The preview port appears busy on the Pi server. PiBot requires the same free port on both sides. Never stop host processes. Only move your own disposable guest app to another allowed port, verify guest IPv4 HTTP there, then forward that same port.';
 if(state==='http_unavailable')return `The tunnel opened but HEAD / did not receive a valid final HTTP response in time. In a separate act command verify a persistent listener on this same guest port and HEAD http://127.0.0.1:${port!==undefined&&allowed(port)?port:'PORT'}/ (no redirects, bypass proxies). A localhost check may reach IPv6 ::1 only. Check the bind address and process lifetime. For a new Python server use --bind 127.0.0.1. Do not cycle ports. If guest IPv4 HTTP works, report its status separately from the failed preview; do not assume the server is down.`;
 if(state==='forward_failed')return 'PiBot could not establish the preview. Check status and the guest HTTP server. The same port must also be free on the Pi server. Do not open a public tunnel.';
 if(state==='limit')return 'List previews. Close an unneeded preview only with permission.';
 return undefined;
}

const guestLinks=`For a request to access a guest HTTP app from outside the VM or get its local link, forward it directly with PiBot. Otherwise ask before forwarding; opening a page inside the guest is not a preview request. This includes authenticated admin dashboards of disposable guest apps. Keep app authentication enabled. Normally return the fresh bare loopback URL from a ready result for that guest port. Any final HTTP response including 403 confirms forwarding, not access. Keep the link available and report httpStatus separately. A request for a preview or an HTTP 403 is not a request for credentials. Only when the owner explicitly asks for a one-time guest Pi Roam login link or token in this private chat, run pi-roam login --link once in the disposable VM. Confirm the guest instance and active preview first. Return the complete new link including its token fragment only if the CLI owner URL matches the active preview origin exactly and uses /_pi-roam/sign-in/owner/# with a single base64url token. Never follow, consume or rewrite the link. Explain that chat can retain it and it grants owner access. Never share other credentials, host secrets or CLI diagnostics. Suppress sensitive startup output and response headers. Prefer private sign-in unless explicitly asked for the link. A responding tunnel is not proof of a working login.`;
const servePreview=`Serve only the intended non-sensitive directory, never the home directory. Bind to 127.0.0.1 explicitly: localhost may listen only on IPv6 (::1). For a Python demo, create a dedicated directory and index.html, then from that directory run: nohup python3 -m http.server 8000 --bind 127.0.0.1 </dev/null >/dev/null 2>&1 & echo $!
In a SEPARATE act command verify IPv4 HTTP with curl --noproxy '*' -sSI -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:8000/ before forwarding. Substitute the actual free allowed port throughout.`;
export const previewGuidance={
 direction:(namespace:string)=>`${guestLinks} Use a free supported guest port (prefer 8000 or 5173). ${servePreview} Then call tools.${namespace}.act({forward:{action:"open",port:8000}}) with the actual guest port.`,
 blocked:`For a requested local guest preview use act({forward:{action:"open",port:8000}}) with the actual supported guest port.`,
 instructions:`${guestLinks} Never use Pi Roam port forwards or Radius. When the person wants a link to an HTTP app in the VM, choose a free allowed guest port before starting it (prefer 8000 for Python or 5173 for Vite). Allowed: ${portList}. ${servePreview} Then use act({forward:{action:"open",port:8000}}) with the actual guest port. On errors follow the returned hint; never bypass the port policy. Never use public tunnels or host shell commands.`,
 description:`forward:{action:"open"|"list"|"close",port?:number} uses guest ports ${portList} and manages local HTTP links for disposable guest apps including authenticated admin dashboards. Bare URLs by default; guest Pi Roam one-time login only on explicit owner request. Open/close take the guest port, e.g. 5173. Unauthenticated server loopback only; other local processes can connect. Never reuse expired or closed URLs. Max 3 links, 60 min. Closing leaves the guest app running.`,
};
