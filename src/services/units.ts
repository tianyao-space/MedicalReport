import type {Indicator,UnitMapping} from './types';
export interface UnitDefinition {display:string;code?:string;aliases:string[];kind:'physical'|'report-label'}
// Case is preserved. Only explicitly listed equivalent spellings are aliases.
// Reference: https://ucum.org/ucum (notably liter l/L and SI prefixes).
export const unitDefinitions:UnitDefinition[]=[
 {display:'μmol/L',code:'umol/L',aliases:['µmol/L','umol/L','μmol/l','µmol/l','umol/l'],kind:'physical'},
 {display:'mmol/L',code:'mmol/L',aliases:['mmol/l'],kind:'physical'},
 {display:'mol/L',code:'mol/L',aliases:['mol/l'],kind:'physical'},
 ...['g/L','g/dL','mg/L','mg/dL','ng/L','ng/mL','pg/mL'].map(display=>({display,code:display,aliases:[display.replace(/L$/,'l')],kind:'physical' as const})),
 {display:'μg/L',code:'ug/L',aliases:['µg/L','ug/L','μg/l','µg/l','ug/l'],kind:'physical'},
 {display:'fL',code:'fL',aliases:['fl'],kind:'physical'},
 {display:'mL',code:'mL',aliases:['ml'],kind:'physical'},
 {display:'pg',code:'pg',aliases:[],kind:'physical'},
 {display:'s',code:'s',aliases:['秒'],kind:'physical'},
 {display:'%',code:'%',aliases:['％'],kind:'physical'},
 {display:'U/L',aliases:['U/l'],kind:'report-label'},
 {display:'IU/L',code:'[iU]/L',aliases:['IU/l'],kind:'report-label'},
 {display:'IU/mL',code:'[iU]/mL',aliases:['IU/ml'],kind:'report-label'},
 {display:'mIU/mL',code:'m[iU]/mL',aliases:['mIU/ml'],kind:'report-label'},
 {display:'×10⁹/L',code:'10*9/L',aliases:['x10^9/L','×10^9/L','10^9/L','10⁹/L','×10⁹/l','x10^9/l','10*9/L'],kind:'physical'},
 {display:'×10¹²/L',code:'10*12/L',aliases:['x10^12/L','×10^12/L','10^12/L','10¹²/L','×10¹²/l','x10^12/l','10*12/L'],kind:'physical'},
 {display:'COI',aliases:[],kind:'report-label'},
 {display:'DDU mg/L',aliases:['DDU mg/l'],kind:'report-label'},
 {display:'/100个白细胞',aliases:[],kind:'report-label'}
];
const key=(s:string)=>s.trim().replace(/[ \t\u3000]/g,'').replace(/／/g,'/');
export function definition(display:string){return unitDefinitions.find(d=>d.display===display);}
const suspected:Record<string,string[]>={f1:['fL'],C0I:['COI'],mmo1L:['mmol/L'],'mmo1/L':['mmol/L'],'Hmol/L':['μmol/L'],'Hmo1/L':['μmol/L'],'μmo1/L':['μmol/L'],'x109/L':['×10⁹/L'],'x1012/L':['×10¹²/L']};
export function resolveUnit(raw:string):UnitMapping {
 if(!raw.trim())return {rawUnit:raw,status:'missing',candidates:[]};
 const target=key(raw),found=unitDefinitions.find(d=>[d.display,...d.aliases].some(a=>key(a)===target));
 if(found)return {rawUnit:raw,status:raw===found.display?'known':'alias',standardUnit:found.display,code:found.code,candidates:[]};
 const candidates=suspected[target];if(candidates)return {rawUnit:raw,status:'suspected-ocr',candidates:[...candidates]};
 return {rawUnit:raw,status:'unknown',candidates:[]};
}
export function hasConfirmedUnit(i:Indicator){const m=i.unitMapping;if(!m||m.rawUnit!==i.rawUnit||!m.confirmedAt)return false;
 if(m.status==='retained')return i.standardUnit===undefined&&i.unitCode===undefined;
 const d=m.standardUnit?definition(m.standardUnit):undefined;
 return m.status==='manual'&&!!d&&i.standardUnit===d.display&&i.unitCode===d.code;
}
export function normalizeIndicatorUnit(i:Indicator){
 if(hasConfirmedUnit(i))return;
 const mapping=resolveUnit(i.rawUnit);i.unitMapping=mapping;i.standardUnit=mapping.standardUnit;i.unitCode=mapping.code;
}
export function needsUnitReview(i:Indicator){return resolveUnit(i.rawUnit).status==='suspected-ocr'&&!hasConfirmedUnit(i);}
export function confirmUnitMapping(i:Indicator,target:string){const d=definition(target);if(!d)throw Error('未知的标准单位');
 const mapping=resolveUnit(i.rawUnit);if(!mapping.candidates.includes(target))throw Error('该单位不是当前识别结果的候选项');
 i.standardUnit=d.display;i.unitCode=d.code;i.unitMapping={rawUnit:i.rawUnit,status:'manual',standardUnit:d.display,code:d.code,candidates:mapping.candidates,confirmedAt:new Date().toISOString()};
 delete i.reviewedAt;delete i.reviewedSnapshot;
}
export function retainRawUnit(i:Indicator){i.standardUnit=undefined;i.unitCode=undefined;i.unitMapping={rawUnit:i.rawUnit,status:'retained',candidates:resolveUnit(i.rawUnit).candidates,confirmedAt:new Date().toISOString()};delete i.reviewedAt;delete i.reviewedSnapshot;}
