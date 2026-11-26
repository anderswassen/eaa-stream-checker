import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../../src/app.js';
import { createMemoryStore } from '../../src/store/index.js';
import type { AuditResult } from '../../src/types/audit.js';

function audit(id: string, url: string, status: AuditResult['status'], timestamp: string): AuditResult {
  return { id, url, timestamp, status, violations: [], passes: 1, incomplete: 0, inapplicable: 0 } as AuditResult;
}

describe('GET /api/stats', () => {
  it('counts completed scans and distinct sites, and leaks no address', async () => {
    const store = createMemoryStore();
    store.set('a', audit('a', 'https://one.example/x', 'completed', '2026-03-02T10:00:00.000Z'));
    store.set('b', audit('b', 'https://one.example/y', 'completed', '2026-03-01T10:00:00.000Z'));
    store.set('c', audit('c', 'https://two.example/', 'completed', '2026-04-01T10:00:00.000Z'));
    store.set('d', audit('d', 'https://three.example/', 'failed', '2026-01-01T10:00:00.000Z'));
    const app = await buildApp({ store });
    const res = await app.inject({ method: 'GET', url: '/api/stats' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { scans: 3, checks: null, sites: 2, since: '2026-03-01T10:00:00.000Z' });
    assert.ok(!res.body.includes('example'));
    await app.close();
  });

  it('answers with zeros on an empty store', async () => {
    const app = await buildApp({ store: createMemoryStore() });
    const res = await app.inject({ method: 'GET', url: '/api/stats' });
    assert.deepEqual(res.json(), { scans: 0, checks: null, sites: 0, since: null });
    await app.close();
  });
});
