import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

export function preview(port = 0, host = '127.0.0.1') {
  const root = new URL('../dist/', import.meta.url);
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };
  return createServer(async (req, res) => {
    const name = basename(new URL(req.url, 'http://localhost').pathname) || 'index.html';
    try {
      const data = await readFile(new URL(encodeURIComponent(name), root));
      res.writeHead(200, { 'Content-Type': types[extname(name)] ?? 'application/octet-stream' }).end(data);
    } catch {
      res.writeHead(404).end('Not found');
    }
  }).listen(port, host);
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const server = preview(Number(process.env.PORT ?? 4173), '0.0.0.0');
  server.on('listening', () => console.log('MONEY Mate running on port', server.address().port));
}
