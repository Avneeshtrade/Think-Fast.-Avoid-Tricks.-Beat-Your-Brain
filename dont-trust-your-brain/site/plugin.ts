import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { ALL_PAGES, GUIDES, INFO_PAGES, type SitePage } from './pages';

interface SiteConfig {
  siteUrl: string;
  siteName: string;
  ownerName: string;
  contactEmail: string;
  adsense: { publisherId: string; articleSlot: string; resultSlot: string };
}

const FONT_FILE = 'node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2';
const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  woff2: 'font/woff2',
};

const esc = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function loadConfig(root: string): SiteConfig {
  const config = JSON.parse(readFileSync(path.join(root, 'site.config.json'), 'utf8')) as SiteConfig;
  const siteUrl = config.siteUrl.trim().replace(/\/+$/, '');
  if (siteUrl && !/^https:\/\/[^/]+$/.test(siteUrl)) {
    throw new Error('site.config.json: siteUrl must look like https://www.example.com');
  }
  const publisherId = config.adsense.publisherId.trim().replace(/^ca-/, '');
  if (publisherId && !/^pub-\d{16}$/.test(publisherId)) {
    throw new Error('site.config.json: publisherId must look like pub-1234567890123456');
  }
  for (const key of ['articleSlot', 'resultSlot'] as const) {
    if (config.adsense[key] && !/^\d+$/.test(config.adsense[key])) {
      throw new Error(`site.config.json: ${key} must be the number from the ad unit's data-ad-slot`);
    }
  }
  return { ...config, siteUrl, adsense: { ...config.adsense, publisherId } };
}

/**
 * Tags shared by the game page and every website page. Every page gets the ownership meta tag, but only
 * guides get the AdSense script: Google does not allow ads on login, navigation, contact or game screens,
 * and with the script present, Auto ads could add them there.
 */
