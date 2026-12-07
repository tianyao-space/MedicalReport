import {describe,it,expect} from 'vitest';
import {structureValue,reference,parsePage,splitColumnBlocks,examinationDate,validate} from '../src/services/parser';
import type {TextBlock} from '../src/services/types';
let seq=0;
const block=(text:string,x:number,y:number,width=60):TextBlock=>({id:String(seq++),text,confidence:.95,pageIndex:0,bbox:{x,y,width,height:20}});
function table(){return [block('仁济医院',0,0),block('项目',0,100),block('结果',200,100),block('参考区间项目',350,100,150),block('结果',700,100),block('参考区间',850,100,100),block('未知指标甲',0,140),block('<0.19',200,140),block('0-5mg/L',340,140,90),block('未知指标乙',450,140),block('阳性',700,140),block('阴性',850,140),block('备注',0,190)];}
describe('原始值与范围',()=>{
it('保留小于号，不把阈值当作精确值',()=>{expect(structureValue('<0.19')).toEqual({resultType:'numeric',numericValue:.19,comparator:'<'});});
it('分离范围和单位，保留原始医学符号',()=>{expect(reference('2.11–2.52mmol/L')).toMatchObject({referenceMin:2.11,referenceMax:2.52,rawUnit:'mmol/L',rawReferenceRange:'2.11–2.52'});});
it('不猜测被误识为数字的箭头',()=>expect(structureValue('0.62 4')).toEqual({resultType:'text'}));
it('支持定性及描述结果',()=>{expect(structureValue('阴性').resultType).toBe('qualitative');expect(structureValue('未见明显异常').resultType).toBe('text');});
});
describe('版式解析',()=>{
it('合并表头仍按坐标分离双栏，不依赖 OCR 顺序',()=>{const b=table().reverse();const r=parsePage(b,'file',0).report;expect(r.indicators).toHaveLength(2);expect(r.indicators.map(i=>i.rawValue)).toEqual(['<0.19','阳性']);expect(r.indicators[0]?.rawUnit).toBe('mg/L');expect(r.indicators[1]?.originalName).toBe('未知指标乙');});
it('空白右栏不产生假指标',()=>{const b=table().filter(b=>b.bbox.y!==140||b.bbox.x<440);expect(parsePage(b,'file',0).report.indicators).toHaveLength(1);});
it('未知医院保留原文而不强制匹配',()=>{const b=table().filter(b=>b.text!=='仁济医院');const r=parsePage(b,'file',0);expect(r.report.parserId).toBe('unknown');expect(r.report.indicators).toHaveLength(0);expect(b.some(x=>x.text==='未知指标甲')).toBe(true);});
it('报告编号保留字母，避免不同报告被按日期合并',()=>{const b=[...table(),block('No20260527G0910398',800,30)];expect(parsePage(b,'file',0).report.reportNumber).toBe('20260527G0910398');});
});

it('检验日期不能被更早的采样日期覆盖',()=>{const b=[...table(),block('采样：2026-05-27 09:07',0,220),block('检验日期：2026-05-28',0,250)];expect(parsePage(b,'file',0).report.examinationDate).toBe('2026-05-28');});
it('无检验日期时不将采样日期冒充检查日期',()=>{const b=[...table(),block('采样：2026-05-27 09:07',0,220)];expect(parsePage(b,'file',0).report.examinationDate).toBeUndefined();});

it('跨栏合并的参考范围和右侧名称按单位结尾拆分',()=>{
 const b=table().filter(b=>b.bbox.y!==140);
 b.push(block('未知指标甲',0,140),block('2.5',200,140),block('0-5mg/L未知指标乙',340,140,230),block('3.7',700,140),block('0-8mg/L',850,140));
 const result=parsePage(b,'file',0).report.indicators;
 expect(result).toHaveLength(2);expect(result[0]?.rawUnit).toBe('mg/L');expect(result[1]?.originalName).toBe('未知指标乙');expect(result[1]?.rawValue).toBe('3.7');
});
it('跨栏单位后紧接英文缩写时不吞掉名称',()=>{
 const b=[block('项目',0,100),block('项目',500,100),block('0-7μmol/LeGFR-TEST',400,140,220)];
 expect(splitColumnBlocks(b).map(b=>b.text)).toContain('eGFR-TEST');
});
it('保留单位 OCR 错字，不借拆栏擅自改写字符',()=>{
 const b=[block('项目',0,100),block('项目',500,100),block('0-7Hmo1/L★未知',400,140,220)];
 const out=splitColumnBlocks(b);expect(out.map(b=>b.text)).toContain('0-7Hmo1/L');expect(out.map(b=>b.text)).toContain('★未知');
});
it('不把未跨栏的单位文字拆开',()=>{
 const b=[block('项目',0,100),block('项目',500,100),block('0-7mg/L',350,140,90)];expect(splitColumnBlocks(b)).toHaveLength(3);
});

it('合并文字块中名称与数值之间存在空格仍保留真实数值',()=>{
 const b=table().filter(b=>b.bbox.y!==140);b.push(block('很长的未知检测项目AB 12.7',0,140,260),block('0-20mg/L',340,140));
 const i=parsePage(b,'file',0).report.indicators[0]!;expect(i.originalName).toBe('很长的未知检测项目AB');expect(i.rawValue).toBe('12.7');
});
it('左右表头有轻微高度差仍按左栏到右栏排列',()=>{const b=table();b.find(b=>b.text==='参考区间项目')!.bbox.y=96;const i=parsePage(b,'file',0).report.indicators;expect(i.map(i=>i.originalName)).toEqual(['未知指标甲','未知指标乙']);});
it('拒绝不合法日历日期',()=>expect(examinationDate([block('检验日期：2026-02-30',0,0)]).date).toBeUndefined());
it('不同检验日期冲突时不擅自选择其中一个',()=>{const d=examinationDate([block('检验日期：2026-06-01',0,0),block('检验日期：2026-06-02',0,20)]);expect(d.conflict).toBe(true);expect(d.date).toBeUndefined();});
it('同一日期多次出现保留全部来源',()=>{const d=examinationDate([block('检验日期：2026-06-01',0,0),block('检验日期：20260601',0,20)]);expect(d.date).toBe('2026-06-01');expect(d.sourceIds).toHaveLength(2);});
it('打印日期不能作为检验日期',()=>expect(examinationDate([block('打印：2026-06-01',0,0)]).date).toBeUndefined());
it('希腊字母疑似误识别只提示，不修改原始名称',()=>{const i=parsePage([...table().filter(b=>b.bbox.y!==140),block('血清游离入轻链',0,140),block('8.5',200,140),block('1-10mg/L',340,140)],'file',0).report.indicators[0]!;expect(i.originalName).toBe('血清游离入轻链');expect(validate(i).some(w=>w.includes('κ/λ'))).toBe(true);});
it('疑似 f1 单位不自动变为 fl',()=>{const i=parsePage([...table().filter(b=>b.bbox.y!==140),block('未知指标',0,140),block('8.5',200,140),block('1-10f1',340,140)],'file',0).report.indicators[0]!;expect(i.rawUnit).toBe('f1');expect(validate(i).some(w=>w.includes('单位'))).toBe(true);});
