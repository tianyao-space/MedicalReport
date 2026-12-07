<script setup lang="ts">
import {computed,onMounted,onBeforeUnmount,ref,watch,toRaw,nextTick} from 'vue';
import {storeToRefs} from 'pinia';
import {ElButton,ElTag,ElDialog,ElInput,ElSelect,ElOption,ElCheckbox} from 'element-plus';
import 'element-plus/dist/index.css';
import './style.css';
import './dashboard.css';
import Dashboard from './components/Dashboard.vue';
import AppIcon from './components/AppIcon.vue';
import OcrWarningBadge from './components/OcrWarningBadge.vue';
import {indicatorWarningFields} from './components/indicatorWarningFields';
import ExaminationTimeline from './components/ExaminationTimeline.vue';
import ExaminationDetail from './components/ExaminationDetail.vue';
import {examinationKey,type ExaminationEntry} from './services/examination-timeline';
import './reference-layout.css';
import {ensureFileBlob} from './services/storage';
import {openPdf,readPage} from './services/pdf';
import {focusIndicators,focusGroups,defaultFocusIds,isFocused} from './services/trend-focus';
import {confirmUnitMapping,retainRawUnit,normalizeIndicatorUnit} from './services/units';
import {availableIndicators} from './services/quality';
import type {FileRecord,Indicator} from './services/types';
import {useReportsStore} from './stores/reports';

