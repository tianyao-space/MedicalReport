import type {FileRecord,Indicator,MedicalReport,Flag} from './types';
import {normalizeIndicatorUnit,needsUnitReview} from './units';
import {structureValue,reference,validate} from './parser';
export function validDate(value?:string):boolean {
 if(!value||!/^20\d{2}-\d{2}-\d{2}$/.test(value))return false;
 const [y,m,d]=value.split('-').map(Number),date=new Date(Date.UTC(y!,m!-1,d));
 return date.getUTCFullYear()===y&&date.getUTCMonth()===m!-1&&date.getUTCDate()===d;
}
export function indicatorSnapshot(i:Indicator){return JSON.stringify([i.originalName,i.specimenType??null,i.measurementMethod??null,i.standardName??null,i.abbreviation??null,i.rawValue,i.numericValue??null,i.comparator??null,i.qualitativeSymbol??null,i.resultType,i.rawUnit,i.standardUnit??null,i.unitCode??null,i.unitMapping??null,i.rawReferenceRange,i.referenceMin??null,i.referenceMax??null,i.rawFlag,i.abnormalStatus,i.source]);}
export function reportSnapshot(r:MedicalReport){return JSON.stringify([r.hospital,r.reportName,r.examinationDate??null,r.pageIndexes,r.parserId,r.expectedCount??null,r.indicators.map(i=>i.id).sort()]);}
export function isIndicatorReviewed(i:Indicator){return i.reviewStatus==='confirmed'&&!!i.reviewedAt&&i.reviewedSnapshot===indicatorSnapshot(i);}
export function isReportReviewed(r:MedicalReport){return !!r.reviewedAt&&r.reviewedSnapshot===reportSnapshot(r);}
export function refreshDerived(i:Indicator){
 const preserve=i.warnings.filter(w=>/同一文字块|结果列边界|人工补录|尚未|来源区域/.test(w));
 const before=indicatorSnapshot(i);
 delete i.numericValue;delete i.comparator;delete i.qualitativeSymbol;Object.assign(i,structureValue(i.rawValue));
 const range=reference(i.rawReferenceRange);i.referenceMin=range.referenceMin;i.referenceMax=range.referenceMax;
 i.calculatedStatus=undefined;
 if(i.numericValue!==undefined&&!i.comparator&&(i.referenceMin!==undefined||i.referenceMax!==undefined)){
  const v=i.numericValue,min=i.referenceMin,max=i.referenceMax,ref=i.rawReferenceRange.normalize('NFKC').trim();
  const below=min!==undefined&&(v<min||(/^>(?![=])/.test(ref)&&v===min));
  const above=max!==undefined&&(v>max||(/^<(?![=])/.test(ref)&&v===max));
  i.calculatedStatus=below?'low':above?'high':'normal';
 }
 normalizeIndicatorUnit(i);
 i.warnings=[...new Set([...validate(i),...preserve])];
 if(before!==indicatorSnapshot(i)){delete i.reviewedAt;delete i.reviewedSnapshot;if(i.reviewStatus==='confirmed')i.reviewStatus='pending';}
}
export function indicatorProblems(i:Indicator):string[]{
 const out:string[]=[];if(!i.originalName.trim())out.push('缺少指标名称');if(!i.rawValue.trim())out.push('缺少检测结果');
 const expected=structureValue(i.rawValue);
 if(expected.resultType==='numeric'){
  if(i.resultType!=='numeric'||i.numericValue!==expected.numericValue||!Number.isFinite(i.numericValue))out.push('结构化数值与原始结果不一致');
  if(i.comparator!==expected.comparator)out.push('比较符号未正确保留');
  if(i.qualitativeSymbol!==expected.qualitativeSymbol)out.push('括号内符号未正确保留');
 }
 if(expected.resultType!=='numeric'&&(i.resultType==='numeric'||i.numericValue!==undefined))out.push('非数值原文不能带有结构化数值');
 if(expected.resultType==='text'&&/^[\d.\s]+$/.test(i.rawValue.trim()))out.push('结果含多个数字片段，请对照原件修正');
 if(i.referenceMin!==undefined&&i.referenceMax!==undefined&&i.referenceMin>i.referenceMax)out.push('参考区间上下限倒置');
 if(i.source.bbox.width<=0||i.source.bbox.height<=0)out.push('尚未定位原件区域');
 return out;
}
export function reportProblems(file:FileRecord,r:MedicalReport){
 const out:string[]=[];
 if(!['success','partial'].includes(file.status)||file.pages.length!==file.pageCount)out.push('文件尚未完整解析');
 if(!validDate(r.examinationDate))out.push('检查日期缺失或无效');
 if(r.parserId==='unknown')out.push('医院模板尚未适配');
 if(r.expectedCount!==undefined&&r.expectedCount!==r.indicators.length)out.push('提取数量与原报告标注数量不一致');
 return out;
}
export function releaseProblems(file:FileRecord,r:MedicalReport,i:Indicator){
 const out=[...reportProblems(file,r),...indicatorProblems(i)];
 if(!isReportReviewed(r))out.push('报告日期与项目完整性尚未人工确认');
 if(!isIndicatorReviewed(i))out.push('指标尚未逐项人工确认');
 const page=file.pages.find(p=>p.pageIndex===i.source.pageIndex);
 if(i.reportId!==r.id||!page||!r.pageIndexes.includes(i.source.pageIndex)||!i.source.textBlockIds.length||i.source.textBlockIds.some(id=>!page.blocks.some(b=>b.id===id)))out.push('原件来源信息不完整');
 return [...new Set(out)];
}
export function approvedIndicators(file:FileRecord){return file.reports.flatMap(r=>r.indicators.filter(i=>releaseProblems(file,r,i).length===0));}
export function qualitySummary(file:FileRecord){
 const all=file.reports.flatMap(r=>r.indicators);
 return {total:all.length,unitWarnings:all.filter(needsUnitReview).length,unreviewed:all.filter(i=>!isIndicatorReviewed(i)).length,suspicious:all.filter(i=>i.warnings.length||validate(i).length).length,releasable:approvedIndicators(file).length,unreviewedReports:file.reports.filter(r=>!isReportReviewed(r)).length};
}

// Inequalities are retained in reviewed exports but never treated as exact plot points.
export function approvedNumericObservations(file:FileRecord){return approvedIndicators(file).filter(i=>i.resultType==='numeric'&&Number.isFinite(i.numericValue)&&!i.comparator);}


// Parsed data can be browsed and charted without manual approval. Structural and
// source checks still prevent malformed results from becoming exact observations.
export function availableIndicators(file:FileRecord){return file.reports.flatMap(r=>{
 if(reportProblems(file,r).length)return [];
 return r.indicators.filter(i=>!indicatorProblems(i).length&&i.reportId===r.id&&r.pageIndexes.includes(i.source.pageIndex)&&i.source.textBlockIds.length>0&&i.source.textBlockIds.every(id=>file.pages.find(p=>p.pageIndex===i.source.pageIndex)?.blocks.some(b=>b.id===id)));
});}
