import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/worker.ts';

function request(path, headers = {}, method = 'GET') {
  return worker.fetch(new Request(`https://web20next.com${path}`, { method, headers }), {
    ASSETS: {
      async fetch(assetRequest) {
        const { pathname } = new URL(assetRequest.url);
        const markdown = pathname.endsWith('/index.md');
        const missing = pathname.endsWith('/missing');
        const body = assetRequest.method === 'HEAD' ? null : `Asset ${pathname}`;
        return new Response(body, {
          status: missing ? 404 : 200,
          headers: {
            'Content-Type': markdown ? 'text/markdown; charset=utf-8' : 'text/html; charset=utf-8',
            Vary: 'Accept-Encoding',
            ...(markdown ? { 'X-Robots-Tag': 'noindex' } : { ETag: '"html"' }),
          },
        });
      },
    },
  });
}

test('homepages negotiate explicit Markdown and preserve the HTML default', async () => {
  const markdown = await request('/zh', { Accept: 'text/html;q=0.5, Text/Markdown' });
  assert.equal(markdown.status, 200);
  assert.equal(markdown.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  assert.equal(markdown.headers.get('Content-Language'), 'zh-Hans');
  assert.equal(markdown.headers.get('Vary'), 'Accept-Encoding, Accept');
  assert.equal(markdown.headers.has('X-Robots-Tag'), false);
  assert.equal(await markdown.text(), 'Asset /zh/index.md');

  for (const accept of ['*/*', 'text/markdown;q=0, */*', 'text/markdown;q=0.4, text/*;q=0.8', 'text/html; note="value,text/markdown,more"']) {
    const html = await request('/', { Accept: accept });
    assert.equal(html.headers.get('Content-Type'), 'text/html; charset=utf-8', accept);
    assert.equal(html.headers.get('Vary'), 'Accept-Encoding, Accept');
    assert.equal(await html.text(), 'Asset /');
  }
});

test('missing pages return real 404s with localized Markdown and clean headers', async () => {
  const markdown = await request('/zh/missing', { Accept: 'text/markdown' });
  assert.equal(markdown.status, 404);
  assert.equal(markdown.headers.get('Content-Language'), 'zh-Hans');
  assert.equal(markdown.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  assert.equal(markdown.headers.get('Vary'), 'Accept');
  assert.match(await markdown.text(), /\[llms\.txt\]\(https:\/\/web20next\.com\/llms\.txt\)/);

  const html = await request('/missing');
  assert.equal(html.status, 404);
  assert.equal(html.headers.get('Content-Type'), 'text/html; charset=utf-8');
  assert.equal(html.headers.get('Vary'), 'Accept-Encoding, Accept');
  assert.equal(await html.text(), 'Asset /404');

  const head = await request('/missing', { Accept: 'text/markdown' }, 'HEAD');
  assert.equal(head.status, 404);
  assert.equal(head.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  assert.equal(head.body, null);
});

test('other existing pages keep their original response', async () => {
  const page = await request('/manifesto', { Accept: 'text/markdown' });
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('Content-Type'), 'text/html; charset=utf-8');
  assert.equal(page.headers.get('Vary'), 'Accept-Encoding');
  assert.equal(await page.text(), 'Asset /manifesto');
});
