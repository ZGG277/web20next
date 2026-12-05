import { load, loadBuffer } from 'cheerio';
import { assertPublicUrl, USER_AGENT } from './link-fetch.mjs';

export function validateSelector(selector) {
  if (typeof selector !== 'string' || !selector.trim() || selector.length > 500 || /:(?:contains|eq|lt|gt|first|last|even|odd)(?:\(|\b(?!-))/.test(selector)) throw new Error('Use a standard CSS selector');
  load('')(selector);
}

export function extractLinks(html, pageUrl, selector) {
  validateSelector(selector);
  const $ = Buffer.isBuffer(html) ? loadBuffer(html) : load(html);
  const selected = $(selector);
  if (selected.toArray().some((node) => node.tagName !== 'a' || !$(node).attr('href'))) throw new Error('Selector must match only a[href] elements');
  const base = new URL($('base[href]').first().attr('href') || pageUrl, pageUrl);
  const links = new Map();
  selected.each((_, node) => {
    if ($(node).closest('[hidden], [aria-hidden="true"], template').length) return;
    try {
      const url = assertPublicUrl(new URL($(node).attr('href'), base));
      url.hash = '';
      links.set(url.href, { url: url.href, text: $(node).text().replace(/\s+/g, ' ').trim().slice(0, 200) });
    } catch { /* Ignore mailto, executable URLs and non-public destinations. */ }
  });
  if (links.size > 1000) throw new Error('Selector matched too many links');
  return [...links.values()].sort((a, b) => a.url.localeCompare(b.url));
}

// Rendering is a deterministic fallback; every network request goes through the
// same DNS, robots, redirect, size and rate checks as the initial HTML request.
export async function renderLinks(browser, response, selector, fetchPage) {
  const context = await browser.newContext({ userAgent: USER_AGENT, serviceWorkers: 'block', acceptDownloads: false });
  const page = await context.newPage();
  let count = 0; let bytes = 0;
  let blockedResource = false;
  const tasks = new Set();
  context.on('page', (opened) => { if (opened !== page) void opened.close(); });
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', (route) => {
    const task = (async () => {
      const request = route.request();
      try {
        if (request.method() !== 'GET' || !['document', 'script', 'stylesheet', 'xhr', 'fetch'].includes(request.resourceType()) || ++count > 80) return await route.abort();
        if (request.resourceType() === 'document' && request.frame() !== page.mainFrame()) return await route.abort();
        const result = request.url() === response.url ? response : await fetchPage(request.url());
        bytes += result.body.length;
        if (bytes > 12_000_000) return await route.abort();
        await route.fulfill({ status: 200, contentType: result.headers['content-type'] || 'application/octet-stream', body: result.body });
      } catch (error) { if (/robots.txt/.test(error.message)) blockedResource = true; await route.abort().catch(() => {}); }
    })();
    tasks.add(task); void task.finally(() => tasks.delete(task));
    return task;
  });
  try {
    await page.goto(response.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    // querySelectorAll enforces browser CSS syntax (no Playwright selector extensions).
    await page.waitForFunction((css) => document.querySelectorAll(css).length > 0, selector, { timeout: 15000 }).catch(() => {});
    // Allow a just-started rendering batch to finish, rather than taking its first link.
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    const links = extractLinks(await page.content(), page.url(), selector);
    if (!links.length && blockedResource) throw new Error('Rendering dependency blocked by robots.txt');
    return links;
  } finally {
    await context.close();
    await Promise.allSettled([...tasks]);
  }
}
