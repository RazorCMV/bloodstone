// node serve.mjs FOLDER PORT: static files on 127.0.0.1, for a local build of the app.
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
const [root, port] = [process.argv[2], Number(process.argv[3] ?? 4173)];
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
createServer(async (q, r) => {
  let path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (path.endsWith('/')) path += 'index.html';
  try { const body = await readFile(join(root, path)); r.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'content-length': body.length }); r.end(body); }
  catch { r.writeHead(404); r.end('not found'); }
}).listen(port, '127.0.0.1');
