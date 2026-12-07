import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { TextBlock } from './types';
pdfjs.GlobalWorkerOptions.workerSrc=workerUrl;
export async function openPdf(file:File) {const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())});return Object.assign(await task.promise,{dispose:()=>task.destroy()});}
export async function readPage(pdf:pdfjs.PDFDocumentProxy,index:number,scale=2) {
 const page=await pdf.getPage(index+1),viewport=page.getViewport({scale});
 const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 await page.render({canvas,viewport}).promise;
 const content=await page.getTextContent();
 const blocks:TextBlock[]=content.items.flatMap((item,i)=>{
 if(!('str' in item)||!item.str.trim())return [];
 const t=pdfjs.Util.transform(viewport.transform,item.transform),h=Math.hypot(t[2],t[3]);
 return [{id:`${index}-text-${i}`,text:item.str,confidence:null,pageIndex:index,bbox:{x:t[4],y:t[5]-h,width:item.width*scale,height:h}}];});
 // Require meaningful table fields, not just a watermark or page number.
 const joined=blocks.map(b=>b.text).join('');
 const usable=joined.replace(/\s/g,'').length>80&&/项目|检验|检测/.test(joined)&&/结果|参考/.test(joined);
 page.cleanup();return {canvas,blocks,usable,width:canvas.width,height:canvas.height};
}
