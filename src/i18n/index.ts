import zh from './locales/zh-Hans.ts';
import en from './locales/en.ts';

export const defaultLocale = 'en';
export const locales = {
  'zh-Hans': {
    label: '中文', socialLocale: 'zh_CN', path: 'zh', messages: zh,
    resources: {
      manifesto: '/docs/manifesto.zh-Hans.md', contributing: '/CONTRIBUTING.zh-Hans.md',
      agent: '/docs/agent-guide.md', template: '/.github/PULL_REQUEST_TEMPLATE/site.zh-Hans.md',
      example: '/examples/site.example.json', llms: '/llms.txt',
    },
  },
  en: {
    label: 'English', socialLocale: 'en_US', path: '', messages: en,
    resources: {
      manifesto: '/docs/manifesto.en.md', contributing: '/CONTRIBUTING.md',
      agent: '/docs/agent-guide.en.md', template: '/.github/pull_request_template.md',
      example: '/examples/site.en.example.json', llms: '/llms.txt',
    },
  },
} as const;

export type Locale = keyof typeof locales;
export const staticPages = [
  'home', 'manifesto', 'websites', 'connections', 'join', 'how-it-works', 'subscribe',
  'web-2-0', 'rss', 'xfn', 'llms', 'github-pages', 'cloudflare-pages', 'register-domain', 'design-system',
  'about', 'contact', 'privacy',
] as const;
export type Page = typeof staticPages[number] | `websites/${string}`;
export type Messages = Record<keyof typeof zh, string>;
export const localeCodes = Object.keys(locales) as Locale[];

export function messages(locale: Locale): Messages { return locales[locale].messages; }

export function localizedPath(locale: Locale, page: Page = 'home'): string {
  const prefix = locales[locale].path ? `/${locales[locale].path}` : '';
  return page === 'home' ? prefix || '/' : `${prefix}/${page}`;
}

export function feedPath(locale: Locale): string {
  return `${locales[locale].path ? `/${locales[locale].path}` : ''}/rss.xml`;
}

export function homeMarkdownPath(locale: Locale): string {
  return `${locales[locale].path ? `/${locales[locale].path}` : ''}/index.md`;
}

export function websitePath(locale: Locale, id: string): string {
  return localizedPath(locale, `websites/${id}`);
}

export function localePaths() {
  return localeCodes.filter((locale) => locale !== defaultLocale).map((locale) => ({
    params: { locale: locales[locale].path }, props: { locale },
  }));
}

export function socialImagePath(locale: Locale, kind: 'site' | 'manifesto' | 'poster'): string {
  return `/social/${kind}-${locale}.png`;
}
