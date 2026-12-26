import {writeFileSync,renameSync,rmSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {paths,privateText} from './binding.ts';
// Consent is required. Deleting it must never restore agent access.
export function choice(root=paths().root){
 const file=join(root,'space-consent.json');
 let pin='';try{pin=privateText(root,'space-pin.json')}catch{}
 return {read():boolean|null{
  try{
   if(!pin||privateText(root,'space-pin.json')!==pin)return null;
   const saved=privateText(root,'space-consent.json');
   if(saved===pin)return true;
   if(saved==='manual:'+pin)return false;
  }catch{}
  return null;
 },save(enabled:boolean){
  if(!pin||privateText(root,'space-pin.json')!==pin)throw Error('Binding changed');
  const tmp=file+'.'+randomUUID();
  try{writeFileSync(tmp,enabled?pin:'manual:'+pin,{mode:0o600,flag:'wx'});renameSync(tmp,file)}
  finally{rmSync(tmp,{force:true})}
 }};
}