const store=useReportsStore();
const {files,selectedId,busy,error,notice,storageDirectory,storageReady,ocrModel,forced,selectedFocus,current,indicators,abnormal}=storeToRefs(store);
const {abortRun,remove,clear,toggleFocus,updateChecks,deleteIndicator,updateReportMeta}=store;
type AppView='overview'|'trends'|'reports'|'review'|'examination';
const readView=():AppView=>{const key=window.location.hash.slice(1);return ['overview','trends','reports','review','examination'].includes(key)?key as AppView:'overview';};
const view=ref<AppView>(readView()),activeFocus=ref('');
const selectedExamination=ref<{fileId:string;reportId:string}|null>(null);
const examinationFile=computed(()=>files.value.find(f=>f.id===selectedExamination.value?.fileId));
const examinationReport=computed(()=>examinationFile.value?.reports.find(r=>r.id===selectedExamination.value?.reportId));
function openExamination(entry:ExaminationEntry){if(!entry.reportId){openReport(entry.fileId);return;}selectedExamination.value={fileId:entry.fileId,reportId:entry.reportId};view.value='examination';}
function openOriginal(fileId:string,index:number){openReport(fileId);if(selectedId.value===fileId){pageIndex.value=index;mobilePanel.value='preview';}}
watch(view,value=>{if(window.location.hash!=='#'+value)window.location.hash=value;});
let overviewScroll=0;
watch(view,async(next,previous)=>{const content=document.querySelector<HTMLElement>('.content-shell');if(!content)return;if(previous==='overview')overviewScroll=content.scrollTop;await nextTick();content.scrollTop=next==='overview'?overviewScroll:0;});
const syncView=()=>view.value=readView();window.addEventListener('hashchange',syncView);
function navigate(value:AppView){view.value=value;}
function openTrend(id:string){activeFocus.value=id;view.value='trends';}
function openReport(id:string){if(busy.value&&id!==selectedId.value){notice.value='正在解析当前报告，请等待完成或停止后切换。';return;}const file=files.value.find(f=>f.id===id);if(file){select(file);view.value='review';tab.value='indicators';}}
async function openSource(fileId:string,indicatorId:string){openReport(fileId);if(selectedId.value!==fileId)return;const i=indicators.value.find(i=>i.id===indicatorId);if(i){filter.value='all';mobilePanel.value='preview';await nextTick();await locate(i);}}
const mobilePanel=ref('preview');
const focusSettings=ref(false);
const pageIndex=ref(0),tab=ref('indicators'),overlay=ref('none'),filter=ref('all'),zoom=ref(100),settings=ref(false);
const preview=ref(''),previewWidth=ref(1),previewHeight=ref(1),focused=ref('');
const input=ref<HTMLInputElement>(),viewer=ref<HTMLElement>();
let previewTicket=0;
const shown=computed(()=>indicators.value.filter(i=>filter.value==='focused'?!!current.value?.reports.some(r=>r.id===i.reportId&&isFocused(i,r,selectedFocus.value)):filter.value==='abnormal'?['high','low','abnormal'].includes(i.abnormalStatus):true));
const currentPage=computed(()=>current.value?.pages.find(p=>p.pageIndex===pageIndex.value));
const warnings=computed(()=>[...(current.value?.warnings??[]),...(current.value?.reports.flatMap(r=>r.warnings.map(w=>`第 ${r.pageIndexes.map(x=>x+1).join('、')} 页：${w}`))??[])]);
const labels:Record<string,string>={pending:'待解析',processing:'解析中',success:'已解析',partial:'已解析',failed:'失败',cancelled:'已取消',normal:'正常',high:'偏高',low:'偏低',abnormal:'异常',unknown:'未知',confirmed:'已确认',corrected:'已修正'};
onMounted(async()=>{
 if(await store.init()&&view.value==='examination')view.value='overview';
});
async function addFiles(list:FileList|File[]|null){
 if(!list||busy.value||!storageReady.value)return;
 const added=await store.addFiles(list);
 if(input.value)input.value.value='';
 if(added.length){
  view.value='review';
  await run(false,added);
 }
}
function resetPreviewPosition(){pageIndex.value=0;focused.value='';}
function select(f:FileRecord){store.selectFile(f.id);resetPreviewPosition();}
watch(()=>current.value?.status==='processing'?current.value:undefined,f=>{
 if(f)resetPreviewPosition();
},{flush:'sync'});
async function run(batch=false,providedTargets?:FileRecord[]){
 if(busy.value)return;
 const processing=store.run(batch,providedTargets);
 if(!busy.value)return processing;
 try{await processing;}
 finally{await refreshPreview();}
}
async function refreshPreview(){const ticket=++previewTicket,f=current.value;preview.value='';if(!f)return;let pdf:Awaited<ReturnType<typeof openPdf>>|undefined;try{const blob=await ensureFileBlob(f);if(ticket!==previewTicket)return;pdf=await openPdf(new File([blob],f.fileName));if(ticket!==previewTicket)return;f.pageCount=pdf.numPages;pageIndex.value=Math.min(pageIndex.value,pdf.numPages-1);const p=await readPage(pdf,pageIndex.value,1.5);if(ticket===previewTicket){preview.value=p.canvas.toDataURL();previewWidth.value=p.width;previewHeight.value=p.height;}p.canvas.width=0;p.canvas.height=0;}catch(e){if(ticket===previewTicket)error.value='预览失败：'+String(e);}finally{await pdf?.dispose();}}
watch([selectedId,pageIndex],refreshPreview);
onBeforeUnmount(()=>{window.removeEventListener('hashchange',syncView);abortRun();previewTicket++;});
const boxes=computed(()=>overlay.value==='ocr'?(currentPage.value?.blocks.map(b=>({id:b.id,text:b.text,bbox:b.bbox}))??[]):overlay.value==='regions'?(currentPage.value?.regions.map((b,i)=>({id:String(i),text:'表格区域',bbox:b}))??[]):overlay.value==='indicators'?indicators.value.filter(i=>i.source.pageIndex===pageIndex.value).map(i=>({id:i.id,text:i.originalName,bbox:i.source.bbox})):[]);
function boxStyle(b:{x:number;y:number;width:number;height:number}){const w=currentPage.value?.width??previewWidth.value,h=currentPage.value?.height??previewHeight.value;return {left:b.x/w*100+'%',top:b.y/h*100+'%',width:b.width/w*100+'%',height:b.height/h*100+'%'};}
async function locate(i:Indicator){pageIndex.value=i.source.pageIndex;focused.value=i.id;overlay.value='indicators';await nextTick();viewer.value?.querySelector(`[data-id="${i.id}"]`)?.scrollIntoView({block:'center',behavior:'smooth'});}
function download(data:unknown,name:string){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function exportJson(){if(!current.value)return;const {blob,...f}=toRaw(current.value);download({schemaVersion:2,dataScope:'parsed',chartableIndicatorCount:availableIndicators(current.value).length,...f},current.value.fileName+'.json');}
const edit=ref<Indicator|null>(null),before=ref<Indicator|null>(null),editOpen=ref(false),editReport=ref('');
function startEdit(i:Indicator){before.value=JSON.parse(JSON.stringify(i));edit.value=JSON.parse(JSON.stringify(i));normalizeIndicatorUnit(edit.value!);editReport.value=i.reportId;editOpen.value=true;}
function addIndicator(){if(!current.value?.reports.length)return;const r=current.value.reports.find(r=>r.pageIndexes.includes(pageIndex.value))??current.value.reports[0]!;const i:Indicator={id:crypto.randomUUID(),reportId:r.id,originalName:'',rawValue:'',rawUnit:'',rawReferenceRange:'',rawFlag:'',resultType:'unknown',abnormalStatus:'unknown',confidence:null,reviewStatus:'pending',source:{pageIndex:pageIndex.value,textBlockIds:[],bbox:{x:0,y:0,width:0,height:0}},warnings:['人工新增，尚未关联识别区域']};before.value=null;edit.value=i;editReport.value=r.id;editOpen.value=true;}
async function commitEdit(){
 if(!edit.value)return;
 const saved=store.commitIndicatorEdit(editReport.value,edit.value,before.value);
 if(!saved)return;
 editOpen.value=false;
 await saved;
}
</script>

<template>
<div class="application">
<div class="main-nav"><button class="brand" aria-label="返回健康概览" @click="navigate('overview')"><span class="brand-symbol">✚</span><span>愈见<small>个人健康档案</small></span></button><nav aria-label="主要导航"><button v-for="item in [{id:'overview',label:'健康概览',icon:'overview'},{id:'trends',label:'指标趋势',icon:'trend'},{id:'reports',label:'我的报告',icon:'reports'},{id:'review',label:'原件与编辑',icon:'review'}]" :key="item.id" :class="{active:view===item.id||(view==='examination'&&item.id==='reports')}" :aria-current="view===item.id||(view==='examination'&&item.id==='reports')?'page':undefined" @click="navigate(item.id as AppView)"><AppIcon :name="item.icon"/><span>{{item.label}}</span></button></nav><div class="nav-bottom"><AppIcon name="shield" :size="18"/><span>数据保存在本机<small>每一份记录，都有迹可循</small></span></div></div>
<div class="application-body" :class="{'with-timeline':view!=='review'}"><ExaminationTimeline v-if="view!=='review'" :files="files" :ready="storageReady" :busy="busy" :selected-key="selectedExamination&&view==='examination'?examinationKey(selectedExamination.fileId,selectedExamination.reportId):''" @select="openExamination" @upload="input?.click()"/><main class="content-shell"><input ref="input" type="file" multiple accept="application/pdf,.pdf" hidden @change="addFiles(($event.target as HTMLInputElement).files)">
<div v-if="error" class="banner error" role="alert">{{error}} <button @click="error=''">关闭</button></div><div v-if="notice" class="banner">{{notice}} <button @click="notice=''">关闭</button></div>
<ExaminationDetail v-if="view==='examination'&&examinationFile&&examinationReport" :file="examinationFile" :report="examinationReport" @source="openSource" @original="openOriginal" @overview="navigate('overview')"/>
<Dashboard v-else-if="view!=='review'&&view!=='examination'" :mode="view" :files="files" :selected-ids="selectedFocus" :active-focus="activeFocus" :ready="storageReady" :busy="busy" @upload="input?.click()" @configure="focusSettings=true" @report="openReport" @source="openSource" @trend="openTrend" @navigate="navigate"/>
<div v-else class="app-shell review-shell">
<header><div><span class="eyebrow">REPORT REVIEW</span><h1>原件与编辑</h1><p>{{current?.fileName||'上传报告后，对照原件核对检查结果'}}</p></div><el-tag type="success" effect="light">本地处理</el-tag></header>
<div class="toolbar"><el-button type="primary" :disabled="busy||!storageReady" @click="input?.click()">导入 PDF</el-button><el-button :disabled="busy||!files.length" @click="run(true)">批量解析待处理文件</el-button><el-button :disabled="busy||!current" @click="run()">{{current?.pages.length?'重新解析':'解析当前文件'}}</el-button><el-button type="danger" plain :disabled="!busy" @click="abortRun">停止解析</el-button><el-button :disabled="busy||!current?.pages.length" @click="updateChecks">更新数据检查</el-button><span class="spacer"/><el-button :disabled="!current||busy" @click="exportJson">导出 JSON</el-button><el-button @click="focusSettings=true">关注指标（{{selectedFocus.length}}）</el-button><el-button @click="settings=true">解析设置</el-button></div>
<p v-if="storageDirectory" class="hint">保存位置：{{storageDirectory}} · PDF 原件 + SQLite 数据库</p>
<div class="mobile-switch"><button v-for="[key,label] in [['files','文件'],['preview','原件'],['results','检查结果']]" :class="{active:mobilePanel===key}" @click="mobilePanel=key!">{{label}}</button></div>
<div class="workspace" :class="'mobile-'+mobilePanel">
<aside @dragover.prevent @drop.prevent="addFiles($event.dataTransfer?.files??null)"><div class="panel-title">报告文件 <span>{{files.length}}</span></div><div v-if="!files.length" class="empty" @click="input?.click()">将 PDF 拖到这里<br><small>或点击选择本地文件</small></div><button v-for="f in files" :key="f.id" class="file-card" :class="{selected:f.id===selectedId}" @click="select(f)"><strong>{{f.fileName}}</strong><small>{{(f.fileSize/1024).toFixed(0)}} KB · {{f.pageCount||'—'}} 页</small><span>{{labels[f.status]}}</span><progress v-if="f.status==='processing'" :value="f.pages.length" :max="f.pageCount||1"/><small v-if="f.pages.length">已处理 {{f.pages.length}} 页 · {{f.reports.reduce((s,r)=>s+r.indicators.length,0)}} 项</small><span class="delete-file" v-if="!busy" @click.stop="remove(f)">删除</span></button><p class="storage-note">原件与结果保存在本机资料文件夹，清理浏览器数据不会删除磁盘记录。</p></aside>
<section class="preview-panel"><div class="panel-title">原始报告 <div class="page-controls"><button :disabled="pageIndex===0" @click="pageIndex--">‹</button><input aria-label="当前页码" type="number" :value="pageIndex+1" min="1" :max="current?.pageCount||1" @change="pageIndex=Math.max(0,Math.min(current!.pageCount-1,Number(($event.target as HTMLInputElement).value)-1))" :disabled="!current"> / {{current?.pageCount||'—'}}<button :disabled="!current||pageIndex>=current.pageCount-1" @click="pageIndex++">›</button></div></div><div class="preview-tools"><select aria-label="覆盖层" v-model="overlay"><option value="none">原始 PDF</option><option value="ocr">OCR 文字区域</option><option value="regions">表格解析区域</option><option value="indicators">指标定位区域</option></select><button @click="zoom=Math.max(50,zoom-25)">−</button><span>{{zoom}}%</span><button @click="zoom=Math.min(250,zoom+25)">＋</button><button @click="zoom=100">适应宽度</button></div><div class="preview-scroll" ref="viewer"><div v-if="preview" class="paper" :style="{width:zoom+'%'}"><img :src="preview" alt="原始 PDF 页面"><button v-for="b in boxes" :key="b.id" :data-id="b.id" class="overlay-box" :class="{focused:b.id===focused}" :style="boxStyle(b.bbox)" :title="b.text" @click="notice=b.text"/></div><div v-else class="empty">{{current?'正在读取页面…':'导入 PDF 后查看原件'}}</div></div></section>
<section class="results-panel"><nav><button v-for="[key,label] in [['indicators','结构化指标'],['report','报告信息'],['ocr','OCR 原文'],['json','JSON'],['log','解析日志']]" :class="{active:tab===key}" @click="tab=key!">{{label}}</button></nav><div class="result-body">
<template v-if="tab==='indicators'"><div class="result-actions"><select aria-label="筛选指标" v-model="filter"><option value="all">全部指标</option><option value="focused">关注指标（趋势范围）</option><option value="abnormal">原报告异常</option></select><span>{{shown.length}} 项</span><el-button size="small" :disabled="busy||!current?.reports.length" @click="addIndicator">补录指标</el-button></div><p class="hint">检测值与异常状态保留原始识别结果；未标注的异常状态保持未知。</p><div class="table-scroll"><table><thead><tr><th>项目 / 缩写</th><th>结果</th><th>单位</th><th>参考范围</th><th>状态</th><th>置信度</th><th>来源 / 操作</th></tr></thead><tbody><tr v-for="i in shown" :key="i.id" :class="{'abnormal-row':['high','low','abnormal'].includes(i.abnormalStatus)}" @click="locate(i)"><td><strong>{{i.originalName||'名称缺失'}}</strong><OcrWarningBadge :warnings="indicatorWarningFields(i.warnings).name" field="名称"/></td><td class="parsed-result">{{i.rawValue||'—'}}<OcrWarningBadge :warnings="indicatorWarningFields(i.warnings).result" field="结果"/><small v-if="i.qualitativeSymbol">数值 {{i.numericValue}} · 符号 ({{i.qualitativeSymbol}})</small></td><td>{{i.rawUnit||'—'}}<OcrWarningBadge :warnings="indicatorWarningFields(i.warnings).unit" field="单位" :extra="i.unitMapping?.status==='suspected-ocr'?['单位候选：'+i.unitMapping.candidates.join(' / ')]:[]"/><small v-if="i.standardUnit&&i.standardUnit!==i.rawUnit">标准：{{i.standardUnit}}{{i.unitMapping?.status==='manual'?' · 人工映射':''}}</small></td><td>{{i.rawReferenceRange||'—'}}<OcrWarningBadge :warnings="indicatorWarningFields(i.warnings).reference" field="参考范围"/></td><td><span :class="'flag '+i.abnormalStatus">{{labels[i.abnormalStatus]}}</span><small v-if="i.calculatedStatus">范围校验：{{labels[i.calculatedStatus]}}</small></td><td>{{i.confidence===null?'未提供':(i.confidence*100).toFixed(1)+'%'}}</td><td><button @click.stop="locate(i)">第 {{i.source.pageIndex+1}} 页</button><div><button :disabled="busy" @click.stop="startEdit(i)">编辑</button><button :disabled="busy" @click.stop="deleteIndicator(i)">删除</button></div></td></tr></tbody></table></div><div v-if="!shown.length" class="empty">{{current?.pages.length?'尚无符合条件的指标，请查看日志或补录。':'点击解析当前文件，开始真实识别。'}}</div></template>
<template v-if="tab==='report'"><article v-for="r in current?.reports" :key="r.id"><h3>{{r.reportName}}</h3><el-input v-model="r.reportName" placeholder="报告名称" :disabled="busy" @change="updateReportMeta(r)"/><dl><dt>医院</dt><dd>{{r.hospital}}</dd><dt>检查日期</dt><dd><el-input v-model="r.examinationDate" placeholder="YYYY-MM-DD · 对照原件补充" :disabled="busy" @change="updateReportMeta(r,true)"/></dd><dt>采样时间</dt><dd>{{r.sampleTime||'未识别'}}</dd><dt>报告时间</dt><dd>{{r.reportTime||'未识别'}}</dd><dt>来源页码</dt><dd>{{r.pageIndexes.map(x=>x+1).join('、')}}</dd><dt>解析器</dt><dd>{{r.parserId}} / {{r.parserVersion}}</dd><dt>指标</dt><dd>{{r.indicators.length}} 项（原件标注 {{r.expectedCount??'未识别'}}）</dd></dl></article></template>
<template v-if="tab==='ocr'"><p class="hint">第 {{pageIndex+1}} 页 · {{currentPage?.method==='text'?'PDF 文本层':'本地 OCR'}}；点击左侧覆盖区域查看来源。</p><pre>{{JSON.stringify({blocks:currentPage?.blocks??[],footerRefinement:currentPage?.refinementBlocks??[]},null,2)}}</pre></template>
<pre v-if="tab==='json'">{{JSON.stringify(current?{...current,blob:undefined}: {},null,2)}}</pre>
<template v-if="tab==='log'"><p v-for="w in warnings" class="log-warning">{{w}}</p><p v-for="p in current?.pages">第 {{p.pageIndex+1}} 页 · {{p.method}} · {{p.blocks.length}} 个文字块 · OCR {{(p.ocrMs/1000).toFixed(2)}}s · 解析 {{p.parseMs.toFixed(1)}}ms</p><p v-if="!current?.pages.length">尚无解析记录。</p><p>未建立完整人工基准前，不展示识别准确率。</p></template>
</div></section>
</div><footer><span>页数 <b>{{current?.pages.length||0}} / {{current?.pageCount||0}}</b></span><span>报告 <b>{{current?.reports.length||0}}</b></span><span>提取指标 <b>{{indicators.length}}</b></span><span>原报告异常 <b>{{abnormal}}</b></span><span>总耗时 <b>{{((current?.elapsedMs??0)/1000).toFixed(1)}}s</b></span><span v-if="busy">正在本地解析，首次加载模型可能需要一些时间…</span></footer>
</div>
<el-dialog v-model="settings" title="解析设置" width="min(90vw, 560px)"><p>识别模型</p><el-select v-model="ocrModel" :disabled="busy"><el-option label="增强识别 · PP-OCRv6 small（推荐）" value="v6"/><el-option label="快速识别 · PP-OCRv5 mobile" value="v5"/></el-select><p>两个模型均使用本地 WASM Worker；增强模式在当前样本上改善了单位和箭头识别。缺少检验日期时，仅对页脚局部重识别。</p><el-checkbox v-model="forced" :disabled="busy">手动指定仁济医院解析器（仅用于确定来源的报告）</el-checkbox><p>默认自动识别医院；未匹配的格式保留 OCR 原文，标记待适配。按页顺序处理，避免高并发占用内存。</p><el-button type="danger" plain :disabled="busy" @click="clear">清除本地文件和结果</el-button></el-dialog>
<el-dialog v-model="editOpen" title="编辑检查指标" width="min(94vw, 620px)"><div v-if="edit" class="edit-form"><label>原始名称<el-input v-model="edit.originalName"/></label><label>英文缩写<el-input v-model="edit.abbreviation"/></label><label>检测结果（保留比较符号）<el-input v-model="edit.rawValue"/></label><label>原始单位<el-input v-model="edit.rawUnit" @input="normalizeIndicatorUnit(edit!)"/></label><div class="unit-suggestions"><template v-if="edit.unitMapping?.status==='suspected-ocr'"><p>疑似 OCR 错字。请先核对原件，再采用候选；原始单位会保留。</p><el-button v-for="candidate in edit.unitMapping.candidates" :key="candidate" size="small" @click="confirmUnitMapping(edit!,candidate)">采用 {{candidate}}</el-button><el-button size="small" @click="retainRawUnit(edit!)">原件确实如此，保留原单位</el-button></template><p v-else-if="edit.standardUnit">标准单位：{{edit.standardUnit}}{{edit.unitMapping?.status==='manual'?'（人工确认映射）':'（等价写法）'}}</p><p v-else-if="edit.unitMapping?.status==='retained'">已对照原件保留原始单位。</p><p v-else-if="edit.rawUnit">未知单位，保持原样，请核对。</p></div><label>参考范围<el-input v-model="edit.rawReferenceRange"/></label><label>原始异常标识<el-input v-model="edit.rawFlag"/></label><label>异常状态<el-select v-model="edit.abnormalStatus"><el-option v-for="v in ['unknown','normal','high','low','abnormal']" :key="v" :label="labels[v]" :value="v"/></el-select></label><p class="hint">请根据 PDF 原件修改。保存后更新概览和趋势；OCR 原文保留。</p></div><template #footer><el-button @click="editOpen=false">取消</el-button><el-button type="primary" @click="commitEdit">保存修改</el-button></template></el-dialog>

<el-dialog v-model="focusSettings" title="趋势关注指标" width="min(94vw, 760px)"><p>依据你提供的两份表：{{focusIndicators.length}} 项可选，默认优先关注第一份表的 {{defaultFocusIds.length}} 项。这里只设置趋势范围，完整报告仍保留。</p><div class="focus-actions"><el-button size="small" @click="selectedFocus=[...defaultFocusIds]">恢复 16 项默认</el-button><el-button size="small" @click="selectedFocus=focusIndicators.map(p=>p.id)">选择全部表内指标</el-button><el-button size="small" @click="selectedFocus=[]">清空选择</el-button></div><div class="focus-groups"><section v-for="group in focusGroups" :key="group"><h4>{{group}}</h4><div class="focus-options"><el-checkbox v-for="p in focusIndicators.filter(p=>p.group===group)" :key="p.id" :model-value="selectedFocus.includes(p.id)" @change="toggleFocus(p.id,Boolean($event))">{{p.name}}<span v-if="p.defaultSelected" class="focus-priority">重点</span></el-checkbox></div></section></div><p class="hint">游离与普通轻链、百分比与绝对值分别处理。解析结果直接展示；不同单位、方法分开，不自动换算。Excel 中的历史检测值本次未导入。</p><template #footer><el-button type="primary" @click="focusSettings=false">完成</el-button></template></el-dialog>
</main></div></div>
</template>
