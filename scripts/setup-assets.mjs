import {mkdir,copyFile,readdir,writeFile} from 'node:fs/promises';
await mkdir('public/runtime',{recursive:true});await mkdir('public/models',{recursive:true});
for(const f of await readdir('node_modules/onnxruntime-web/dist'))if(/^ort-wasm-simd-threaded\.jsep\.(wasm|mjs)$/.test(f))await copyFile(`node_modules/onnxruntime-web/dist/${f}`,`public/runtime/${f}`);
for(const name of ['PP-OCRv5_mobile_det','PP-OCRv5_mobile_rec','PP-OCRv6_small_det','PP-OCRv6_small_rec']){
 const url=`https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/${name}_onnx_infer.tar`;
 console.log(`Downloading official model: ${name}`);const r=await fetch(url);if(!r.ok)throw Error(`${r.status} ${url}`);const b=Buffer.from(await r.arrayBuffer());await writeFile(`public/models/${name}.tar`,b);console.log(`${name}: ${b.length} bytes`);
}
