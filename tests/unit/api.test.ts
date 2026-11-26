import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type { AuditResult, AuditStore } from '../../src/types/audit.js';
import { buildApp, APP_VERSION, APP_NAME } from '../../src/app.js';
import { createMemoryStore } from '../../src/store/index.js';
import { isAdminToken } from '../../src/utils/admin.js';
import { resetRateLimits } from '../../src/utils/rate-limit.js';
import { buildScanReport } from '../../src/report/build.js';
import { activeEmitterCount, createScanEmitter, emitScanProgress, endScanEmitter, getScanEmitter } from '../../src/scan-events.js';

const TOKEN = 'correct-horse-battery-staple';
const GATED = ['/api/domains', '/api/history?url=https://example.com/', '/api/scans', '/api/db-status', '/api/score?url=https://example.com/', '/api/admin/check'];
const NOT_FOUND = { error: 'Not found' };

function audit(id: string, timestamp: string, overrides: Partial<AuditResult> = {}): AuditResult {
  return {
    id,
    url: 'https://example.com/',
    timestamp,
    status: 'completed',
    violations: [],
    passes: 10,
    incomplete: 0,
    inapplicable: 0,
    framework: 'en301549-v3',
    videoAnalysis: 'none',
    duration: 1500,
    ...overrides,
  };
}

const imageAlt = {
  id: 'image-alt',
  impact: 'critical' as const,
  description: 'Images must have alternative text',
  helpUrl: 'https://example.com/help',
  wcagCriteria: ['1.1.1'],
  en301549Clauses: ['9.1.1.1'],
  nodes: [{ html: '<img src="x.png">', target: ['img'], failureSummary: 'Fix', screenshot: 'data:image/jpeg;base64,SCREENSHOTDATA' }],
};

let app: FastifyInstance;
let store: AuditStore;
const savedToken = process.env.ADMIN_TOKEN;

before(async () => {
  store = createMemoryStore();
  app = await buildApp({ store });
});
after(async () => {
  await app.close();
  if (savedToken === undefined) delete process.env.ADMIN_TOKEN;
  else process.env.ADMIN_TOKEN = savedToken;
});
beforeEach(() => {
  delete process.env.ADMIN_TOKEN;
  resetRateLimits();
});

describe('admin gate: token check', () => {
  it('accepts only the exact token', () => {
    assert.equal(isAdminToken(TOKEN, TOKEN), true);
    assert.equal(isAdminToken(TOKEN + 'x', TOKEN), false);
    assert.equal(isAdminToken(TOKEN.slice(0, -1), TOKEN), false);
    assert.equal(isAdminToken(TOKEN.toUpperCase(), TOKEN), false);
    assert.equal(isAdminToken('', TOKEN), false);
  });

  it('nobody is admin when no token is configured', () => {
    assert.equal(isAdminToken('', ''), false);
    assert.equal(isAdminToken('anything', undefined), false);
    assert.equal(isAdminToken('undefined', undefined), false);
    assert.equal(isAdminToken('', undefined), false);
  });

  it('rejects values that are not a single string', () => {
    assert.equal(isAdminToken(undefined, TOKEN), false);
    assert.equal(isAdminToken([TOKEN, TOKEN], TOKEN), false);
    assert.equal(isAdminToken(null, TOKEN), false);
  });
});

