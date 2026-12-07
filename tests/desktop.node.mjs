import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {createLocalStore} from '../server/local-storage.mjs';
import {importLibrary} from '../desktop/import-library.mjs';

test('library migration verifies originals, preserves metadata, and never overwrites',()=>{
  const root=mkdtempSync('/private/tmp/yujian-import-test-'),source=join(root,'old'),target=join(root,'new');
  const bytes=Buffer.from('%PDF synthetic migration test');
  const record={id:randomUUID(),fileHash:createHash('sha256').update(bytes).digest('hex'),fileSize:bytes.length,fileName:'synthetic.pdf',pages:[],reports:[],edits:[]};
  const store=createLocalStore(source);
  try {
    store.save(record,bytes.toString('base64'));
    assert.equal(importLibrary(source,target),1);
    const copied=createLocalStore(target);
    try{assert.deepEqual(copied.list(),[record]);assert.deepEqual(copied.pdf(record.id),bytes);}finally{copied.close();}
    assert.throws(()=>importLibrary(source,target));
    writeFileSync(join(source,'reports',record.id+'.pdf'),'corrupt');
    assert.throws(()=>importLibrary(source,join(root,'failed')));
    assert.equal(existsSync(join(root,'failed')),false);
    assert.deepEqual(store.list(),[record]);
  }finally{store.close();rmSync(root,{recursive:true,force:true});}
});
