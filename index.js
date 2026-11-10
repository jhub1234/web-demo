const http = require('http');
const fs = require('fs');
const net = require('net');
const path = require('path');
const zlib = require('zlib');
const https = require('https');

const BIN = '/tmp/bin';
const CORE_PORT = 8081;
const WS_PATH = '/vmess-argo';
const UUID = 'b9e84ab7-a6f7-41fd-a6d4-1e06ff987a1f';
const PORT = Number(process.env.PORT || 8000);
const TUNNEL_PORT = 8001;

function log(s) { console.log(new Date().toISOString(), s); }
fs.mkdirSync(BIN, { recursive: true });

function downloadBuffer(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return downloadBuffer(res.headers.location).then(resolve, reject);
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
    req.setTimeout(120000, () => req.destroy(new Error('timeout')));
  });
}

const CORE_URLS = [
  'https://github.com/SagerNet/sing-box/releases/download/v1.14.4/sing-box-1.14.4-linux-amd64-musl.tar.gz',
  'https://ghfast.top/https://github.com/SagerNet/sing-box/releases/download/v1.14.4/sing-box-1.14.4-linux-amd64-musl.tar.gz',
  'https://gh-proxy.com/https://github.com/SagerNet/sing-box/releases/download/v1.14.4/sing-box-1.14.4-linux-amd64-musl.tar.gz'
];

function extractTarGz(buf, destDir, pickName) {
  const tar = zlib.gunzipSync(buf);
  let off = 0;
  while (off + 512 <= tar.length) {
    const h = tar.slice(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const name = h.slice(0, 100).toString('utf8').replace(/\0.*$/, '');
    const size = parseInt(h.slice(124, 136).toString('utf8').replace(/\0.*$/, '').trim(), 8) || 0;
    const type = String.fromCharCode(h[156]);
    if ((type === '0' || type === '\0') && name.endsWith(pickName)) {
      fs.writeFileSync(path.join(destDir, pickName), tar.slice(off + 512, off + 512 + size));
      return true;
    }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return false;
}

async function ensureCore() {
  const out = path.join(BIN, 'core');
  if (fs.existsSync(out)) return out;
  for (const u of CORE_URLS) {
    try {
      log('dl core ' + u.slice(8, 52));
      const buf = await downloadBuffer(u);
      if (extractTarGz(buf, BIN, 'sing-box')) {
        fs.renameSync(path.join(BIN, 'sing-box'), out);
        fs.chmodSync(out, 0o755);
        log('core ready ' + fs.statSync(out).size);
        return out;
      }
      log('extract failed from ' + u.slice(8, 52));
    } catch (e) { log('dl fail ' + u.slice(8, 52) + ' ' + (e.message || e)); }
  }
  log('core unavailable');
  return null;
}

function writeCoreConfig() {
  fs.writeFileSync('/tmp/config.json', JSON.stringify({
    log: { level: 'error', timestamp: true },
    inbounds: [{
      type: 'vmess', tag: 'in', listen: '127.0.0.1', listen_port: CORE_PORT,
      users: [{ uuid: UUID }],
      transport: { type: 'ws', path: WS_PATH, early_data_header_name: 'Sec-WebSocket-Protocol' }
    }],
    outbounds: [{ type: 'direct', tag: 'direct' }],
    route: { final: 'direct' }
  }));
}

function startAndWatch() {
  writeCoreConfig();
  (async () => {
    const core = await ensureCore();
    if (core) {
      const p = require('child_process').spawn(core, ['run', '-c', '/tmp/config.json'], { stdio: 'ignore' });
      p.on('exit', (c) => log('core exited ' + c));
    }
  })();
}

const html = fs.readFileSync(path.join(process.cwd(), 'www', 'index.html'));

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
    srv.once('error', (e) => { log('listen ' + p + ' err ' + e.code); resolve(false); });
    srv.listen(p, '0.0.0.0', () => { log('listening ' + p); resolve(true); });
  });
}

process.on('unhandledRejection', (e) => log('unhandled: ' + (e && e.message)));

(async () => {
  await listenOnce(makeServer(), PORT);
  if (TUNNEL_PORT !== PORT) await listenOnce(makeServer(), TUNNEL_PORT);
  startAndWatch();
})();
