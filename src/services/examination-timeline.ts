import type {FileRecord,MedicalReport} from './types';
import {validDate,availableIndicators} from './quality';
export interface ExaminationEntry {key:string;fileId:string;reportId?:string;title:string;fileName:string;date?:string;pageIndexes:number[];indicatorCount:number;abnormalCount:number;availableCount:number;status:FileRecord['status']}
export interface ExaminationGroup {key:string;label:string;entries:ExaminationEntry[]}
export function examinationKey(fileId:string,reportId?:string){return fileId+':'+(reportId??'unparsed');}
export function groupExaminations(files:FileRecord[]):ExaminationGroup[]{
 const groups=new Map<string,ExaminationGroup>();
 for(const file of files){const available=new Set(availableIndicators(file).map(i=>i.id));
  const reports:(MedicalReport|undefined)[]=file.reports.length?file.reports:[undefined];
  for(const report of reports){
   const date=validDate(report?.examinationDate)?report!.examinationDate:undefined;
   const key=date??(report?'undated':'unparsed'),label=date??(report?'日期未识别':'等待解析');
   if(!groups.has(key))groups.set(key,{key,label,entries:[]});
   const indicators=report?.indicators??[];
   groups.get(key)!.entries.push({key:examinationKey(file.id,report?.id),fileId:file.id,reportId:report?.id,title:report?.reportName.trim()||file.fileName,fileName:file.fileName,date,pageIndexes:report?.pageIndexes??[],indicatorCount:indicators.length,abnormalCount:indicators.filter(i=>['high','low','abnormal'].includes(i.abnormalStatus)).length,availableCount:indicators.filter(i=>available.has(i.id)).length,status:file.status});
  }
 }
 return [...groups.values()].sort((a,b)=>{const ad=validDate(a.key),bd=validDate(b.key);if(ad!==bd)return ad?-1:1;if(ad)return b.key.localeCompare(a.key);return a.key==='undated'?-1:b.key==='undated'?1:0;});
}
export function examinationOverview(files:FileRecord[]){
 const reports=files.flatMap(f=>f.reports),indicators=reports.flatMap(r=>r.indicators);
 return {files:files.length,reports:reports.length,dates:new Set(reports.map(r=>r.examinationDate).filter(d=>validDate(d))).size,indicators:indicators.length,abnormal:indicators.filter(i=>['high','low','abnormal'].includes(i.abnormalStatus)).length};
}