describe('admin gate: routes', () => {
  it('answers 404 Not found on every gated route when ADMIN_TOKEN is unset, even with a header', async () => {
    for (const url of GATED) {
      for (const headers of [{}, { 'x-admin-token': TOKEN }, { 'x-admin-token': '' }]) {
        const res = await app.inject({ method: 'GET', url, headers });
        assert.equal(res.statusCode, 404, url);
        assert.deepEqual(res.json(), NOT_FOUND, url);
      }
    }
  });

  it('answers 404 Not found when the header is missing or wrong', async () => {
    process.env.ADMIN_TOKEN = TOKEN;
    for (const url of GATED) {
      for (const headers of [{}, { 'x-admin-token': 'wrong' }, { 'x-admin-token': TOKEN + ' ' }, { authorization: `Bearer ${TOKEN}` }]) {
        const res = await app.inject({ method: 'GET', url, headers });
        assert.equal(res.statusCode, 404, url);
        assert.deepEqual(res.json(), NOT_FOUND, url);
      }
    }
  });

  it('does not accept the token as a query parameter', async () => {
    process.env.ADMIN_TOKEN = TOKEN;
    const res = await app.inject({ method: 'GET', url: `/api/domains?key=${TOKEN}&x-admin-token=${TOKEN}` });
    assert.equal(res.statusCode, 404);
  });

  it('a refused request looks exactly like a route that does not exist', async () => {
    process.env.ADMIN_TOKEN = TOKEN;
    const missing = await app.inject({ method: 'GET', url: '/api/no-such-route' });
    const refused = await app.inject({ method: 'GET', url: '/api/domains' });
    assert.equal(missing.statusCode, refused.statusCode);
    assert.equal(missing.body, refused.body);
    assert.equal(missing.headers['content-type'], refused.headers['content-type']);
  });

  it('lets the owner in with the right header', async () => {
    process.env.ADMIN_TOKEN = TOKEN;
    const headers = { 'x-admin-token': TOKEN };
    const check = await app.inject({ method: 'GET', url: '/api/admin/check', headers });
    assert.equal(check.statusCode, 204);
    assert.equal(check.body, '');

    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/domains', headers })).json(), { domains: [] });
    const history = await app.inject({ method: 'GET', url: '/api/history?url=https://example.com/', headers });
    assert.deepEqual(history.json(), { url: 'https://example.com/', scanCount: 0, scans: [] });
    assert.equal((await app.inject({ method: 'GET', url: '/api/scans', headers })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: '/api/db-status', headers })).json().persistence, 'memory');
  });

  it('validates limit: a positive whole number, capped', async () => {
    process.env.ADMIN_TOKEN = TOKEN;
    const headers = { 'x-admin-token': TOKEN };
    for (const bad of ['0', '-1', 'abc', '1.5', '1;drop']) {
      const res = await app.inject({ method: 'GET', url: `/api/domains?limit=${encodeURIComponent(bad)}`, headers });
      assert.equal(res.statusCode, 400, bad);
      const hist = await app.inject({ method: 'GET', url: `/api/history?domain=example.com&limit=${encodeURIComponent(bad)}`, headers });
      assert.equal(hist.statusCode, 400, bad);
    }
    assert.equal((await app.inject({ method: 'GET', url: '/api/domains?limit=100000', headers })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: '/api/history', headers })).statusCode, 400);
  });

  it('public routes stay public', async () => {
    assert.equal((await app.inject({ method: 'GET', url: '/health' })).statusCode, 200);
    const frameworks = await app.inject({ method: 'GET', url: '/api/frameworks' });
    assert.equal(frameworks.statusCode, 200);
    assert.deepEqual(frameworks.json().map((f: { id: string }) => f.id), ['en301549-v3', 'en301549-v4', 'ada-wcag21aa']);
  });
});

describe('version', () => {
  it('reports the product name and the version in package.json', async () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    assert.equal(pkg.version, '0.10.0');
    assert.equal(APP_VERSION, pkg.version);
    assert.equal(APP_NAME, 'EAA Checker');
    const body = (await app.inject({ method: 'GET', url: '/version' })).json();
    assert.equal(body.version, pkg.version);
    assert.equal(body.name, 'EAA Checker');
    assert.equal(body.persistence, 'memory');
  });
});

