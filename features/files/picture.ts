// Inspect a bounded header before handing untrusted bytes to an image decoder.
// Unknown, excessively large or incomplete headers remain download-only.
export function picture(data:Uint8Array){
 const d=new DataView(data.buffer,data.byteOffset,data.byteLength);
 const bounded=(w:number,h:number,type:string)=>w>0&&h>0&&w<=8192&&h<=8192&&w*h<=16777216?type:'';
 if(data.length>=24&&d.getUint32(0)===0x89504e47&&d.getUint32(4)===0x0d0a1a0a&&
    d.getUint32(8)===13&&d.getUint32(12)===0x49484452){
  return bounded(d.getUint32(16),d.getUint32(20),'image/png');
 }
 if(data.length>=30&&d.getUint32(0)===0x52494646&&d.getUint32(8)===0x57454250){
  const kind=d.getUint32(12);
  if(kind===0x56503858&&!(data[20]&2))return bounded(1+(d.getUint32(24,true)&0xffffff),1+(d.getUint32(26,true)>>>8),'image/webp');
  if(kind===0x5650384c&&data[20]===47){
   const dims=d.getUint32(21,true);
   return bounded(1+(dims&16383),1+((dims>>>14)&16383),'image/webp');
  }
  if(kind===0x56503820&&data[23]===157&&data[24]===1&&data[25]===42)
   return bounded(d.getUint16(26,true)&16383,d.getUint16(28,true)&16383,'image/webp');
 }
 if(data.length>=2&&d.getUint16(0)===0xffd8){
  for(let i=2;i+4<=data.length&&data[i]===255;){
   const marker=data[i+1],length=d.getUint16(i+2);
   if(length<2||i+2+length>data.length||marker===218||marker===217)return '';
   if([192,193,194].includes(marker)&&length>=8)return bounded(d.getUint16(i+7),d.getUint16(i+5),'image/jpeg');
   i+=2+length;
  }
 }
 return '';
}
