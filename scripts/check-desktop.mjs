import {_electron as electron} from 'playwright';
import {mkdtemp,mkdir,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const userData=await mkdtemp('/private/tmp/yujian-desktop-test-');
const executablePath=process.env.DESKTOP_EXECUTABLE;
const options={...(executablePath?{executablePath,args:[]}:{args:['desktop/main.mjs']}),
  env:{...process.env,YUJIAN_USER_DATA_DIR:userData,YUJIAN_IMPORT_DIR:''},timeout:60000};
let app;
try {
  app=await electron.launch(options);
  const page=await app.firstWindow(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addStyleTag({content:'*, *::before, *::after { transition: none !important; animation: none !important; }'});
  await page.waitForFunction(()=>!!document.querySelector('.metric-card'));
  await page.waitForFunction(()=>![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='上传报告')?.disabled);
  assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
  const origin=new URL(page.url()).origin;
  assert.equal((await fetch(origin+'/api/local-storage/files')).status,403);
  const cookie=await app.evaluate(async({session})=>(await session.defaultSession.cookies.get({})).map(c=>`${c.name}=${c.value}`).join('; '));
  assert.equal((await fetch(origin+'/package.json',{headers:{cookie}})).status,404);
  assert.equal((await fetch(origin+'/api/local-storage/files',{headers:{cookie,origin:'https://example.com'}})).status,403);
  const windowsBefore=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length);
  await page.evaluate(()=>window.open('https://example.com'));
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),windowsBefore);
  await page.locator('input[type=file]').setInputFiles(resolve('肝功能(新3)+总钙Ca-1765876546428.pdf'));
  await page.waitForFunction(()=>document.querySelectorAll('tbody tr').length===18,{},{timeout:120000});
  console.log('Desktop OCR: 18 rows');
  await page.getByRole('button',{name:'编辑',exact:true}).first().click();
  await page.getByRole('dialog').getByRole('textbox').nth(2).fill('11.2');
  await page.getByRole('button',{name:'保存修改',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  console.log('Desktop edit saved');
  await mkdir('private',{recursive:true});
  const exportPath=resolve('private/desktop-export.json');
  // Electron uses its native download manager rather than Playwright's browser downloads.
  await app.evaluate(({session},path)=>{
    globalThis.desktopDownload=new Promise((accept,reject)=>session.defaultSession.once('will-download',(_event,item)=>{
      item.setSavePath(path);
      item.once('done',(_event,state)=>state==='completed'?accept():reject(Error('Download '+state)));
    }));
  },exportPath);
  await page.getByRole('button',{name:'导出 JSON',exact:true}).click();
  await app.evaluate(()=>globalThis.desktopDownload);
  console.log('Desktop export saved');
  assert.equal(JSON.parse(await readFile(exportPath,'utf8')).reports[0].indicators[0].rawValue,'11.2');
  await page.locator('.paper img').waitFor();
  await page.screenshot({path:'private/desktop-app.png'});
  assert.deepEqual(errors,[]);
  await app.close();app=undefined;
  app=await electron.launch(options);
  const fresh=await app.firstWindow();
  await fresh.getByRole('navigation',{name:'主要导航'}).getByRole('button',{name:'我的报告',exact:true}).click();
  await fresh.locator('.report-tile').first().waitFor();
  const files=await fresh.evaluate(async()=>await (await fetch('/api/local-storage/files')).json());
  assert.equal(files.length,1);assert.equal(files[0].reports[0].indicators.length,18);
  assert.equal(files[0].reports[0].indicators[0].rawValue,'11.2');
  assert.equal((await fresh.evaluate(async id=>(await fetch('/api/local-storage/files/'+id+'/pdf')).status,files[0].id)),200);
  console.log(JSON.stringify({packaged:!!executablePath,offlineOCR:true,rows:18,edit:true,export:true,restartPersistence:true,pdf:true,sandbox:true,unauthorizedAccessBlocked:true,externalWindowsBlocked:true,errors}));
} finally {await app?.close();}
