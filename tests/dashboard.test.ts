import {describe,it,expect} from 'vitest';
import {buildMetricCards,collectDashboardRecords,summarizeFile,metricChange} from '../src/services/dashboard';
import {groupExaminations,examinationOverview} from '../src/services/examination-timeline';
import {availableIndicators} from '../src/services/quality';
import {buildFocusedSeries} from '../src/services/trend-focus';
import {refreshDerived,indicatorSnapshot,reportSnapshot} from '../src/services/quality';
import type {FileRecord,Indicator,MedicalReport} from '../src/services/types';
let serial=0;
function fixture(date:string,raw:string,unit='μmol/L'){
 const id=String(++serial),i:Indicator={id:'i'+id,reportId:'r'+id,originalName:'肌酐',rawValue:raw,rawUnit:unit,rawReferenceRange:'1-100',rawFlag:'',resultType:'unknown',abnormalStatus:'unknown',confidence:.999,reviewStatus:'pending',source:{pageIndex:0,textBlockIds:['b'+id],bbox:{x:1,y:1,width:30,height:20}},warnings:[]};refreshDerived(i);
 const r:MedicalReport={id:'r'+id,fileId:'f'+id,hospital:'合成医院',reportName:'合成报告',examinationDate:date,pageIndexes:[0],parserId:'synthetic',parserVersion:'test',expectedCount:1,indicators:[i],warnings:[]};
 const f:FileRecord={id:'f'+id,fileName:'synthetic.pdf',fileHash:id,fileSize:1,pageCount:1,importedAt:'2026-12-05',status:'success',pages:[{pageIndex:0,width:100,height:100,method:'text',blocks:[{id:'b'+id,text:raw,confidence:null,pageIndex:0,bbox:i.source.bbox}],ocrMs:0,parseMs:0,regions:[]}],reports:[r],warnings:[],elapsedMs:0,blob:new Blob(),edits:[]};
 function approve(){i.reviewStatus='confirmed';i.reviewedAt='now';i.reviewedSnapshot=indicatorSnapshot(i);r.reviewedAt='now';r.reviewedSnapshot=reportSnapshot(r);}
 return {i,r,f,approve};
}
describe('正式首页数据',()=>{
 it('按检查日期选最近结果，而不是按导入顺序，保留原文',()=>{const a=fixture('2026-04-01','99.00'),b=fixture('2026-05-01','<0.20');a.f.importedAt='2026-12-06';const card=buildMetricCards([b.f,a.f],['creatinine'])[0]!;expect(card.latest?.indicator.rawValue).toBe('<0.20');expect(card.latest?.eligible).toBe(true);expect(card.latest?.date).toBe('2026-05-01');expect(card.records).toHaveLength(2);});
 it('最新解析结果直接展示，不要求人工确认',()=>{const a=fixture('2026-04-01','90'),b=fixture('2026-05-01','95');a.approve();const card=buildMetricCards([a.f,b.f],['creatinine'])[0]!;expect(card.latest?.eligible).toBe(true);expect(metricChange(card,buildFocusedSeries([a.f,b.f]))).toBe('+5 μmol/L');});
 it('缺失记录不补 0，清空选择不恢复默认',()=>{const a=fixture('2026-04-01','0');expect(buildMetricCards([a.f],['creatinine','igg'])[1]?.latest).toBeUndefined();expect(buildMetricCards([a.f],[])).toHaveLength(0);});
 it('日期非法不冒充有效检查日期，报告数量统计不依赖关注范围',()=>{const a=fixture('2026-02-30','0');expect(collectDashboardRecords([a.f])[0]?.date).toBeUndefined();expect(summarizeFile(a.f)).toMatchObject({count:1,released:0,pending:1,dateLabel:'检查日期未识别'});});
 it('旧确认状态不影响解析结果展示',()=>{const a=fixture('2026-04-01','90');a.approve();delete a.r.reviewedAt;expect(buildMetricCards([a.f],['creatinine'])[0]?.latest?.eligible).toBe(true);});
 it('同单位已核对结果可以计算变化，零值有效',()=>{const a=fixture('2026-04-01','0'),b=fixture('2026-05-01','2.50');a.approve();b.approve();const card=buildMetricCards([a.f,b.f],['creatinine'])[0]!;expect(metricChange(card,buildFocusedSeries([a.f,b.f]))).toBe('+2.5 μmol/L');});
 it('最新结果单位变化时，不显示另一序列的变化值',()=>{const a=fixture('2026-04-01','80'),b=fixture('2026-05-01','90'),c=fixture('2026-06-01','1.2','mg/dL');[a,b,c].forEach(x=>x.approve());expect(metricChange(buildMetricCards([a.f,b.f,c.f],['creatinine'])[0]!,buildFocusedSeries([a.f,b.f,c.f]))).toBeUndefined();});
 it('相同检查日期的结果不推断先后变化',()=>{const a=fixture('2026-04-01','80'),b=fixture('2026-04-01','90');a.approve();b.approve();expect(metricChange(buildMetricCards([a.f,b.f],['creatinine'])[0]!,buildFocusedSeries([a.f,b.f]))).toBeUndefined();});
});


