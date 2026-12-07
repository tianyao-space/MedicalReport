import {openPdf,readPage} from './pdf';
import {PaddleAdapter} from './ocr';
import {parsePage,examinationDate} from './parser';
import {ensureFileBlob} from './storage';
import type {FileRecord} from './types';
export async function fingerprint(file:File){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');}
export async function processFile(record:FileRecord,signal:AbortSignal,onProgress:()=>void,forced=false,model:'v5'|'v6'='v6',sharedEngine?:PaddleAdapter){
 const start=performance.now();record.status='processing';record.pages=[];record.reports=[];record.warnings=[];record.elapsedMs=0;record.ocrModel=model==='v6'?'PP-OCRv6_small':'PP-OCRv5_mobile';
 let pdf:Awaited<ReturnType<typeof openPdf>>|undefined;const engine=sharedEngine??new PaddleAdapter(model);
 try{const blob=await ensureFileBlob(record);pdf=await openPdf(new File([blob],record.fileName));record.pageCount=pdf.numPages;
 for(let n=0;n<pdf.numPages;n++){
 signal.throwIfAborted();const page=await readPage(pdf,n);try{
 const t=performance.now();const blocks=page.usable?page.blocks:await engine.recognize(page.canvas,n);signal.throwIfAborted();let ocrMs=page.usable?0:performance.now()-t;
 const p=performance.now();const parsed=parsePage(blocks,record.id,n,forced);
 const parseMs=performance.now()-p;
 let refinementBlocks:import('./types').TextBlock[]=[];
 if(!page.usable&&!parsed.report.examinationDate&&parsed.report.parserId!=='unknown'){
  const retryStart=performance.now();
  try{refinementBlocks=await engine.refineFooter(page.canvas,n,blocks);signal.throwIfAborted();
   const date=examinationDate([...blocks,...refinementBlocks]);
   if(date.date){parsed.report.examinationDate=date.date;parsed.report.dateSource={pageIndex:n,textBlockIds:date.sourceIds,method:'footer-refinement'};parsed.report.warnings=parsed.report.warnings.filter(w=>w!=='检查日期未可靠识别');if(refinementBlocks.some(b=>date.sourceIds.includes(b.id)&&b.confidence!==null&&b.confidence<.85))parsed.report.warnings.push('检验日期局部识别置信度较低，请核对');}
   else if(date.conflict)parsed.report.warnings.push('页脚重识别存在日期冲突，请核对');
  }catch(e){if(signal.aborted)throw e;parsed.report.warnings.push('页脚局部重识别失败，保留首轮结果');}
  ocrMs+=performance.now()-retryStart;
 }

 record.pages.push({pageIndex:n,width:page.width,height:page.height,method:page.usable?'text':'ocr',blocks,refinementBlocks,ocrMs,parseMs,regions:parsed.regions});
 // Merge only reports whose reliably extracted report number matches.
 const prior=parsed.report.reportNumber?record.reports.find(x=>x.reportNumber===parsed.report.reportNumber):undefined;
 if(prior){prior.pageIndexes.push(n);for(const i of parsed.report.indicators)i.reportId=prior.id;prior.indicators.push(...parsed.report.indicators);prior.warnings.push(...parsed.report.warnings);}else record.reports.push(parsed.report);
 onProgress();}finally{page.canvas.width=0;page.canvas.height=0;}
 }
 record.status=record.reports.some(r=>r.warnings.length||!r.indicators.length||r.indicators.some(i=>i.warnings.length))?'partial':'success';
 }catch(e){if(signal.aborted)record.status='cancelled';else{record.status=record.pages.length?'partial':'failed';record.warnings.push(e instanceof Error?e.message:String(e));}}
 finally{record.elapsedMs=performance.now()-start;if(!sharedEngine)await engine.dispose();await pdf?.dispose();onProgress();}
}
