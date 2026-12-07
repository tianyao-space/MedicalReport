import configuration from '../config/trend-focus.json';
import type {FileRecord,Indicator,MedicalReport} from './types';
import {availableIndicators} from './quality';
import {resolveUnit} from './units';
export interface FocusIndicator {id:string;group:string;name:string;aliases:string[];defaultSelected:boolean;primaryOrder?:number;kind:string;sources:{file:string;sheet:string;cell:string;label:string}[];contextTokens?:string[];ambiguousAliases?:string[];percentage?:boolean;excludeUnit?:string;splitByOriginalName?:boolean}
export const focusIndicators=configuration.indicators as FocusIndicator[];
export const focusGroups=[...new Set(focusIndicators.map(i=>i.group))];
export const defaultFocusIds=focusIndicators.filter(i=>i.defaultSelected).sort((a,b)=>(a.primaryOrder??0)-(b.primaryOrder??0)).map(i=>i.id);
const label=(value:string)=>value.normalize('NFKC').replace(/^[★☆■□●*]+/,'').replace(/\s+/g,'').trim();
function nameKeys(i:Indicator){const original=label(i.originalName),base=original.replace(/\([A-Za-z][A-Za-z0-9:.-]*\)$/,'');return [...new Set([original,base,...(i.standardName?[label(i.standardName)]:[])])];}
function exactFocus(i:Indicator,r:MedicalReport):FocusIndicator|undefined {
 const keys=nameKeys(i),unit=i.standardUnit??resolveUnit(i.rawUnit).standardUnit??i.rawUnit.trim();
 return focusIndicators.find(p=>{
  const aliases=p.aliases.map(label),matched=keys.find(k=>aliases.includes(k));if(!matched)return false;
  if(p.contextTokens&&!p.contextTokens.some(t=>(i.originalName+' '+r.reportName).includes(t)))return false;
  if(p.excludeUnit&&unit===p.excludeUnit)return false;
  if(p.percentage&&unit&&unit!=='%')return false;
  if(p.ambiguousAliases?.map(label).includes(matched)&&unit!=='×10⁹/L')return false;
  return true;
 });
}
export interface FocusNameAssociation {ruleId:string;originalName:string;canonicalName:string;reason:string}
export interface FocusMatch {profile:FocusIndicator;association?:FocusNameAssociation}
// A narrowly scoped template alias, not a global replacement of 入 with λ.
// Require the complete, unique four-row Renji serum free-light-chain panel.
function renjiFreeLightChainAlias(i:Indicator,r:MedicalReport):FocusMatch|undefined {
 if(r.parserId!=='renji'||!r.hospital.includes('仁济')||!r.reportName.includes('游离轻链')||/尿/.test(r.reportName)||i.reportId!==r.id||r.indicators.length!==4)return;
 if(!r.pageIndexes.includes(i.source.pageIndex)||r.indicators.some(row=>row.reportId!==r.id||row.source.pageIndex!==i.source.pageIndex))return;
 const families=[
  {id:'free-kappa',names:['血清游离K轻链','血清游离κ轻链']},
  {id:'free-lambda',names:['血清游离入轻链','血清游离λ轻链']},
  {id:'free-ratio',names:['K/入','κ/入','K/λ','κ/λ']},
  {id:'free-diff',names:['K-入绝对值','κ-入绝对值','K-λ绝对值','κ-λ绝对值']}
 ];
 const rows=families.map(f=>r.indicators.filter(row=>f.names.includes(label(row.originalName))));
 if(rows.some(found=>found.length!==1))return;
 if(rows.slice(0,2).some(found=>resolveUnit(found[0]!.rawUnit).standardUnit!=='mg/L'))return;
 if(rows.slice(2).some(found=>found[0]!.rawUnit.trim()))return;
 const family=families.find(f=>f.names.includes(label(i.originalName)));if(!family)return;
 const profile=focusIndicators.find(p=>p.id===family.id);if(!profile)return;
 return {profile,association:{ruleId:'renji-serum-free-light-chain-v1',originalName:i.originalName,canonicalName:profile.name,reason:'依据仁济医院血清游离轻链完整四项模板关联，原始识别文字与检测值保持不变。'}};
}
export function resolveFocusMatch(i:Indicator,r:MedicalReport):FocusMatch|undefined {
 const profile=exactFocus(i,r);return profile?{profile}:renjiFreeLightChainAlias(i,r);
}
export function matchFocus(i:Indicator,r:MedicalReport):FocusIndicator|undefined{return resolveFocusMatch(i,r)?.profile;}
export function isFocused(i:Indicator,r:MedicalReport,selectedIds:string[]){const found=matchFocus(i,r);return !!found&&selectedIds.includes(found.id);}
export function loadFocusSelection(storage:Pick<Storage,'getItem'>=localStorage){try{const raw=storage.getItem('medical-report-trend-focus-v1');if(raw===null)return [...defaultFocusIds];const ids=JSON.parse(raw);return Array.isArray(ids)?ids.filter((id:unknown)=>typeof id==='string'&&focusIndicators.some(p=>p.id===id)):[...defaultFocusIds];}catch{return [...defaultFocusIds];}}
export function saveFocusSelection(ids:string[],storage:Pick<Storage,'setItem'>=localStorage){storage.setItem('medical-report-trend-focus-v1',JSON.stringify([...new Set(ids)].filter(id=>focusIndicators.some(p=>p.id===id))));}
export interface FocusObservation {fileId:string;indicatorId:string;date:string;rawValue:string;value?:number;comparator?:string;qualitativeSymbol?:string;reference:string;referenceMin?:number;referenceMax?:number;pageIndex:number;rawUnit:string}
export interface FocusSeries {key:string;focusId:string;name:string;unit:string;unitUncertain:boolean;hospital:string;method:string;specimen:string;points:FocusObservation[];events:FocusObservation[]}
// Shared data entry point for the trend page. Workbook historical values are
// not imported here. Only explicitly selected, structurally consistent PDF records enter.
export function buildFocusedSeries(files:FileRecord[],selectedIds=defaultFocusIds):FocusSeries[]{
 const groups=new Map<string,FocusSeries>();
 for(const file of files){const allowed=new Set(availableIndicators(file).map(i=>i.id));for(const report of file.reports){for(const i of report.indicators){
  if(!allowed.has(i.id))continue;const p=matchFocus(i,report);if(!p||!selectedIds.includes(p.id))continue;
  const mappedUnit=i.standardUnit??resolveUnit(i.rawUnit).standardUnit;
  const unit=mappedUnit||i.rawUnit.trim()||'未标注',unitUncertain=!mappedUnit;
  const method=i.measurementMethod??(p.splitByOriginalName?label(i.originalName):'未标注'),specimen=i.specimenType??'未标注';
  const key=JSON.stringify([p.id,unit,report.hospital,method,specimen,...(unitUncertain?[file.id,report.id,i.id]:[])]);
  if(!groups.has(key))groups.set(key,{key,focusId:p.id,name:p.name,unit,unitUncertain,hospital:report.hospital,method,specimen,points:[],events:[]});
  const observation:FocusObservation={fileId:file.id,indicatorId:i.id,date:report.examinationDate!,rawValue:i.rawValue,value:i.numericValue,comparator:i.comparator,qualitativeSymbol:i.qualitativeSymbol,reference:i.rawReferenceRange,referenceMin:i.referenceMin,referenceMax:i.referenceMax,pageIndex:i.source.pageIndex,rawUnit:i.rawUnit};
  const series=groups.get(key)!;
  if(p.kind==='numeric'&&i.resultType==='numeric'&&Number.isFinite(i.numericValue)&&!i.comparator)series.points.push(observation);else series.events.push(observation);
 }}}
 return [...groups.values()].map(s=>({...s,points:s.points.sort((a,b)=>a.date.localeCompare(b.date)),events:s.events.sort((a,b)=>a.date.localeCompare(b.date))}));
}
