// Local web interface. Listens on 127.0.0.1 only.
// Protection against other websites open in the same browser: host check (DNS rebinding),
// a random session token on every API call, no CORS headers, strict Content-Security-Policy.

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), 'public');
const STATIC = {
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
};
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};
const MAX_BODY = 16 * 1024;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { ...HEADERS, 'Content-Type': type });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Request too large'), { status: 413 });
    chunks.push(c);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

export function createApp({ service, explorer = 'https://sepolia.etherscan.io', token = randomBytes(32).toString('hex') }) {
  const html = readFileSync(join(PUBLIC, 'index.html'), 'utf8').replace('__TOKEN__', token);
  const tokenBuf = Buffer.from(token);
  let hosts = [];

  const server = createServer(async (req, res) => {
    try {
      if (!hosts.includes(req.headers.host)) return send(res, 421, { error: 'Unexpected host' });
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/') return send(res, 200, html, 'text/html; charset=utf-8');
      if (req.method === 'GET' && STATIC[url.pathname]) {
        const [file, type] = STATIC[url.pathname];
        return send(res, 200, readFileSync(join(PUBLIC, file), 'utf8'), type);
      }
      if (!url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
      const given = Buffer.from(String(req.headers['x-session-token'] ?? ''));
      if (given.length !== tokenBuf.length || !timingSafeEqual(given, tokenBuf)) return send(res, 403, { error: 'Invalid session' });

      const p = url.pathname.split('/').filter(Boolean);
      if (req.method === 'GET' && p[1] === 'config' && p.length === 2) return send(res, 200, { explorer });
      if (req.method === 'GET' && p[1] === 'status' && p.length === 2) return send(res, 200, await service.status());
      if (req.method === 'GET' && p[1] === 'statements' && p.length === 2) return send(res, 200, service.statements());
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });

      const body = await readJson(req);
      if (p[1] === 'holders' && p.length === 4 && ADDRESS.test(p[2])) {
        if (p[3] === 'claim') return send(res, 200, await service.claim(p[2]));
        if (p[3] === 'figures') return send(res, 200, await service.figuresAsHolder(p[2]));
        if (p[3] === 'statement') return send(res, 200, await service.statement(p[2]));
      }
      if (p.length === 2) {
        if (p[1] === 'fund') return send(res, 200, await service.fund(body.amount));
        if (p[1] === 'open') return send(res, 200, await service.openDistribution());
        if (p[1] === 'end') return send(res, 200, await service.endDistribution());
        if (p[1] === 'totals') return send(res, 200, await service.totals());
        if (p[1] === 'new-distribution') return send(res, 200, await service.newDistribution(body.chfPerShare));
      }
      return send(res, 404, { error: 'Not found' });
    } catch (err) {
      return send(res, err.status ?? 400, { error: err.message });
    }
  });

  return {
    token,
    listen(port = 8790) {
      return new Promise((resolve) => {
        server.listen(port, '127.0.0.1', () => {
          const actual = server.address().port;
          hosts = [`127.0.0.1:${actual}`, `localhost:${actual}`];
          resolve(actual);
        });
      });
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
