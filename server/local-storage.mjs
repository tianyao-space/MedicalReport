import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync,existsSync,chmodSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
export function createLocalStore(directory){
 const root=resolve(directory),reports=join(root,'reports');mkdirSync(reports,{recursive:true,mode:0o700});
 const databasePath=join(root,'medical-report.sqlite'),database=new DatabaseSync(databasePath);chmodSync(databasePath,0o600);
 database.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, metadata TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS migrations (origin TEXT PRIMARY KEY, completed_at TEXT NOT NULL);`);
 function get(id){if(!idPattern.test(id))throw fail('无效文件编号');const row=database.prepare('SELECT metadata FROM files WHERE id=?').get(id);if(!row)throw fail('报告不存在',404);return JSON.parse(row.metadata);}
 return {
  directory:root,
  list(){return database.prepare('SELECT metadata FROM files ORDER BY rowid').all().map(r=>JSON.parse(r.metadata));},
  pdf(id){const record=get(id);try{return readFileSync(join(reports,record.id+'.pdf'));}catch{throw fail('本地 PDF 原件缺失，请从备份恢复',500);}},
  save(record,pdfBase64,migration=false){
   if(!record||!idPattern.test(record.id)||!/^\w{64}$/.test(record.fileHash)||!/^[a-f0-9]+$/i.test(record.fileHash)||typeof record.fileName!=='string'||!Array.isArray(record.pages)||!Array.isArray(record.reports)||!Array.isArray(record.edits))throw fail('报告数据格式无效');
   const duplicate=database.prepare('SELECT id FROM files WHERE hash=?').get(record.fileHash);
   if(duplicate&&duplicate.id!==record.id){if(migration)return {id:duplicate.id,skipped:true};throw fail('此文件已存在，请重新载入',409);}
   const prior=database.prepare('SELECT hash FROM files WHERE id=?').get(record.id);if(prior&&prior.hash!==record.fileHash)throw fail('不能替换已有报告的原始文件',409);
   if(migration&&prior)return {id:record.id,skipped:true};
   const target=join(reports,record.id+'.pdf');
   if(typeof pdfBase64!=='string')throw fail('缺少 PDF 原件');
   const bytes=Buffer.from(pdfBase64,'base64');
   if(createHash('sha256').update(bytes).digest('hex')!==record.fileHash||bytes.length!==record.fileSize)throw fail('PDF 文件指纹或大小不匹配，未保存');
   if(!existsSync(target)){
    const temporary=target+'.'+randomUUID()+'.tmp';
    try{writeFileSync(temporary,bytes,{mode:0o600,flag:'wx'});const fd=openSync(temporary,'r');try{fsyncSync(fd);}finally{closeSync(fd);}renameSync(temporary,target);}finally{if(existsSync(temporary))unlinkSync(temporary);}
   }else if(createHash('sha256').update(readFileSync(target)).digest('hex')!==record.fileHash)throw fail('磁盘原件校验失败，未覆盖数据',500);
   const {blob,pdfBase64:ignored,...metadata}=record;
   database.prepare('INSERT INTO files(id,hash,metadata) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET metadata=excluded.metadata').run(record.id,record.fileHash,JSON.stringify(metadata));
   return {id:record.id,skipped:false};
  },
  delete(id){get(id);database.prepare('DELETE FROM files WHERE id=?').run(id);const target=join(reports,id+'.pdf');if(existsSync(target))unlinkSync(target);},
  clear(){for(const row of this.list())this.delete(row.id);},
  migrated(origin){return !!database.prepare('SELECT origin FROM migrations WHERE origin=?').get(origin);},
  finishMigration(origin){database.prepare('INSERT OR REPLACE INTO migrations(origin,completed_at) VALUES(?,?)').run(origin,new Date().toISOString());},
  close(){database.close();}
 };
}
export function localStorageMiddleware(store){
 return async(req,res,next)=>{
  const url=new URL(req.url??'/', 'http://127.0.0.1');
  let pathname;try{pathname=decodeURIComponent(url.pathname);}catch{res.statusCode=400;res.end('Invalid path');return;}
  if(pathname==='/data'||pathname.startsWith('/data/')||pathname.startsWith('/@fs/'+store.directory.replace(/^\//,'')+'/')||pathname.startsWith('/@fs/'+store.directory+'/')){res.statusCode=403;res.end('Private application data');return;}
  if(!url.pathname.startsWith('/api/local-storage'))return next();
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const json=(status,data)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(data));};
  try{
   const host=req.headers.host??'',origin='http://'+host;
   if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host)||req.headers.origin&&req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')throw fail('只允许本机页面访问本地资料',403);
   if(!['GET','PUT','POST','DELETE'].includes(req.method))throw fail('不支持的操作',405);
   let body;
   if(['PUT','POST','DELETE'].includes(req.method)){
    if(req.headers['content-type']!=='application/json')throw fail('需要 JSON 请求',415);
    let length=0;const chunks=[];for await(const chunk of req){length+=chunk.length;if(length>96*1024*1024)throw fail('文件超过本地保存大小限制',413);chunks.push(chunk);}
    try{body=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}catch{throw fail('请求内容无效');}
   }
   const route=url.pathname.slice('/api/local-storage'.length);
   if(route==='/info'&&req.method==='GET')return json(200,{directory:store.directory,storage:'filesystem-sqlite'});
   if(route==='/migration'&&req.method==='GET')return json(200,{completed:store.migrated(origin)});
   if(route==='/migration'&&req.method==='POST'){store.finishMigration(origin);return json(200,{ok:true});}
   if(route==='/files'&&req.method==='GET')return json(200,store.list());
   if(route==='/files'&&req.method==='DELETE'){store.clear();return json(200,{ok:true});}
   const match=/^\/files\/([^/]+)(\/pdf)?$/.exec(route);
   if(!match)throw fail('接口不存在',404);const id=match[1];
   if(!idPattern.test(id))throw fail('无效文件编号');
   if(match[2]&&req.method==='GET'){const pdf=store.pdf(id);res.setHeader('Content-Type','application/pdf');res.end(pdf);return;}
   if(!match[2]&&req.method==='PUT'){if(body?.record?.id!==id)throw fail('文件编号不一致');return json(200,store.save(body.record,body.pdfBase64,url.searchParams.get('migration')==='1'));}
   if(!match[2]&&req.method==='DELETE'){store.delete(id);return json(200,{ok:true});}
   throw fail('接口不存在',404);
  }catch(error){json(error.status??500,{error:error.status?error.message:'本地资料保存失败，请检查磁盘空间和目录权限'});}
 };
}
export function localStoragePlugin(){
 let store;
 const install=server=>{store??=createLocalStore(process.env.MEDICAL_REPORT_DATA_DIR??resolve('data'));server.middlewares.use(localStorageMiddleware(store));server.httpServer?.once('close',()=>{store?.close();store=undefined;});};
 return {name:'medical-report-filesystem-storage',configureServer:install,configurePreviewServer:install};
}
