import test from 'node:test';
import assert from 'node:assert/strict';
import { matchMember, updateScan, buildConnections, mutualPairs, groupSiteConnections } from '../src/lib/connections.ts';
import { extractLinks, validateSelector } from '../scripts/lib/link-extract.mjs';
import { assertPublicUrl, isPublicAddress, createCrawler } from '../scripts/lib/link-fetch.mjs';
import { validateWebsiteFiles } from '../src/lib/directory.ts';
import { selectNetwork } from '../src/lib/network.ts';

const config = { pageUrl: 'https://alice.net/friends', selector: '.friends a[href]' };
const website = { name: 'Alice', url: 'https://alice.net', description: 'Personal writing', linkDiscovery: config };
const now = '2026-11-17T02:00:00.000Z';
const later = '2026-11-18T02:00:00.000Z';
const bob = { url: 'https://bob.net/', text: 'Bob' };
const carol = { url: 'https://carol.net/', text: 'Carol' };

test('link configuration requires both fields and a public page on the submitted site', () => {
  const validate = (linkDiscovery) => validateWebsiteFiles([{ filename: 'alice.json', data: { ...website, linkDiscovery } }]);
  assert.equal(validate(config).length, 1);
  assert.equal(validate({ ...config, pageUrl: 'https://www.alice.net/friends' }).length, 1);
  for (const invalid of [{ pageUrl: config.pageUrl }, { selector: config.selector }, { ...config, regex: '.*' }, { ...config, selector: ' ' }, { ...config, pageUrl: 'https://bob.net/friends' }, { ...config, pageUrl: 'http://127.0.0.1' }]) assert.throws(() => validate(invalid));
  assert.throws(() => validateSelector('a['));
  assert.throws(() => validateSelector('a:contains("friend")'));
});

test('extracts scoped anchors, base-relative URLs, text and deduplicates fragments without executing HTML', () => {
  const html = `<base href="https://alice.net/blog/"><nav><a href="https://ads.net">Ad</a></nav>
    <div class="friends"><a href="https://bob.net/#one">Bob <b>Blog</b></a><a href="https://bob.net/#two">Bob</a>
    <a href="../carol">Carol</a><a href="//dave.net">Dave</a><a href="mailto:alice@alice.net">Email</a>
    <a href="javascript:alert(1)">Script</a><a href="http://127.0.0.1">Local</a>
    <span hidden><a href="https://hidden.net">Hidden</a></span></div>`;
  assert.deepEqual(extractLinks(html, config.pageUrl, config.selector), [
    { url: 'https://alice.net/carol', text: 'Carol' }, bob, { url: 'https://dave.net/', text: 'Dave' },
  ]);
  assert.throws(() => extractLinks(html, config.pageUrl, '.friends'), /only a\[href\]/);
  assert.deepEqual(extractLinks(html, config.pageUrl, '.missing a'), []);
});

test('member matching preserves shared-host paths and only uses observed redirect aliases', () => {
  const records = [
    { id: 'alice', website },
    { id: 'bob', website: { ...website, url: 'https://shared.net/bob' } },
    { id: 'carol', website: { ...website, url: 'https://shared.net/carol' } },
  ];
  assert.equal(matchMember('http://alice.net/#hi', records), 'alice');
  assert.equal(matchMember('https://shared.net/bob/post', records), 'bob');
  assert.equal(matchMember('https://shared.net/bobby', records), undefined);
  assert.equal(matchMember('https://www.alice.net', records), undefined);
  assert.equal(matchMember('https://unrelated.alice.net', records), undefined);
  assert.equal(matchMember('https://www.alice.net', records, { alice: { siteUrl: website.url, resolvedUrl: 'https://www.alice.net/' } }), 'alice');
  assert.equal(matchMember('https://www.alice.net', records, { alice: { siteUrl: 'https://old.net', resolvedUrl: 'https://www.alice.net/' } }), undefined);
  assert.equal(matchMember('https://shared.net/bob', [...records, { id: 'duplicate', website: records[1].website }]), undefined);
});

