import {toRaw} from 'vue';
import type {FileRecord} from './types';
const endpoint='/api/local-storage';
const pendingBlobs=new WeakMap<FileRecord,Promise<Blob>>();
async function request<T>(path:string,method='GET',body?:unknown):Promise<T>{
 const response=await fetch(endpoint+path,{method,headers:method==='GET'?{}:{'Content-Type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body??{}),cache:'no-store'});
 if(!response.ok){const message=await response.json().catch(()=>null);throw new Error(message?.error??'本地存储服务不可用，请启动本地 App 服务');}return response.json();
}
async function listFiles():Promise<FileRecord[]>{
 return request<Omit<FileRecord,'blob'>[]>('/files');
}
export async function ensureFileBlob(file:FileRecord):Promise<Blob>{
 if(file.blob)return file.blob;
 const key=toRaw(file);
 const pending=pendingBlobs.get(key);
 if(pending)return pending;

 const loading=fetch(`${endpoint}/files/${file.id}/pdf`,{cache:'no-store'}).then(async response=>{
  if(!response.ok)throw new Error(`无法读取本地原件：${file.fileName}`);
  const blob=await response.blob();
  file.blob=blob;
  return blob;
 }).finally(()=>pendingBlobs.delete(key));
 pendingBlobs.set(key,loading);
 return loading;
}
function base64(blob:Blob):Promise<string>{return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]!);reader.onerror=()=>reject(new Error('无法读取原件'));reader.readAsDataURL(blob);});}
export async function saveFile(file:FileRecord,migration=false){const {blob:_,...record}=file;const blob=await ensureFileBlob(file);return request<{id:string;skipped:boolean}>(`/files/${file.id}${migration?'?migration=1':''}`,'PUT',{record,pdfBase64:await base64(blob)});}
export const db={files:{toArray:listFiles,delete:(id:string)=>request(`/files/${id}`,'DELETE'),clear:()=>request('/files','DELETE')}};
export async function loadLocalFiles(){
 const info=await request<{directory:string}>('/info');
 const migration=await request<{completed:boolean}>('/migration');let migrated=0;
 if(!migration.completed){
  // Read old browser data only for one-time migration. All new writes go to disk.
  const {default:Dexie}=await import('dexie');
  if(await Dexie.exists('medical-report-local')){
   const legacy=new Dexie('medical-report-local');legacy.version(1).stores({files:'id,fileHash,importedAt'});
   try{const records=await legacy.table<FileRecord>('files').toArray();for(const record of records){const result=await saveFile(record,true);if(!result.skipped)migrated++;}}finally{legacy.close();}
  }
  await request('/migration','POST');
 }
 return {files:await listFiles(),directory:info.directory,migrated};
}
