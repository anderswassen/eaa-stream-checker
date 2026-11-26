import type { JSX } from 'react';
import type { ScanReport } from '../types/report';
import {
  clausesOf,
  complianceLevel,
  endSentence,
  failedBySeverity,
  findingsOf,
  firstSentence,
  formatDate,
  frameworkOf,
  hostnameOf,
  isAda,
  plain,
  plural,
  refText,
} from './helpers';
import { detail, detailInline, httpUrl, type DocDetails } from './details';
import { Fill } from './parts';
import './documents.css';

export function StatementDocument({ report, details }: { report: ScanReport; details?: DocDetails }): JSX.Element {
  const d = details ?? {};
  const clauses = clausesOf(report);
  const framework = frameworkOf(report);
  const ada = isAda(framework);
  const failed = failedBySeverity(clauses);
  const untested = clauses.filter((c) => c.status === 'needs_review' || c.status === 'not_tested');
  const level = complianceLevel(clauses);
  const scanned = formatDate(report.scannedAt, '[DATE OF SCAN]');
  const org = <Fill value={d.organisation}>ORGANISATION NAME</Fill>;
  const service = <Fill value={d.productName}>SERVICE NAME</Fill>;
  const email = <Fill value={d.contactEmail}>EMAIL</Fill>;
  const phone = <Fill value={d.contactPhone}>PHONE</Fill>;
  const reviewDate = detail(d.reviewDate) ?? detail(d.statementDate);
  const authorityName = detail(d.authorityName);
  const authorityUrl = httpUrl(d.authorityUrl);

  // Every value that is still printed as a bracket. The banner asks for them until none is left.
  const needed: Array<string | undefined> = [
    detail(d.organisation),
    detail(d.productName),
    detail(d.statementDate),
    detailInline(d.manualTesting),
    detail(d.contactEmail),
    detail(d.contactPhone),
    detail(d.responseDays),
    scanned.startsWith('[') ? undefined : scanned,
  ];
  if (failed.length > 0) needed.push(detail(d.plannedFixDate));
  if (ada) needed.push(detail(d.contactName), detail(d.complaintContact));
  else needed.push(authorityName, authorityUrl);
  const complete = needed.every((value) => value !== undefined);

  const standardPhrase = ada ? (
    <>WCAG 2.1 Level AA, the technical standard named in the rule under Title II of the Americans with Disabilities Act (28 CFR part 35)</>
  ) : (
    <>{framework.standard}, the European standard used for the European Accessibility Act</>
  );
  const statusWord = ada
    ? level === 'partially' ? 'partially conformant' : 'not conformant'
    : level === 'partially' ? 'partially compliant' : 'not compliant';

  return (
    <div className="eaa-doc eaa-doc--statement">
      <article lang="en" className="ed-sheet ed-flow">
        <p className="ed-draft">
          <strong>Draft.</strong>{' '}
          {complete
            ? 'Have the text reviewed before you publish it.'
            : 'Complete every field in [BRACKETS] and have the text reviewed before you publish it.'}
        </p>

        <div className="ed-title">
          <h1 className="ed-h1 ed-h1--statement">Accessibility statement</h1>
          <p className="ed-lead">{service}, provided by {org}</p>
        </div>

        <p>
          {org} wants everyone to be able to use {service}. This statement describes how the service at{' '}
          <span className="ed-url">{hostnameOf(report.url)}</span> meets the accessibility requirements, which parts we know fall
          short, and how to reach us.
        </p>

        <section aria-labelledby="ed-st-status">
          <h2 id="ed-st-status" className="ed-h2m">How well the service meets the requirements</h2>
          {failed.length > 0 ? (
            <p>
              The service is <strong>{statusWord}</strong> with {standardPhrase}.{' '}
              {level === 'partially'
                ? 'The shortcomings we know about are listed below.'
                : 'The shortcomings we know about are listed below. We are working to correct them.'}
            </p>
          ) : (
            <p>
              The service is <strong>{statusWord}</strong> with {standardPhrase}. Automated tests found no failures.
              Manual testing has not been completed, so we cannot yet say that the service meets every requirement.
            </p>
          )}
        </section>

        <section aria-labelledby="ed-st-content">
          <h2 id="ed-st-content" className="ed-h2m">Content that is not accessible</h2>
          {failed.length > 0 ? (
            <table className="ed-table ed-table--statement">
              <caption className="ed-vh">Known accessibility problems and when they will be fixed</caption>
              <thead>
                <tr>
                  <th scope="col">What does not work</th>
                  <th scope="col" className="ed-col-req">Requirement</th>
                  <th scope="col" className="ed-col-fix">Planned fix</th>
                </tr>
              </thead>
              <tbody>
                {failed.map((c, i) => {
                  const first = findingsOf(c)[0]?.description;
                  return (
                    <tr key={`${c.clauseId}-${i}`}>
                      <td>
                        <strong>{endSentence(plain(c.title) || 'Untitled requirement')}</strong>
                        {first ? ` ${endSentence(firstSentence(first, 220))}` : ''}
                      </td>
                      <td><span className="ed-ref"><span className="ed-ref__line">{refText(c)}</span></span></td>
                      <td><Fill value={d.plannedFixDate}>DATE</Fill></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p>The automated scan found no content that fails the requirements.</p>
          )}
          {untested.length > 0 ? (
            <div className="ed-untested">
              <p>
                {failed.length > 0
                  ? `In addition, ${plural(untested.length, 'requirement has', 'requirements have')} not been tested yet, because ${untested.length === 1 ? 'it needs' : 'they need'} a person. We will update this statement when that testing is done.`
                  : `${plural(untested.length, 'requirement has', 'requirements have')} not been tested yet, because ${untested.length === 1 ? 'it needs' : 'they need'} a person:`}
              </p>
              {failed.length === 0 ? (
                <ul className="ed-list ed-list--cols">
                  {untested.map((c, i) => (
                    <li key={`${c.clauseId}-${i}`}>{plain(c.title) || 'Untitled requirement'} <span className="ed-muted">({refText(c)})</span></li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </section>

        <section aria-labelledby="ed-st-method">
          <h2 id="ed-st-method" className="ed-h2m">How we tested</h2>
          <p>
            This statement was prepared on <Fill value={d.statementDate}>DATE</Fill>. It is based on an automated scan made on {scanned} with
            EAA Checker and on <Fill value={d.manualTesting} inline>DESCRIBE ANY MANUAL TESTING</Fill>. Automated scans do not find every problem.
            The statement was last reviewed on <Fill value={reviewDate}>DATE</Fill>.
          </p>
        </section>

        <section aria-labelledby="ed-st-contact">
          <h2 id="ed-st-contact" className="ed-h2m">Tell us if something does not work</h2>
          <p>
            Write to {email} or call {phone}. We aim to answer within <Fill value={d.responseDays}>NUMBER</Fill> working
            days.{ada ? ' Tell us which page or video the problem is on and what you were trying to do.' : ''}
          </p>
        </section>

        {ada ? (
          <section aria-labelledby="ed-st-more">
            <h2 id="ed-st-more" className="ed-h2m">If you need the content in another way</h2>
            <p>
              If you cannot use a part of the service, contact <Fill value={d.contactName}>NAME OR TEAM</Fill> at {email} or{' '}
              {phone}. We will work with you to provide the information or the service in a form you can
              use. If you are not satisfied with our answer, write to <Fill value={d.complaintContact} inline>ADA COORDINATOR OR COMPLAINT CONTACT</Fill>.
            </p>
          </section>
        ) : (
          <section aria-labelledby="ed-st-more">
            <h2 id="ed-st-more" className="ed-h2m">If you are not satisfied with our answer</h2>
            <p>
              You can contact the supervisory authority in your country:{' '}
              {authorityName && authorityUrl ? (
                <a className="ed-link" href={authorityUrl} rel="noopener noreferrer">{authorityName}</a>
              ) : authorityName ? (
                <><span className="ed-filled">{authorityName}</span> <Fill value={undefined}>LINK</Fill></>
              ) : authorityUrl ? (
                <><Fill value={undefined}>AUTHORITY NAME</Fill> <a className="ed-link" href={authorityUrl} rel="noopener noreferrer">{authorityUrl}</a></>
              ) : (
                <Fill value={undefined}>AUTHORITY NAME AND LINK</Fill>
              )}
              .
            </p>
          </section>
        )}

        <p className="ed-foot">
          {ada
            ? 'Draft generated by EAA Checker from scan results. A scan alone cannot show that a service is fully conformant, so this draft never says so.'
            : 'Draft generated by EAA Checker from scan results. The wording of the compliance status follows the three levels used in EU model statements: fully, partially or not compliant. A scan alone cannot show full compliance, so this draft never says so.'}
        </p>
      </article>
    </div>
  );
}
