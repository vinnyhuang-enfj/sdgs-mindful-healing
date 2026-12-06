import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import handler from '../api/[...path].js';
const root = resolve(import.meta.dirname, '..', 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) return handler(req, res);
  const file = url.pathname === '/' ? '/index.html' : url.pathname === '/admin/visitors' ? '/admin/visitors.html' : url.pathname;
  const target = resolve(root, '.' + file);
  if (!target.startsWith(root + '\\') && !target.startsWith(root + '/')) { res.writeHead(403).end(); return; }
  try {
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.end(await readFile(target));
  } catch { res.writeHead(404).end('Not found'); }
}).listen(Number(process.env.PORT) || 8080, '127.0.0.1', () => console.log('Local analytics preview: http://127.0.0.1:' + (process.env.PORT || 8080)));
