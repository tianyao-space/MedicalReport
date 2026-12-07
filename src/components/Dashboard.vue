<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import AppIcon from './AppIcon.vue';
import TrendChart from './TrendChart.vue';
import type {FileRecord} from '../services/types';
import {buildMetricCards,collectDashboardRecords,summarizeFile,metricChange,type DashboardRecord} from '../services/dashboard';
import {buildFocusedSeries,type FocusObservation} from '../services/trend-focus';
import {examinationOverview} from '../services/examination-timeline';
const props=defineProps<{files:FileRecord[];selectedIds:string[];mode:'overview'|'trends'|'reports';activeFocus:string;ready:boolean;busy:boolean}>();
const emit=defineEmits<{upload:[];configure:[];report:[id:string];source:[fileId:string,indicatorId:string];trend:[id:string];navigate:[view:'overview'|'trends'|'reports'|'review']}>();
const cards=computed(()=>buildMetricCards(props.files,props.selectedIds));
const records=computed(()=>collectDashboardRecords(props.files));
const overview=computed(()=>examinationOverview(props.files));
const recent=computed(()=>[...props.files].sort((a,b)=>b.importedAt.localeCompare(a.importedAt)));
const selected=ref('');
watch([()=>props.activeFocus,cards],()=>{if(props.activeFocus&&props.selectedIds.includes(props.activeFocus))selected.value=props.activeFocus;else if(!props.selectedIds.includes(selected.value))selected.value=cards.value.find(c=>c.latest)?.profile.id??props.selectedIds[0]??'';},{immediate:true});
const chosenCard=computed(()=>cards.value.find(c=>c.profile.id===selected.value));
const allSeries=computed(()=>buildFocusedSeries(props.files,props.selectedIds));
const selectedSeries=computed(()=>allSeries.value.filter(s=>s.focusId===selected.value));
const pendingChosen=computed(()=>records.value.filter(r=>r.focusId===selected.value&&!r.eligible));
const chosenRecords=computed(()=>records.value.filter(r=>r.focusId===selected.value));
const search=ref(''),reportFilter=ref('all');
const reportFiles=computed(()=>recent.value.filter(f=>{const text=[f.fileName,...f.reports.map(r=>r.reportName+' '+r.hospital+' '+(r.examinationDate??''))].join(' ');const s=summarizeFile(f);return text.toLowerCase().includes(search.value.toLowerCase())&&(reportFilter.value==='all'||(reportFilter.value==='ready'?['success','partial'].includes(f.status):!['success','partial'].includes(f.status)));}));
const chartFrom=ref(''),chartTo=ref('');
const rangeInvalid=computed(()=>!!chartFrom.value&&!!chartTo.value&&chartFrom.value>chartTo.value);
const inRange=(date?:string)=>!rangeInvalid.value&&!!date&&(!chartFrom.value||date>=chartFrom.value)&&(!chartTo.value||date<=chartTo.value);
const visibleSeries=computed(()=>selectedSeries.value.map(s=>({...s,points:s.points.filter(p=>inRange(p.date)),events:s.events.filter(p=>inRange(p.date))})).filter(s=>s.points.length||s.events.length));
const visibleRecords=computed(()=>!chartFrom.value&&!chartTo.value?chosenRecords.value:chosenRecords.value.filter(r=>inRange(r.date)));
const latestDate=computed(()=>props.files.flatMap(f=>summarizeFile(f).dates).sort().at(-1)??'尚无检查记录');
const statusLabels:Record<string,string>={pending:'等待解析',processing:'正在解析',success:'已解析',partial:'已解析',failed:'解析失败',cancelled:'已停止'};
function openRecord(r:DashboardRecord){emit('source',r.file.id,r.indicator.id);}
function openPoint(p:FocusObservation){emit('source',p.fileId,p.indicatorId);}

