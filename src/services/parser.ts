import {normalizeIndicatorUnit,hasConfirmedUnit} from './units';
import {standardizeName} from './dictionary';
import type {Box,TextBlock,Indicator,MedicalReport,Flag} from './types';
const mid=(b:TextBlock)=>b.bbox.y+b.bbox.height/2;
const norm=(s:string)=>s.normalize('NFKC').replace(/[−–—]/g,'-').trim();
export function union(blocks:TextBlock[]):Box {const x=Math.min(...blocks.map(b=>b.bbox.x)),y=Math.min(...blocks.map(b=>b.bbox.y));return {x,y,width:Math.max(...blocks.map(b=>b.bbox.x+b.bbox.width))-x,height:Math.max(...blocks.map(b=>b.bbox.y+b.bbox.height))-y};}
export function structureValue(raw:string){
 const s=norm(raw).replace(/[↑↓]/g,'').trim();const match=s.match(/^(<=|>=|<|>|=|≤|≥)?\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(?:\(\s*([+±-])\s*\))?$/);
 if(match)return {resultType:'numeric' as const,numericValue:Number(match[2]),comparator:match[1]?.replace('≤','<=').replace('≥','>='),...(match[3]?{qualitativeSymbol:match[3] as '+'|'-'|'±'}:{})};
 return {resultType:/阴性|阳性|negative|positive/i.test(s)?'qualitative' as const:s?'text' as const:'unknown' as const};
}
export function reference(raw:string){
 const s=norm(raw);const m=s.match(/^\s*([+-]?\d+(?:\.\d+)?)\s*[-~～]\s*([+-]?\d+(?:\.\d+)?)/);
 if(m)return {referenceMin:Number(m[1]),referenceMax:Number(m[2]),rawReferenceRange:raw.slice(0,m[0].length).trim(),rawUnit:raw.slice(m[0].length).trim()};
 const one=s.match(/^(<|>|≤|≥|<=|>=)\s*(\d+(?:\.\d+)?)/);
 if(one)return {referenceMin:one[1].startsWith('>')||one[1]==='≥'?Number(one[2]):undefined,referenceMax:one[1].startsWith('<')||one[1]==='≤'?Number(one[2]):undefined,rawReferenceRange:raw.slice(0,one[0].length).trim(),rawUnit:raw.slice(one[0].length).trim()};
 if(/^(?:%|(?:[μµu]?mol|mmol|mg|g|U|ng|pg|mL|fL|fl|pg|秒)(?:\/[A-Za-z]+)?)$/.test(s))return {rawReferenceRange:'',rawUnit:raw};
 return {rawReferenceRange:raw,rawUnit:''};
}
export function validate(i:Indicator):string[]{const w:string[]=[];
 if(!i.originalName.trim())w.push('缺少指标名称');if(!i.rawValue.trim())w.push('缺少检测结果');
 if((/链|带|绝对值/.test(i.originalName)||/^[κK]\s*[/：:]\s*[λ入]$/.test(i.originalName))&&/[入K]|1am/.test(i.originalName))w.push('名称可能混淆拉丁字母与 κ/λ，请对照原件核对');
 if(i.resultType==='text'&&/^[\d.\s]+$/.test(i.rawValue))w.push('数值含多个片段，可能混入异常标识');
 if(i.numericValue!==undefined&&!Number.isFinite(i.numericValue))w.push('数值不是有限数');
 if(i.confidence!==null&&i.confidence<0.9)w.push('OCR 置信度低于 90%');
 if(i.referenceMin!==undefined&&i.referenceMax!==undefined&&i.referenceMin>i.referenceMax)w.push('参考区间上下限倒置');
 if(i.rawUnit&&!hasConfirmedUnit(i)&&/[H]|mo1|^f1$|^C0I$|[?？]/.test(i.rawUnit.trim()))w.push('单位存在疑似 OCR 错字');
 if(i.calculatedStatus&&i.abnormalStatus!=='unknown'&&i.calculatedStatus!==i.abnormalStatus)w.push('原报告标识与参考范围计算不一致');
 return w;}
