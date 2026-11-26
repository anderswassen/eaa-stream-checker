import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AuditResult, AuditViolation } from '../../src/types/audit.js';
import type { StreamingAnalysisResult, StreamingFinding } from '../../src/services/streaming/types.js';
import {
  auditScore,
  buildClauses,
  buildScanReport,
  clauseStatusMap,
  summarize,
  type Clause,
} from '../../src/report/build.js';
import { getFramework, listFrameworks, FRAMEWORK_IDS } from '../../src/frameworks/index.js';
import { LEGACY_VIDEO_IDS, VIDEO_CHECK_KEYS } from '../../src/frameworks/video-checks.js';
import { VIDEO_CHECK_META } from '../../src/services/streaming/clause7-mapper.js';

const WCAG22_ONLY = ['2.4.11', '2.5.7', '2.5.8', '3.2.6', '3.3.7', '3.3.8'];
const STATUSES = ['pass', 'fail', 'needs_review', 'not_applicable', 'not_tested'];

function violation(id: string, wcagCriteria: string[], impact: AuditViolation['impact'] = 'serious'): AuditViolation {
  return {
    id,
    impact,
    description: `${id} failed`,
    helpUrl: 'https://example.com/help',
    wcagCriteria,
    en301549Clauses: wcagCriteria.map((c) => `9.${c}`),
    nodes: [{ html: '<img src="a.png">', target: ['img'], failureSummary: 'fix it', screenshot: 'data:image/jpeg;base64,AAAA', pageUrl: 'https://example.com/' }],
  };
}

function finding(clauseId: string, status: StreamingFinding['status']): StreamingFinding {
  return { clauseId, clauseTitle: `stored title ${clauseId}`, status, description: `${clauseId} is ${status}`, evidence: 'evidence', severity: 'major', helpText: 'help' };
}

function streaming(findings: StreamingFinding[]): StreamingAnalysisResult {
  return {
    playerDetected: true,
    playerType: 'hls.js',
    playerVersion: null,
    players: [],
    captions: { domTracks: [], manifestTracks: [], playerApiTracks: [], hasCaptions: false, hasLanguageAttributes: false },
    audioDescription: { domDescriptionTracks: [], manifestADTracks: [], hasAudioDescription: false, hasADSelector: false },
    playerAccessibility: null,
    manifests: [],
    findings,
  };
}

function audit(overrides: Partial<AuditResult> = {}): AuditResult {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    url: 'https://example.com/',
    timestamp: '2026-11-01T10:00:00.000Z',
    status: 'completed',
    violations: [],
    passes: 10,
    incomplete: 0,
    inapplicable: 5,
    framework: 'en301549-v3',
    ...overrides,
  };
}

const byId = (clauses: Clause[], id: string) => {
  const c = clauses.find((x) => x.clauseId === id);
  assert.ok(c, `clause ${id} should exist`);
  return c;
};

describe('report builder: summary', () => {
  it('counts every status and rates only pass against fail', () => {
    const s = summarize([
      { status: 'pass' }, { status: 'pass' }, { status: 'pass' },
      { status: 'fail' },
      { status: 'needs_review' }, { status: 'not_applicable' }, { status: 'not_tested' }, { status: 'not_tested' },
    ]);
    assert.deepEqual(s, {
      totalChecks: 8, passed: 3, failed: 1, needsReview: 1, notApplicable: 1, notTested: 2,
      passRate: 75, verdict: 'not_compliant',
    });
  });

  it('not applicable and not tested never count against the pass rate', () => {
    const base = summarize([{ status: 'pass' }, { status: 'fail' }]);
    const padded = summarize([
      { status: 'pass' }, { status: 'fail' },
      ...Array.from({ length: 40 }, () => ({ status: 'not_tested' as const })),
      ...Array.from({ length: 40 }, () => ({ status: 'not_applicable' as const })),
    ]);
    assert.equal(base.passRate, 50);
    assert.equal(padded.passRate, 50);
  });

  it('has no pass rate when nothing was tested', () => {
    const s = summarize([{ status: 'not_tested' }, { status: 'not_applicable' }, { status: 'needs_review' }]);
    assert.equal(s.passRate, null);
    assert.equal(s.verdict, 'no_failures_found');
  });

  it('never claims compliance: the only verdicts are not_compliant and no_failures_found', () => {
    assert.equal(summarize([{ status: 'pass' }]).verdict, 'no_failures_found');
    assert.equal(summarize([{ status: 'pass' }, { status: 'fail' }]).verdict, 'not_compliant');
    assert.equal(summarize([]).verdict, 'no_failures_found');
  });
});

