import {DatabaseSync} from 'node:sqlite';
import {existsSync, mkdirSync, readFileSync, renameSync, rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createLocalStore} from '../server/local-storage.mjs';

// Copy a consistent metadata snapshot and verify every original using the store's
// SHA-256 checks. Publish only after the entire copy succeeds; never replace a library.
export function importLibrary(source,destination) {
  source=resolve(source);destination=resolve(destination);
  if(source===destination || existsSync(destination))throw Error('目标资料库已存在，未覆盖');
  const stage=destination+'.import-'+randomUUID();
  let database,store,count=0;
  try {
    database=new DatabaseSync(join(source,'medical-report.sqlite'),{readOnly:true});
    database.exec('BEGIN');
    store=createLocalStore(stage);
    for(const row of database.prepare('SELECT metadata FROM files ORDER BY rowid').all()){
      const record=JSON.parse(row.metadata);
      if(!/^[a-f0-9-]{36}$/i.test(record.id))throw Error('无效原件编号');
      store.save(record,readFileSync(join(source,'reports',record.id+'.pdf')).toString('base64'));
      count++;
    }
    database.exec('COMMIT');database.close();database=undefined;
    store.close();store=undefined;
    mkdirSync(resolve(destination,'..'),{recursive:true,mode:0o700});
    renameSync(stage,destination);
    return count;
  } finally {
    database?.close();store?.close();rmSync(stage,{recursive:true,force:true});
  }
}
