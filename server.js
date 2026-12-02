import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';

const root = fileURLToPath(new URL('.',import.meta.url));
const types = { '.html':'text/html; charset=utf-8','.css':'text/css','.ttf':'font/ttf','.woff2':'font/woff2','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.wav':'audio/wav','.mp3':'audio/mpeg','.flac':'audio/flac','.m4a':'audio/mp4','.ogg':'audio/ogg' };
const port = Number(process.env.PORT || 4173);
createServer(async (request,response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    const path = resolve(root,'.'+(pathname.endsWith('/') ? pathname+'index.html' : pathname));
    const type = types[extname(path)];
    if (!path.startsWith(resolve(root)+sep) || !type || !['GET','HEAD'].includes(request.method)) {
      response.writeHead(404).end(); return;
    }
    const file = await readFile(path);
    response.writeHead(200,{'Content-Type':type,'Content-Length':file.length,'Cache-Control':'no-cache'});
    response.end(request.method==='HEAD' ? undefined : file);
  } catch { response.writeHead(404).end(); }
}).listen(port,'127.0.0.1',()=>console.log('Sonomorph Studio: http://127.0.0.1:'+port));

