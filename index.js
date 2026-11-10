const http = require('http');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const https = require('https');

const APP = process.cwd();
const BIN = '/tmp/bin';
const CORE_PORT = 8081;
const WS_PATH = '/vmess-argo';
const UUID = 'b9e84ab7-a6f7-41fd-a6d4-1e06ff987a1f';
const PORT = Number(process.env.PORT || 8000);
const TUNNEL_PORT = 8001;
const TOKEN = process.env.TUNNEL_TOKEN || '';

function log(s) { console.log(new Date().toISOString(), s); }

fs.mkdirSync(BIN, { recursive: true });

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return download(res.headers.location, dest).then(resolve, reject);
      }
      const f = fs.createWriteStream(dest);
      res.pipe(f);
      f.on('finish', () => f.close(() => resolve(dest)));
      f.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(90000, () => req.destroy(new Error('timeout')));
  });
}

async function ensureCore() {
  const out = path.join(BIN, 'core');
  if (fs.existsSync(out)) return out;
  const tgz = path.join(BIN, 'c.tgz');
  const urls = [
    'https://github.com/SagerNet/sing-box/releases/download/v1.14.4/sing-box-1.14.4-linux-amd64-musl.tar.gz',
    'https://ghfast.top/https://github.com/SagerNet/sing-box/releases/download/v1.14.4/sing-box-1.14.4-linux-amd64-musl.tar.gz'
  ];
  for (const u of urls) {
    try { await download(u, tgz); break; } catch (e) { log('core dl fail ' + u.slice(0, 60)); }
  }
  try {
    execFileSync('tar', ['-xzf', tgz, '-C', BIN], { stdio: 'ignore' });
    const found = fs.readdirSync(BIN).find((n) => /^sing-box/.test(n) && fs.statSync(path.join(BIN, n)).isDirectory());
    if (found) { fs.renameSync(path.join(BIN, found, 'sing-box'), out); fs.rmSync(path.join(BIN, found), { recursive: true, force: true }); }
    fs.chmodSync(out, 0o755);
  } catch (e) { log('core extract err ' + e.message); }
  try { fs.rmSync(tgz, { force: true }); } catch (e) {}
  return fs.existsSync(out) ? out : null;
}

async function ensureEdge() {
  const out = path.join(BIN, 'edge');
  if (fs.existsSync(out)) return out;
  const urls = [
    'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64',
    'https://ghfast.top/https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64'
  ];
  for (const u of urls) {
    try { await download(u, out); break; } catch (e) { log('edge dl fail ' + u.slice(0, 60)); }
  }
  try { fs.chmodSync(out, 0o755); } catch (e) {}
  return fs.existsSync(out) ? out : null;
}

function writeCoreConfig() {
  const cfg = {
    log: { level: 'error', timestamp: true },
    inbounds: [{
      type: 'vmess', tag: 'in', listen: '127.0.0.1', listen_port: CORE_PORT,
      users: [{ uuid: UUID }],
      transport: { type: 'ws', path: WS_PATH, early_data_header_name: 'Sec-WebSocket-Protocol' }
    }],
    outbounds: [{ type: 'direct', tag: 'direct' }],
    route: { final: 'direct' }
  };
  fs.writeFileSync('/tmp/config.json', JSON.stringify(cfg));
}

function startAndWatch() {
  writeCoreConfig();
  (async () => {
    const core = await ensureCore();
    if (core) spawn(core, ['run', '-c', '/tmp/config.json'], { stdio: 'ignore' });
    else log('core unavailable');
    const edge = await ensureEdge();
    if (edge && TOKEN) spawn(edge, ['tunnel', '--no-autoupdate', '--edge-ip-version', 'auto', '--protocol', 'http2', 'run', '--token', TOKEN], { stdio: 'ignore' });
    else log('edge unavailable or no token');
  })();
}

const html = fs.readFileSync(path.join(APP, 'www', 'index.html'));

function handleUpgrade(req, socket) {
  const u = new URL(req.url, 'http://x');
  if (u.pathname !== WS_PATH) { socket.destroy(); return; }
  const target = net.connect(CORE_PORT, '127.0.0.1', () => {
    target.write(
      req.method + ' ' + req.url + ' HTTP/1.1\r\n' +
      Object.entries(req.headers).map(([k, v]) => k + ': ' + v).join('\r\n') + '\r\n\r\n'
    );
  });
  target.on('error', () => socket.destroy());
  socket.on('error', () => target.destroy());
  target.pipe(socket);
  socket.pipe(target);
}

function makeServer() {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === WS_PATH) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  srv.on('upgrade', handleUpgrade);
  return srv;
}

function listenOnce(srv, p) {
  return new Promise((resolve) => {
    srv.once('error', (e) => { log('listen '+p+' err '+e.code); resolve(false); });
    srv.listen(p, '0.0.0.0', () => { log('listening on '+p); resolve(true); });
  });
}

process.on('unhandledRejection', (e) => log('unhandled: ' + (e && e.message)));

(async () => {
  const srvA = makeServer();
  await listenOnce(srvA, PORT);
  if (TUNNEL_PORT !== PORT) {
    const srvB = makeServer();
    await listenOnce(srvB, TUNNEL_PORT);
  }
  startAndWatch();
})();