describe('POST /api/scan and /api/scan/sync: request validation', () => {
  const post = (url: string, payload?: unknown, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url, ...(payload !== undefined && { payload: payload as object }), headers });

  for (const route of ['/api/scan', '/api/scan/sync']) {
    it(`${route}: a missing body is 400`, async () => {
      const res = await post(route);
      assert.equal(res.statusCode, 400);
      assert.equal(typeof res.json().error, 'string');
    });

    it(`${route}: url is required and must be a string`, async () => {
      for (const body of [{}, { url: 123 }, { url: null }, { url: '' }, { url: ['https://example.com'] }, { deepScan: true }]) {
        assert.equal((await post(route, body)).statusCode, 400, JSON.stringify(body));
      }
    });

    it(`${route}: tags, timeout, waitForSelector and any other property are rejected`, async () => {
      const url = 'https://93.184.216.34/';
      for (const extra of [{ tags: ['best-practice'] }, { timeout: 0 }, { timeout: 999999 }, { waitForSelector: '#x' }, { anything: 1 }]) {
        const res = await post(route, { url, ...extra });
        assert.equal(res.statusCode, 400, JSON.stringify(extra));
        assert.match(res.json().error, /additional properties/i);
      }
    });

    it(`${route}: deepScan, maxPages and framework are type and range checked`, async () => {
      const url = 'https://93.184.216.34/';
      const bad = [
        { deepScan: 'yes' }, { deepScan: 1 }, { deepScan: 'true' },
        { maxPages: 0 }, { maxPages: 6 }, { maxPages: 2.5 }, { maxPages: '3' }, { maxPages: -1 },
        { framework: 'section508' }, { framework: 'EN301549-V3' }, { framework: 3 }, { framework: '' },
      ];
      for (const extra of bad) {
        assert.equal((await post(route, { url, ...extra })).statusCode, 400, JSON.stringify(extra));
      }
    });

    it(`${route}: a body that is not a JSON object is refused`, async () => {
      assert.equal((await post(route, '["https://example.com"]', { 'content-type': 'application/json' })).statusCode, 400);
      assert.equal((await post(route, '{not json', { 'content-type': 'application/json' })).statusCode, 400);
      assert.ok([400, 415].includes((await post(route, 'url=https://example.com', { 'content-type': 'text/plain' })).statusCode));
    });

    it(`${route}: internal and non-http targets are refused before any browser starts`, async () => {
      for (const url of ['http://127.0.0.1/', 'http://localhost:5432/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/', 'file:///etc/passwd', 'http://10.0.0.1/', 'not a url']) {
        resetRateLimits();
        const res = await post(route, { url });
        assert.equal(res.statusCode, 400, url);
        assert.equal(typeof res.json().error, 'string');
      }
    });
  }

  it('is rate limited per client', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) {
      last = (await post('/api/scan', { url: 'http://127.0.0.1/' })).statusCode;
    }
    assert.equal(last, 429);
  });
});

describe('GET /api/scan/:id: poll response', () => {
  it('carries status only: no screenshots, no element HTML, no streaming data', async () => {
    const a = audit('11111111-1111-4111-8111-111111111111', '2026-11-01T10:00:00.000Z', {
      url: 'https://poll.example.com/',
      violations: [imageAlt],
      streaming: { manifests: [{ url: 'https://cdn.example.com/a.m3u8', type: 'hls', subtitleTracks: [], audioTracks: [], rawContent: '#EXTM3U RAWBODY' }], findings: [] } as never,
    });
    store.set(a.id, a);
    const res = await app.inject({ method: 'GET', url: `/api/scan/${a.id}` });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(Object.keys(res.json()).sort(), ['deepScan', 'duration', 'framework', 'id', 'status', 'timestamp', 'url']);
    assert.equal(res.json().status, 'completed');
    for (const secret of ['SCREENSHOTDATA', 'RAWBODY', 'rawContent', '<img', 'violations', 'streaming']) {
      assert.ok(!res.body.includes(secret), secret);
    }
  });

  it('maps pending and running to in_progress and includes the error of a failed scan', async () => {
    store.set('p', audit('p', '2026-11-01T10:00:00.000Z', { status: 'pending' }));
    store.set('f', audit('f', '2026-11-01T10:00:00.000Z', { status: 'failed', error: 'The server answered with HTTP 404.' }));
    assert.equal((await app.inject({ method: 'GET', url: '/api/scan/p' })).json().status, 'in_progress');
    const failed = (await app.inject({ method: 'GET', url: '/api/scan/f' })).json();
    assert.equal(failed.status, 'failed');
    assert.equal(failed.error, 'The server answered with HTTP 404.');
    assert.equal((await app.inject({ method: 'GET', url: '/api/scan/nope' })).statusCode, 404);
  });
});

