import { Link, useParams } from 'react-router-dom';
import { SEO } from '../components/SEO';
import { GuideText } from '../components/GuideText';
import { getGuide, getRelatedGuides } from '../data/guides';
import { NotFoundPage } from './NotFoundPage';

export function GuidePage() {
  const { slug } = useParams<{ slug: string }>();
  const guide = slug ? getGuide(slug) : undefined;

  if (!guide) return <NotFoundPage />;

  const related = getRelatedGuides(guide.relatedSlugs);

  return (
    <main id="main-content" className="wrap page">
      <SEO title={guide.metaTitle} description={guide.metaDescription} path={`/guide/${guide.slug}`} article />
      <article style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
        <header className="page-head">
          <nav aria-label="Breadcrumb">
            <ol className="breadcrumb">
              <li>
                <Link to="/">Start</Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link to="/guides">Guides</Link>
              </li>
            </ol>
          </nav>
          <h1 className="h1-page">{guide.title}</h1>
          <p className="lede">{guide.intro}</p>
        </header>

        <nav className="prose-section" aria-labelledby="guide-toc">
          <h2 id="guide-toc" className="h3">
            In this guide
          </h2>
          <ol>
            {guide.sections.map((section, i) => (
              <li key={i}>
                <a href={`#section-${i}`}>{section.heading}</a>
              </li>
            ))}
          </ol>
        </nav>

        {guide.sections.map((section, i) => (
          <section key={i} id={`section-${i}`} className="prose-section" aria-labelledby={`section-${i}-h`}>
            <h2 id={`section-${i}-h`} className="h2">
              {section.heading}
            </h2>
            <GuideText content={section.content} />
          </section>
        ))}

        <section className="prose-section" aria-labelledby="guide-cta">
          <h2 id="guide-cta" className="h2">
            Check your own service
          </h2>
          <p>
            EAA Checker screens the video player and the web page against EN 301 549 and lists what a person still
            has to check. It is an automated screening, not a legal certificate.
          </p>
          <p>
            <Link to="/" className="btn btn-primary btn-lg">
              Run a check
            </Link>
          </p>
        </section>

        {related.length > 0 && (
          <section className="prose-section" aria-labelledby="guide-related">
            <h2 id="guide-related" className="h3">
              Related guides
            </h2>
            <ul>
              {related.map((r) => (
                <li key={r.slug}>
                  <Link to={`/guide/${r.slug}`}>{r.title}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </main>
  );
}