describe('report builder: web clauses', () => {
  it('a violation makes its clause fail, with evidence and severity', () => {
    const { clauses } = buildClauses(audit({ violations: [violation('image-alt', ['1.1.1'], 'critical'), violation('label', ['4.1.2'], 'moderate')] }));
    const c = byId(clauses, '9.1.1.1');
    assert.equal(c.status, 'fail');
    assert.equal(c.kind, 'standard');
    assert.equal(c.category, 'web_content');
    assert.equal(c.group, 'perceivable');
    assert.equal(c.wcagMapping, '1.1.1');
    assert.equal(c.findings[0].severity, 'critical');
    assert.equal(c.findings[0].evidence, '<img src="a.png">');
    assert.equal(c.findings[0].pageUrl, 'https://example.com/');
    assert.equal(byId(clauses, '9.4.1.2').findings[0].severity, 'major');
    assert.equal(byId(clauses, '9.4.1.2').group, 'robust');
  });

  it('an axe incomplete result (and no violation) makes its clause needs_review', () => {
    const { clauses } = buildClauses(audit({
      incompleteResults: [{ id: 'color-contrast', description: 'Elements must meet contrast', wcagCriteria: ['1.4.3'], nodeCount: 4 }],
    }));
    const c = byId(clauses, '9.1.4.3');
    assert.equal(c.status, 'needs_review');
    assert.match(c.findings[0].description, /4 elements/);
    assert.match(c.findings[0].evidence ?? '', /color-contrast/);
  });

  it('a violation wins over an incomplete result', () => {
    const { clauses } = buildClauses(audit({
      violations: [violation('color-contrast', ['1.4.3'])],
      incompleteResults: [{ id: 'color-contrast', description: 'x', wcagCriteria: ['1.4.3'], nodeCount: 1 }],
    }));
    assert.equal(byId(clauses, '9.1.4.3').status, 'fail');
    assert.equal(byId(clauses, '9.1.4.3').findings.length, 2);
  });

  it('a criterion with no axe rule is not_tested, never pass', () => {
    const { clauses } = buildClauses(audit());
    for (const id of ['9.1.3.3', '9.2.4.5', '9.3.2.3', '9.3.3.4']) {
      assert.equal(byId(clauses, id).status, 'not_tested', id);
    }
    assert.equal(byId(clauses, '9.1.1.1').status, 'pass');
  });

  it('a criterion whose only rule was switched off for the scan is not_tested', () => {
    assert.equal(byId(buildClauses(audit()).clauses, '9.1.4.3').status, 'pass');
    const { clauses } = buildClauses(audit({ skippedRules: ['color-contrast'] }));
    assert.equal(byId(clauses, '9.1.4.3').status, 'not_tested');
  });

  it('groups by WCAG principle', () => {
    const { clauses } = buildClauses(audit());
    assert.equal(byId(clauses, '9.2.4.2').group, 'operable');
    assert.equal(byId(clauses, '9.3.1.1').group, 'understandable');
  });
});

