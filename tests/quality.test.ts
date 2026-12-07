import {describe,it,expect} from 'vitest';
import {structureValue,validate} from '../src/services/parser';
import {refreshDerived,indicatorSnapshot,reportSnapshot,approvedIndicators,approvedNumericObservations,qualitySummary,indicatorProblems} from '../src/services/quality';
import type {FileRecord,Indicator,MedicalReport} from '../src/services/types';
function fixture(raw='8.5'){
 const i:Indicator={id:'i',reportId:'r',originalName:'合成指标',rawValue:raw,...structureValue(raw),rawUnit:'mg/L',rawReferenceRange:'1-10',referenceMin:1,referenceMax:10,rawFlag:'',abnormalStatus:'unknown',confidence:.999,reviewStatus:'pending',source:{pageIndex:0,textBlockIds:['b'],bbox:{x:10,y:10,width:100,height:20}},warnings:[]};
 const r:MedicalReport={id:'r',fileId:'f',hospital:'合成医院',reportName:'合成报告',examinationDate:'2026-06-01',pageIndexes:[0],parserId:'synthetic',parserVersion:'test',expectedCount:1,indicators:[i],warnings:[]};
 const f:FileRecord={id:'f',fileName:'synthetic.pdf',fileHash:'hash',fileSize:1,pageCount:1,importedAt:'2026-06-01',status:'success',pages:[{pageIndex:0,width:200,height:200,method:'text',blocks:[{id:'b',text:raw,pageIndex:0,confidence:null,bbox:i.source.bbox}],ocrMs:0,parseMs:0,regions:[]}],reports:[r],warnings:[],elapsedMs:1,blob:new Blob(),edits:[]};return {i,r,f};
}
function approve(i:Indicator,r:MedicalReport){i.reviewStatus='confirmed';i.reviewedAt='2026-06-01T00:00:00Z';i.reviewedSnapshot=indicatorSnapshot(i);r.reviewedAt='2026-06-01T00:00:00Z';r.reviewedSnapshot=reportSnapshot(r);}
describe('混合数值及括号符号',()=>{
 it.each([['0.20(−)',.2,'-'],['37.10(+) ↑',37.1,'+'],['0.713(+)',.713,'+'],['0.08(-)',.08,'-'],['1.60(-)',1.6,'-'],['≤0.22（±）',.22,'±']] as const)('保留 %s 的真实数值及符号',(raw,value,symbol)=>{const got=structureValue(raw);expect(got).toMatchObject({numericValue:value,qualitativeSymbol:symbol,resultType:'numeric'});if(raw.startsWith('≤'))expect(got).toMatchObject({comparator:'<='});});
 it('局部更新不改变原文，移除不再适用的旧派生符号',()=>{const {i}=fixture('8.5(+)');i.rawValue='9.0';refreshDerived(i);expect(i.rawValue).toBe('9.0');expect(i.numericValue).toBe(9);expect(i.qualitativeSymbol).toBeUndefined();});
 it('不把疑似箭头数字拼成真实检测值',()=>expect(structureValue('0.62 4').resultType).toBe('text'));
 it('严格参考上限不被作为正常值',()=>{const {i}=fixture('10');i.rawReferenceRange='<10';refreshDerived(i);expect(i.calculatedStatus).toBe('high');});
});
describe('人工确认及放行',()=>{
 it('99.9% 置信度也不能自动放行',()=>{const {f}=fixture();expect(approvedIndicators(f)).toHaveLength(0);expect(qualitySummary(f).unreviewed).toBe(1);});
 it('只确认指标，未确认报告日期和完整性仍不可放行',()=>{const {f,i}=fixture();i.reviewStatus='confirmed';i.reviewedAt='now';i.reviewedSnapshot=indicatorSnapshot(i);expect(approvedIndicators(f)).toHaveLength(0);});
 it('两层确认且检查通过时可放行',()=>{const {f,i,r}=fixture();approve(i,r);expect(approvedIndicators(f)).toHaveLength(1);});
 it('确认后改单位，旧确认快照立即失效',()=>{const {f,i,r}=fixture();approve(i,r);i.rawUnit='g/L';expect(approvedIndicators(f)).toHaveLength(0);});
 it('确认后改日期，报告确认立即失效',()=>{const {f,i,r}=fixture();approve(i,r);r.examinationDate='2026-06-02';expect(approvedIndicators(f)).toHaveLength(0);});
 it('已修正状态不等于已经确认',()=>{const {f,i,r}=fixture();approve(i,r);i.reviewStatus='corrected';expect(approvedIndicators(f)).toHaveLength(0);});
 it('项目数量不一致不放行',()=>{const {f,i,r}=fixture();r.expectedCount=2;approve(i,r);expect(approvedIndicators(f)).toHaveLength(0);});
 it('缺失或非法日期不放行',()=>{const {f,i,r}=fixture();r.examinationDate='2026-02-30';approve(i,r);expect(approvedIndicators(f)).toHaveLength(0);});
 it('原件来源缺失不放行',()=>{const {f,i,r}=fixture();i.source.textBlockIds=['missing'];approve(i,r);expect(approvedIndicators(f)).toHaveLength(0);});
 it('解析中和取消的数据不放行',()=>{const {f,i,r}=fixture();approve(i,r);f.status='cancelled';expect(approvedIndicators(f)).toHaveLength(0);});
 it('派生值不一致时确认标记不能绕过检查',()=>{const {f,i,r}=fixture('8.5(+)');i.numericValue=85;approve(i,r);expect(indicatorProblems(i).length).toBeGreaterThan(0);expect(approvedIndicators(f)).toHaveLength(0);});
 it('比较符号丢失时不放行',()=>{const {f,i,r}=fixture('<8.5');delete i.comparator;approve(i,r);expect(approvedIndicators(f)).toHaveLength(0);});
 it('阈值结果可保留，但不作为精确趋势点',()=>{const {f,i,r}=fixture('<8.5');approve(i,r);expect(approvedIndicators(f)).toHaveLength(1);expect(approvedNumericObservations(f)).toHaveLength(0);});
 it('旧版 confirmed 没有确认快照时也不可放行',()=>{const {f,i}=fixture();i.reviewStatus='confirmed';expect(approvedIndicators(f)).toHaveLength(0);});
 it('数字溢出不能进入已核对数据',()=>{const {f,i,r}=fixture('1e999');approve(i,r);expect(approvedIndicators(f)).toHaveLength(0);});
});
describe('新增疑点提示',()=>{
 it.each(['C0I','f1'])('提示 %s 的单位疑点，不修改原文',unit=>{const {i}=fixture();i.rawUnit=unit;expect(validate(i).some(w=>w.includes('单位'))).toBe(true);expect(i.rawUnit).toBe(unit);});
 it.each(['血液1am链','K/入','血清游离入轻链'])('提示 %s 的字符疑点，不自动改写',name=>{const {i}=fixture();i.originalName=name;expect(validate(i).some(w=>w.includes('κ/λ'))).toBe(true);expect(i.originalName).toBe(name);});
});


