import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkRateLimit,
  acquireScanSlot,
  releaseScanSlot,
  parseTrustProxy,
  trustProxyOption,
  parseLimit,
  resetRateLimits,
  scanLimits,
} from '../../src/utils/rate-limit.js';
import { LruMap } from '../../src/store/lru.js';

describe('rate limit: per-client window', () => {
  beforeEach(() => resetRateLimits());

  it('allows up to the limit, then refuses until the window ends', () => {
    const now = 1_000_000;
    for (let i = 1; i <= scanLimits.rateLimitMax; i++) {
      const r = checkRateLimit('1.2.3.4', now);
      assert.equal(r.allowed, true, `hit ${i}`);
      assert.equal(r.remaining, scanLimits.rateLimitMax - i);
    }
    const refused = checkRateLimit('1.2.3.4', now + 1);
    assert.equal(refused.allowed, false);
    assert.equal(refused.remaining, 0);
    assert.ok(refused.retryAfterSeconds > 0 && refused.retryAfterSeconds <= scanLimits.rateLimitWindowMs / 1000);

    const later = checkRateLimit('1.2.3.4', now + scanLimits.rateLimitWindowMs);
    assert.equal(later.allowed, true);
  });

  it('counts each client separately', () => {
    for (let i = 0; i < scanLimits.rateLimitMax + 1; i++) checkRateLimit('a', 5);
    assert.equal(checkRateLimit('a', 5).allowed, false);
    assert.equal(checkRateLimit('b', 5).allowed, true);
  });
});

describe('rate limit: concurrent scans', () => {
  beforeEach(() => resetRateLimits());

  it('hands out at most the configured number of slots', () => {
    for (let i = 0; i < scanLimits.maxConcurrentScans; i++) assert.equal(acquireScanSlot(), true);
    assert.equal(acquireScanSlot(), false);
    releaseScanSlot();
    assert.equal(acquireScanSlot(), true);
  });

  it('never goes below zero on extra releases', () => {
    releaseScanSlot();
    releaseScanSlot();
    for (let i = 0; i < scanLimits.maxConcurrentScans; i++) assert.equal(acquireScanSlot(), true);
    assert.equal(acquireScanSlot(), false);
  });
});

describe('TRUST_PROXY', () => {
  it('defaults to one hop', () => {
    assert.equal(parseTrustProxy(undefined), 1);
    assert.equal(parseTrustProxy(''), 1);
  });

  it('understands true, false and hop counts', () => {
    assert.equal(parseTrustProxy('true'), true);
    assert.equal(parseTrustProxy('TRUE'), true);
    assert.equal(parseTrustProxy('false'), false);
    assert.equal(parseTrustProxy('0'), false);
    assert.equal(parseTrustProxy('2'), 2);
    assert.equal(parseTrustProxy(' 3 '), 3);
  });

  it('falls back to one hop on nonsense', () => {
    for (const v of ['-1', '1.5', 'yes', '999', 'NaN']) assert.equal(parseTrustProxy(v), 1, v);
  });

  it('turns a hop count into a function that trusts only that many hops', () => {
    const one = trustProxyOption('1');
    assert.equal(typeof one, 'function');
    if (typeof one === 'function') {
      assert.equal(one('10.0.0.1', 0), true);
      assert.equal(one('10.0.0.1', 1), false);
    }
    const two = trustProxyOption('2');
    if (typeof two === 'function') {
      assert.equal(two('x', 1), true);
      assert.equal(two('x', 2), false);
    }
    assert.equal(trustProxyOption('false'), false);
    assert.equal(trustProxyOption('true'), true);
  });
});

describe('limit query parameter', () => {
  it('uses the fallback when absent', () => {
    assert.equal(parseLimit(undefined, 20, 100), 20);
    assert.equal(parseLimit('', 20, 100), 20);
  });

  it('accepts positive whole numbers and caps them', () => {
    assert.equal(parseLimit('1', 20, 100), 1);
    assert.equal(parseLimit('50', 20, 100), 50);
    assert.equal(parseLimit('100000', 20, 100), 100);
    assert.equal(parseLimit(7, 20, 100), 7);
  });

  it('rejects everything else', () => {
    for (const v of ['0', '-5', '1.5', 'abc', '10; DROP TABLE', '1e3', ' ', '99999999999999999999', ['1', '2'], {}]) {
      assert.equal(parseLimit(v, 20, 100), null, String(v));
    }
  });
});

describe('LRU audit cache', () => {
  it('drops the least recently used entry when full', () => {
    const lru = new LruMap<string, number>(3);
    lru.set('a', 1).set('b', 2).set('c', 3);
    assert.equal(lru.get('a'), 1); // a is now the most recent
    lru.set('d', 4);
    assert.equal(lru.has('b'), false);
    assert.deepEqual([...lru.values()], [3, 1, 4]);
    assert.equal(lru.size, 3);
  });

  it('updating a key does not grow the map', () => {
    const lru = new LruMap<string, number>(2);
    lru.set('a', 1).set('a', 2).set('b', 3);
    assert.equal(lru.size, 2);
    assert.equal(lru.get('a'), 2);
  });

  it('refuses a silly size', () => {
    assert.throws(() => new LruMap(0));
    assert.throws(() => new LruMap(1.5));
  });
});
