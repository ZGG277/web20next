import { writeFile, mkdir, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { selectNetwork } from '../src/lib/network.ts';
import { updateScan, buildConnections } from '../src/lib/connections.ts';
import { createCrawler } from './lib/link-fetch.mjs';
import { extractLinks, renderLinks, validateSelector } from './lib/link-extract.mjs';
import { readJson, readLinkInputs, snapshotFile } from './lib/link-inputs.mjs';

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--site' || !/^[a-z0-9-]+$/.test(args[1]))) throw new Error('Usage: npm run scan:links -- [--site <slug>]');
const selectedId = args[1];
const { records, discoveries } = await readLinkInputs();
if (selectedId && !records.some(({ id }) => id === selectedId)) throw new Error('Unknown website ID');
let previous = { version: 1, scannedAt: null, sites: {} };
try { previous = await readJson(snapshotFile); } catch (error) { if (error.code !== 'ENOENT') throw error; }
if (previous.version !== 1 || !previous.sites || Array.isArray(previous.sites)) throw new Error('Unsupported link snapshot');
const snapshot = { version: 1, scannedAt: null, sites: {} };
const fetchPage = createCrawler();
let browser;
let successes = 0; let attempted = 0;
try {
  for (const { id, website } of records) {
    const config = website.linkDiscovery;
    if (!config) continue;
    if (selectedId && selectedId !== id) {
      if (previous.sites[id]) snapshot.sites[id] = previous.sites[id];
      continue;
    }
    attempted++;
    let result;
    try {
      validateSelector(config.selector);
      const response = await fetchPage(config.pageUrl);
      if (!/text\/html|application\/xhtml\+xml/i.test(response.headers['content-type'] ?? '')) throw new Error('Expected an HTML page');
      let links = extractLinks(response.body, response.url, config.selector);
      if (!links.length) {
        browser ??= await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {});
        links = await renderLinks(browser, response, config.selector, fetchPage);
      }
      result = { links, finalPageUrl: response.url };
      if (links.length) successes++;
    } catch (error) {
      result = { error: String(error.message).slice(0, 300) };
    }
    const scan = updateScan(previous.sites[id], website.url, config, result, new Date().toISOString());
    snapshot.sites[id] = scan;
    console.log(`${id}: ${scan.status}, ${scan.links.length} links${scan.error ? ` — ${scan.error}` : ''}`);
  }
} finally { await browser?.close(); }
snapshot.scannedAt = new Date().toISOString();
const network = selectNetwork(records, buildConnections(records, snapshot, discoveries, new Date(snapshot.scannedAt)));
console.log(`Network: ${network.records.length} visible, ${records.length - network.records.length} pending verification.`);
await mkdir(new URL('.', snapshotFile), { recursive: true });
const temporary = `${fileURLToPath(snapshotFile)}.tmp`;
await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
await rename(temporary, snapshotFile);
console.log(`Verified ${successes}/${attempted} configured websites; snapshot saved.`);
if (attempted > 0 && successes === 0) process.exitCode = 1;