</script>
<template>
<div class="dashboard" :class="'page-'+mode">
 <button v-if="mode==='trends'" class="trend-back" @click="emit('navigate','overview')"><AppIcon name="arrow" :size="16"/>返回健康概览</button>
 <div class="dashboard-heading"><div><p class="section-kicker">MY HEALTH RECORDS</p><h1>{{mode==='reports'?'我的报告':mode==='trends'?'指标趋势':'健康概览'}}</h1><p>{{mode==='overview'?'按检查日期整理报告，持续关注关键指标。':mode==='reports'?'原件、检查结果与来源记录，都在这里。':'只关注你关心的变化，每条记录都有原件可查。'}}</p></div><button class="primary-action" :disabled="!ready||busy" @click="emit('upload')"><AppIcon name="plus" :size="18"/>上传报告</button></div>
 <template v-if="mode==='overview'">
  <div class="overview-strip"><div><span class="live-dot"/>本地健康档案<span class="strip-divider"/>最近检查 <b>{{latestDate}}</b></div><span><AppIcon name="shield" :size="15"/>保存在你的电脑</span></div>
  <div class="summary-grid"><div class="summary-card"><span>报告总数</span><div><b>{{overview.reports}}</b><small>份检查 · {{overview.files}} 个文件</small></div><AppIcon name="reports"/></div><div class="summary-card"><span>异常指标累计</span><div><b>{{overview.abnormal}}</b><small>原报告标记</small></div><AppIcon name="trend"/></div><div class="summary-card"><span>检查日期数</span><div><b>{{overview.dates}}</b><small>天</small></div><AppIcon name="overview"/></div><div class="summary-card"><span>指标总数</span><div><b>{{overview.indicators}}</b><small>项检查结果</small></div><AppIcon name="file"/></div></div>
  <div class="section-heading"><div><h2>关键指标追踪 <span>{{selectedIds.length}}</span></h2><p>最近结果与历次记录，点击查看趋势或原件</p></div><button class="text-action" @click="emit('configure')"><AppIcon name="settings" :size="16"/>管理指标</button></div>
  <div v-if="cards.length" class="metric-grid"><article v-for="card in cards" :key="card.profile.id" class="metric-card" :data-focus="card.profile.id"><button class="metric-main" @click="emit('trend',card.profile.id)"><div class="metric-top"><h3>{{card.profile.name}}</h3><span>{{card.records.length}} 次</span></div><p class="metric-latest-date">{{card.latest?(card.latest.date?'最近检查 · '+card.latest.date:'检查日期未识别'):'尚无匹配结果'}}</p><div class="metric-value" :class="'result-'+(card.latest?.indicator.abnormalStatus??'unknown')"><strong>{{card.latest?.indicator.rawValue||'—'}}</strong><span v-if="card.latest">{{card.latest.indicator.rawUnit||'未标注单位'}}</span></div><p v-if="card.latest?.indicator.rawReferenceRange" class="metric-reference">参考：{{card.latest.indicator.rawReferenceRange}} {{card.latest.indicator.rawUnit}}</p><p v-else class="metric-reference">{{card.latest?'原报告未标注参考范围':'暂无匹配的检查结果'}}</p></button><div v-if="card.records.length" class="metric-history"><button v-for="record in card.records.slice(0,8).reverse()" :key="record.file.id+record.indicator.id" :class="'result-'+record.indicator.abnormalStatus" @click="openRecord(record)" :title="(record.date??'日期未识别')+' · '+record.indicator.rawValue+' '+record.indicator.rawUnit+' · 查看原件'"><span>{{record.date?.slice(5)??'日期未知'}}</span> {{record.indicator.rawValue}}<small v-if="record.indicator.rawUnit!==card.latest?.indicator.rawUnit"> {{record.indicator.rawUnit||'单位未标注'}}</small></button></div><div v-else class="metric-no-history">上传后自动关联；也可在明细中查看识别名称</div><details v-if="card.latest?.nameAssociation" class="metric-name-association"><summary>名称关联说明</summary><p>原识别名称：{{card.latest.nameAssociation.originalName}}。{{card.latest.nameAssociation.reason}}</p><button @click="openRecord(card.latest)">查看原件</button></details><small v-if="metricChange(card,allSeries)" class="metric-delta">较上次 {{metricChange(card,allSeries)}}</small></article></div>
  <div v-else class="product-empty"><AppIcon name="trend" :size="34"/><h3>选择你想关注的指标</h3><p>可以从两份表整理的 81 项指标中选择。</p><button class="secondary-action" @click="emit('configure')">设置关注指标</button></div>
  <div class="section-heading"><div><h2>最近报告</h2><p>每份检查结果都能回到原始文件</p></div><button class="text-action" @click="emit('navigate','reports')">查看全部<AppIcon name="arrow" :size="16"/></button></div>
  <div v-if="recent.length" class="report-list"><button v-for="file in recent.slice(0,4)" :key="file.id" class="report-row" @click="emit('report',file.id)"><div class="report-icon"><AppIcon name="file" :size="22"/></div><div class="report-description"><strong>{{file.fileName}}</strong><span>{{summarizeFile(file).dateLabel}} · {{file.pageCount||'—'}} 页 · {{summarizeFile(file).count}} 项结果</span></div><span class="status-pill" :class="file.status==='failed'?'draft':'parsed'">{{statusLabels[file.status]}}</span><AppIcon name="chevron" :size="17"/></button></div>
  <div v-else class="product-empty"><AppIcon name="reports" :size="34"/><h3>从第一份报告开始</h3><p>上传 PDF，自动提取检查结果，按日期归档。</p><button class="primary-action" :disabled="!ready||busy" @click="emit('upload')">上传第一份报告</button></div>
 </template>
 <template v-if="mode==='reports'">
  <div class="report-controls"><div class="segmented"><button v-for="[value,label] in [['all','全部报告'],['pending','待解析'],['ready','已解析']]" :key="value" :class="{active:reportFilter===value}" @click="reportFilter=value!">{{label}}</button></div><input type="search" aria-label="搜索报告" placeholder="搜索文件、医院或检查日期" v-model="search"/></div>
  <div class="report-grid"><article v-for="file in reportFiles" :key="file.id" class="report-tile"><div class="report-tile-top"><div class="report-icon"><AppIcon name="file" :size="24"/></div><span class="status-pill" :class="file.status==='failed'?'draft':'parsed'">{{statusLabels[file.status]}}</span></div><h3>{{file.fileName}}</h3><p>{{[...new Set(file.reports.map(r=>r.hospital))].join('、')||'待解析识别医院'}}</p><dl><dt>检查日期</dt><dd>{{summarizeFile(file).dateLabel}}</dd><dt>检查结果</dt><dd>{{summarizeFile(file).count}} 项</dd><dt>原始文件</dt><dd>{{file.pageCount||'—'}} 页 · {{(file.fileSize/1024).toFixed(0)}} KB</dd></dl><button class="report-open" @click="emit('report',file.id)">{{file.status==='pending'?'开始解析':'查看报告'}}<AppIcon name="arrow" :size="16"/></button></article></div>
  <div v-if="!reportFiles.length" class="product-empty"><AppIcon name="reports" :size="34"/><h3>{{files.length?'没有符合条件的报告':'还没有报告'}}</h3><p>{{files.length?'试试其他关键词或筛选条件。':'上传一份 PDF，建立你的第一条检查记录。'}}</p></div>
 </template>
 <template v-if="mode==='trends'">
  <div class="trend-controls"><label>关注指标<select aria-label="选择趋势指标" v-model="selected" @change="emit('trend',selected)"><option v-for="card in cards" :key="card.profile.id" :value="card.profile.id">{{card.profile.name}}</option></select></label><div class="date-controls"><label>开始日期<input type="date" aria-label="趋势开始日期" v-model="chartFrom"/></label><span>—</span><label>结束日期<input type="date" aria-label="趋势结束日期" v-model="chartTo"/></label><button class="text-action" @click="chartFrom='';chartTo=''">全部时间</button></div></div>
  <p v-if="rangeInvalid" class="range-error" role="alert">开始日期不能晚于结束日期。</p>
  <div class="trend-heading"><div><span class="section-kicker">{{chosenCard?.profile.group||'关注指标'}}</span><h2>{{chosenCard?.profile.name||'尚未选择指标'}}</h2></div><button class="text-action" @click="emit('configure')">管理关注指标<AppIcon name="settings" :size="16"/></button></div>
  <section v-for="series in visibleSeries" :key="series.key" class="trend-section"><div class="chart-heading"><div><span class="unit-label">{{series.unit}}</span><span>{{series.hospital}}</span><small v-if="series.method!=='未标注'">{{series.method}}</small><small v-if="series.specimen!=='未标注'">{{series.specimen}}</small></div><span>{{series.points.length+series.events.length}} 条检查记录</span></div><p v-if="series.unitUncertain" class="unit-note">单位尚未明确，本条记录单独展示，不连接趋势。</p><TrendChart :series="series" @source="openPoint"/><div v-if="series.events.length" class="event-records"><button v-for="point in series.events" :key="point.fileId+point.indicatorId" @click="openPoint(point)"><span>{{point.date}}</span><strong>{{point.rawValue}}</strong><small>阈值 / 定性结果 · 不作为精确点</small><AppIcon name="arrow" :size="16"/></button></div></section>
  <div v-if="!visibleSeries.length" class="product-empty chart-placeholder"><div class="empty-chart-icon"><AppIcon name="trend" :size="40"/></div><h3>{{rangeInvalid?'请调整日期范围':selectedSeries.length?'当前日期范围内没有记录':chosenRecords.length?'暂时没有可绘制的记录':'还没有此指标的记录'}}</h3><p>{{selectedSeries.length?'调整开始或结束日期，查看其他时间的记录。':chosenRecords.length?'已有结果保留在下方；日期、来源或数字格式不完整时暂不连线。':'上传包含此指标的报告后，可以在这里查看历史变化。'}}</p><button v-if="pendingChosen.length" class="secondary-action" @click="openRecord(pendingChosen[0]!)">查看原始记录</button><button v-else-if="!chosenRecords.length" class="secondary-action" :disabled="!ready||busy" @click="emit('upload')">上传报告</button></div>
  <div class="section-heading"><div><h2>检查记录 <span>{{visibleRecords.length}}</span></h2><p>保留结果原文和每次检查各自的参考范围</p></div></div>
  <div class="history-table-wrap"><table class="history-table"><thead><tr><th>检查日期</th><th>检测结果</th><th>原始单位</th><th>参考范围</th><th>来源</th></tr></thead><tbody><tr v-for="record in visibleRecords" :key="record.file.id+record.indicator.id"><td>{{record.date??'日期未识别'}}</td><td><strong>{{record.indicator.rawValue}}</strong><small v-if="record.nameAssociation" class="history-name-association">原识别名：{{record.nameAssociation.originalName}} · 医院模板关联</small></td><td>{{record.indicator.rawUnit||'未标注'}}</td><td>{{record.indicator.rawReferenceRange||'未标注'}}</td><td><button class="text-action" @click="openRecord(record)">查看原件 · 第 {{record.indicator.source.pageIndex+1}} 页<AppIcon name="arrow" :size="15"/></button></td></tr></tbody></table><p v-if="!visibleRecords.length" class="table-empty">当前范围内暂无记录</p></div>
  <p class="trend-footnote">不同单位、医院、检测方法与标本分开显示。阈值与定性结果保留原文，不换算为精确数值。Excel 历史数据尚未导入。</p>
 </template>
 <div class="dashboard-footer"><span><AppIcon name="shield" :size="14"/>本地保存 · 原件可追溯</span><span>个人医疗报告管理</span></div>
</div>
</template>
