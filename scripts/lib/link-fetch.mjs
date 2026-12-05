import { Resolver } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { gunzipSync, inflateSync, brotliDecompressSync } from 'node:zlib';
import ipaddr from 'ipaddr.js';
import robotsParser from 'robots-parser';
import { isPublicDomain } from '../../src/lib/public-domain.ts';

export const USER_AGENT = 'Web20NextBot/1.0 (+https://web20next.com)';
const resolver = new Resolver({ timeout: 5000, tries: 2 });
// Optional public DNS resolver for networks that synthesize proxy addresses.
if (process.env.SCAN_DNS_SERVERS) resolver.setServers(process.env.SCAN_DNS_SERVERS.split(','));

export function assertPublicUrl(value) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port || !isPublicDomain(url.hostname)) {
    throw new Error('Only public HTTP(S) domain URLs on standard ports are allowed');
  }
  return url;
}

export function isPublicAddress(address) {
  try { return ipaddr.process(address).range() === 'unicast'; } catch { return false; }
}

// Pin the validated DNS answer into the socket, including every redirect hop.
export async function requestPublic(value, { maxBytes = 3_000_000, timeout = 15000 } = {}) {
  const url = assertPublicUrl(value);
  const answers = await resolver.resolve4(url.hostname);
  if (!answers.length || answers.some((address) => !isPublicAddress(address))) throw new Error('Non-public DNS address');
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    const req = transport.get(url, {
      agent: false,
      headers: { 'User-Agent': USER_AGENT, Accept: '*/*', 'Accept-Encoding': 'identity' },
      lookup: (_host, options, callback) => options.all
        ? callback(null, [{ address: answers[0], family: 4 }])
        : callback(null, answers[0], 4),
    }, (res) => {
      const chunks = []; let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) req.destroy(new Error('Response exceeds size limit'));
        else chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => {
        try {
          let body = Buffer.concat(chunks);
          const decode = { gzip: gunzipSync, deflate: inflateSync, br: brotliDecompressSync }[res.headers['content-encoding']];
          if (decode) body = decode(body, { maxOutputLength: maxBytes });
          resolve({ url: url.href, status: res.statusCode, headers: res.headers, body });
        } catch (error) { reject(error); }
      });
    });
    const timer = setTimeout(() => req.destroy(new Error('Request timed out')), timeout);
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
  });
}

export function createCrawler({ request = requestPublic, pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  const policies = new Map();
  const turns = new Map();
  async function retry(url, options) {
    for (let attempt = 0; ; attempt++) {
      try { return await request(url, options); } catch (error) {
        if (attempt >= 2 || /Non-public|Only public|size limit/.test(error.message)) throw error;
        await pause(1000 * (attempt + 1));
      }
    }
  }
  async function raw(url) {
    const origin = new URL(url).origin;
    // Serialize requests per origin even when browser resources arrive concurrently.
    const previous = turns.get(origin) ?? Promise.resolve();
    const turn = previous.catch(() => {}).then(async () => {
      await pause(Math.max(1000, (await policies.get(origin))?.delay ?? 0));
      return retry(url);
    });
    turns.set(origin, turn.then(() => {}, () => {}));
    return turn;
  }
  async function policy(origin) {
    if (!policies.has(origin)) {
      const task = (async () => {
        let robotsUrl = `${origin}/robots.txt`; let response;
        for (let hop = 0; hop <= 5; hop++) {
          assertPublicUrl(robotsUrl);
          // Do not await this origin's policy while loading it.
          response = await retry(robotsUrl, { maxBytes: 512_000 });
          if (response.status >= 300 && response.status < 400 && response.headers.location) {
            robotsUrl = new URL(response.headers.location, robotsUrl).href;
          } else break;
        }
        if (response.status === 404 || response.status === 410) return { parser: robotsParser(`${origin}/robots.txt`, ''), delay: 1000 };
        if (response.status !== 200) throw new Error(`robots.txt unavailable (HTTP ${response.status})`);
        const content = response.body.toString('utf8');
        if (/^\s*</.test(content)) throw new Error('robots.txt returned HTML');
        const parser = robotsParser(`${origin}/robots.txt`, content);
        const delay = Math.max(1, parser.getCrawlDelay(USER_AGENT) || 1) * 1000;
        if (delay > 30000) throw new Error('Crawl-delay exceeds the scan time budget');
        return { parser, delay };
      })();
      policies.set(origin, task);
    }
    return policies.get(origin);
  }
  return async function fetchPage(value) {
    let url = assertPublicUrl(value).href;
    for (let hop = 0; hop <= 5; hop++) {
      const current = assertPublicUrl(url);
      const { parser } = await policy(current.origin);
      if (parser.isAllowed(url, USER_AGENT) === false) throw new Error('Blocked by robots.txt');
      const response = await raw(url);
      if (response.status >= 300 && response.status < 400 && response.headers.location) {
        url = new URL(response.headers.location, url).href;
        continue;
      }
      if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
      return response;
    }
    throw new Error('Too many redirects');
  };
}