// Split only text physically crossing a table divider, with an explicit unit
// ending on the left and observed name text on the right. No indicator dictionary
// or expected sample values participate in this reconstruction.
export function splitColumnBlocks(blocks:TextBlock[]):TextBlock[]{
 const titles=blocks.filter(b=>/^(项目|检验项目|检测项目)$/.test(norm(b.text)));
 return blocks.flatMap(b=>{
  if(!/^\s*[<>≤≥]?\s*\d/.test(b.text))return [b];
  const boundary=titles.find(t=>t.bbox.x>b.bbox.x&&t.bbox.x<b.bbox.x+b.bbox.width&&mid(b)>mid(t)+t.bbox.height);
  if(!boundary)return [b];
  const match=b.text.match(/^(.+?(?:\/(?:mL|ml|dL|dl|L|l)|%))\s*([★☆■□●*]?(?:[\u4e00-\u9fffA-Za-zκλβγα]).*)$/);
  if(!match)return [b];
  const x=boundary.bbox.x-boundary.bbox.height*.15;
  if(x<=b.bbox.x||x>=b.bbox.x+b.bbox.width)return [b];
  return [{...b,text:match[1]!,bbox:{...b.bbox,width:x-b.bbox.x}},{...b,text:match[2]!,bbox:{...b.bbox,x,width:b.bbox.x+b.bbox.width-x}}];
 });
}
export function examinationDate(blocks:TextBlock[]):{date?:string;sourceIds:string[];conflict:boolean}{
 const values=new Map<string,string[]>();
 for(const b of blocks){for(const m of b.text.matchAll(/检验日期[：:\s]*(20\d{2})[-年/]?(\d{2})[-月/]?(\d{2})/g)){
 const y=Number(m[1]),month=Number(m[2]),day=Number(m[3]),d=new Date(Date.UTC(y,month-1,day));
 if(d.getUTCFullYear()!==y||d.getUTCMonth()!==month-1||d.getUTCDate()!==day)continue;
 const value=`${m[1]}-${m[2]}-${m[3]}`;values.set(value,[...(values.get(value)??[]),b.id]);
 }}
 if(values.size!==1)return {sourceIds:[],conflict:values.size>1};
 const [date,sourceIds]=[...values][0]!;return {date,sourceIds,conflict:false};
}
export interface ReportParser {id:string;version:string;detect(blocks:TextBlock[]):boolean;parse(blocks:TextBlock[],fileId:string,pageIndex:number):{report:MedicalReport;regions:Box[]}}
export const renji:ReportParser={id:'renji',version:'0.2.1',detect:blocks=>blocks.some(b=>/仁济医院/.test(b.text)),parse(blocks,fileId,pageIndex){
 // OCR may merge the left reference header and the right project header.
 const expanded=blocks.flatMap(b=>{const text=norm(b.text).replace(/[|｜]/g,'');if(/^参考(?:区间|范围|值)项目$/.test(text)){const split=text.length-2,ratio=split/text.length;return [{...b,text:text.slice(0,split),bbox:{...b.bbox,width:b.bbox.width*ratio}},{...b,text:'项目',bbox:{...b.bbox,x:b.bbox.x+b.bbox.width*ratio,width:b.bbox.width*(1-ratio)}}];}return [b];});
 const sorted=splitColumnBlocks(expanded).sort((a,b)=>mid(a)-mid(b)||a.bbox.x-b.bbox.x);
 const titles=sorted.filter(b=>/^(项目|检验项目|检测项目)$/.test(norm(b.text))).sort((a,b)=>Math.abs(mid(a)-mid(b))<Math.min(a.bbox.height,b.bbox.height)*.8?a.bbox.x-b.bbox.x:mid(a)-mid(b));
 const report:MedicalReport={id:crypto.randomUUID(),fileId,hospital:'上海交通大学医学院附属仁济医院',reportName:'检验报告',pageIndexes:[pageIndex],parserId:'renji',parserVersion:this.version,indicators:[],warnings:[]};
 const full=sorted.map(b=>b.text).join(' '),date=examinationDate(blocks);
 if(date.date){report.examinationDate=date.date;report.dateSource={pageIndex,textBlockIds:date.sourceIds,method:'primary'};}else report.warnings.push(date.conflict?'检验日期识别冲突，请核对':'检查日期未可靠识别');
 for(const [field,label] of [['sampleTime','采样'],['reportTime','报告'],['printTime','打印']] as const){const m=full.match(new RegExp(label+'[：:\\s]*(20\\d{2})[-年/]?(\\d{2})[-月/]?(\\d{2})[ \\s]*(\\d{2})[：:](\\d{2})'));if(m)report[field]=`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;}
 const titleBlock=sorted.find(b=>/^申请[：:]/.test(b.text));if(titleBlock)report.reportName=titleBlock.text.replace(/^申请[：:]\s*/,'')||report.reportName;
 const num=full.match(/(?:No|NO|报告号)[.：:\s]*([0-9][A-Za-z0-9]{9,})/);if(num)report.reportNumber=num[1];
 const count=full.match(/共\s*(\d+)\s*项/);if(count)report.expectedCount=Number(count[1]);
 const regions:Box[]=[];
 if(!titles.length)report.warnings.push('未找到可靠表头，保留文字块待适配');
 for(const title of titles){
 const headerY=mid(title),sameHeaders=titles.filter(b=>Math.abs(mid(b)-headerY)<title.bbox.height);
 const next=sameHeaders.filter(b=>b.bbox.x>title.bbox.x+title.bbox.width).sort((a,b)=>a.bbox.x-b.bbox.x)[0];
 const left=title.bbox.x-title.bbox.height/2,right=next?next.bbox.x-title.bbox.height/2:Infinity;
 const headers=sorted.filter(b=>Math.abs(mid(b)-headerY)<title.bbox.height*.8&&b.bbox.x>=left&&b.bbox.x<right);
 const resultHeader=headers.find(b=>/结果|测定值/.test(b.text)),refHeader=headers.find(b=>/参考/.test(b.text)),unitHeader=headers.find(b=>/^单位$/.test(norm(b.text)));
 if(!resultHeader){report.warnings.push('表头缺少结果列');continue;}
 const stop=sorted.find(b=>mid(b)>headerY+title.bbox.height&&/^(备注|采样|收样|检验日期|报告时间|打印|审核|检验者|请妥善)/.test(b.text));
 const bottom=stop?.bbox.y??Infinity;
 const candidates=sorted.filter(b=>mid(b)>headerY+title.bbox.height*.7&&mid(b)<bottom&&b.bbox.x>=left&&b.bbox.x<right);
 if(!candidates.length)continue;
 const group:TextBlock[][]=[];
 for(const b of candidates){const row=group.find(g=>Math.abs(mid(g[0]!)-mid(b))<Math.min(g[0]!.bbox.height,b.bbox.height)*.55);if(row)row.push(b);else group.push([b]);}
 const resultStart=resultHeader.bbox.x-title.bbox.height*1.8;
 const refStart=refHeader?(resultHeader.bbox.x+resultHeader.bbox.width/2+refHeader.bbox.x+refHeader.bbox.width/2)/2:Infinity;
 const columns=[{key:'name',x:left},{key:'result',x:resultStart},...(refHeader?[{key:'ref',x:Math.max(refStart,resultHeader.bbox.x+resultHeader.bbox.width+title.bbox.height*.5)}]:[]),...(unitHeader?[{key:'unit',x:unitHeader.bbox.x-title.bbox.height}]:[])].sort((a,b)=>a.x-b.x);
 for(const row of group){const cells:Record<string,TextBlock[]>={name:[],result:[],ref:[],unit:[]};
 for(const b of row){const x=b.bbox.x+b.bbox.width*.25;const col=[...columns].reverse().find(c=>x>=c.x);if(col)cells[col.key]!.push(b);}
 const join=(key:string)=>cells[key]!.sort((a,b)=>a.bbox.x-b.bbox.x).map(b=>b.text).join(' ');
 let crossed=false;
 if(!cells.result!.length&&cells.name!.length>1){cells.name!.sort((a,b)=>a.bbox.x-b.bbox.x);const first=cells.name![0]!,second=cells.name![1]!;if(second.bbox.x>first.bbox.x+first.bbox.width+first.bbox.height*.5&&/[\u4e00-\u9fff]/.test(second.text)){cells.result=cells.name!.slice(1);cells.name=[first];crossed=true;}}
 let name=join('name'),value=join('result');let merged=false;
 if(!value&&cells.name!.length===1){const b=cells.name![0]!,m=b.text.match(/^(.*[A-Za-z\u4e00-\u9fff])\s*((?:[<>≤≥])?[+-]?\d+(?:\.\d+)?(?:[↑↓])?)$/);if(m&&b.bbox.x+b.bbox.width>resultHeader.bbox.x+resultHeader.bbox.width*.5){name=m[1]!.trim();value=m[2]!;merged=true;}}
if(!name&&!value)continue;
 if(!name&&report.indicators.length&&/[\u4e00-\u9fff]/.test(value)){report.warnings.push('存在无名称的文字行，需核对多行结果');}
 const range=reference(join('ref')),str=structureValue(value),flag=value.match(/[↑↓]/)?.[0]??'';
 const abnormalStatus:Flag=flag==='↑'?'high':flag==='↓'?'low':/阳性|positive/i.test(value)?'abnormal':'unknown';
 const i:Indicator={id:crypto.randomUUID(),reportId:report.id,originalName:name,standardName:standardizeName(name),abbreviation:name.match(/[（(]([^()（）]+)[)）]/)?.[1],rawValue:value,...str,...range,rawUnit:join('unit')||range.rawUnit,rawFlag:flag,abnormalStatus,confidence:row.some(b=>b.confidence!==null)?Math.min(...row.map(b=>b.confidence??1)):null,reviewStatus:'pending',source:{pageIndex,textBlockIds:row.map(b=>b.id),bbox:union(row)},warnings:[]};
 if(i.numericValue!==undefined&&!i.comparator&&(i.referenceMin!==undefined||i.referenceMax!==undefined)){i.calculatedStatus=i.referenceMin!==undefined&&i.numericValue<i.referenceMin?'low':i.referenceMax!==undefined&&i.numericValue>i.referenceMax?'high':'normal';}
 normalizeIndicatorUnit(i);i.warnings=validate(i);if(merged)i.warnings.push('名称和结果来自同一文字块，请核对拆分');if(crossed)i.warnings.push('文字描述跨越结果列边界，请对照原件核对');report.indicators.push(i);
 }
 regions.push(union(candidates));
 }
 if(report.expectedCount!==undefined&&report.expectedCount!==report.indicators.length)report.warnings.push(`原报告标注 ${report.expectedCount} 项，提取 ${report.indicators.length} 项`);
 return {report,regions};
}};
export const parsers:ReportParser[]=[renji];
export function parsePage(blocks:TextBlock[],fileId:string,pageIndex:number,forced=false){const parser=forced?renji:parsers.find(p=>p.detect(blocks));if(parser)return parser.parse(blocks,fileId,pageIndex);return {regions:[],report:{id:crypto.randomUUID(),fileId,hospital:'未知医院',reportName:'待适配报告',pageIndexes:[pageIndex],parserId:'unknown',parserVersion:'0',indicators:[],warnings:['未匹配已知医院模板；原始文字已保留']} satisfies MedicalReport};}