describe('report, comparison and trend', () => {
  const first = audit('aaaaaaaa-0000-4000-8000-000000000001', '2026-11-01T10:00:00.000Z', { violations: [imageAlt] });
  const second = audit('aaaaaaaa-0000-4000-8000-000000000002', '2026-11-02T10:00:00.000Z');
  const third = audit('aaaaaaaa-0000-4000-8000-000000000003', '2026-11-03T10:00:00.000Z', { violations: [imageAlt] });
  const otherFramework = audit('aaaaaaaa-0000-4000-8000-000000000004', '2026-11-02T12:00:00.000Z', { framework: 'ada-wcag21aa', violations: [imageAlt] });
  const otherUrl = audit('aaaaaaaa-0000-4000-8000-000000000005', '2026-11-02T13:00:00.000Z', { url: 'https://example.org/' });

  before(() => {
    for (const a of [first, second, third, otherFramework, otherUrl]) store.set(a.id, a);
  });

  it('GET /api/report/:id is exactly what the builder produces', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/report/${first.id}` });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), JSON.parse(JSON.stringify(buildScanReport(first))));
    assert.equal(res.json().summary.verdict, 'not_compliant');
    assert.equal(res.json().framework.id, 'en301549-v3');
  });

  it('answers 404 for an unknown scan and 409 for one that is not complete', async () => {
    assert.equal((await app.inject({ method: 'GET', url: '/api/report/unknown' })).statusCode, 404);
    store.set('running', audit('running', '2026-11-01T10:00:00.000Z', { status: 'running' }));
    const res = await app.inject({ method: 'GET', url: '/api/report/running' });
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().status, 'in_progress');
  });

  it('compares with the scan immediately BEFORE the viewed one, not the newest', async () => {
    // Viewing the second scan: the one before it (first) had a failure that is now fixed.
    // The newest scan (third) has the failure again and must not be used.
    const res = (await app.inject({ method: 'GET', url: `/api/report/${second.id}/comparison` })).json();
    assert.equal(res.hasPrevious, true);
    assert.equal(res.previousScanDate, first.timestamp);
    assert.deepEqual(res.changes, [{ clauseId: '9.1.1.1', previousStatus: 'fail', currentStatus: 'pass', change: 'fixed' }]);

    const latest = (await app.inject({ method: 'GET', url: `/api/report/${third.id}/comparison` })).json();
    assert.equal(latest.previousScanDate, second.timestamp);
    assert.deepEqual(latest.changes, [{ clauseId: '9.1.1.1', previousStatus: 'pass', currentStatus: 'fail', change: 'regression' }]);
  });

  it('the oldest scan has nothing to compare with', async () => {
    const res = (await app.inject({ method: 'GET', url: `/api/report/${first.id}/comparison` })).json();
    assert.deepEqual(res, { hasPrevious: false, changes: [] });
  });

  it('never returns the id of the previous scan', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/report/${third.id}/comparison` });
    assert.ok(!('previousScanId' in res.json()));
    assert.ok(!res.body.includes(second.id));
    assert.ok(!res.body.includes(first.id));
  });

  it('only compares scans of the same framework and URL', async () => {
    assert.deepEqual((await app.inject({ method: 'GET', url: `/api/report/${otherFramework.id}/comparison` })).json(), { hasPrevious: false, changes: [] });
    assert.deepEqual((await app.inject({ method: 'GET', url: `/api/report/${otherUrl.id}/comparison` })).json(), { hasPrevious: false, changes: [] });
  });

  it('GET /api/report/:id/trend gives ReportTrend relative to the viewed scan', async () => {
    const firstScore = buildScanReport(first).summary.passRate;
    const secondScore = buildScanReport(second).summary.passRate;
    assert.ok(firstScore !== null && secondScore !== null && firstScore < secondScore);

    assert.deepEqual((await app.inject({ method: 'GET', url: `/api/report/${first.id}/trend` })).json(), {
      latestScore: firstScore, previousScore: null, trend: 'insufficient_data', scanCount: 1, previousScanDate: null,
    });
    assert.deepEqual((await app.inject({ method: 'GET', url: `/api/report/${second.id}/trend` })).json(), {
      latestScore: secondScore, previousScore: firstScore, trend: 'improving', scanCount: 2, previousScanDate: first.timestamp,
    });
    assert.deepEqual((await app.inject({ method: 'GET', url: `/api/report/${third.id}/trend` })).json(), {
      latestScore: firstScore, previousScore: secondScore, trend: 'declining', scanCount: 3, previousScanDate: second.timestamp,
    });
    assert.equal((await app.inject({ method: 'GET', url: '/api/report/unknown/trend' })).statusCode, 404);
  });
});