test('errors and empty extraction preserve evidence; a partial disappearance needs two successful scans', () => {
  const initial = updateScan(undefined, website.url, config, { links: [bob, carol] }, now);
  for (const result of [{ error: 'timeout' }, { links: [] }]) {
    const retained = updateScan(initial, website.url, config, result, later);
    assert.deepEqual(retained.links, initial.links);
    assert.equal(retained.lastSuccessAt, now);
  }
  const missing = updateScan(initial, website.url, config, { links: [bob] }, later);
  assert.equal(missing.links.find((link) => link.url === carol.url).misses, 1);
  assert.equal(missing.links[0].firstSeenAt, now);
  const removed = updateScan(missing, website.url, config, { links: [bob] }, '2026-11-19T02:00:00.000Z');
  assert.equal(removed.links.length, 1);
  const returned = updateScan(missing, website.url, config, { links: [bob, carol] }, later);
  assert.equal(returned.links.find((link) => link.url === carol.url).misses, 0);
  assert.deepEqual(updateScan(initial, website.url, { ...config, selector: '#new a' }, { error: 'timeout' }, later).links, []);
});

test('a timeout, empty result or first missed link keeps the last vote until expiry or a confirmed removal', () => {
  const records = [{ id: 'alice', website }, { id: 'bob', website: { name: 'Bob', url: bob.url, description: 'Personal writing' } }];
  const initial = updateScan(undefined, website.url, config, { links: [bob, carol] }, now);
  const observed = (scan, date = later) => buildConnections(records, { version: 1, scannedAt: date, sites: { alice: scan } }, {}, new Date(date));
  const listed = (scan, date) => selectNetwork(records, observed(scan, date)).records.map(({ id }) => id);
  const missed = updateScan(initial, website.url, config, { links: [carol] }, later);
  const fail = previous => updateScan(previous, website.url, config, { error: 'timeout' }, later);
  const pending = [fail(initial), updateScan(initial, website.url, config, { links: [] }, later), missed, fail(missed)];
  for (const sample of pending) {
    assert.deepEqual(listed(sample), ['bob']);
    assert.equal(observed(sample)[0].stale, true);
    assert.deepEqual(listed(sample, '2026-11-24T02:00:00.001Z'), []);
  }
  const removed = updateScan(fail(missed), website.url, config, { links: [carol] }, later);
  assert.deepEqual(listed(removed), []);
  assert.deepEqual(listed(fail(undefined)), []);
  assert.deepEqual(listed(updateScan(removed, website.url, config, { links: [bob] }, later)), ['bob']);
});

test('graph has directed member-only edges, reciprocal evidence, stale states and immediate opt-out', () => {
  const b = { ...website, name: 'Bob', url: bob.url, linkDiscovery: { ...config, pageUrl: 'https://bob.net/friends' } };
  const records = [{ id: 'alice', website }, { id: 'bob', website: b }];
  const snapshot = { version: 1, scannedAt: now, sites: {
    alice: updateScan(undefined, website.url, config, { links: [bob, carol, { url: website.url, text: 'Self' }] }, now),
    bob: updateScan(undefined, b.url, b.linkDiscovery, { links: [{ url: website.url, text: 'Alice' }] }, now),
  } };
  const graph = buildConnections(records, snapshot, {}, new Date(now));
  assert.equal(graph.length, 2); assert.ok(graph.every((edge) => edge.mutual && !edge.stale));
  snapshot.sites.bob.status = 'error';
  const pending = buildConnections(records, snapshot, {}, new Date(later));
  assert.ok(pending.every((edge) => !edge.mutual));
  assert.ok(pending.find((edge) => edge.source === 'bob').stale);
  assert.ok(buildConnections(records, snapshot, {}, new Date('2026-12-01')).every((edge) => edge.stale));
  assert.equal(buildConnections([records[0]], snapshot).length, 0);
  assert.equal(buildConnections([{ id: 'alice', website: { ...website, linkDiscovery: undefined } }, records[1]], snapshot).length, 1);
});

