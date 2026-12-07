import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import {localStoragePlugin} from './server/local-storage.mjs';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
export default defineConfig({plugins:[vue(),localStoragePlugin(),{name:'local-ort-assets',configureServer(server){server.middlewares.use(async(req,res,next)=>{const path=(req.url??'').split('?')[0];if(!/^\/runtime\/ort-wasm[\w.-]+\.(mjs|wasm)$/.test(path))return next();try{const data=await readFile(resolve('public'+path));res.setHeader('Content-Type',path.endsWith('.mjs')?'text/javascript':'application/wasm');res.end(data);}catch{next();}})}}],server:{host:'127.0.0.1',port:5173,strictPort:true,fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/data/**']}},preview:{host:'127.0.0.1'},worker:{format:'es'},build:{target:'es2022'}});
