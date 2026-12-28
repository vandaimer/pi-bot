// Shared by the server policy and agent guidance; no server imports in the worker.
const ranges=[[3000,3010],[4173,4183],[5173,5183]] as const;
const individual=[4000,4200,4321,5000,5500,6006,8000,8080,8081,8888,9000];
export const portList=[...ranges.map(([a,b])=>`${a}-${b}`),...individual].join(', ');
export function allowed(port:number){
 return Number.isInteger(port)&&(ranges.some(([a,b])=>port>=a&&port<=b)||individual.includes(port));
}
