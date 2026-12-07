<script setup lang="ts">
withDefaults(defineProps<{name:string;size?:number}>(),{size:20});
const paths:Record<string,string>={overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',trend:'M3 4v16h18 M6 14l5-5 4 3 6-7',reports:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',review:'M8 3H4v18h16V7 M8 12l3 3L21 5',plus:'M12 5v14 M5 12h14',arrow:'M5 12h14 M13 6l6 6-6 6',shield:'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M8 12l3 3 5-6',chevron:'M9 5l7 7-7 7',settings:'M4 7h16 M4 17h16 M8 4v6 M16 14v6',file:'M6 3h8l4 4v14H6z M14 3v5h4'};
</script>
<template><svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name]||paths.file"/></svg></template>