function commonHead(config: SiteConfig, file: string, title: string, description: string, loadAds: boolean): string {
  const url = config.siteUrl ? `${config.siteUrl}/${file}` : '';
  return [
    config.adsense.publisherId && `<meta name="google-adsense-account" content="ca-${config.adsense.publisherId}" />`,
    loadAds &&
      config.adsense.publisherId &&
      `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-${config.adsense.publisherId}"\n     crossorigin="anonymous"></script>`,
    url && `<link rel="canonical" href="${esc(url)}" />`,
    url && `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    '<meta property="og:type" content="website" />',
  ]
    .filter(Boolean)
    .join('\n    ');
}

function adUnit(config: SiteConfig): string {
  const { publisherId, articleSlot } = config.adsense;
  if (!publisherId || !articleSlot) return '';
  return `<aside class="ad" aria-label="Advertisements">
      <span class="ad__label">Advertisements</span>
      <ins class="adsbygoogle" style="display:block" data-ad-client="ca-${publisherId}" data-ad-slot="${articleSlot}" data-ad-format="auto" data-full-width-responsive="true"></ins>
      <script>(adsbygoogle = window.adsbygoogle || []).push({});</script>
    </aside>`;
}

const guideCards = (pages: readonly SitePage[]): string =>
  `<ul class="cards">${pages
    .map((g) => `<li><a href="./${g.slug}.html"><strong>${esc(g.title)}</strong><span>${esc(g.description)}</span></a></li>`)
    .join('')}</ul>`;

function renderPage(root: string, config: SiteConfig, page: SitePage, cssVersion: string): string {
  const isGuide = page.kind === 'guide';
  const contact = config.contactEmail
    ? `<a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a>`
    : '<em>(contact email coming soon)</em>';
  const values: Record<string, string> = {
    SITE_NAME: esc(config.siteName),
    OWNER: esc(config.ownerName || `the ${config.siteName} team`),
    CONTACT: contact,
    GUIDES: guideCards(GUIDES),
    AD: isGuide ? adUnit(config) : '',
  };
  const body = readFileSync(path.join(root, 'site/pages', `${page.slug}.html`), 'utf8').replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
    if (!(key in values)) throw new Error(`Unknown placeholder ${match} in site/pages/${page.slug}.html`);
    return values[key];
  });
  const fullTitle = `${page.title} | ${config.siteName}`;
  const navLinks = [
    ['./', 'Play'],
    ['./guides.html', 'Guides'],
    ['./about.html', 'About'],
    ['./contact.html', 'Contact'],
  ]
    .map(([href, label]) => `<a href="${href}"${href === `./${page.slug}.html` ? ' aria-current="page"' : ''}>${label}</a>`)
    .join('');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#0b0618" />
    <title>${esc(fullTitle)}</title>
    <meta name="description" content="${esc(page.description)}" />
    ${commonHead(config, `${page.slug}.html`, fullTitle, page.description, isGuide)}
    <link rel="icon" type="image/svg+xml" href="./assets/icons/logo.svg" />
    <link rel="stylesheet" href="./site.css?v=${cssVersion}" />
  </head>
  <body>
    <a class="skip" href="#content">Skip to content</a>
    <header class="top">
      <a class="brand" href="./"><img src="./assets/icons/logo.svg" alt="" width="32" height="32" />${esc(config.siteName)}</a>
      <nav aria-label="Main">${navLinks}</nav>
    </header>
    <main id="content">
      <h1>${esc(page.title)}</h1>
      ${body}
      ${isGuide ? `<h2>Keep reading</h2>${guideCards(GUIDES.filter((g) => g.slug !== page.slug).slice(0, 3))}` : ''}
      <p><a class="play" href="./">Play the game</a></p>
    </main>
    <footer>
      <nav aria-label="Site">${INFO_PAGES.map((p) => `<a href="./${p.slug}.html">${esc(p.title)}</a>`).join('')}</nav>
      <p>${esc(config.siteName)}</p>
    </footer>
  </body>
</html>
`;
}

/** Every generated file, keyed by its path at the site root. */
function renderFiles(root: string): Map<string, string | Buffer> {
  const config = loadConfig(root);
  const css = readFileSync(path.join(root, 'site/site.css'), 'utf8');
  const cssVersion = createHash('sha256').update(css).digest('hex').slice(0, 8);
  const files = new Map<string, string | Buffer>();
  files.set('site.css', css);
  files.set('assets/space-grotesk.woff2', readFileSync(path.join(root, FONT_FILE)));
  for (const page of ALL_PAGES) files.set(`${page.slug}.html`, renderPage(root, config, page, cssVersion));
  if (config.adsense.publisherId) {
    files.set('ads.txt', `google.com, ${config.adsense.publisherId}, DIRECT, f08c47fec0942fa0\n`);
  }
  files.set('robots.txt', `User-agent: *\nDisallow: /api/\n${config.siteUrl ? `\nSitemap: ${config.siteUrl}/sitemap.xml\n` : ''}`);
  if (config.siteUrl) {
    const urls = ['', ...ALL_PAGES.map((page) => `${page.slug}.html`)];
    files.set(
      'sitemap.xml',
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((url) => `  <url><loc>${esc(`${config.siteUrl}/${url}`)}</loc></url>`)
        .join('\n')}\n</urlset>\n`,
    );
  }
  return files;
}

/** Builds the website pages, ads.txt, robots.txt and sitemap.xml next to the game. */
export function sitePages(): Plugin {
  let root = process.cwd();
  return {
    name: 'dtby-site-pages',
    configResolved(resolved) {
      root = resolved.root;
    },
    transformIndexHtml(html) {
      const config = loadConfig(root);
      const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
      return html.replace('<!--site-head-->', () => commonHead(config, '', config.siteName, description, false));
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = (request.url ?? '').split('?')[0].slice(1);
        if (!name) return next();
        try {
          const file = renderFiles(root).get(name);
          if (file === undefined) return next();
          response.setHeader('Content-Type', TYPES[name.split('.').pop() ?? ''] ?? 'application/octet-stream');
          response.end(file);
        } catch (error) {
          next(error);
        }
      });
    },
    generateBundle() {
      const config = loadConfig(root);
      for (const [fileName, source] of renderFiles(root)) this.emitFile({ type: 'asset', fileName, source });
      const missing = [
        !config.siteUrl && 'siteUrl',
        !config.ownerName && 'ownerName',
        !config.contactEmail && 'contactEmail',
        !config.adsense.publisherId && 'adsense.publisherId',
      ].filter(Boolean);
      if (missing.length > 0) this.warn(`site.config.json still needs: ${missing.join(', ')}`);
    },
  };
}
