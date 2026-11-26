import type { JSX } from 'react';
import type { DocDetails } from './details';
import type { Clause, ClauseStatus, ScanReport } from '../types/report';
import {
  SEVERITY_WORDS,
  STATUS_ORDER,
  clausesOf,
  endSentence,
  failedBySeverity,
  findingsOf,
  firstSentence,
  formatDate,
  frameworkOf,
  groupClauses,
  groupSummary,
  hostnameOf,
  pagesCount,
  plain,
  plural,
  statusWords,
  truncate,
  worstSeverity,
} from './helpers';
import { Logo, Mark, Ref, StatusLabel } from './parts';
import './documents.css';

const START_HERE_MAX = 4;
const FINDINGS_MAX = 8;
const EVIDENCE_MAX = 280;

function Verdict({ report, clauses }: { report: ScanReport; clauses: Clause[] }) {
  const s = report.summary;
  const failed = s?.failed ?? clauses.filter((c) => c.status === 'fail').length;
  const needsReview = s?.needsReview ?? 0;
  const notTested = s?.notTested ?? 0;
  const notCompliant = (s?.verdict ?? (failed > 0 ? 'not_compliant' : 'no_failures_found')) === 'not_compliant';
  const open = `${plural(needsReview, 'check needs', 'checks need')} a person and ${notTested} ${notTested === 1 ? 'was' : 'were'} not tested.`;

  let headline: string;
  let detail: string;
  if (notCompliant) {
    headline = failed === 1 ? 'check failed. Not compliant.' : 'checks failed. Not compliant.';
    const inVideo = clauses.filter((c) => c.status === 'fail' && c.group === 'video').length;
    let where = '';
    if (inVideo > 0 && inVideo === failed) where = failed === 1 ? 'It is in the video player. ' : 'All are in the video player. ';
    else if (inVideo > 0) where = `${inVideo} ${inVideo === 1 ? 'is' : 'are'} in the video player. `;
    detail = `${where}${open}`;
  } else {
    headline = 'No failures found by the automated checks.';
    detail = `${open} This is not a statement of compliance.`;
  }

  return (
    <section className="ed-verdict" aria-labelledby="ed-result-h">
      <h2 id="ed-result-h" className="ed-vh">Result</h2>
      <div className="ed-verdict__block">
        <p className="ed-verdict__main">
          <span className="ed-verdict__num">{notCompliant ? failed : 0}</span>
          <span className="ed-verdict__words">
            <strong className="ed-verdict__headline">{headline}</strong>
            <span className="ed-verdict__detail">{detail}</span>
          </span>
        </p>
      </div>
      <table className="ed-counts">
        <caption className="ed-vh">Number of checks by result</caption>
        <tbody>
          <tr><th scope="row">Passed</th><td>{s?.passed ?? 0}</td></tr>
          <tr><th scope="row">Failed</th><td>{failed}</td></tr>
          <tr><th scope="row">Needs a person</th><td>{needsReview}</td></tr>
          <tr><th scope="row">Does not apply</th><td>{s?.notApplicable ?? 0}</td></tr>
          <tr><th scope="row">Not tested</th><td>{notTested}</td></tr>
          <tr className="ed-counts__total"><th scope="row">Checks in total</th><td>{s?.totalChecks ?? clauses.length}</td></tr>
        </tbody>
      </table>
    </section>
  );
}

