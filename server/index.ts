// Production server: event relay + built front end (dist/) on one loopback port.
// Run with `npm start` (builds first) or `npm run server` (expects dist/ to exist).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Vigil } from './state.ts';
import { createVigilHandler } from './app.ts';

const PORT = Number(process.env.LANTERN_PORT ?? 7788);
const HOST = '127.0.0.1';
const distDir = resolve(fileURLToPath(new URL('../dist', import.meta.url)));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const vigil = new Vigil();
vigil.start();
const handle = createVigilHandler(vigil);

const server = createServer((req, res) => {
  handle(req, res, async () => {
    let pathname = '/';
    try {
      pathname = decodeURIComponent((req.url ?? '/').split('?')[0]);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const file = normalize(join(distDir, rel));
    if (file !== distDir && !file.startsWith(distDir + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      try {
        const index = await readFile(join(distDir, 'index.html'));
        res.writeHead(200, { 'content-type': TYPES['.html'] });
        res.end(index);
      } catch {
        res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('dist/ not found. Run `npm run build` first, or use `npm run dev`.');
      }
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`守灵台 Lantern Vigil  →  http://${HOST}:${PORT}`);
});
