import type { JSX } from 'react';
import type { Clause, ScanReport } from '../types/report';
import {
  clausesOf,
  compareClauseIds,
  endSentence,
  findingsOf,
  formatDate,
  frameworkOf,
  isAda,
  plain,
  refLabel,
  statusWords,
  wcagLevelOf,
  wcagOf,
  wcagVersion,
} from './helpers';
import { detail, type DocDetails } from './details';
import { Fill } from './parts';
import './documents.css';

interface Conformance {
  level: 'Supports' | 'Does Not Support' | 'Not Applicable' | 'Not Evaluated';
  remark: string;
  tone: 'fail' | 'strong' | 'plain';
}

/** Conservative mapping. An automated result never becomes "Partially Supports". */
function conformanceOf(clause: Clause): Conformance {
  switch (clause.status) {
    case 'fail': {
      // The first two different descriptions. Many findings of one rule share the same text.
      const texts = Array.from(new Set(findingsOf(clause).map((f) => endSentence(plain(f.description))).filter(Boolean))).slice(0, 2);
      return {
        level: 'Does Not Support',
        remark: texts.length ? texts.join(' ') : 'The automated test failed. The scan recorded no description.',
        tone: 'fail',
      };
    }
    case 'pass':
      return { level: 'Supports', remark: 'No issues found by automated testing. Not manually verified.', tone: 'strong' };
    case 'needs_review':
      return { level: 'Not Evaluated', remark: 'Needs manual testing', tone: 'strong' };
    case 'not_applicable':
      return { level: 'Not Applicable', remark: 'Does not apply to the content that was scanned.', tone: 'plain' };
    default:
      return { level: 'Not Evaluated', remark: 'Not covered by automated testing', tone: 'strong' };
  }
}