describe('report builder: video clauses and tool checks', () => {
  const allFindings = VIDEO_CHECK_META.map((m, i) => finding(m.clauseId, i % 2 ? 'pass' : 'fail'));

  it('the mapper produces exactly the canonical check keys', () => {
    assert.deepEqual([...VIDEO_CHECK_META.map((m) => m.clauseId)].sort(), [...VIDEO_CHECK_KEYS].sort());
  });

  it('only real clause numbers are standard clauses; the tool checks carry PL-/ST- ids', () => {
    const { clauses } = buildClauses(audit({ streaming: streaming(allFindings), videoAnalysis: 'analyzed' }));
    const video = clauses.filter((c) => c.category === 'video');
    assert.deepEqual(
      video.filter((c) => c.kind === 'standard').map((c) => c.clauseId),
      ['7.1.1', '7.1.2', '7.1.3', '7.1.4', '7.1.5', '7.2.1', '7.2.2', '7.2.3', '7.3']
    );
    assert.deepEqual(
      video.filter((c) => c.kind === 'tool').map((c) => c.clauseId),
      ['PL-1', 'PL-2', 'PL-3', 'PL-4', 'ST-1', 'ST-2', 'ST-3', 'ST-4', 'ST-5', 'ST-6']
    );
    for (const c of video) assert.equal(c.group, 'video');
    for (const c of clauses.filter((x) => x.kind === 'tool')) {
      assert.doesNotMatch(c.clauseId, /^\d/, 'a tool check never carries a standard number');
    }
  });

  it('tool checks have the agreed names and related criteria', () => {
    const { clauses } = buildClauses(audit({ streaming: streaming(allFindings) }));
    assert.equal(byId(clauses, 'PL-1').title, 'Player controls: accessible names');
    assert.deepEqual(byId(clauses, 'PL-1').relatedCriteria, ['4.1.2']);
    assert.deepEqual(byId(clauses, 'PL-2').relatedCriteria, ['2.4.7']);
    assert.deepEqual(byId(clauses, 'PL-3').relatedCriteria, ['1.4.11']);
    assert.deepEqual(byId(clauses, 'PL-4').relatedCriteria, ['2.5.8']);
    assert.equal(byId(clauses, 'ST-1').title, 'Live captions');
    assert.deepEqual(byId(clauses, 'ST-1').relatedCriteria, ['1.2.4']);
    assert.equal(byId(clauses, 'ST-2').title, 'Sign language interpretation');
    assert.equal(byId(clauses, 'ST-3').title, 'DRM and accessibility features');
    assert.deepEqual(byId(clauses, 'ST-4').relatedCriteria, ['4.1.2']);
    assert.equal(byId(clauses, 'ST-5').title, 'Captions and audio description across quality levels');
    assert.equal(byId(clauses, 'ST-6').title, 'Known issues in the detected player');
    assert.equal(byId(clauses, 'ST-2').relatedCriteria, undefined);
  });

  it('7.1.5 Spoken subtitles is always there for the EU profiles, as not_tested', () => {
    for (const framework of ['en301549-v3', 'en301549-v4'] as const) {
      for (const a of [audit({ framework }), audit({ framework, streaming: streaming(allFindings) })]) {
        const c = byId(buildClauses(a).clauses, '7.1.5');
        assert.equal(c.title, 'Spoken subtitles');
        assert.equal(c.status, 'not_tested');
        assert.equal(c.kind, 'standard');
        assert.equal(c.findings.length, 1);
      }
    }
  });

  it('with no player on the page, video checks are not applicable', () => {
    const { clauses, summary } = buildClauses(audit({ videoAnalysis: 'none' }));
    for (const c of clauses.filter((x) => x.category === 'video' && x.clauseId !== '7.1.5')) {
      assert.equal(c.status, 'not_applicable', c.clauseId);
      assert.ok(c.helpText, `${c.clauseId} keeps its help text`);
    }
    assert.equal(summary.notApplicable, 18);
  });

  it('when the video analysis broke, video checks are not tested', () => {
    const { clauses } = buildClauses(audit({ videoAnalysis: 'failed' }));
    for (const c of clauses.filter((x) => x.category === 'video')) assert.equal(c.status, 'not_tested', c.clauseId);
  });
});

