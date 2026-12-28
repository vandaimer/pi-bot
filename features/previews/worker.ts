import {allowed,portList} from './ports.ts';

export function previewHint(action:string){
 return `Allowed guest HTTP ports: ${portList}. `+(action==='open'?
  'Use a free allowed port (e.g. 8000 or 5173). For your own disposable test server, move it safely, verify HTTP there, then forward its actual port. Never proxy a blocked service or stop unrelated processes.':
  'List previews first and close the exact guest port returned.');
}
export function forwardHint(state:string,action:string,port?:number){
 if(state==='unsupported_port')return previewHint(action);
 if(state==='http_unavailable')return `The tunnel opened but HEAD / did not return HTTP 200–499 in time. In a separate act command verify a persistent listener on this same guest port and HEAD http://127.0.0.1:${port!==undefined&&allowed(port)?port:'PORT'}/ (no redirects, bypass proxies). A localhost check may reach IPv6 ::1 only. Check the bind address and process lifetime. For a new Python server use --bind 127.0.0.1. Do not cycle ports. If guest IPv4 HTTP works, report its status separately from the failed preview; do not assume the server is down.`;
 if(state==='forward_failed')return 'PiBot could not establish the preview. Check status and the guest HTTP server. Do not open a public tunnel.';
 if(state==='limit')return 'List previews. Close an unneeded preview only with permission.';
 return undefined;
}

const servePreview=`Serve only the intended non-sensitive directory, never the home directory. Bind to 127.0.0.1 explicitly: localhost may listen only on IPv6 (::1). For a Python demo, create a dedicated directory and index.html, then from that directory run: nohup python3 -m http.server 8000 --bind 127.0.0.1 </dev/null >/dev/null 2>&1 & echo $!
In a SEPARATE act command verify IPv4 HTTP with curl --noproxy '*' -sSI --max-time 3 http://127.0.0.1:8000/ before forwarding. Substitute the actual free allowed port throughout.`;
export const previewGuidance={
 direction:(namespace:string)=>`If a preview link is requested, open a local PiBot preview of the non-sensitive guest app directly. If only building or showing an app, ask before forwarding. Use a free supported guest port (prefer 8000 or 5173). ${servePreview} Then call tools.${namespace}.act({forward:{action:"open",port:8000}}) with the actual guest port. Return only a ready link. Never expose private content.`,
 blocked:`For a requested local guest preview use act({forward:{action:"open",port:8000}}) with the actual supported guest port.`,
 instructions:`Ask before forwarding unless the person requested a link. Never use Pi Roam port forwards or Radius. When the person wants a link to a non-sensitive HTTP app in the VM, choose a free allowed guest port before starting it (prefer 8000 for Python or 5173 for Vite). Allowed: ${portList}. ${servePreview} Then use act({forward:{action:"open",port:8000}}) with the actual guest port for non-sensitive development sites only. On errors follow the returned hint; never bypass the port policy. Return only a fresh ready link, never public tunnels or host shell commands.`,
 description:`forward:{action:"open"|"list"|"close",port?:number} uses guest ports ${portList} and manages local HTTP links for non-sensitive guest sites only. Open/close take the guest port, e.g. 5173. Unauthenticated server loopback only; other local processes can connect. Never reuse expired or closed URLs. Max 3 links, 60 min. Closing leaves the guest app running.`,
};
