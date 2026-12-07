import {cp,mkdir,access,rename} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {importLibrary} from '../desktop/import-library.mjs';

const source=resolve(`release/愈见-darwin-${process.arch}/愈见.app`);
const applications=join(homedir(),'Applications'),target=join(applications,'愈见.app');
const directory=join(homedir(),'Library/Application Support/YuJian/library');
await access(source);
if(existsSync(target))throw Error('已安装的 App 存在，未覆盖：'+target);
// Preserve even an empty library created during first-launch checks.
if(existsSync(directory)){
  const database=new DatabaseSync(join(directory,'medical-report.sqlite'),{readOnly:true});
  let count;try{count=database.prepare('SELECT count(*) AS n FROM files').get().n;}finally{database.close();}
  if(count===0)await rename(directory,directory+'.before-import-'+randomUUID());
}
if(!existsSync(directory)&&existsSync('data/medical-report.sqlite')){
  console.log('Copied and verified reports:',importLibrary(resolve('data'),directory));
}
await mkdir(applications,{recursive:true});
const stage=join(applications,'.yujian-install-'+randomUUID()+'.app');
await cp(source,stage,{recursive:true,errorOnExist:true,force:false,verbatimSymlinks:true});
await rename(stage,target);
console.log('Installed:',target);