describe('report builder: legacy audits (stored before v0.10.0)', () => {
  const legacyIds = ['7.1.1', '7.1.2', '7.1.3', '7.1.4', '7.1.5', '7.1.6', '7.2.1', '7.2.2', '7.2.3', '7.3', '7.4.1', '7.4.2', '7.4.3', '7.4.4', '7.5.1', '7.5.2', '7.5.3', '7.6.1'];
  const legacy = (): AuditResult => {
    const a = audit({
      violations: [violation('image-alt', ['1.1.1']), violation('target-size', ['2.5.8'])],
      streaming: streaming(legacyIds.map((id) => finding(id, id === '7.1.5' ? 'fail' : id === '7.4.1' ? 'needs_review' : 'pass'))),
    });
    delete a.framework;
    return a;
  };

  it('maps every old invented clause number to its tool check id', () => {
    assert.deepEqual(LEGACY_VIDEO_IDS, {
      '7.4.1': 'PL-1', '7.4.2': 'PL-2', '7.4.3': 'PL-3', '7.4.4': 'PL-4',
      '7.1.5': 'ST-1', '7.1.6': 'ST-2', '7.5.1': 'ST-3', '7.5.2': 'ST-4', '7.5.3': 'ST-5', '7.6.1': 'ST-6',
    });
  });

  it('is read as EN 301 549 V3.2.1', () => {
    assert.equal(buildScanReport(legacy()).framework.id, 'en301549-v3');
  });

  it('the old "7.1.5" (live captions) becomes ST-1 and the real 7.1.5 is Spoken subtitles', () => {
    const { clauses } = buildClauses(legacy());
    const st1 = byId(clauses, 'ST-1');
    assert.equal(st1.status, 'fail');
    assert.equal(st1.kind, 'tool');
    assert.equal(st1.title, 'Live captions');
    assert.equal(st1.findings[0].description, '7.1.5 is fail');
    const spoken = byId(clauses, '7.1.5');
    assert.equal(spoken.title, 'Spoken subtitles');
    assert.equal(spoken.status, 'not_tested');
  });

  it('keeps the stored statuses under the new ids and leaves no invented number behind', () => {
    const { clauses } = buildClauses(legacy());
    assert.equal(byId(clauses, 'PL-1').status, 'needs_review');
    assert.equal(byId(clauses, 'ST-6').status, 'pass');
    const ids = clauses.map((c) => c.clauseId);
    for (const gone of ['7.1.6', '7.4.1', '7.4.2', '7.4.3', '7.4.4', '7.5.1', '7.5.2', '7.5.3', '7.6.1']) {
      assert.ok(!ids.includes(gone), `${gone} must not appear`);
    }
    assert.equal(new Set(ids).size, ids.length, 'clause ids are unique');
  });

  it('produces a valid report and says so when findings fall outside the standard', () => {
    const report = buildScanReport(legacy());
    assert.equal(report.status, 'completed');
    assert.ok(!report.clauses.some((c) => c.clauseId === '9.2.5.8'), 'WCAG 2.2 criteria are not part of V3.2.1');
    assert.equal(report.warnings?.length, 1);
    assert.match(report.warnings![0], /1 finding from this scan concerns criteria that are not part of EN 301 549 V3\.2\.1/);
    for (const c of report.clauses) assert.ok(STATUSES.includes(c.status));
  });

  it('survives a minimal stored audit with missing optional fields', () => {
    const bare = { id: 'x', url: 'https://example.com/', timestamp: '2026-01-01T00:00:00.000Z', status: 'completed', violations: [], passes: 0, incomplete: 0, inapplicable: 0 } as AuditResult;
    const report = buildScanReport(bare);
    assert.equal(report.framework.id, 'en301549-v3');
    assert.ok(report.clauses.length > 50);
    assert.equal(report.summary.verdict, 'no_failures_found');
  });
});

