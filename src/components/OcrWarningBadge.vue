<script setup lang="ts">
import {ElPopover} from 'element-plus';
import {ref} from 'vue';
const popover=ref<InstanceType<typeof ElPopover>>();
withDefaults(defineProps<{warnings:string[];field:string;extra?:string[]}>(),{extra:()=>[]});
</script>
<template>
 <ElPopover ref="popover" v-if="warnings.length" :trigger="['hover','click']" placement="top" :width="310" :show-after="100" :hide-after="120" popper-class="ocr-warning-popover">
  <template #reference><button type="button" class="ocr-warning-badge" :aria-label="field+'识别提示（'+warnings.length+'条）'" @click.stop @keydown.esc.stop.prevent="popover?.hide()" @keydown.tab="popover?.hide()"><span aria-hidden="true">!</span></button></template>
  <div class="ocr-warning-content"><strong>{{field}} · 识别提示</strong><ul><li v-for="(warning,index) in warnings" :key="index">{{warning}}</li></ul><p v-for="line in extra" :key="line">{{line}}</p></div>
 </ElPopover>
</template>
<style scoped>
.ocr-warning-badge{display:inline-flex;align-items:center;justify-content:center;position:relative;width:20px;height:22px;border:0;padding:0;margin:0 0 0 3px;background:transparent;vertical-align:middle;cursor:pointer;line-height:1}
.ocr-warning-badge span{display:flex;align-items:center;justify-content:center;width:14px;height:14px;background:#edc866;color:#664a0f;border-radius:50%;font-family:-apple-system,BlinkMacSystemFont,sans-serif;font-size:10px;font-weight:600;line-height:1}
.ocr-warning-badge:focus-visible{outline:2px solid #b89439;outline-offset:1px;border-radius:4px}
.ocr-warning-content{font-size:12px;color:#59636c;line-height:1.7;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;font-weight:400}
.ocr-warning-content strong{font-size:12px;font-weight:500;color:#806a32}
.ocr-warning-content ul{margin:6px 0 0;padding-left:17px}.ocr-warning-content p{margin:6px 0 0}
@media(pointer:coarse){.ocr-warning-badge::after{content:"";position:absolute;inset:-9px}}
</style>
