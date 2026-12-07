import {packager} from '@electron/packager';
import {cp,mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const stage=await mkdtemp(join(tmpdir(),'yujian-package-'));
try {
  // Allowlist: never package the repository, PDFs, data, or private test output.
  await cp('dist',join(stage,'dist'),{recursive:true});
  await cp('desktop',join(stage,'desktop'),{recursive:true});
  await mkdir(join(stage,'server'));
  await cp('server/local-storage.mjs',join(stage,'server/local-storage.mjs'));
  await writeFile(join(stage,'package.json'),JSON.stringify({name:'yujian',productName:'愈见',version:require('../package.json').version,type:'module',main:'desktop/main.mjs'}));
  const paths=await packager({dir:stage,out:resolve('release'),name:'愈见',platform:'darwin',arch:process.env.MAC_ARCH??process.arch,
    electronVersion:require('electron/package.json').version,electronZipDir:process.env.ELECTRON_ZIP_DIR,appBundleId:'local.yujian.medicalreport',
    appCategoryType:'public.app-category.healthcare-fitness',asar:false,overwrite:true,
    osxSign:false,osxNotarize:false,prune:false});
  for(const path of paths)console.log(path+'/愈见.app');
} finally {await rm(stage,{recursive:true,force:true});}