describe('report builder: frameworks', () => {
  it('lists the three frameworks with the agreed labels and standards', () => {
    assert.deepEqual(
      listFrameworks().map((f) => [f.id, f.label, f.region, f.standard, f.wcag]),
      [
        ['en301549-v3', 'EU · EN 301 549 V3.2.1', 'EU', 'EN 301 549 V3.2.1 (2021-03)', 'WCAG 2.1 AA'],
        ['en301549-v4', 'EU · EN 301 549 V4.1.1', 'EU', 'EN 301 549 V4.1.1 (2026)', 'WCAG 2.2 AA'],
        ['ada-wcag21aa', 'US · ADA (WCAG 2.1 AA)', 'US', 'WCAG 2.1 Level AA (ADA Title II rule, 28 CFR part 35)', 'WCAG 2.1 AA'],
      ]
    );
    for (const f of listFrameworks()) {
      assert.ok(f.description.length > 20);
      assert.ok(!f.description.includes('—'), 'no em dashes in user-facing text');
    }
  });

  it('axe tags: WCAG 2.2 rules run only for V4.1.1', () => {
    assert.deepEqual(getFramework('en301549-v3').axeTags, ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
    assert.deepEqual(getFramework('en301549-v4').axeTags, ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
    assert.deepEqual(getFramework('ada-wcag21aa').axeTags, ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  });

  it('an unknown or missing framework id falls back to V3.2.1', () => {
    assert.equal(getFramework(undefined).info.id, 'en301549-v3');
    assert.equal(getFramework('section508').info.id, 'en301549-v3');
    assert.equal(getFramework('__proto__').info.id, 'en301549-v3');
  });

  it('V3.2.1: no WCAG 2.2 criteria, 9.4.1.1 Parsing present, captioning titles', () => {
    const { clauses } = buildClauses(audit({ framework: 'en301549-v3' }));
    const ids = clauses.map((c) => c.clauseId);
    for (const wcag of WCAG22_ONLY) assert.ok(!ids.includes(`9.${wcag}`), wcag);
    assert.equal(byId(clauses, '9.4.1.1').title, 'Parsing');
    assert.equal(byId(clauses, '9.4.1.1').status, 'not_tested');
    assert.equal(byId(clauses, '7.1.1').title, 'Captioning playback');
    assert.equal(byId(clauses, '7.3').title, 'User controls for captions and audio description');
    assert.equal(clauses.filter((c) => c.category === 'web_content').length, 50);
    assert.ok(!clauses.some((c) => c.wcag22Only));
  });

  it('V4.1.1: six WCAG 2.2 criteria, 9.4.1.1 omitted (void), subtitle titles as printed', () => {
    const { clauses } = buildClauses(audit({ framework: 'en301549-v4', violations: [violation('target-size', ['2.5.8'])] }));
    const ids = clauses.map((c) => c.clauseId);
    for (const wcag of WCAG22_ONLY) {
      assert.ok(ids.includes(`9.${wcag}`), wcag);
      assert.equal(byId(clauses, `9.${wcag}`).wcag22Only, true);
    }
    assert.ok(!ids.includes('9.4.1.1'));
    assert.equal(byId(clauses, '9.2.5.8').status, 'fail');
    assert.equal(byId(clauses, '7.1.1').title, 'Subtitle playback');
    assert.equal(byId(clauses, '7.1.2').title, 'Subtitle synchronization');
    assert.equal(byId(clauses, '7.1.3').title, 'Preservation of subtitles');
    assert.equal(byId(clauses, '7.1.4').title, 'Subtitle characteristics');
    assert.equal(byId(clauses, '7.1.5').title, 'Spoken subtitles');
    assert.equal(byId(clauses, '7.2.1').title, 'Audio description playback');
    assert.equal(byId(clauses, '7.3').title, 'User control of audiovisual accessibility features');
    assert.equal(byId(clauses, '9.1.2.2').title, 'Subtitles (pre-recorded)');
    assert.equal(clauses.filter((c) => c.category === 'web_content').length, 55);
  });

  it('ADA: clauses are WCAG numbers, no 7.x and no 9.x anywhere', () => {
    const all = VIDEO_CHECK_META.map((m) => finding(m.clauseId, 'pass'));
    const { clauses } = buildClauses(audit({ framework: 'ada-wcag21aa', streaming: streaming(all), violations: [violation('image-alt', ['1.1.1'])] }));
    const ids = clauses.map((c) => c.clauseId);
    assert.equal(new Set(ids).size, ids.length, 'clause ids are unique');
    assert.ok(!ids.some((id) => /^[79]\./.test(id)), 'no EN 301 549 numbers');
    assert.equal(byId(clauses, '1.1.1').status, 'fail');
    assert.equal(byId(clauses, '1.4.3').wcagMapping, '1.4.3');
    for (const wcag of WCAG22_ONLY) assert.ok(!ids.includes(wcag), wcag);
    assert.ok(!ids.includes('7.1.5'), 'Spoken subtitles is an EN 301 549 clause only');
  });

  it('ADA: the three video checks with a WCAG equivalent become that criterion', () => {
    const all = VIDEO_CHECK_META.map((m) => finding(m.clauseId, m.clauseId === '7.2.1' ? 'fail' : 'pass'));
    const { clauses } = buildClauses(audit({ framework: 'ada-wcag21aa', streaming: streaming(all) }));
    const standardVideo = clauses.filter((c) => c.category === 'video' && c.kind === 'standard');
    assert.deepEqual(standardVideo.map((c) => [c.clauseId, c.title, c.wcagMapping]), [
      ['1.2.2', 'Captions (Prerecorded)', '1.2.2'],
      ['1.2.4', 'Captions (Live)', '1.2.4'],
      ['1.2.5', 'Audio Description (Prerecorded)', '1.2.5'],
    ]);
    assert.equal(byId(clauses, '1.2.5').status, 'fail');
    assert.equal(byId(clauses, '1.2.2').findings[0].description, '7.1.1 is pass');
    assert.equal(byId(clauses, '1.2.4').findings[0].description, 'ST-1 is pass');
    // every other video check is a tool check
    const tools = clauses.filter((c) => c.category === 'video' && c.kind === 'tool').map((c) => c.clauseId);
    assert.deepEqual(tools, ['PL-1', 'PL-2', 'PL-3', 'PL-4', 'ST-2', 'ST-3', 'ST-4', 'ST-5', 'ST-6', 'ST-7', 'ST-8', 'ST-9', 'ST-10', 'ST-11', 'ST-12']);
  });

  it('ADA: the page-level axe result is folded into the merged criterion, worst status wins', () => {
    const all = VIDEO_CHECK_META.map((m) => finding(m.clauseId, 'pass'));
    const { clauses } = buildClauses(audit({
      framework: 'ada-wcag21aa',
      streaming: streaming(all),
      violations: [violation('video-caption', ['1.2.2'])],
    }));
    const c = byId(clauses, '1.2.2');
    assert.equal(c.status, 'fail');
    assert.equal(c.findings.length, 2);
    assert.equal(clauses.filter((x) => x.clauseId === '1.2.2').length, 1);
  });

  it('ADA: with no player on the page the merged criteria are not applicable, unless the page itself fails', () => {
    const none = buildClauses(audit({ framework: 'ada-wcag21aa', videoAnalysis: 'none' })).clauses;
    for (const id of ['1.2.2', '1.2.4', '1.2.5']) assert.equal(byId(none, id).status, 'not_applicable', id);
    const failing = buildClauses(audit({ framework: 'ada-wcag21aa', videoAnalysis: 'none', violations: [violation('video-caption', ['1.2.2'])] })).clauses;
    assert.equal(byId(failing, '1.2.2').status, 'fail');
    const review = buildClauses(audit({
      framework: 'ada-wcag21aa',
      streaming: streaming(VIDEO_CHECK_META.map((m) => finding(m.clauseId, 'pass'))),
      incompleteResults: [{ id: 'video-caption', description: 'x', wcagCriteria: ['1.2.2'], nodeCount: 1 }],
    })).clauses;
    assert.equal(byId(review, '1.2.2').status, 'needs_review');
  });

  it('every framework yields well-formed clauses and a consistent summary', () => {
    for (const framework of FRAMEWORK_IDS) {
      const report = buildScanReport(audit({ framework, violations: [violation('image-alt', ['1.1.1'])], duration: 1234, deepScan: true, warnings: ['w'] }));
      assert.equal(report.framework.id, framework);
      assert.equal(report.durationMs, 1234);
      assert.equal(report.deepScan, true);
      assert.deepEqual(report.warnings, ['w']);
      const s = report.summary;
      assert.equal(s.passed + s.failed + s.needsReview + s.notApplicable + s.notTested, s.totalChecks);
      assert.equal(s.totalChecks, report.clauses.length);
      assert.equal(s.verdict, 'not_compliant');
      assert.equal(s.passRate, Math.round((100 * s.passed) / (s.passed + s.failed)));
      for (const c of report.clauses) {
        assert.ok(c.clauseId && c.title, 'id and title');
        assert.ok(['standard', 'tool'].includes(c.kind));
        assert.ok(STATUSES.includes(c.status));
        assert.ok(Array.isArray(c.findings));
        assert.ok(!c.title.includes('—'));
      }
    }
  });
});

describe('report builder: one function for score, comparison and report', () => {
  it('the stored score is the report pass rate', () => {
    const a = audit({ violations: [violation('image-alt', ['1.1.1']), violation('html-has-lang', ['3.1.1'])] });
    assert.equal(auditScore(a), buildScanReport(a).summary.passRate);
    assert.ok(auditScore(a)! < 100);
  });

  it('there is no score for a scan that did not complete', () => {
    assert.equal(auditScore(audit({ status: 'failed' })), null);
    assert.equal(auditScore(audit({ status: 'running' })), null);
  });

  it('the status map used for comparisons matches the report clauses', () => {
    const a = audit({ violations: [violation('image-alt', ['1.1.1'])] });
    const map = clauseStatusMap(a);
    const report = buildScanReport(a);
    assert.equal(map.size, report.clauses.length);
    for (const c of report.clauses) assert.equal(map.get(c.clauseId), c.status);
  });

  it('the report never carries raw manifest bodies or other scan internals', () => {
    const s = streaming([finding('7.1.1', 'pass')]);
    s.manifests = [{ url: 'https://cdn.example.com/a.m3u8', type: 'hls', subtitleTracks: [], audioTracks: [], rawContent: '#EXTM3U SECRET-BODY' }];
    const json = JSON.stringify(buildScanReport(audit({ streaming: s })));
    assert.ok(!json.includes('SECRET-BODY'));
    assert.ok(!json.includes('rawContent'));
    assert.ok(!json.includes('"streaming"'));
  });
});
