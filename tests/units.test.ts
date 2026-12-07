import {describe,it,expect} from 'vitest';
import {resolveUnit,normalizeIndicatorUnit,confirmUnitMapping,retainRawUnit,needsUnitReview} from '../src/services/units';
import {refreshDerived,indicatorSnapshot} from '../src/services/quality';
import type {Indicator} from '../src/services/types';
function indicator(rawUnit:string):Indicator{return {id:'unit-test',reportId:'report-test',originalName:'合成指标',rawValue:'12.30',numericValue:12.3,resultType:'numeric',rawUnit,rawReferenceRange:'1-20',referenceMin:1,referenceMax:20,rawFlag:'',abnormalStatus:'unknown',confidence:.999,reviewStatus:'pending',source:{pageIndex:0,textBlockIds:['block'],bbox:{x:1,y:1,width:10,height:10}},warnings:[]};}
describe('明确等价写法',()=>{
 it.each(['μmol/L','µmol/L','umol/L','μmol/l'])('%s 仅统一写法，不改变微量级',raw=>expect(resolveUnit(raw)).toMatchObject({standardUnit:'μmol/L',code:'umol/L',candidates:[]}));
 it.each([['ng/ml','ng/mL'],['fl','fL'],['秒','s'],['x10^9/L','×10⁹/L'],['mIU/ml','mIU/mL']] as const)('%s 采用显式别名 %s',(raw,target)=>expect(resolveUnit(raw).standardUnit).toBe(target));
 it('不通用忽略大小写，不能把大写 M 当小写 m',()=>{expect(resolveUnit('Mmol/L').status).toBe('unknown');expect(resolveUnit('Ml').status).toBe('unknown');});
 it('g/L、g/dL、mg/L 保持不同，不做数值换算',()=>{const a=indicator('g/L'),b=indicator('g/dL'),c=indicator('mg/L');[a,b,c].forEach(normalizeIndicatorUnit);expect(new Set([a.standardUnit,b.standardUnit,c.standardUnit]).size).toBe(3);expect([a,b,c].map(i=>i.numericValue)).toEqual([12.3,12.3,12.3]);});
 it('mol 浓度与质量浓度不互相映射',()=>expect(resolveUnit('mmol/L').standardUnit).not.toBe(resolveUnit('mg/L').standardUnit));
 it('U/L 不被擅自等同 IU/L',()=>expect(resolveUnit('U/L').standardUnit).not.toBe(resolveUnit('IU/L').standardUnit));
});
describe('OCR 候选需确认',()=>{
 it.each([['f1','fL'],['C0I','COI'],['mmo1/L','mmol/L'],['Hmo1/L','μmol/L'],['x109/L','×10⁹/L']] as const)('%s 只建议 %s，不自动采用',(raw,target)=>{const i=indicator(raw);normalizeIndicatorUnit(i);expect(i.rawUnit).toBe(raw);expect(i.standardUnit).toBeUndefined();expect(i.unitMapping?.candidates).toContain(target);expect(needsUnitReview(i)).toBe(true);});
 it('采用候选保留原文、数值、参考范围，记录人工选择',()=>{const i=indicator('f1');normalizeIndicatorUnit(i);confirmUnitMapping(i,'fL');refreshDerived(i);expect(i).toMatchObject({rawUnit:'f1',standardUnit:'fL',unitCode:'fL',rawValue:'12.30',numericValue:12.3,rawReferenceRange:'1-20'});expect(i.unitMapping?.status).toBe('manual');expect(i.unitMapping?.confirmedAt).toBeTruthy();expect(needsUnitReview(i)).toBe(false);});
 it('修改原始单位后，原映射不能沿用',()=>{const i=indicator('f1');confirmUnitMapping(i,'fL');i.rawUnit='C0I';normalizeIndicatorUnit(i);expect(i.standardUnit).toBeUndefined();expect(i.unitMapping?.candidates).toEqual(['COI']);});
 it('不允许将候选强行设为不相关单位',()=>expect(()=>confirmUnitMapping(indicator('f1'),'mg/L')).toThrow());
 it('原件确实如此时可以明确保留，不伪造标准代码',()=>{const i=indicator('C0I');retainRawUnit(i);refreshDerived(i);expect(i.rawUnit).toBe('C0I');expect(i.standardUnit).toBeUndefined();expect(i.unitCode).toBeUndefined();expect(i.unitMapping?.status).toBe('retained');expect(needsUnitReview(i)).toBe(false);});
 it('人工单位映射变化会使旧确认快照失效',()=>{const i=indicator('f1');normalizeIndicatorUnit(i);const before=indicatorSnapshot(i);confirmUnitMapping(i,'fL');expect(indicatorSnapshot(i)).not.toBe(before);});
 it('空单位不强行补成无量纲 1',()=>expect(resolveUnit('').status).toBe('missing'));
 it('未知单位保留原样，不静默丢弃',()=>{const i=indicator('新检测单位/任意');normalizeIndicatorUnit(i);expect(i.rawUnit).toBe('新检测单位/任意');expect(i.unitMapping?.status).toBe('unknown');});
 it('COI 是报告标签，不虚构 UCUM 编码或跨试剂转换',()=>{expect(resolveUnit('COI').standardUnit).toBe('COI');expect(resolveUnit('COI').code).toBeUndefined();});
});