function CriteriaTable({ caption, clauses, showWcag }: { caption: string; clauses: Clause[]; showWcag: boolean }) {
  return (
    <table className="ed-table ed-table--acr">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className="ed-col-crit">Criteria</th>
          <th scope="col" className="ed-col-level">Conformance Level</th>
          <th scope="col">Remarks and Explanations</th>
        </tr>
      </thead>
      <tbody>
        {clauses.map((c, i) => {
          const conf = conformanceOf(c);
          const ref = refLabel(c);
          const wcag = wcagOf(c);
          return (
            <tr key={`${c.clauseId}-${i}`}>
              <th scope="row">
                <span className="ed-mono">{ref.primary.replace(/^WCAG\s+/, '')}</span> {plain(c.title) || 'Untitled criterion'}
                {showWcag && wcag && wcag !== c.clauseId ? <span className="ed-block ed-muted">WCAG {wcag}</span> : null}
              </th>
              <td className={`ed-level ed-level--${conf.tone}`}>{conf.level}</td>
              <td>{conf.remark}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const OTHER_CHAPTERS = [
  'Chapter 4: Functional performance statements',
  'Chapter 5: Generic requirements',
  'Chapter 6: ICT with two-way voice communication',
  'Chapter 8: Hardware',
  'Chapter 10: Non-web documents',
  'Chapter 11: Software',
  'Chapter 12: Documentation and support services',
  'Chapter 13: ICT providing relay or emergency service access',
];

const TERMS: Array<[string, string]> = [
  ['Supports', 'The functionality of the product has at least one method that meets the criterion without known defects, or meets it with equivalent facilitation.'],
  ['Partially Supports', 'Some functionality of the product does not meet the criterion.'],
  ['Does Not Support', 'The majority of product functionality does not meet the criterion.'],
  ['Not Applicable', 'The criterion is not relevant to the product.'],
  ['Not Evaluated', 'The product has not been evaluated against the criterion.'],
];

function byId(a: Clause, b: Clause): number {
  return compareClauseIds(a.clauseId ?? '', b.clauseId ?? '');
}

export function AcrDocument({ report, details }: { report: ScanReport; details?: DocDetails }): JSX.Element {
  const d = details ?? {};
  const product = detail(d.productName);
  const productVersion = detail(d.productVersion);
  const clauses = clausesOf(report);
  const framework = frameworkOf(report);
  const ada = isAda(framework);
  const version = wcagVersion(framework);
  const scanned = formatDate(report.scannedAt, '[DATE]');
  const edition = ada ? 'WCAG edition' : 'EN 301 549 edition';

  const standard = clauses.filter((c) => c.kind !== 'tool');
  const tool = clauses.filter((c) => c.kind === 'tool');
  const video = ada ? [] : standard.filter((c) => c.group === 'video' || c.category === 'video');
  const web = (ada ? standard : standard.filter((c) => !video.includes(c))).slice().sort(byId);
  const levelA = web.filter((c) => wcagLevelOf(c) === 'A');
  const levelAA = web.filter((c) => wcagLevelOf(c) === 'AA');
  const other = web.filter((c) => wcagLevelOf(c) === undefined);

  let tableNo = 0;
  const nextTable = (text: string) => `Table ${++tableNo}: ${text}`;

  return (
    <div className="eaa-doc eaa-doc--acr">
      <article lang="en" className="ed-sheet ed-flow">
        <header className="ed-top">
          <span className="ed-brand"><Fill value={d.organisation}>YOUR ORGANISATION</Fill></span>
          <span className="ed-top__kind">Based on VPAT® 2.5, {edition}</span>
        </header>

        <div className="ed-title">
          <h1 className="ed-h1 ed-h1--acr">Accessibility Conformance Report</h1>
          <p className="ed-lead"><Fill value={d.productName}>PRODUCT NAME</Fill>, web player and site</p>
        </div>

        <section aria-labelledby="ed-acr-info">
          <h2 id="ed-acr-info" className="ed-vh">Product information</h2>
          <dl className="ed-dl">
            <dt>Name of Product/Version</dt>
            <dd>
              {product ? (
                <span className="ed-filled">{productVersion ? `${product} ${productVersion}` : product}</span>
              ) : productVersion ? (
                <><Fill value={undefined}>PRODUCT NAME</Fill> <span className="ed-filled">{productVersion}</span></>
              ) : (
                <Fill value={undefined}>PRODUCT NAME AND VERSION</Fill>
              )}
            </dd>
            <dt>Report Date</dt>
            <dd>{scanned}</dd>
            <dt>Product Description</dt>
            <dd><Fill value={d.productDescription}>ONE SENTENCE ABOUT THE SERVICE</Fill></dd>
            <dt>Contact Information</dt>
            <dd>
              {detail(d.contactName) || detail(d.contactEmail) ? (
                <><Fill value={d.contactName}>NAME</Fill>, <Fill value={d.contactEmail}>EMAIL</Fill></>
              ) : (
                <Fill value={undefined}>NAME, EMAIL</Fill>
              )}
            </dd>
            <dt>Notes</dt>
            <dd>
              This report covers the web page and web player at <span className="ed-url">{report.url}</span> only.{' '}
              <Fill value={d.notes}>ADD ANY OTHER NOTES</Fill>
            </dd>
            <dt>Evaluation Methods Used</dt>
            <dd>
              Automated scan with EAA Checker of <span className="ed-url">{report.url}</span> on {scanned}. Manual
              testing: <Fill value={d.manualTesting} inline>DESCRIBE</Fill>. Criteria that need manual testing are marked Not Evaluated until a person
              has tested them.
            </dd>
          </dl>
        </section>

        <section aria-labelledby="ed-acr-std">
          <h2 id="ed-acr-std" className="ed-h2s">Applicable Standards/Guidelines</h2>
          <p className="ed-para">This report covers the degree of conformance for the following standards and guidelines.</p>
          <table className="ed-table ed-table--std">
            <caption className="ed-vh">Standards and guidelines included in this report</caption>
            <thead>
              <tr>
                <th scope="col">Standard/Guideline</th>
                <th scope="col" className="ed-col-incl">Included In Report</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Web Content Accessibility Guidelines {version.replace('WCAG ', '')} ({version})</th>
                <td>Level A: Yes<br />Level AA: Yes<br />Level AAA: No</td>
              </tr>
              <tr>
                <th scope="row">{framework.standard}</th>
                <td>{ada ? 'Yes' : 'Yes, chapters 7 and 9 only'}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="ed-avoid" aria-labelledby="ed-acr-terms">
          <h2 id="ed-acr-terms" className="ed-h2s">Terms</h2>
          <p className="ed-para">The terms used in the Conformance Level column are defined as follows.</p>
          <dl className="ed-terms">
            {TERMS.map(([term, def]) => (
              <div key={term}><dt>{term}</dt><dd>{def}</dd></div>
            ))}
          </dl>
          <p className="ed-para ed-small">
            In this report "Supports" means that automated testing found no problem. "Partially Supports" is never set
            from an automated result. A person who has tested the product can change a level and should then rewrite the remark.
          </p>
        </section>

        {ada ? (
          <section className="ed-section" aria-labelledby="ed-acr-wcag">
            <h2 id="ed-acr-wcag" className="ed-h2">{version} Report</h2>
            {levelA.length + levelAA.length + other.length === 0 ? <p>The scan returned no criteria of the standard.</p> : null}
            {levelA.length > 0 ? (
              <div className="ed-group">
                <h3 className="ed-h3">{version} Level A</h3>
                <CriteriaTable caption={nextTable('Success Criteria, Level A')} clauses={levelA} showWcag={false} />
              </div>
            ) : null}
            {levelAA.length > 0 ? (
              <div className="ed-group">
                <h3 className="ed-h3">{version} Level AA</h3>
                <CriteriaTable caption={nextTable('Success Criteria, Level AA')} clauses={levelAA} showWcag={false} />
              </div>
            ) : null}
            {other.length > 0 ? (
              <div className="ed-group">
                <h3 className="ed-h3">Other criteria</h3>
                <CriteriaTable caption={nextTable('Criteria whose level could not be determined')} clauses={other} showWcag />
              </div>
            ) : null}
          </section>
        ) : (
          <section className="ed-section" aria-labelledby="ed-acr-en">
            <h2 id="ed-acr-en" className="ed-h2">EN 301 549 Report</h2>
            <div className="ed-group">
              <h3 className="ed-h3">Chapter 7: ICT with video capabilities</h3>
              {video.length > 0 ? (
                <CriteriaTable caption={nextTable('Chapter 7, ICT with video capabilities')} clauses={video} showWcag={false} />
              ) : (
                <p>Not Evaluated: the scan returned no clauses of chapter 7.</p>
              )}
            </div>
            <div className="ed-group">
              <h3 className="ed-h3">Chapter 9: Web</h3>
              {web.length === 0 ? <p>Not Evaluated: the scan returned no clauses of chapter 9.</p> : (
                <p>Chapter 9 applies the {version} success criteria to web pages. Each row gives the clause number and the WCAG criterion it stands for.</p>
              )}
              {levelA.length > 0 ? (
                <CriteriaTable caption={nextTable(`Chapter 9, Web: ${version} Level A`)} clauses={levelA} showWcag />
              ) : null}
              {levelAA.length > 0 ? (
                <CriteriaTable caption={nextTable(`Chapter 9, Web: ${version} Level AA`)} clauses={levelAA} showWcag />
              ) : null}
              {other.length > 0 ? (
                <CriteriaTable caption={nextTable('Chapter 9, Web: other clauses')} clauses={other} showWcag />
              ) : null}
            </div>
            <div className="ed-group ed-avoid">
              <h3 className="ed-h3">Other chapters of the standard</h3>
              <ul className="ed-list ed-list--chapters">
                {OTHER_CHAPTERS.map((ch) => (
                  <li key={ch}><strong>{ch}.</strong> Not Evaluated: outside the scope of this scan.</li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <section className="ed-box" aria-labelledby="ed-acr-tool">
          <h2 id="ed-acr-tool" className="ed-h2s">Additional player and stream checks (not clauses of the standard)</h2>
          <p className="ed-para">
            EAA Checker also runs its own checks of the video player and the stream. They support the criteria above and
            are not clauses of {ada ? version : 'EN 301 549'}. They carry no conformance level.
          </p>
          {tool.length === 0 ? (
            <p className="ed-para">This scan contains no additional checks.</p>
          ) : (
            <table className="ed-table ed-table--tool">
              <caption className="ed-vh">Additional player and stream checks</caption>
              <thead>
                <tr>
                  <th scope="col">Check</th>
                  <th scope="col" className="ed-col-related">Related criteria</th>
                  <th scope="col" className="ed-col-toolres">Result of the scan</th>
                </tr>
              </thead>
              <tbody>
                {tool.map((c, i) => {
                  const ref = refLabel(c);
                  const first = c.status === 'fail' ? findingsOf(c)[0]?.description : undefined;
                  return (
                    <tr key={`${c.clauseId}-${i}`}>
                      <th scope="row">
                        {plain(c.title) || 'Untitled check'}
                        <span className="ed-block ed-muted">{ref.primary}{ref.toolId ? ` ${ref.toolId}` : ''}</span>
                      </th>
                      <td>{ref.secondary ?? 'None'}</td>
                      <td>
                        <span className={c.status === 'fail' ? 'ed-level--fail' : undefined}>{statusWords(c.status)}</span>
                        {first ? <span className="ed-block">{endSentence(plain(first))}</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        <section className="ed-legal" aria-labelledby="ed-acr-legal">
          <h2 id="ed-acr-legal" className="ed-vh">Legal disclaimer</h2>
          <p>VPAT is a registered service mark of the Information Technology Industry Council (ITI).</p>
          <p>This report was produced by an automated tool and has not been reviewed by the vendor unless stated above.</p>
        </section>
      </article>
    </div>
  );
}
