import { defaultLocale, homeMarkdownPath, localeCodes, locales, localizedPath, messages, type Locale } from './i18n/index.ts';
import { publicUrl } from './lib/site-url.ts';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const homeLocales = new Map(localeCodes.map((locale) => [localizedPath(locale), locale]));

function prefersMarkdown(accept: string): boolean {
  const qualities = new Map<string, number>();
  for (const entry of accept.match(/(?:[^,"]|"(?:\\.|[^"\\])*")+/g) ?? []) {
    const [type, ...parameters] = entry.toLowerCase().split(';').map((part) => part.trim());
    const quality = parameters.find((parameter) => /^q\s*=/.test(parameter))?.split('=')[1].trim() ?? '1';
    if (!qualities.has(type)) {
      qualities.set(type, /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(quality) ? Number(quality) : 0);
    }
  }

  // Wildcards allow HTML but only an explicit preference selects Markdown.
  const markdown = qualities.get('text/markdown') ?? 0;
  const html = qualities.get('text/html');
  return markdown > 0 && (html === undefined
    ? markdown >= (qualities.get('text/*') ?? qualities.get('*/*') ?? 0)
    : markdown > html);
}

function negotiatedHeaders(source?: HeadersInit): Headers {
  const headers = new Headers(source);
  const vary = headers.get('Vary')?.split(',').map((name) => name.trim().toLowerCase());
  if (!vary?.includes('*') && !vary?.includes('accept')) headers.append('Vary', 'Accept');
  // The variants share a URL. Static asset caching still happens at their distinct asset paths.
  headers.set('Cache-Control', 'private, no-cache');
  return headers;
}

function markdownNotFound(locale: Locale, head: boolean): Response {
  const t = messages(locale);
  const body = [
    `# ${t.notFoundHeading}`,
    t.notFoundText,
    `- [${t.returnHome}](${publicUrl(localizedPath(locale))})`,
    `- [${t.howItWorks}](${publicUrl(localizedPath(locale, 'how-it-works'))})`,
    `- [llms.txt](${publicUrl(locales[locale].resources.llms)})`,
    '',
  ].join('\n\n');

  const headers = negotiatedHeaders();
  headers.set('Content-Type', 'text/markdown; charset=utf-8');
  headers.set('Content-Language', locale);
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(head ? null : body, { status: 404, headers });
}

async function notFound(url: URL, request: Request, assets: Env['ASSETS'], markdown: boolean): Promise<Response> {
  const head = request.method === 'HEAD';
  if (markdown) {
    const locale = homeLocales.get(`/${url.pathname.split('/')[1]}`) ?? defaultLocale;
    return markdownNotFound(locale, head);
  }

  const page = await assets.fetch(new Request(new URL('/404', url), { method: request.method }));
  return new Response(head ? null : page.body, { status: 404, headers: negotiatedHeaders(page.headers) });
}

export default {
  async fetch(request: Request, { ASSETS }: Env): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') return ASSETS.fetch(request);

    const url = new URL(request.url);
    const locale = homeLocales.get(url.pathname);
    const markdown = prefersMarkdown(request.headers.get('Accept') ?? '');
    const head = request.method === 'HEAD';
    if (url.pathname === '/404') return notFound(url, request, ASSETS, markdown);

    if (locale && markdown) {
      const assetUrl = new URL(homeMarkdownPath(locale), url);
      const response = await ASSETS.fetch(new Request(assetUrl, request));
      if (response.ok || response.status === 304) {
        const headers = negotiatedHeaders(response.headers);
        headers.set('Content-Type', 'text/markdown; charset=utf-8');
        headers.set('Content-Language', locale);
        headers.delete('X-Robots-Tag');
        return new Response(head ? null : response.body, { status: response.status, headers });
      }
      await response.body?.cancel();
    }

    const response = await ASSETS.fetch(request);
    if (response.status === 404) {
      await response.body?.cancel();
      return notFound(url, request, ASSETS, markdown);
    }
    if (!locale) return response;

    return new Response(head ? null : response.body, { status: response.status, headers: negotiatedHeaders(response.headers) });
  },
};