test('mutual browsing deduplicates pairs, orients each site and keeps pending evidence out of confirmed pairs', () => {
  const edge = (source, target, options = {}) => ({ source, target, sourcePage: `https://${source}.net/friends`, targetUrl: `https://${target}.net`, firstSeenAt: now, lastSeenAt: now, stale: false, mutual: false, ...options });
  const edges = [edge('alice', 'bob', { mutual: true }), edge('bob', 'alice', { mutual: true }), edge('alice', 'carol'), edge('dave', 'alice')];
  assert.equal(mutualPairs(edges).length, 1);
  assert.equal(mutualPairs([...edges].reverse()).length, 1);
  const alice = groupSiteConnections('alice', edges);
  assert.equal(alice.mutual.length, 1);
  assert.deepEqual(alice.outgoing.map(e => e.target), ['carol']);
  assert.deepEqual(alice.incoming.map(e => e.source), ['dave']);
  const bob = groupSiteConnections('bob', edges);
  assert.equal(bob.mutual[0].forward.source, 'bob');
  assert.equal(bob.mutual[0].reverse.source, 'alice');
  assert.equal(bob.outgoing.length + bob.incoming.length, 0);
  const pending = edges.map(e => e.source === 'bob' ? { ...e, stale: true } : e);
  assert.equal(mutualPairs(pending).length, 0);
  assert.equal(groupSiteConnections('alice', pending).outgoing.length, 2);
  assert.equal(groupSiteConnections('alice', pending).incoming.length, 2);
  assert.deepEqual(groupSiteConnections('unknown', edges), { mutual: [], outgoing: [], incoming: [] });
});

test('network guard rejects private addresses, metadata endpoints and credentialed URLs', () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '192.168.1.1', '100.64.0.1', '198.18.0.1', '::1', 'fc00::1', '::ffff:127.0.0.1']) assert.equal(isPublicAddress(ip), false, ip);
  assert.equal(isPublicAddress('1.1.1.1'), true);
  assert.equal(isPublicAddress('2606:4700:4700::1111'), true);
  for (const url of ['file:///etc/passwd', 'http://localhost', 'http://169.254.169.254', 'https://secret:password@alice.net', 'https://alice.net:8443', 'https://router.local']) assert.throws(() => assertPublicUrl(url));
});

const response = (url, text, status = 200, headers = {}) => ({ url, status, headers, body: Buffer.from(text) });
test('crawler checks robots on redirects and does not fetch disallowed or private targets', async () => {
  const visited = [];
  const crawl = createCrawler({ pause: async () => {}, request: async (url) => {
    visited.push(url);
    if (url.endsWith('/robots.txt')) return response(url, 'User-agent: *\nDisallow: /private\nAllow: /private/friends');
    if (url.endsWith('/redirect')) return response(url, '', 302, { location: '/private/page' });
    if (url.endsWith('/local')) return response(url, '', 302, { location: 'http://127.0.0.1/' });
    return response(url, '<main>hello</main>');
  } });
  await crawl('https://alice.net/private/friends');
  await assert.rejects(crawl('https://alice.net/redirect'), /robots.txt/);
  await assert.rejects(crawl('https://alice.net/local'), /public/);
  assert.ok(!visited.some((url) => url.includes('127.0.0.1') || url.endsWith('/private/page')));
  assert.equal(visited.filter((url) => url.endsWith('/robots.txt')).length, 1);
});

test('robots server errors fail closed; missing robots files allow crawling; transient errors retry', async () => {
  let calls = 0;
  const broken = createCrawler({ pause: async () => {}, request: async (url) => { calls++; return response(url, '', 500); } });
  await assert.rejects(broken('https://alice.net'), /robots.txt unavailable/); assert.equal(calls, 1);
  let attempts = 0;
  const retry = createCrawler({ pause: async () => {}, request: async (url) => {
    if (url.endsWith('/robots.txt')) return response(url, '', 404);
    if (++attempts === 1) throw new Error('socket hang up');
    return response(url, 'ok');
  } });
  assert.equal((await retry('https://alice.net')).body.toString(), 'ok'); assert.equal(attempts, 2);
});
