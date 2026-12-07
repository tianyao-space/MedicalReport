import type {FileRecord,Indicator,MedicalReport} from './types';
import {focusIndicators,resolveFocusMatch,type FocusIndicator,type FocusNameAssociation} from './trend-focus';
import {availableIndicators,validDate} from './quality';
export interface DashboardRecord {file:FileRecord;report:MedicalReport;indicator:Indicator;focusId:string;eligible:boolean;date?:string;nameAssociation?:FocusNameAssociation}
export interface MetricCard {profile:FocusIndicator;latest?:DashboardRecord;records:DashboardRecord[]}
export function collectDashboardRecords(files:FileRecord[]):DashboardRecord[]{
 const records:DashboardRecord[]=[];
 for(const file of files){const released=new Set(availableIndicators(file).map(i=>i.id));for(const report of file.reports)for(const indicator of report.indicators){const match=resolveFocusMatch(indicator,report);if(match)records.push({file,report,indicator,focusId:match.profile.id,eligible:released.has(indicator.id),date:validDate(report.examinationDate)?report.examinationDate:undefined,nameAssociation:match.association});}}
 return records.sort((a,b)=>(b.date??'').localeCompare(a.date??'')||b.file.importedAt.localeCompare(a.file.importedAt));
}
export function buildMetricCards(files:FileRecord[],selectedIds:string[]):MetricCard[]{
 const records=collectDashboardRecords(files);
 return selectedIds.flatMap(id=>{const profile=focusIndicators.find(p=>p.id===id);if(!profile)return [];const matches=records.filter(r=>r.focusId===id);return [{profile,latest:matches[0],records:matches}];});
}
export function summarizeFile(file:FileRecord){
 const count=file.reports.reduce((n,r)=>n+r.indicators.length,0),released=availableIndicators(file).length;
 const dates=file.reports.map(r=>r.examinationDate).filter((d):d is string=>validDate(d)).sort();
 return {count,released,pending:count-released,dates,dateLabel:dates.length?(dates[0]===dates.at(-1)?dates[0]!:dates[0]+' — '+dates.at(-1)):'检查日期未识别',complete:count>0&&released===count};
}
export function metricChange(card:MetricCard,series:import('./trend-focus').FocusSeries[]):string|undefined{
 const latest=card.latest;if(!latest?.eligible)return;
 const group=series.find(s=>!s.unitUncertain&&s.focusId===card.profile.id&&s.points.some(p=>p.fileId===latest.file.id&&p.indicatorId===latest.indicator.id));if(!group)return;
 const index=group.points.findIndex(p=>p.fileId===latest.file.id&&p.indicatorId===latest.indicator.id),current=group.points[index],prior=group.points[index-1];
 if(!current||!prior||current.date===prior.date||group.points.filter(p=>p.date===current.date).length!==1)return;
 const difference=current.value!-prior.value!;return (difference>0?'+':'')+new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:5}).format(difference)+' '+group.unit;
}
