// Shared by the server policy and agent guidance; no server imports in the worker.
const ranges=[[3000,3010],[4173,4183],[5173,5183]] as const;
const individual=[4000,4200,4321,5000,5500,6006,8000,8080,8081,8888,9000];
export const portList=[...ranges.map(([a,b])=>`${a}-${b}`),...individual].join(', ');
export function allowed(port:number){
 return Number.isInteger(port)&&(ranges.some(([a,b])=>port>=a&&port<=b)||individual.includes(port));
}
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
