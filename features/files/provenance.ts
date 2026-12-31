import {sentFile} from './mentions.ts';

// A server callback redeems a capability only while this tool invocation is
// awaiting its result. Do not retain a path, machine or payload in the grant.
export function grants<T>(){
 const live=new Map<string,T>();
 return {
  async during<R>(source:T,run:(ticket:string)=>Promise<R>){
   const ticket=crypto.randomUUID();
   live.set(ticket,source);
   try{return await run(ticket)}finally{live.delete(ticket)}
  },
  take(ticket:string){const source=live.get(ticket);live.delete(ticket);return source},
 };
}

type Source={conversation:string;entry:number;name:string};
type Page={items:unknown[];more:boolean};
function object(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'}
// AgentConversation.entries returns newest LAST even for descending requests.
// Derive the actual host reference only from committed, conversation-local data.
export async function resolveSent(source:Source,view:unknown,read:(max?:number)=>Promise<Page>,inputKind:string){
 const id=Number(source.conversation);
 if(!Number.isSafeInteger(id)||id<1||String(id)!==source.conversation||!object(view)||
  !object(view.conversation)||view.conversation.id!==id||view.conversation.owner!==undefined)return;
 let max:number|undefined;
 for(;;){
  const {items,more}=await read(max);
  for(const entry of items.toReversed()){
   if(!object(entry)||typeof entry.id!=='number'||!Number.isSafeInteger(entry.id)||entry.id<source.entry||
    (max!==undefined&&entry.id>max)||entry.conversationId!==id)return;
   max=entry.id-1;
   if(entry.kind!==inputKind)continue;
   const data=entry.data;
   if(!object(data)||!object(data.author))return;
   if(data.author.kind!=='person')continue;
   if(entry.id!==source.entry||!Array.isArray(data.mentions))return;
   return sentFile(data.mentions,source.name);
  }
  if(!more||!items.length||!max||max<source.entry)return;
 }
}
