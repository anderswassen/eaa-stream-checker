import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  deriveCoverage,
  getAxeCoverage,
  installedAxeVersion,
  wcagCriteriaFromTags,
} from '../../src/services/axe-coverage.js';
import { FRAMEWORK_IDS, getFramework } from '../../src/frameworks/index.js';

const require = createRequire(import.meta.url);

describe('axe coverage: reading criteria from tags', () => {
  it('reads success criteria and ignores level tags', () => {
    assert.deepEqual(wcagCriteriaFromTags(['cat.color', 'wcag2aa', 'wcag143', 'wcag21aa', 'wcag1410', 'wcag22aa', 'wcag258', 'best-practice']), [
      '1.4.3',
      '1.4.10',
      '2.5.8',
    ]);
  });
});

describe('axe coverage: derivation from rule metadata', () => {
  const rules = [
    { ruleId: 'image-alt', tags: ['wcag2a', 'wcag111'] },
    { ruleId: 'area-alt', tags: ['wcag2a', 'wcag244', 'wcag412'] },
    { ruleId: 'target-size', tags: ['wcag22aa', 'wcag258'] },
    { ruleId: 'old-rule', tags: ['wcag2a', 'wcag411', 'deprecated'] },
    { ruleId: 'new-rule', tags: ['wcag2a', 'wcag131', 'experimental'] },
    { ruleId: 'region', tags: ['best-practice'] },
    { ruleId: 'aaa-rule', tags: ['wcag2aaa', 'wcag146'] },
  ];

  it('maps criteria to the rules that run under the active tags', () => {
    const coverage = deriveCoverage(rules, ['wcag2a', 'wcag2aa']);
    assert.deepEqual(coverage.get('1.1.1'), ['image-alt']);
    assert.deepEqual(coverage.get('2.4.4'), ['area-alt']);
    assert.deepEqual(coverage.get('4.1.2'), ['area-alt']);
  });

  it('leaves out rules whose tags are not active', () => {
    const coverage = deriveCoverage(rules, ['wcag2a', 'wcag2aa']);
    assert.equal(coverage.has('2.5.8'), false);
    assert.equal(coverage.has('1.4.6'), false);
    assert.deepEqual(deriveCoverage(rules, ['wcag2a', 'wcag22aa']).get('2.5.8'), ['target-size']);
  });

  it('leaves out deprecated and experimental rules, which axe does not run by tag', () => {
    const coverage = deriveCoverage(rules, ['wcag2a']);
    assert.equal(coverage.has('4.1.1'), false);
    assert.equal(coverage.has('1.3.1'), false);
  });

  it('has nothing for a criterion without rules', () => {
    assert.equal(deriveCoverage(rules, ['wcag2a']).get('2.4.7'), undefined);
  });
});

describe('axe coverage: the installed axe-core', () => {
  it('reports the version that is installed', () => {
    assert.equal(installedAxeVersion(), require('axe-core/package.json').version);
  });

  it('covers criteria that axe-core is known to test', () => {
    const coverage = getAxeCoverage(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
    for (const criterion of ['1.1.1', '1.4.3', '2.4.2', '3.1.1', '4.1.2']) {
      assert.ok((coverage.get(criterion) ?? []).length > 0, `${criterion} should have rules`);
    }
    assert.ok(coverage.get('1.4.3')!.includes('color-contrast'));
  });

  it('has no rules for criteria no automated tool can decide', () => {
    const coverage = getAxeCoverage(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
    for (const criterion of ['1.3.3', '2.4.5', '3.2.3', '3.3.4']) {
      assert.equal(coverage.has(criterion), false, `${criterion} should be not tested`);
    }
  });

  it('adds WCAG 2.2 coverage only when the 2.2 tag is active', () => {
    assert.equal(getAxeCoverage(getFramework('en301549-v3').axeTags).has('2.5.8'), false);
    assert.equal(getAxeCoverage(getFramework('en301549-v4').axeTags).has('2.5.8'), true);
  });

  it('every covered criterion of every framework points at real rule ids', () => {
    const axe = require('axe-core');
    const known = new Set(axe.getRules().map((r: { ruleId: string }) => r.ruleId));
    for (const id of FRAMEWORK_IDS) {
      for (const ruleIds of getAxeCoverage(getFramework(id).axeTags).values()) {
        for (const ruleId of ruleIds) assert.ok(known.has(ruleId), ruleId);
      }
    }
  });
});
