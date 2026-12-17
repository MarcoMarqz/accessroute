import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
export const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2),option=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const base=option('--base','/'),host=option('--host','127.0.0.1'),port=Number(option('--port','4173'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/'&&base!=='/'){res.writeHead(302,{Location:base});res.end();return;}
  if(!pathname.startsWith(base)){res.writeHead(404);res.end('Not found');return;}
  try{
    const relative=decodeURIComponent(pathname.slice(base.length)),target=path.resolve(root,relative||'index.html');
    if(!target.startsWith(root)||relative.split('/').some(part=>part.startsWith('.'))){res.writeHead(404);res.end('Not found');return;}
    // The preview exposes exactly the files that are deployed to Pages.
    if(relative&&!['index.html','assets','data','iu.jpg','purdue.jpg','butler.jpg'].includes(relative.split('/')[0])){res.writeHead(404);res.end('Not found');return;}
    const info=await stat(target);if(!info.isFile())throw new Error('Not a file');
    const bytes=await readFile(target);res.writeHead(200,{'Content-Type':mime[path.extname(target)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:bytes);
  }catch{res.writeHead(404);res.end('Not found');}
});
server.listen(port,host,()=>console.log(`AccessRoute preview: http://${host}:${port}${base}`));
