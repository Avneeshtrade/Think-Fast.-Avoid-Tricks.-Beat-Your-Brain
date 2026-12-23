import { GUIDES, INFO_PAGES } from '../../site/pages';

/** Links to the reading pages (plain links: they are separate HTML files, not app routes). */
export function GuideLinks({ title, limit }: { title: string; limit?: number }) {
  return (
    <section className="card guide-links">
      <h2>{title}</h2>
      <ul>
        {GUIDES.slice(0, limit).map((guide) => (
          <li key={guide.slug}>
            <a href={`./${guide.slug}.html`}>{guide.title}</a>
            <span>{guide.description}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <nav aria-label="Site">
        {INFO_PAGES.map((page) => (
          <a key={page.slug} href={`./${page.slug}.html`}>
            {page.title}
          </a>
        ))}
      </nav>
    </footer>
  );
}
