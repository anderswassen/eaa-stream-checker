import { Link } from 'react-router-dom';
import { SEO } from '../components/SEO';

const CLAUSE_7 = [
  { id: '7.1.1', title: 'Captioning playback', how: 'Looks for caption or subtitle tracks in the page, the stream manifests and the player.' },
  { id: '7.1.2', title: 'Captioning synchronization', how: 'Downloads caption files and checks the timestamps for overlaps, gaps and empty cues.' },
  { id: '7.1.3', title: 'Preservation of captioning', how: 'Checks that captions are carried in the stream manifests, not only next to them.' },
  { id: '7.1.4', title: 'Captions characteristics', how: 'Looks for controls that let the viewer change caption size, colour and background.' },
  { id: '7.1.5', title: 'Spoken subtitles', how: 'Always listed as not tested. The tool cannot hear whether subtitles are read aloud.' },
  { id: '7.2.1', title: 'Audio description playback', how: 'Looks for audio description tracks in the page, the manifests and the player menus.' },
  { id: '7.2.2', title: 'Audio description synchronization', how: 'Left for a person. Timing against the picture cannot be judged by a machine.' },
  { id: '7.2.3', title: 'Preservation of audio description', how: 'Checks that audio description tracks are carried in the stream manifests.' },
  { id: '7.3', title: 'User controls for captions and audio description', how: 'Checks that the caption and audio description controls sit at the same level as play and volume.' },
];

const TOOL_CHECKS = [
  { id: 'PL-1', title: 'Player controls: accessible names', wcag: '4.1.2' },
  { id: 'PL-2', title: 'Player controls: focus indicators', wcag: '2.4.7' },
  { id: 'PL-3', title: 'Player controls: contrast', wcag: '1.4.11' },
  { id: 'PL-4', title: 'Player controls: target size', wcag: '2.5.8' },
  { id: 'ST-1', title: 'Live captions', wcag: '1.2.4' },
  { id: 'ST-2', title: 'Sign language interpretation', wcag: '' },
  { id: 'ST-3', title: 'DRM and accessibility features', wcag: '' },
  { id: 'ST-4', title: 'Embedded player frames', wcag: '4.1.2' },
  { id: 'ST-5', title: 'Captions and audio description across quality levels', wcag: '' },
  { id: 'ST-6', title: 'Known issues in the detected player', wcag: '' },
];

const FRAMEWORKS = [
  {
    name: 'EU · EN 301 549 V3.2.1',
    standard: 'EN 301 549 V3.2.1 (2021-03)',
    web: 'WCAG 2.1 AA',
    when: 'The default. This is the version cited for the European Accessibility Act today.',
  },
  {
    name: 'EU · EN 301 549 V4.1.1',
    standard: 'EN 301 549 V4.1.1 (2026)',
    web: 'WCAG 2.2 AA',
    when: 'Published in September 2026. It is not yet the formally cited version, so use it to prepare, not to report against.',
  },
  {
    name: 'US · ADA (WCAG 2.1 AA)',
    standard: 'WCAG 2.1 Level AA (ADA Title II rule, 28 CFR part 35)',
    web: 'WCAG 2.1 AA',
    when: 'For services in the United States. Checks are cited by WCAG number, and video checks without a WCAG equivalent are shown as the tool’s own.',
  },
];

