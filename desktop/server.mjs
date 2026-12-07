import {createServer} from 'node:http';
import {readFile, stat} from 'node:fs/promises';
import {resolve, sep, extname} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createLocalStore, localStorageMiddleware} from '../server/local-storage.mjs';

const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
export async function startDesktopServer({assets, directory, port=0}) {
  const root=resolve(assets),store=createLocalStore(directory),middleware=localStorageMiddleware(store);
  const cookieName='yujian_'+randomBytes(8).toString('hex'),secret=randomBytes(32).toString('hex');
  let origin;
  const server=createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    if(req.headers.host!==new URL(origin).host || req.headers.origin && req.headers.origin!==origin || req.headers['sec-fetch-site']==='cross-site' || !req.headers.cookie?.split(';').some(c=>c.trim()===`${cookieName}=${secret}`)) {
      res.writeHead(403);res.end('Forbidden');return;
    }
    await middleware(req,res,async()=>{
      if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
      try {
        const pathname=decodeURIComponent(new URL(req.url,origin).pathname);
        const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
        if(!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
        if(!(await stat(file)).isFile())throw Error('Not a file');
        res.setHeader('Content-Type',types[extname(file)]??'application/octet-stream');
        res.end(req.method==='HEAD'?undefined:await readFile(file));
      } catch {res.writeHead(404);res.end('Not found');}
    });
  });
  try {await new Promise((accept,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',accept);});}
  catch(error){store.close();throw error;}
  origin=`http://127.0.0.1:${server.address().port}`;
  return {origin,cookie:{url:origin,name:cookieName,value:secret,httpOnly:true,sameSite:'strict'},
    close:()=>new Promise((accept,reject)=>server.close(error=>{store.close();error?reject(error):accept();}))};
}