describe('scan progress stream', () => {
  const sse = (body: string) =>
    body.split('\n\n').filter((chunk) => chunk.startsWith('data: ')).map((chunk) => JSON.parse(chunk.slice(6)));

  it('a client that connects after completion gets an immediate complete event with the report score', async () => {
    const a = audit('bbbbbbbb-0000-4000-8000-000000000001', '2026-11-05T10:00:00.000Z', { url: 'https://example.net/', violations: [imageAlt] });
    store.set(a.id, a);
    const res = await app.inject({ method: 'GET', url: `/api/scan/${a.id}/stream` });
    assert.equal(res.statusCode, 200);
    assert.match(String(res.headers['content-type']), /text\/event-stream/);
    const summary = buildScanReport(a).summary;
    assert.deepEqual(sse(res.body), [{ type: 'complete', id: a.id, score: summary.passRate, passed: summary.passed, failed: summary.failed }]);
  });

  it('a failed scan gives an immediate error event, an unknown one too', async () => {
    store.set('failed-scan', audit('failed-scan', '2026-11-05T10:00:00.000Z', { status: 'failed', error: 'boom' }));
    assert.deepEqual(sse((await app.inject({ method: 'GET', url: '/api/scan/failed-scan/stream' })).body), [{ type: 'error', id: 'failed-scan', message: 'boom' }]);
    assert.deepEqual(sse((await app.inject({ method: 'GET', url: '/api/scan/never-existed/stream' })).body), [{ type: 'error', message: 'Scan not found' }]);
  });

  it('a running scan streams events and the stream ends on the final event', async () => {
    const a = audit('cccccccc-0000-4000-8000-000000000001', '2026-11-05T11:00:00.000Z', { status: 'running' });
    store.set(a.id, a);
    createScanEmitter(a.id);
    const pending = app.inject({ method: 'GET', url: `/api/scan/${a.id}/stream` });
    await new Promise((r) => setTimeout(r, 50));
    emitScanProgress(a.id, { type: 'phase', phase: 'analyzing', message: 'Running accessibility checks' });
    emitScanProgress(a.id, { type: 'complete', id: a.id, score: 90 });
    const res = await pending;
    assert.deepEqual(sse(res.body).map((e) => e.type), ['phase', 'complete']);
    assert.equal(getScanEmitter(a.id)!.listenerCount('progress'), 0, 'listener is removed when the stream ends');
    endScanEmitter(a.id, 0);
  });

  it('the emitter is deleted shortly after the scan ends, not on a fixed timer', async () => {
    await new Promise((r) => setTimeout(r, 10)); // let emitters from earlier tests expire
    const before = activeEmitterCount();
    createScanEmitter('short-lived');
    assert.ok(getScanEmitter('short-lived'));
    assert.equal(activeEmitterCount(), before + 1);
    endScanEmitter('short-lived', 10);
    assert.ok(getScanEmitter('short-lived'), 'still there during the grace period');
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(getScanEmitter('short-lived'), undefined);
    assert.equal(activeEmitterCount(), before);
  });
});
