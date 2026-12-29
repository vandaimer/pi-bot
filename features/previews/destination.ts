// Pi Roam 1.12's default, non-proxied owner link. Never accept a redirect,
// alternate authority, query, invite, or arbitrary guest-provided URL.
export function ownerDestination(url:string,port:number){
 if(!Number.isInteger(port)||port<1||port>65535)return false;
 const prefix=`http://127.0.0.1:${port}/_pi-roam/sign-in/owner/#`;
 return url.startsWith(prefix)&&/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(url.slice(prefix.length));
}
