// Both sides of the RPC validate independently. Limit the serialized URL,
// including escapes inserted by the URL parser.
export const maxUrlLength=4096;
export function browserUrl(input:string){
 let url:URL;
 try{url=new URL(input)}catch{return}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.href.length>maxUrlLength)return;
 return url.href;
}