function Matrix({ clauses }: { clauses: Clause[] }) {
  const groups = groupClauses(clauses);
  return (
    <section className="ed-matrix" aria-labelledby="ed-matrix-h">
      <div className="ed-matrix__head">
        <h2 id="ed-matrix-h" className="ed-h2s">Every check, one square each</h2>
        <ul className="ed-key" aria-label="Key">
          {STATUS_ORDER.map((st) => (
            <li key={st}><Mark status={st} size={11} />{statusWords(st)}</li>
          ))}
        </ul>
      </div>
      {groups.length === 0 ? (
        <p className="ed-small">This report contains no checks.</p>
      ) : (
        <div className="ed-matrix__grid">
          {groups.map((g) => (
            <div className="ed-matrix__group" key={g.key}>
              <h3 className="ed-matrix__name">{g.name}</h3>
              <div className="ed-matrix__cells" role="img" aria-label={groupSummary(g.name, g.clauses)}>
                {g.clauses.map((c, i) => <Mark key={`${c.clauseId}-${i}`} status={c.status} />)}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function StartHere({ clauses, total }: { clauses: Clause[]; total: number }) {
  const failed = failedBySeverity(clauses);
  const shown = failed.slice(0, START_HERE_MAX);
  const rest = failed.length - shown.length;
  return (
    <section className="ed-start" aria-labelledby="ed-start-h">
      <h2 id="ed-start-h" className="ed-h2s">Start here</h2>
      {failed.length === 0 ? (
        <p className="ed-small">
          The automated checks found no failures. Go on with the list of what a person still has to check, on the next page.
        </p>
      ) : (
        <>
          <table className="ed-table ed-table--start">
            <caption className="ed-vh">The most serious failed checks</caption>
            <thead>
              <tr>
                <th scope="col" className="ed-col-ref">Reference</th>
                <th scope="col">What is wrong</th>
                <th scope="col" className="ed-col-do">What to do</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c, i) => {
                const sev = worstSeverity(c);
                // Page 1 has to stay one page: only the first row gets a short sentence after the title.
                const sentence = endSentence(firstSentence(findingsOf(c)[0]?.description, 400));
                const short = i === 0 && sentence.length > 1 && sentence.length <= 90 ? sentence : '';
                return (
                  <tr key={`${c.clauseId}-${i}`}>
                    <td><Ref clause={c} /></td>
                    <td>
                      <strong>{endSentence(plain(c.title) || 'Untitled check')}</strong>
                      {sev ? ` ${SEVERITY_WORDS[sev]}.` : ''}
                      {short ? ` ${short}` : ''}
                    </td>
                    <td>{firstSentence(c.recommendation, 90) || 'See the findings for this check on the following pages.'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="ed-small">
            {rest > 0
              ? `The other ${plural(rest, 'failure', 'failures')} and all ${total} checks are listed on the following pages.`
              : `All ${total} checks are listed on the following pages.`}
          </p>
        </>
      )}
    </section>
  );
}

function ManualChecklist({ clauses }: { clauses: Clause[] }) {
  const open = clauses.filter((c) => c.status === 'needs_review' || c.status === 'not_tested');
  // needs_review first: the scan saw something there.
  open.sort((a, b) => (a.status === b.status ? 0 : a.status === 'needs_review' ? -1 : 1));
  return (
    <section className="ed-section" aria-labelledby="ed-manual-h">
      <h2 id="ed-manual-h" className="ed-h2">What a person still has to check</h2>
      {open.length === 0 ? (
        <p>Every check in this report was judged by the automated tests. A person should still try the service with a keyboard and a screen reader.</p>
      ) : (
        <>
          <p>
            The automated tests could not judge these {plural(open.length, 'check', 'checks')}. Someone has to try them
            by hand. Print this list and sign each row when it is done.
          </p>
          <table className="ed-table ed-table--manual">
            <caption className="ed-vh">Checks that need manual testing</caption>
            <thead>
              <tr>
                <th scope="col" className="ed-col-ref">Reference</th>
                <th scope="col">What to check</th>
                <th scope="col" className="ed-col-why">Why it is open</th>
                <th scope="col" className="ed-col-sign">Checked by / date</th>
              </tr>
            </thead>
            <tbody>
              {open.map((c, i) => {
                const first = findingsOf(c)[0];
                const note = c.status === 'needs_review' && first?.description ? first.description : c.helpText;
                return (
                  <tr key={`${c.clauseId}-${i}`}>
                    <td><Ref clause={c} showToolId /></td>
                    <td>
                      <strong>{plain(c.title) || 'Untitled check'}</strong>
                      {note ? <span className="ed-block ed-muted">{truncate(plain(note), 260)}</span> : null}
                    </td>
                    <td>
                      {c.status === 'needs_review'
                        ? 'The scan found something it could not judge.'
                        : 'No automated test exists.'}
                    </td>
                    <td><span className="ed-vh">Empty, to fill in by hand</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

function ClauseDetail({ clause, report }: { clause: Clause; report: ScanReport }) {
  const findings = findingsOf(clause);
  const isFail = clause.status === 'fail';
  const showFindings = isFail || clause.status === 'needs_review';
  const shown = showFindings ? findings.slice(0, FINDINGS_MAX) : [];
  const hidden = showFindings ? findings.length - shown.length : 0;
  return (
    <>
      <strong>{plain(clause.title) || 'Untitled check'}</strong>
      {shown.length > 0 ? (
        <ul className="ed-findings">
          {shown.map((f, i) => (
            <li key={i}>
              <span>
                {isFail && f.severity && SEVERITY_WORDS[f.severity] ? <strong>{SEVERITY_WORDS[f.severity]}. </strong> : null}
                {endSentence(plain(f.description) || 'No description.')}
              </span>
              {f.evidence ? <code className="ed-evidence">{truncate(f.evidence, EVIDENCE_MAX)}</code> : null}
              {f.pageUrl && f.pageUrl !== report.url ? (
                <span className="ed-block ed-muted">On page <span className="ed-url">{f.pageUrl}</span></span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {hidden > 0 ? (
        <p className="ed-muted ed-more">And {plural(hidden, 'more finding', 'more findings')} of the same kind. The online report lists all of them.</p>
      ) : null}
      {isFail && clause.recommendation ? (
        <p className="ed-todo"><strong>What to do.</strong> {endSentence(plain(clause.recommendation))}</p>
      ) : null}
    </>
  );
}

function AllChecks({ report, clauses }: { report: ScanReport; clauses: Clause[] }) {
  const groups = groupClauses(clauses);
  return (
    <section className="ed-section" aria-labelledby="ed-all-h">
      <h2 id="ed-all-h" className="ed-h2">All checks</h2>
      {groups.length === 0 ? <p>This report contains no checks.</p> : null}
      {groups.map((g) => (
        <div className="ed-group" key={g.key}>
          <h3 className="ed-h3">{g.name}</h3>
          <table className="ed-table ed-table--all">
            <caption>{endSentence(groupSummary(g.name, g.clauses).slice(g.name.length + 2))}</caption>
            <thead>
              <tr>
                <th scope="col" className="ed-col-ref">Reference</th>
                <th scope="col">Check</th>
                <th scope="col" className="ed-col-result">Result</th>
              </tr>
            </thead>
            <tbody>
              {g.clauses.map((c, i) => (
                <tr key={`${c.clauseId}-${i}`} className={c.status === 'fail' ? 'ed-row-fail' : undefined}>
                  <td><Ref clause={c} showToolId /></td>
                  <td><ClauseDetail clause={c} report={report} /></td>
                  <td><StatusLabel status={c.status as ClauseStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}

/** `details` is accepted so the three documents share one signature. The screening report prints none of them. */
export function ReportDocument({ report }: { report: ScanReport; details?: DocDetails }): JSX.Element {
  const clauses = clausesOf(report);
  const framework = frameworkOf(report);
  const host = hostnameOf(report.url);
  const pages = pagesCount(report);
  const total = report.summary?.totalChecks ?? clauses.length;
  const pageList = report.pagesScanned ?? [];
  const warnings = (report.warnings ?? []).filter(Boolean);
  const scanned = formatDate(report.scannedAt, 'Date not recorded');

  return (
    <div className="eaa-doc eaa-doc--report">
      <article lang="en" className="ed-sheet">
        <div className="ed-cover">
          <header className="ed-top">
            <span className="ed-brand"><Logo />EAA Checker</span>
            <span className="ed-top__kind">Accessibility screening report</span>
          </header>

          <div className="ed-title">
            <h1 className="ed-h1">{host}</h1>
            <p className="ed-url ed-title__url">{truncate(report.url, 150)}</p>
            <dl className="ed-meta">
              <div><dt>Scanned</dt><dd>{scanned}</dd></div>
              <div><dt>Framework</dt><dd>{framework.label}<span className="ed-meta__sub">{framework.standard}</span></dd></div>
              <div><dt>Web criteria</dt><dd>{framework.wcag}</dd></div>
              <div><dt>Pages scanned</dt><dd>{pages}</dd></div>
            </dl>
          </div>

          <Verdict report={report} clauses={clauses} />
          <Matrix clauses={clauses} />
          <StartHere clauses={clauses} total={total} />

          <div className="ed-notes">
            <p>
              <strong>How to read this.</strong> An automated screening of {pages === 1 ? 'one page' : `${pages} pages`} on
              the date above. Automated tests find only part of all accessibility problems. This report does not certify
              that a service complies with the law.
            </p>
            <p>
              <strong>Method.</strong> A browser loaded {pages === 1 ? 'the page' : 'the pages'}, located the video player,
              read the stream manifests and ran {plural(total, 'check', 'checks')}. Items marked "needs a person" or "not
              tested" were not judged.
            </p>
          </div>
        </div>

        <ManualChecklist clauses={clauses} />
        <AllChecks report={report} clauses={clauses} />

        {report.deepScan || pageList.length > 1 ? (
          <section className="ed-section" aria-labelledby="ed-pages-h">
            <h2 id="ed-pages-h" className="ed-h2">Pages scanned</h2>
            {pageList.length === 0 ? (
              <p>The scan did not record a list of pages.</p>
            ) : (
              <table className="ed-table ed-table--pages">
                <caption className="ed-vh">Pages loaded by the scan</caption>
                <thead>
                  <tr>
                    <th scope="col">Page</th>
                    <th scope="col" className="ed-col-num">Problems found</th>
                  </tr>
                </thead>
                <tbody>
                  {pageList.map((p, i) => (
                    <tr key={`${p.url}-${i}`}>
                      <td>
                        <strong>{plain(p.title) || 'Untitled page'}</strong>
                        <span className="ed-block ed-url">{p.url}</span>
                      </td>
                      <td className="ed-num">{p.violationCount ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ) : null}

        {warnings.length > 0 ? (
          <section className="ed-section" aria-labelledby="ed-warn-h">
            <h2 id="ed-warn-h" className="ed-h2">Notes from the scan</h2>
            <p>The scan reported the following. These notes can mean that some results are incomplete.</p>
            <ul className="ed-list">
              {warnings.map((w, i) => <li key={i}>{endSentence(plain(w))}</li>)}
            </ul>
          </section>
        ) : null}

        <section className="ed-section ed-limits" aria-labelledby="ed-limits-h">
          <h2 id="ed-limits-h" className="ed-h2">Limits of this report</h2>
          <ul className="ed-list">
            <li>Automated tests find only part of all accessibility problems. Many problems can only be found by a person, and by people who use assistive technology.</li>
            <li>The scan looked at {pages === 1 ? 'one page' : `${pages} pages`} at one point in time, on {scanned}. Other pages, later versions and content behind a login were not tested.</li>
            <li>Mobile apps and TV apps are not covered. Only the web page and the web player were tested.</li>
            <li>A passed check means that the automated rules found nothing. It does not mean that a person has confirmed the requirement.</li>
            <li>This report is not a legal certificate. It does not prove that the service complies with {framework.standard} or with any law.</li>
          </ul>
          <p className="ed-small ed-colophon">
            Produced by EAA Checker. Scan of <span className="ed-url">{report.url}</span> on {scanned}
            {report.id ? <>. Report id <span className="ed-mono">{report.id}</span></> : null}.
          </p>
        </section>
      </article>
    </div>
  );
}
