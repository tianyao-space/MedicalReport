import type { PaddleOCR } from '@paddleocr/paddleocr-js';
import type { OcrEngine,TextBlock } from './types';
export class PaddleAdapter implements OcrEngine {
 constructor(private model: 'v5'|'v6'='v6'){}
 private engine:Awaited<ReturnType<typeof PaddleOCR.create>>|null=null;
 async init(){
  const {PaddleOCR}=await import('@paddleocr/paddleocr-js');
  const prefix=this.model==='v6'?'PP-OCRv6_small':'PP-OCRv5_mobile';
  this.engine=await PaddleOCR.create({textDetectionModelName:prefix+'_det',textRecognitionModelName:prefix+'_rec',textDetectionModelAsset:{url:'/models/'+prefix+'_det.tar'},textRecognitionModelAsset:{url:'/models/'+prefix+'_rec.tar'},worker:true,textRecognitionBatchSize:1,ortOptions:{backend:'wasm',wasmPaths:'/runtime/',numThreads:1}});
 }
 async recognize(image:HTMLCanvasElement,pageIndex:number,parameters:{textDetThresh?:number;textDetBoxThresh?:number;textDetUnclipRatio?:number}={}):Promise<TextBlock[]>{
 if(!this.engine)await this.init();
 const [result]=await this.engine!.predict(image,{textRecScoreThresh:0,textDetLimitSideLen:1600,...parameters});
 return result.items.map((item,i)=>{const xs=item.poly.map(p=>p[0]),ys=item.poly.map(p=>p[1]);return {id:`${pageIndex}-ocr-${i}`,text:item.text,confidence:Number.isFinite(item.score)?item.score:null,pageIndex,bbox:{x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)}}});
 }
 // Only metadata is re-read; table values remain from the original full-page pass.
 async refineFooter(image:HTMLCanvasElement,pageIndex:number,blocks:TextBlock[]):Promise<TextBlock[]>{
  const anchor=blocks.find(b=>(b.text.match(/采样|采集|收样|报告|打印/g)??[]).length>=3);
  if(!anchor)return [];
  const box={x:Math.floor(image.width*.3),y:Math.max(0,anchor.bbox.y+anchor.bbox.height*.72),width:Math.floor(image.width*.4),height:Math.min(image.height-anchor.bbox.y-anchor.bbox.height*.72,anchor.bbox.height*1.8)};
  if(box.height<=0)return [];
  const crop=document.createElement('canvas');crop.width=Math.ceil(box.width*2);crop.height=Math.ceil(box.height*2);
  try{const ctx=crop.getContext('2d')!;ctx.fillStyle='white';ctx.fillRect(0,0,crop.width,crop.height);ctx.drawImage(image,box.x,box.y,box.width,box.height,0,0,crop.width,crop.height);
   return (await this.recognize(crop,pageIndex,{textDetThresh:.1,textDetBoxThresh:.2,textDetUnclipRatio:1.5})).map((b,i)=>({...b,id:`${pageIndex}-footer-${i}`,bbox:{x:b.bbox.x/2+box.x,y:b.bbox.y/2+box.y,width:b.bbox.width/2,height:b.bbox.height/2}}));
  }finally{crop.width=0;crop.height=0;}
 }
 async dispose(){await this.engine?.dispose();this.engine=null;}
}
