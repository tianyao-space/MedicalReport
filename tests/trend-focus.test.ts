import {describe,it,expect} from 'vitest';
import {focusIndicators,defaultFocusIds,matchFocus,buildFocusedSeries,loadFocusSelection,saveFocusSelection,resolveFocusMatch} from '../src/services/trend-focus';
import {refreshDerived,indicatorSnapshot,reportSnapshot} from '../src/services/quality';
import type {FileRecord,Indicator,MedicalReport} from '../src/services/types';
let seq=0;
function observation(name:string,unit:string,raw='1.23',reportName='合成报告'){
 const id=String(++seq),i:Indicator={id:'i'+id,reportId:'r'+id,originalName:name,rawValue:raw,resultType:'unknown',rawUnit:unit,rawReferenceRange:'1-10',rawFlag:'',abnormalStatus:'unknown',confidence:.999,reviewStatus:'pending',source:{pageIndex:0,textBlockIds:['b'+id],bbox:{x:1,y:1,width:20,height:10}},warnings:[]};refreshDerived(i);
 const r:MedicalReport={id:'r'+id,fileId:'f'+id,hospital:'合成医院',reportName,examinationDate:'2026-06-01',pageIndexes:[0],parserId:'synthetic',parserVersion:'test',expectedCount:1,indicators:[i],warnings:[]};
 const f:FileRecord={id:'f'+id,fileName:'synthetic.pdf',fileHash:id,fileSize:1,pageCount:1,importedAt:'2026-06-01',status:'success',pages:[{pageIndex:0,width:100,height:100,method:'text',blocks:[{id:'b'+id,text:raw,confidence:null,pageIndex:0,bbox:i.source.bbox}],ocrMs:0,parseMs:0,regions:[]}],reports:[r],warnings:[],elapsedMs:0,blob:new Blob(),edits:[]};
 function approve(){i.reviewStatus='confirmed';i.reviewedAt='2026-06-01T00:00:00Z';i.reviewedSnapshot=indicatorSnapshot(i);r.reviewedAt='2026-06-01T00:00:00Z';r.reviewedSnapshot=reportSnapshot(r);}
 return {i,r,f,approve};
}
describe('关注范围',()=>{
 it('来自两份工作表的固定范围，并保持来源地址',()=>{expect(focusIndicators).toHaveLength(81);expect(defaultFocusIds).toHaveLength(16);expect(new Set(focusIndicators.map(i=>i.id)).size).toBe(81);expect(focusIndicators.every(i=>i.sources.every(s=>s.cell&&s.sheet&&s.file))).toBe(true);});
 it('默认只关注重点，不自动纳入其他新报告指标',()=>{const {i,r}=observation('乙型肝炎病毒表面抗原','COI');expect(matchFocus(i,r)).toBeUndefined();expect(defaultFocusIds).not.toContain('alt');});
 it('普通轻链与游离轻链不同',()=>{const a=observation('血kap链','g/L'),b=observation('血清游离κ轻链','mg/L');expect(matchFocus(a.i,a.r)?.id).toBe('total-kappa');expect(matchFocus(b.i,b.r)?.id).toBe('free-kappa');});
 it('不把 OCR 汉字入擅自当成 λ 来匹配',()=>{const {i,r}=observation('血清游离入轻链','mg/L');expect(matchFocus(i,r)).toBeUndefined();});
 it('游离比值要求报告上下文，不能混到普通轻链里',()=>{const a=observation('κ/λ','','1.23','普通轻链检查'),b=observation('κ/λ','','1.23','游离轻链检查');expect(matchFocus(a.i,a.r)).toBeUndefined();expect(matchFocus(b.i,b.r)?.id).toBe('free-ratio');});
 it('百分比与绝对值分开',()=>{const a=observation('嗜中性粒细胞百分比','%'),b=observation('嗜中性粒细胞绝对值','x10^9/L');expect(matchFocus(a.i,a.r)?.id).toBe('neut-pct');expect(matchFocus(b.i,b.r)?.id).toBe('neut-abs');});
 it('不能仅凭含糊名称把百分比当作绝对值',()=>{const a=observation('中性粒细胞','%');expect(matchFocus(a.i,a.r)).toBeUndefined();});
 it('M 蛋白百分比与浓度分开',()=>{const a=observation('M蛋白%','%'),b=observation('M蛋白','g/L');expect(matchFocus(a.i,a.r)?.id).toBe('m-pct');expect(matchFocus(b.i,b.r)?.id).toBe('m-mass');});
 it('NT-proBNP 不通过子串匹配混入 BNP',()=>{const {i,r}=observation('NT-proBNP','pg/mL');expect(matchFocus(i,r)).toBeUndefined();});
 it('允许已知缩写但保留 % 语义',()=>{const {i,r}=observation('★白蛋白(ALB)','g/L');expect(matchFocus(i,r)?.id).toBe('alb');const p=observation('清蛋白(%)','%');expect(matchFocus(p.i,p.r)?.id).toBe('ep-alb');});
});
describe('趋势数据入口',()=>{
 it('解析完成后无需人工确认即可进入趋势',()=>{const {f}=observation('血红蛋白','g/L');expect(buildFocusedSeries([f])).toHaveLength(1);});
 it('只有选中的已解析指标进入趋势',()=>{const x=observation('白蛋白','g/L');x.approve();expect(buildFocusedSeries([x.f],['alb'])).toHaveLength(1);expect(buildFocusedSeries([x.f],[])).toHaveLength(0);});
 it('单位不同保持不同序列，不改写数值',()=>{const a=observation('白蛋白','g/L'),b=observation('白蛋白','g/dL');a.approve();b.approve();const series=buildFocusedSeries([a.f,b.f],['alb']);expect(series).toHaveLength(2);expect(series.map(s=>s.points[0]?.value)).toEqual([1.23,1.23]);});
 it('eGFR 计算方法不同不合并',()=>{const a=observation('eGFR-EPI Cr',''),b=observation('eGFR-MDRD','');a.approve();b.approve();expect(buildFocusedSeries([a.f,b.f],['egfr'])).toHaveLength(2);});
 it('保留每次报告自己的参考范围',()=>{const a=observation('白蛋白','g/L'),b=observation('白蛋白','g/L');b.i.rawReferenceRange='2-12';refreshDerived(b.i);a.approve();b.approve();const s=buildFocusedSeries([a.f,b.f],['alb']);expect(s[0]?.points.map(p=>p.reference)).toEqual(['1-10','2-12']);});
 it('零值是真实值，不当作缺失',()=>{const a=observation('白蛋白','g/L','0');a.approve();expect(buildFocusedSeries([a.f],['alb'])[0]?.points[0]?.value).toBe(0);});
 it('带比较符号的阈值仅保留事件，不伪装精确点',()=>{const a=observation('免疫球蛋白G','g/L','<1.23');a.approve();const s=buildFocusedSeries([a.f],['igg'])[0]!;expect(s.points).toHaveLength(0);expect(s.events[0]?.comparator).toBe('<');});
 it('定性尿液结果不强制编码为 0',()=>{const a=observation('尿蛋白','','阴性');a.approve();const s=buildFocusedSeries([a.f],['urine-protein'])[0]!;expect(s.points).toHaveLength(0);expect(s.events[0]?.rawValue).toBe('阴性');});
});
describe('选择设置',()=>{
 it('首次使用 16 项默认',()=>expect(loadFocusSelection({getItem:()=>null})).toEqual(defaultFocusIds));
 it('明确清空后不擅自恢复默认',()=>expect(loadFocusSelection({getItem:()=> '[]'})).toEqual([]));
 it('损坏配置恢复默认',()=>expect(loadFocusSelection({getItem:()=> '{bad'})).toEqual(defaultFocusIds));
 it('只保存本清单里的 ID',()=>{let saved='';saveFocusSelection(['alb','alb','not-listed'],{setItem:(_k,v)=>saved=v});expect(JSON.parse(saved)).toEqual(['alb']);});
});