describe('数值优先、单位疑点独立提示',()=>{
 it.each(['f1','C0I','mmo1/L'])('单位 %s 疑点不单独阻止已核对结果放行',rawUnit=>{const {f,i,r}=fixture();i.rawUnit=rawUnit;refreshDerived(i);approve(i,r);expect(approvedIndicators(f)).toHaveLength(1);expect(qualitySummary(f).unitWarnings).toBe(1);expect(i.rawUnit).toBe(rawUnit);expect(i.standardUnit).toBeUndefined();expect(i.numericValue).toBe(8.5);expect(i.warnings.some(w=>w.includes('单位'))).toBe(true);});
 it('允许单位疑点仍不能跳过人工核对',()=>{const {f,i}=fixture();i.rawUnit='f1';refreshDerived(i);expect(approvedIndicators(f)).toHaveLength(0);});
 it('多个数字片段不能通过确认标记绕过',()=>{const {f,i,r}=fixture('0.62 4');approve(i,r);expect(approvedIndicators(f)).toHaveLength(0);});
 it('原文不是数字时不能伪造趋势数值',()=>{const {f,i,r}=fixture('阴性');i.numericValue=0;i.resultType='numeric';approve(i,r);expect(approvedIndicators(f)).toHaveLength(0);});
 it('单位疑点不能掩盖小数点错误',()=>{const {f,i,r}=fixture('0.85');i.rawUnit='f1';refreshDerived(i);i.numericValue=85;approve(i,r);expect(approvedIndicators(f)).toHaveLength(0);});
});