export function HelpPage() {
  return (
    <main id="main-content" className="wrap page">
      <SEO
        title="Help: what EAA Checker checks and what it cannot"
        description="How EAA Checker works: the three frameworks, the Clause 7 video clauses of EN 301 549, the tool's own player and stream checks, the web page checks, and the limits of automated testing."
        path="/help"
      />

      <div className="page-head">
        <p className="eyebrow">Help</p>
        <h1 className="h1-page">What the check does, and what it cannot do</h1>
        <p className="lede">
          EAA Checker loads a streaming site in a real browser and screens it against an accessibility standard. This
          page explains what is behind the report.
        </p>
      </div>

      <section className="prose-section bare" aria-labelledby="limits">
        <div className="limit-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 id="limits" className="h2" style={{ color: 'var(--limit-title)' }}>
            Limits you should know first
          </h2>
          <p>
            This is an automated screening. It does not replace an audit by a person, and a report without failures
            does not show that a service meets the law.
          </p>
          <ul>
            <li>It cannot judge whether captions are accurate or whether an audio description is good enough.</li>
            <li>It checks the web page it is given. Mobile apps and smart TV apps are not covered.</li>
            <li>It sees what a visitor who is not logged in sees. Content behind a login or a paywall is not reached.</li>
            <li>Automated rules cover only part of WCAG. Criteria without an automated rule are listed as not tested.</li>
            <li>It is not legal advice.</li>
          </ul>
          <p>
            Every report lists the items that need a person, so you know what is left to check by hand.
          </p>
        </div>
      </section>

      <section className="prose-section" aria-labelledby="law">
        <h2 id="law" className="h2">
          The law behind it
        </h2>
        <p>
          The <strong>European Accessibility Act</strong>, Directive (EU) 2019/882, sets accessibility requirements for
          products and services in the European Union. Since <strong>28 June 2025</strong> it applies to services that
          give access to audiovisual media, which includes streaming platforms.
        </p>
        <p>
          The technical requirements are set out in the European standard <strong>EN 301 549</strong>. Each member
          state appoints authorities that can order corrections and impose penalties. The penalties are set in national
          law and differ between countries.
        </p>
      </section>

      <section className="prose-section wide" aria-labelledby="frameworks">
        <h2 id="frameworks" className="h2">
          The three frameworks
        </h2>
        <p>You choose one framework per check. It decides which checks run and how they are cited in the report.</p>
        <div className="table-scroll" role="region" aria-labelledby="frameworks" tabIndex={0}>
          <table className="table">
            <caption className="visually-hidden">The three frameworks a check can run against</caption>
            <thead>
              <tr>
                <th scope="col">Framework</th>
                <th scope="col">Standard</th>
                <th scope="col">Web content</th>
                <th scope="col">When to choose it</th>
              </tr>
            </thead>
            <tbody>
              {FRAMEWORKS.map((f) => (
                <tr key={f.name}>
                  <th scope="row" className="nowrap">
                    {f.name}
                  </th>
                  <td>{f.standard}</td>
                  <td className="nowrap">{f.web}</td>
                  <td style={{ minWidth: 260 }}>{f.when}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          <strong>EN 301 549 V4.1.1</strong> was published in September 2026. Until it is formally cited, V3.2.1 remains
          the version to report against. V4.1.1 moves web content to WCAG 2.2, removes the old parsing criterion and
          says subtitles where V3.2.1 says captions.
        </p>
      </section>

      <section className="prose-section wide" aria-labelledby="clause7">
        <h2 id="clause7" className="h2">
          Video: the clauses of the standard
        </h2>
        <p>
          Clause 7 of EN 301 549 covers ICT with video capabilities. These are the clauses the report cites, with
          their titles in V3.2.1.
        </p>
        <div className="table-scroll" role="region" aria-labelledby="clause7" tabIndex={0}>
          <table className="table">
            <caption className="visually-hidden">EN 301 549 Clause 7 clauses and how each one is checked</caption>
            <thead>
              <tr>
                <th scope="col">Clause</th>
                <th scope="col">Title</th>
                <th scope="col">How it is checked</th>
              </tr>
            </thead>
            <tbody>
              {CLAUSE_7.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="mono nowrap">
                    {c.id}
                  </th>
                  <td style={{ fontWeight: 500, minWidth: 200 }}>{c.title}</td>
                  <td style={{ minWidth: 260 }}>{c.how}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="prose-section wide" aria-labelledby="toolchecks">
        <h2 id="toolchecks" className="h2">
          Video: the tool&apos;s own checks
        </h2>
        <p>
          These checks are useful for a streaming service but they are <strong>not clauses of the standard</strong>.
          The report labels them Player check or Stream check and never gives them a clause number. Where a check
          relates to a WCAG criterion, that criterion is named.
        </p>
        <div className="table-scroll" role="region" aria-labelledby="toolchecks" tabIndex={0}>
          <table className="table">
            <caption className="visually-hidden">The tool&apos;s own player and stream checks</caption>
            <thead>
              <tr>
                <th scope="col">Id</th>
                <th scope="col">Check</th>
                <th scope="col">Kind</th>
                <th scope="col">Relates to</th>
              </tr>
            </thead>
            <tbody>
              {TOOL_CHECKS.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="mono nowrap">
                    {c.id}
                  </th>
                  <td style={{ fontWeight: 500, minWidth: 220 }}>{c.title}</td>
                  <td className="nowrap">{c.id.startsWith('PL') ? 'Player check' : 'Stream check'}</td>
                  <td className="nowrap">{c.wcag ? `WCAG ${c.wcag}` : 'No WCAG criterion'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="prose-section" aria-labelledby="web">
        <h2 id="web" className="h2">
          The web page
        </h2>
        <p>
          Clause 9 of EN 301 549 carries the WCAG success criteria at level A and AA. The tool runs the axe-core rule
          set for the chosen framework and maps each result to its criterion.
        </p>
        <ul>
          <li>A rule that finds a violation makes the criterion <strong>failed</strong>.</li>
          <li>A rule that could not decide makes it <strong>needs a person</strong>.</li>
          <li>A criterion with no automated rule at all is <strong>not tested</strong>.</li>
          <li>
            <strong>Passed</strong> means that automated rules exist and found nothing. It does not mean the criterion
            is fully met.
          </li>
        </ul>
      </section>

      <section className="prose-section" aria-labelledby="reading">
        <h2 id="reading" className="h2">
          How to read the report
        </h2>
        <ul>
          <li>The headline is the number of failed checks. There is no score out of 100.</li>
          <li>
            The verdict is either &quot;Not compliant&quot;, when at least one check failed, or &quot;No failures found
            by the automated checks&quot;. The tool never states that a service complies.
          </li>
          <li>The pass rate is passed checks out of the checks that were tested, nothing more.</li>
          <li>&quot;Start here&quot; lists the failures, the most severe first, with what to do about each.</li>
          <li>The checklist of things only a person can decide keeps your ticks and notes in your browser.</li>
          <li>
            If the same address was scanned before, the report marks what regressed and what was fixed since then.
          </li>
        </ul>
      </section>

      <section className="prose-section" aria-labelledby="use">
        <h2 id="use" className="h2">
          How to use it
        </h2>
        <ol>
          <li>Enter the address of your streaming site on the start page. A page with a video player gives the most useful result.</li>
          <li>Choose a framework. Tick deep scan to include up to 5 pages of the same site.</li>
          <li>Run the check and wait for the report. The progress view shows what the server is doing.</li>
          <li>Work through the failures, then the items that need a person.</li>
          <li>
            Take the results with you: a screening report and a conformance report in VPAT structure, both printed to
            PDF by your browser, an accessibility statement draft as HTML, or the raw results as JSON.
          </li>
          <li>Fix, then check again.</li>
        </ol>
      </section>

      <section className="prose-section" aria-labelledby="dates">
        <h2 id="dates" className="h2">
          Key dates
        </h2>
        <dl className="dates">
          <dt>28 June 2022</dt>
          <dd>Member states were to have written the Act into national law.</dd>
          <dt>28 June 2025</dt>
          <dd>The Act applies. Covered products and services must meet its requirements.</dd>
          <dt>September 2026</dt>
          <dd>EN 301 549 V4.1.1 was published. It is not yet the formally cited version.</dd>
          <dt>28 June 2030</dt>
          <dd>End of the transition period for services that were already in use before the 2025 date.</dd>
        </dl>
      </section>

      <section className="prose-section" aria-labelledby="contact">
        <h2 id="contact" className="h2">
          Contact
        </h2>
        <p>
          Questions and feedback are welcome at <a href="mailto:info@eaachecker.net">info@eaachecker.net</a>. See also
          the <Link to="/guides">guides</Link>.
        </p>
        <p>
          <Link to="/" className="btn btn-primary btn-lg">
            Run a check
          </Link>
        </p>
      </section>
    </main>
  );
}
