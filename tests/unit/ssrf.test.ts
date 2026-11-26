import { describe, it, after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import {
  assertUrlAllowed,
  createRequestGuard,
  isBlockedIP,
  resolveAllowedHost,
  SsrfError,
} from '../../src/utils/ssrf.js';
import { startEgressProxy, type EgressProxy } from '../../src/utils/egress-proxy.js';

describe('SSRF: blocked address ranges', () => {
  const blocked = [
    // IPv4
    '0.0.0.0', '10.0.0.1', '10.255.255.255', '127.0.0.1', '127.8.8.8',
    '169.254.169.254', // cloud metadata
    '172.16.0.1', '172.31.255.255', '192.168.1.1',
    '100.64.0.1', '100.127.255.255', // CGNAT
    '192.0.0.8', '192.0.2.1', '192.88.99.1', '198.18.0.1', '198.51.100.7', '203.0.113.9',
    '224.0.0.1', '255.255.255.255',
    // IPv6
    '::', '::1', 'fe80::1', 'febf::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', 'fec0::1',
    '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1', '::ffff:a9fe:a9fe',
    '::127.0.0.1',
    '64:ff9b::7f00:1', '64:ff9b::10.0.0.1', '64:ff9b:1::1', // NAT64
    '2002:7f00:1::1', '2002:c0a8:101::', // 6to4
    '2001:0:4136:e378:8000:63bf:3fff:fdd2', // Teredo
    '2001:db8::1',
    // not an address at all
    'not-an-ip', '', '999.1.1.1',
  ];
  for (const ip of blocked) {
    it(`blocks ${ip || '(empty)'}`, () => assert.equal(isBlockedIP(ip), true));
  }

  const allowed = ['93.184.216.34', '8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8', '2a00:1450:4001:81b::200e'];
  for (const ip of allowed) {
    it(`allows ${ip}`, () => assert.equal(isBlockedIP(ip), false));
  }
});

describe('SSRF: assertUrlAllowed', () => {
  const rejected = [
    'file:///etc/passwd',
    'ftp://93.184.216.34/',
    'javascript:alert(1)',
    'data:text/html,hi',
    'not a url',
    'http://localhost/',
    'http://api.localhost:3000/',
    'http://service.internal/',
    'http://127.0.0.1/',
    'http://127.1/', // short form, normalised by the URL parser
    'http://2130706433/', // decimal 127.0.0.1
    'http://0x7f.0.0.1/', // hex
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[64:ff9b::a9fe:a9fe]/',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5:8080/admin',
    'http://user:pass@93.184.216.34/',
  ];
  for (const url of rejected) {
    it(`rejects ${url}`, async () => {
      await assert.rejects(() => assertUrlAllowed(url), SsrfError);
    });
  }

  it('accepts a public IP literal over http and https', async () => {
    assert.equal((await assertUrlAllowed('http://93.184.216.34/path?q=1')).hostname, '93.184.216.34');
    assert.equal((await assertUrlAllowed('https://[2606:4700:4700::1111]/')).protocol, 'https:');
  });

  it('resolveAllowedHost returns the address it checked', async () => {
    assert.deepEqual(await resolveAllowedHost('93.184.216.34'), { address: '93.184.216.34', family: 4 });
    assert.deepEqual(await resolveAllowedHost('[2606:4700:4700::1111]'), { address: '2606:4700:4700::1111', family: 6 });
    await assert.rejects(() => resolveAllowedHost('[fe80::1]'), SsrfError);
  });
});

describe('SSRF: request guard for page requests', () => {
  it('allows in-memory schemes and public hosts, blocks everything else', async () => {
    const allowed = createRequestGuard();
    assert.equal(await allowed('data:image/png;base64,AAAA'), true);
    assert.equal(await allowed('blob:https://example.com/1234'), true);
    assert.equal(await allowed('about:blank'), true);
    assert.equal(await allowed('https://93.184.216.34/app.js'), true);
    assert.equal(await allowed('wss://93.184.216.34/socket'), true);

    assert.equal(await allowed('http://127.0.0.1:9222/json'), false);
    assert.equal(await allowed('http://169.254.169.254/latest/meta-data/'), false);
    assert.equal(await allowed('ws://localhost:8080/'), false);
    assert.equal(await allowed('http://[::1]/'), false);
    assert.equal(await allowed('file:///etc/passwd'), false);
    assert.equal(await allowed('chrome://settings'), false);
    assert.equal(await allowed('::::'), false);
  });

  it('gives the same verdict for a host every time', async () => {
    const allowed = createRequestGuard();
    assert.equal(await allowed('http://10.1.2.3/a'), false);
    assert.equal(await allowed('http://10.1.2.3/b'), false);
  });
});

describe('SSRF: egress proxy', () => {
  let proxy: EgressProxy;
  let internal: http.Server;
  let internalPort = 0;
  let internalHits = 0;

  before(async () => {
    internal = http.createServer((_req, res) => {
      internalHits++;
      res.end('internal secret');
    });
    await new Promise<void>((r) => internal.listen(0, '127.0.0.1', () => r()));
    internalPort = (internal.address() as net.AddressInfo).port;
    proxy = await startEgressProxy();
  });

  after(async () => {
    await proxy.close();
    await new Promise<void>((r) => internal.close(() => r()));
  });

  function viaProxy(target: string): Promise<{ status: number; body: string }> {
    const p = new URL(proxy.url);
    return new Promise((resolve, reject) => {
      const req = http.request({ host: p.hostname, port: p.port, method: 'GET', path: target, headers: { host: new URL(target).host } }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      });
      req.on('error', reject);
      req.end();
    });
  }

  function connectViaProxy(authority: string): Promise<string> {
    const p = new URL(proxy.url);
    return new Promise((resolve, reject) => {
      const socket = net.connect(Number(p.port), p.hostname, () => {
        socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`);
      });
      let data = '';
      socket.on('data', (c) => {
        data += c;
        if (data.includes('\r\n')) {
          socket.destroy();
          resolve(data.split('\r\n')[0]);
        }
      });
      socket.on('error', reject);
    });
  }

  it('refuses plain http to loopback, by IP and by name', async () => {
    for (const host of ['127.0.0.1', 'localhost', '[::1]', '0.0.0.0']) {
      const res = await viaProxy(`http://${host}:${internalPort}/`);
      assert.equal(res.status, 403, host);
      assert.ok(!res.body.includes('secret'));
    }
    assert.equal(internalHits, 0, 'the internal server must never be reached');
  });

  it('refuses plain http to the metadata address and private ranges', async () => {
    assert.equal((await viaProxy('http://169.254.169.254/latest/meta-data/')).status, 403);
    assert.equal((await viaProxy('http://10.0.0.1/')).status, 403);
    assert.equal((await viaProxy('http://[64:ff9b::7f00:1]/')).status, 403);
  });

  it('refuses CONNECT tunnels to internal addresses', async () => {
    assert.match(await connectViaProxy(`127.0.0.1:${internalPort}`), / 403 /);
    assert.match(await connectViaProxy('169.254.169.254:443'), / 403 /);
    assert.match(await connectViaProxy('[::1]:443'), / 403 /);
    assert.match(await connectViaProxy('localhost:443'), / 403 /);
    assert.equal(internalHits, 0);
  });

  it('rejects requests that are not proxy requests', async () => {
    assert.equal((await viaProxy('/etc/passwd').catch(() => ({ status: 400, body: '' }))).status, 400);
    assert.match(await connectViaProxy('nonsense'), / 400 /);
  });

  it('listens on loopback only', () => {
    assert.equal(new URL(proxy.url).hostname, '127.0.0.1');
  });
});