describe('未明确单位的趋势隔离',()=>{
 it.each(['mmo1/L','','任意单位'])('单位 %s 可保留数值，但不同记录不连线',unit=>{const a=observation('肌酐',unit),b=observation('肌酐',unit);a.approve();b.approve();const s=buildFocusedSeries([a.f,b.f],['creatinine']);expect(s).toHaveLength(2);expect(s.every(v=>v.unitUncertain&&v.points.length===1)).toBe(true);expect(s[0]?.points[0]?.rawUnit).toBe(unit);});
 it('明确等价写法可连接，原始单位仍保留',()=>{const a=observation('肌酐','umol/L'),b=observation('肌酐','μmol/L');a.approve();b.approve();const s=buildFocusedSeries([a.f,b.f],['creatinine']);expect(s).toHaveLength(1);expect(s[0]?.unitUncertain).toBe(false);expect(s[0]?.points.map(v=>v.rawUnit)).toEqual(['umol/L','μmol/L']);});
});

function renjiPanel(){
 const rows=[observation('血清游离K轻链','mg/L','4.50'),observation('血清游离入轻链','mg/L','8.25'),observation('K/入','','0.545'),observation('K-入绝对值','','3.75')];
 const main=rows[0]!;main.r.parserId='renji';main.r.hospital='仁济医院';main.r.reportName='游离轻链测定(血液)+游离轻链测定(其他)';main.r.expectedCount=4;main.r.indicators=rows.map(row=>{row.i.reportId=main.r.id;return row.i;});main.f.pages[0]!.blocks=rows.flatMap(row=>row.f.pages[0]!.blocks);return main;
}
describe('限定模板的游离轻链名称关联',()=>{
 it('完整仁济血清四项模板可关联 λ、比值及绝对差，原文不改写',()=>{const x=renjiPanel(),before=JSON.stringify(x.r);expect(x.r.indicators.map(i=>matchFocus(i,x.r)?.id)).toEqual(['free-kappa','free-lambda','free-ratio','free-diff']);expect(resolveFocusMatch(x.r.indicators[1]!,x.r)?.association).toMatchObject({ruleId:'renji-serum-free-light-chain-v1',originalName:'血清游离入轻链',canonicalName:'血清游离λ轻链'});expect(JSON.stringify(x.r)).toBe(before);const s=buildFocusedSeries([x.f],['free-lambda','free-ratio']);expect(s).toHaveLength(2);expect(s.map(g=>g.points[0]?.rawValue)).toEqual(['8.25','0.545']);});
 it('不将规则应用到其他医院或未知解析器',()=>{const x=renjiPanel();x.r.hospital='其他医院';expect(matchFocus(x.r.indicators[1]!,x.r)).toBeUndefined();x.r.hospital='仁济医院';x.r.parserId='unknown';expect(matchFocus(x.r.indicators[1]!,x.r)).toBeUndefined();});
 it('缺一行时不猜测关联',()=>{const x=renjiPanel(),lambda=x.r.indicators[1]!;x.r.indicators.pop();expect(matchFocus(lambda,x.r)).toBeUndefined();});
 it('重复行导致歧义时不关联',()=>{const x=renjiPanel();x.r.indicators[3]={...x.r.indicators[1]!,id:'duplicate'};expect(matchFocus(x.r.indicators[1]!,x.r)).toBeUndefined();});
 it('不应用到普通轻链或尿液检查',()=>{const x=renjiPanel(),lambda=x.r.indicators[1]!;x.r.reportName='普通轻链测定';expect(matchFocus(lambda,x.r)).toBeUndefined();x.r.reportName='游离轻链测定(尿液)';expect(matchFocus(lambda,x.r)).toBeUndefined();});
 it('轻链浓度单位不符时不关联',()=>{const x=renjiPanel();x.r.indicators[1]!.rawUnit='g/L';expect(matchFocus(x.r.indicators[1]!,x.r)).toBeUndefined();});
 it('比值带有质量浓度单位时不关联',()=>{const x=renjiPanel();x.r.indicators[2]!.rawUnit='mg/L';expect(matchFocus(x.r.indicators[1]!,x.r)).toBeUndefined();});
 it('不同页混合的行不构成该模板',()=>{const x=renjiPanel();x.r.indicators[3]!.source={...x.r.indicators[3]!.source,pageIndex:1};expect(matchFocus(x.r.indicators[1]!,x.r)).toBeUndefined();});
 it('正确的 λ 名称优先采用明确别名，不附加模板推断',()=>{const x=observation('血清游离λ轻链','mg/L');expect(resolveFocusMatch(x.i,x.r)).toMatchObject({profile:{id:'free-lambda'}});expect(resolveFocusMatch(x.i,x.r)?.association).toBeUndefined();});
});