describe('按检查日期组织明细',()=>{
 it('一份文件的多份检查分别分组，不按导入时间分组',()=>{const a=fixture('2026-04-01','80'),b=fixture('2026-05-01','90');b.r.fileId=a.f.id;b.i.reportId=b.r.id;a.f.reports.push(b.r);a.f.importedAt='2026-12-06';const groups=groupExaminations([a.f]);expect(groups.map(g=>g.key)).toEqual(['2026-05-01','2026-04-01']);expect(groups[0]?.entries[0]?.reportId).toBe(b.r.id);expect(examinationOverview([a.f])).toMatchObject({files:1,reports:2,dates:2,indicators:2});});
 it('不同文件的同日同名检查不合并或丢弃',()=>{const a=fixture('2026-04-01','80'),b=fixture('2026-04-01','90');const groups=groupExaminations([a.f,b.f]);expect(groups).toHaveLength(1);expect(groups[0]?.entries).toHaveLength(2);expect(new Set(groups[0]?.entries.map(e=>e.key)).size).toBe(2);});
 it('非法或缺失日期放入未识别组，不猜测上传日期',()=>{const a=fixture('2026-02-30','80'),b=fixture('2026-04-01','90');const groups=groupExaminations([a.f,b.f]);expect(groups.map(g=>g.key)).toEqual(['2026-04-01','undated']);expect(groups[1]?.label).toBe('日期未识别');});
 it('未解析的文件仍可访问，空库不生成假检查',()=>{const a=fixture('2026-04-01','80');a.f.reports=[];a.f.status='pending';expect(groupExaminations([a.f])[0]?.key).toBe('unparsed');expect(groupExaminations([a.f])[0]?.entries[0]?.reportId).toBeUndefined();expect(groupExaminations([])).toHaveLength(0);});
 it('异常累计只统计原报告标记，不将未知状态当正常或异常',()=>{const a=fixture('2026-04-01','80'),b=fixture('2026-04-01','90');a.i.abnormalStatus='high';expect(examinationOverview([a.f,b.f]).abnormal).toBe(1);expect(groupExaminations([b.f])[0]?.entries[0]?.abnormalCount).toBe(0);});
});
describe('无需人工确认的数据入口',()=>{
 it('无需确认也能使用合法结果，仍阻止小数点不一致',()=>{const a=fixture('2026-04-01','0.85');expect(availableIndicators(a.f)).toHaveLength(1);a.i.numericValue=85;expect(availableIndicators(a.f)).toHaveLength(0);});
 it('不完整来源和非法日期不能进入精确趋势',()=>{const a=fixture('2026-04-01','80');a.i.source.textBlockIds=['missing'];expect(availableIndicators(a.f)).toHaveLength(0);const b=fixture('2026-02-30','80');expect(availableIndicators(b.f)).toHaveLength(0);});
});
