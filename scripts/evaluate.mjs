import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=process.cwd(),resultDir=resolve(root,process.env.RESULT_DIR??'private'),baseline=JSON.parse(await readFile(resolve(root,'private/baseline.json'),'utf8'));
const norm=s=>(s??'').normalize('NFKC').replace(/[−–—]/g,'-').replace(/\\s/g,'');
const clean=s=>norm(s).replace(/\s/g,'');
const cleanName=s=>clean(s).replace(/^[★☆■□●*]+/,'').replace(/\((?!%\))[^()]+\)/g,'');
const result={generatedAt:new Date().toISOString(),comparison:'By source page and row order (left column then right); no fuzzy matching. Source symbols and whitespace normalized; OCR spelling errors are not repaired.',files:{}};
for(const [name,pages] of Object.entries(baseline.files)){
const d=JSON.parse(await readFile(resolve(resultDir,name+'.json'),'utf8'));
const stats={expected:0,extracted:0,missing:0,extra:0,dates:{correct:0,total:pages.length},fields:Object.fromEntries(['name','value','unit','reference','flag'].map(k=>[k,{correct:0,wrong:0,total:0}])),errors:[]};
for(const p of pages){const report=d.reports.find(r=>r.pageIndexes.includes(p.pageIndex));const got=report?.indicators.filter(i=>i.source.pageIndex===p.pageIndex)??[];stats.expected+=p.indicators.length;stats.extracted+=got.length;stats.missing+=Math.max(0,p.indicators.length-got.length);stats.extra+=Math.max(0,got.length-p.indicators.length);if(report?.examinationDate===p.examinationDate)stats.dates.correct++;
for(let j=0;j<p.indicators.length;j++){const want=p.indicators[j],g=got[j];const actual=g?{name:g.originalName,value:g.rawValue.replace(/[↑↓]/g,''),unit:g.rawUnit,reference:g.rawReferenceRange,flag:g.rawFlag}:{};
for(const key of ['name','value','unit','reference','flag']){const stat=stats.fields[key];stat.total++;const normalize=key==='name'?cleanName:clean;if(g&&normalize(actual[key])===normalize(want[key]))stat.correct++;else{stat.wrong++;stats.errors.push({pageIndex:p.pageIndex,row:j+1,field:key,expected:want[key],actual:actual[key]??null});}}}}
result.files[name]=stats;
}
await writeFile(resolve(resultDir,'benchmark-results.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(result.files).map(([name,s])=>[name,{...s,errors:s.errors.length}])),null,2));
