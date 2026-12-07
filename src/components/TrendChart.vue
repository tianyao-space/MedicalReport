<script setup lang="ts">
import {computed,ref,watch,onMounted,onBeforeUnmount} from 'vue';
import type {FocusSeries,FocusObservation} from '../services/trend-focus';
const props=defineProps<{series:FocusSeries}>();
const emit=defineEmits<{source:[point:FocusObservation]}>();
const active=ref<string>('');watch(()=>props.series.key,()=>active.value='');
const plotElement=ref<HTMLElement>(),chartWidth=ref(920);
let observer:ResizeObserver|undefined;
onMounted(()=>{observer=new ResizeObserver(entries=>{chartWidth.value=Math.max(300,Math.min(920,entries[0]!.contentRect.width));});if(plotElement.value)observer.observe(plotElement.value);});
onBeforeUnmount(()=>observer?.disconnect());
const height=290,left=70,right=28,top=26,bottom=46;
const number=(n:number)=>new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:6}).format(n);
const plotted=computed(()=>{
 const width=chartWidth.value;
 const points=props.series.points.filter(p=>p.value!==undefined&&Number.isFinite(p.value));
 if(!points.length)return {dots:[],ticks:[],dates:[],path:''};
 const values=points.map(p=>p.value!),min=Math.min(...values),max=Math.max(...values),pad=Math.max((max-min)*.18,Math.abs(max)*.06,.01),lo=min-pad,hi=max+pad;
 const times=points.map(p=>Date.parse(p.date+'T00:00:00Z')),start=Math.min(...times),end=Math.max(...times);
 const dots=points.map((p,i)=>({point:p,key:p.fileId+':'+p.indicatorId,x:end===start?(width+left-right)/2:left+(times[i]!-start)/(end-start)*(width-left-right),y:top+(hi-p.value!)/(hi-lo)*(height-top-bottom)}));
 const ticks=Array.from({length:5},(_,n)=>({y:top+n*(height-top-bottom)/4,label:number(hi-n*(hi-lo)/4)}));
 const count=end===start?1:Math.min(width<500?2:5,new Set(times).size);
 const dates=Array.from({length:count},(_,n)=>{const time=count===1?start:start+n*(end-start)/(count-1);return {x:count===1?(width+left-right)/2:left+n*(width-left-right)/(count-1),label:new Date(time).toISOString().slice(0,10)};});
 return {dots,ticks,dates,path:dots.map((d,i)=>(i?'L':'M')+d.x+','+d.y).join(' ')};
});
const selected=computed(()=>plotted.value.dots.find(d=>d.key===active.value)?.point);
</script>
<template>
<div class="trend-plot" ref="plotElement">
 <svg v-if="plotted.dots.length" :viewBox="`0 0 ${chartWidth} ${height}`" role="group" :aria-label="series.name+'历史趋势，单位 '+series.unit">
  <g v-for="tick in plotted.ticks" :key="tick.y"><line :x1="left" :x2="chartWidth-right" :y1="tick.y" :y2="tick.y" stroke="#e8eeeb" stroke-dasharray="4 5"/><text :x="left-12" :y="tick.y+4" text-anchor="end" class="axis-label">{{tick.label}}</text></g>
  <text v-for="date in plotted.dates" :key="date.x" :x="date.x" :y="height-15" text-anchor="middle" class="axis-label">{{date.label}}</text>
  <path v-if="!series.unitUncertain&&plotted.dots.length>1" :d="plotted.path" fill="none" stroke="#318674" stroke-width="2.5"/>
  <g v-for="dot in plotted.dots" :key="dot.key" role="button" tabindex="0" :aria-label="dot.point.date+'，'+dot.point.rawValue+' '+series.unit+'，查看原报告'" @mouseenter="active=dot.key" @focus="active=dot.key" @click="emit('source',dot.point)" @keydown.enter="emit('source',dot.point)" @keydown.space.prevent="emit('source',dot.point)" class="chart-point">
   <title>{{dot.point.date}} · {{dot.point.rawValue}} {{series.unit}} · 点击查看原报告</title><circle :cx="dot.x" :cy="dot.y" r="13" fill="transparent"/><circle :cx="dot.x" :cy="dot.y" :r="active===dot.key?6:4.5" fill="#fff" stroke="#318674" stroke-width="2.5"/>
  </g>
 </svg>
 <div v-else class="chart-empty"><strong>没有可绘制的精确数值</strong><span>阈值和定性结果保留在下方记录中。</span></div>
 <div class="chart-caption"><span v-if="selected">{{selected.date}} · <b>{{selected.rawValue}}</b> {{series.unit}} · 原报告范围 {{selected.reference||'未标注'}}</span><span v-else>{{plotted.dots.length===1?'目前只有 1 次记录，暂不连线。':'点击数据点，查看原报告与来源位置。'}}</span><span>检查结果</span></div>
</div>
</template>
