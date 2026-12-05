import { locales, localizedPath, messages, websitePath, type Locale, type Page } from '../i18n';
import { publicUrl } from '../lib/site-url';
import { homepageRecords } from './sites';

const manifestos = import.meta.glob<string>('../../docs/manifesto.*.md', { query: '?raw', import: 'default', eager: true });
const plainText = (value: string) => value.replace(/\s+/g, ' ').replace(/[\\`*_{}\[\]<>]/g, '\\$&');

export function homeMarkdownResponse(locale: Locale): Response {
  const t = messages(locale);
  const link = (label: string, page: Page) => `[${label}](${publicUrl(localizedPath(locale, page))})`;
  const manifesto = manifestos[`../..${locales[locale].resources.manifesto}`].trim().replace(/^# /, '## ');
  const websites = homepageRecords.map(({ id, website }) => (
    `- [${plainText(website.name)}](${publicUrl(websitePath(locale, id))})\n  ${plainText(website.description)}`
  ));

  const content = [
    `# ${t.tagline}`,
    t.heroBadge,
    [t.heroIntro1, t.heroIntro2, t.heroEmphasis].join('\n'),
    `- ${t.principleOwn}\n- ${t.principleLinks}\n- ${t.principleAgent}`,
    manifesto,
    link(t.manifestoPageLink, 'manifesto'),
    `## ${t.directoryTitle}`,
    t.directoryIntro,
    websites.length ? websites.join('\n') : [t.directoryEmptyTitle, t.directoryEmpty1, t.directoryEmpty2].join('\n'),
    [link(t.moreWebsites, 'websites'), link(t.connectionsExplore, 'connections'), link(t.rssLabel, 'subscribe')].join(' · '),
    `## ${t.joinTitle}`,
    t.joinIntro,
    [link(t.shareSite, 'join'), link(t.howItWorks, 'how-it-works'), `[llms.txt](${publicUrl(locales[locale].resources.llms)})`].join(' · '),
    [link(t.projectAbout, 'about'), link(t.projectContact, 'contact'), link(t.projectPrivacy, 'privacy')].join(' · '),
  ].join('\n\n');

  return new Response(`${content}\n`, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Language': locale },
  });
}
