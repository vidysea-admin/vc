'use strict';
const http = require('node:http');
const net = require('node:net');
const R = 'D:/vc/.worktrees/host-proxy-ref';
const express = require(R + '/node_modules/.pnpm/express@5.2.1/node_modules/express');
const { createVcHostProxy, nodeHandler } = require(R + '/apps/widget/host-proxy/vc-host-proxy.js');
const crypto = require('node:crypto');
const secret = crypto.randomBytes(32).toString('base64url').slice(0, 43);
const key = 'vck_srv_probe_' + secret;
const seen = [];
const up = http.createServer((req, res) => {
  let b = '';
  req.on('data', (c) => (b += c));
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, headers: req.headers, body: b });
    res.setHeader('content-type', 'application/json');
    res.setHeader('set-cookie', 'x=1');
    res.setHeader('access-control-allow-origin', '*');
    res.end(JSON.stringify({ ok: true, threads: [] }));
  });
});
const results = [];
function rec(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ' ' + (detail || ''));
}
function raw(port, text) {
  return new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(text));
    let out = '';
    s.on('data', (d) => (out += d));
    s.on('end', () => resolve(out));
    s.on('error', () => resolve(out));
    setTimeout(() => {
      s.destroy();
      resolve(out);
    }, 3000);
  });
}
up.listen(0, '127.0.0.1', async () => {
  const upPort = up.address().port;
  let sessionCalls = 0;
  const proxy = createVcHostProxy({
    vcBaseUrl: 'http://127.0.0.1:' + upPort,
    serverKey: key,
    basePath: '/api/vc',
    allowedOrigins: ['https://host.example'],
    getSession: () => {
      sessionCalls++;
      return { studentId: 'stu1', age: 40 };
    },
  });
  const app = express();
  app.use('/api/vc', nodeHandler(proxy));
  app.use(express.json());
  app.use((req, res) => res.status(418).end('fell-through'));
  const srv = app.listen(0, '127.0.0.1', async () => {
    const port = srv.address().port;
    const H = { Origin: 'https://host.example' };
    let r = await fetch(`http://127.0.0.1:${port}/api/vc/threads`, { headers: H });
    let t = await r.text();
    rec('express mounted GET /threads -> 200 via VC /v1/students/stu1/chat/threads', r.status === 200 && seen.length === 1 && seen[0].url === '/v1/students/stu1/chat/threads' && seen[0].headers.authorization === 'Bearer ' + key, `status=${r.status} up=${seen[0] && seen[0].url}`);
    rec('express response has no set-cookie / acao / key', !r.headers.get('set-cookie') && !r.headers.get('access-control-allow-origin') && !t.includes(secret) && r.headers.get('cache-control') === 'no-store', '');
    r = await fetch(`http://127.0.0.1:${port}/api/vc/threads`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ studentId: 'victim', quest: 1 }) });
    await r.text();
    rec('express POST /threads, browser studentId ignored', r.status === 200 && seen[1].url === '/v1/students/stu1/chat/threads' && seen[1].body === '{}', `status=${r.status} body=${seen[1] && seen[1].body}`);
    const before = seen.length;
    const sBefore = sessionCalls;
    const hostile = ['/api/vc//threads', '/api/vc/threads/', '/api/vc/Threads', '/api/vc/threads/%2e%2e', '/api/vc/threads/..;/x', '/api/vc/threads?studentId=victim', '/api/vc/threads/a%2Fb', '/api/vc/threads/../threads', '/api/vc/threads/./abc', '/api/vc/thread%73'];
    for (const p of hostile) {
      const resp = await raw(port, `GET ${p} HTTP/1.1\r\nHost: x\r\nOrigin: https://host.example\r\nConnection: close\r\n\r\n`);
      const status = (resp.match(/^HTTP\/1\.1 (\d+)/) || [])[1];
      const ok = (status === '404' || status === '400') && seen.length === before;
      rec('hostile path ' + p + ' refused (no upstream)', ok, `status=${status}`);
    }
    rec('getSession calls for the hostile paths (informational; the ?studentId one reaches the session step by design and is refused 400 after)', true, `delta=${sessionCalls - sBefore}`);
    const resp1 = await raw(port, `GET http://evil.example/api/vc/threads HTTP/1.1\r\nHost: x\r\nOrigin: https://host.example\r\nConnection: close\r\n\r\n`);
    rec('absolute-form request line not served', seen.length === before && !/^HTTP\/1\.1 200/.test(resp1), resp1.split('\r\n')[0]);
    const resp2 = await raw(port, `GET /api/vc/threads HTTP/1.1\r\nHost: x\r\nOrigin: https://host.example\r\nOrigin: https://evil.example\r\nConnection: close\r\n\r\n`);
    rec('two Origin header lines refused', /^HTTP\/1\.1 403/.test(resp2) && seen.length === before, resp2.split('\r\n')[0]);
    const resp3 = await raw(port, `HEAD /api/vc/threads HTTP/1.1\r\nHost: x\r\nOrigin: https://host.example\r\nConnection: close\r\n\r\n`);
    rec('HEAD not served', !/^HTTP\/1\.1 200/.test(resp3) && seen.length === before, resp3.split('\r\n')[0]);
    const resp4 = await raw(port, `OPTIONS /api/vc/threads HTTP/1.1\r\nHost: x\r\nOrigin: https://host.example\r\nAccess-Control-Request-Method: POST\r\nConnection: close\r\n\r\n`);
    rec('OPTIONS 404 no ACAO', /^HTTP\/1\.1 404/.test(resp4) && !/access-control/i.test(resp4), resp4.split('\r\n')[0]);
    const big = 'x'.repeat(200 * 1024);
    const resp5 = await raw(port, `POST /api/vc/threads/abc/turns HTTP/1.1\r\nHost: x\r\nOrigin: https://host.example\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n${big.length.toString(16)}\r\n${big}\r\n0\r\n\r\n`);
    rec('chunked 200KiB body -> 413, no upstream', /^HTTP\/1\.1 413/.test(resp5) && seen.length === before, resp5.split('\r\n')[0]);
    r = await fetch(`http://127.0.0.1:${port}/api/vc/profile`, { method: 'GET', headers: { ...H, 'X-HTTP-Method-Override': 'POST', 'X-VC-Student-Id': 'victim', 'X-VC-Student-Age': '5', Authorization: 'Bearer vck_srv_evil_' + 'A'.repeat(43), Cookie: 'sid=' + secret } });
    await r.text();
    const last = seen[seen.length - 1];
    rec('browser identity headers not forwarded', r.status === 200 && last.method === 'GET' && last.headers['x-vc-student-id'] === 'stu1' && last.headers['x-vc-student-age'] === '40' && last.headers.authorization === 'Bearer ' + key && !last.headers.cookie, `status=${r.status}`);
    rec('upstream header names seen by the real server', true, Object.keys(last.headers).sort().join(','));
    r = await fetch(`http://127.0.0.1:${port}/other`);
    rec('non-mount path falls through to the app', r.status === 418, String(r.status));
    srv.close();
    up.close();
    const failed = results.filter((x) => !x.ok);
    console.log('SUMMARY total=' + results.length + ' failed=' + failed.length);
    process.exit(failed.length ? 1 : 0);
  });
});
