// Static server for local play: node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
const root = fileURLToPath(new URL('../public', import.meta.url)), port = Number(process.env.PORT || process.argv[2] || 4173);
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
export const server = createServer(async (q, r) => {
  try {
    const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)), f = join(root, p.endsWith(sep) ? p + 'index.html' : p);
    if (!f.startsWith(root)) throw 0;
    const b = await readFile(f), z = !f.endsWith('.woff2');
    r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache', ...(z && { 'content-encoding': 'gzip' }) }); r.end(z ? gzipSync(b) : b);
  } catch { r.writeHead(404); r.end('Not found'); }
}).listen(port, () => console.log(`Crosshairs on http://localhost:${port}`));
