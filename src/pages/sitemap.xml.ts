import type { APIRoute } from 'astro';
import { siteRecords } from '../data/sites';
import { defaultLocale, localeCodes, localizedPath, staticPages, type Page } from '../i18n';
import { publicUrl } from '../lib/site-url';

const escapeXml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export const GET: APIRoute = () => {
  const pages: Page[] = [...staticPages, ...siteRecords.map(({ id }) => `websites/${id}` as const)];
  const entries = pages.flatMap((page) => {
    const alternates = localeCodes.map((locale) => ({ locale, url: publicUrl(localizedPath(locale, page)) }));
    const links = [...alternates, { locale: 'x-default', url: publicUrl(localizedPath(defaultLocale, page)) }]
      .map(({ locale, url }) => `    <xhtml:link rel="alternate" hreflang="${locale}" href="${escapeXml(url)}" />`);

    return alternates.map(({ url }) => ['  <url>', `    <loc>${escapeXml(url)}</loc>`, ...links, '  </url>'].join('\n'));
  });
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');

  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
