import { writeFile } from 'node:fs/promises';
import { buildConnections } from '../src/lib/connections.ts';
import { selectNetwork } from '../src/lib/network.ts';
import { resolveSiteUrl } from '../src/lib/site-url.ts';
import { readJson, readLinkInputs, snapshotFile } from './lib/link-inputs.mjs';
import { checkDirectoryRelease, readBuiltDirectoryIds, readGraphIds } from './lib/directory-release.mjs';

const builtGraph = new URL('../dist/connections.json', import.meta.url);
const builtDirectory = new URL('../dist/directory.json', import.meta.url);
const save = (file, ids) => writeFile(file, JSON.stringify(ids, null, 2) + '\n');

async function checkedInBaseline() {
  const { records, discoveries } = await readLinkInputs();
  const snapshot = await readJson(snapshotFile);
  const asOf = new Date(snapshot.scannedAt ?? '');
  if (snapshot.version !== 1 || !snapshot.sites || Number.isNaN(asOf.getTime())) {
    throw new Error('Checked-in link snapshot cannot establish a release baseline.');
  }
  const network = selectNetwork(records, buildConnections(records, snapshot, discoveries, asOf));
  const ids = network.records.map(record => record.id);
  checkDirectoryRelease(ids, ids);
  return ids;
}

async function liveBaseline() {
  const url = new URL('/connections.json', resolveSiteUrl(process.env.SITE_URL, true));
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (response.status === 404) return checkedInBaseline();
  if (!response.ok) throw new Error(`Cannot read the deployed directory (HTTP ${response.status}).`);
  return readGraphIds(await response.json(), 'Deployed');
}

try {
  const [baseline, output, ...extra] = process.argv.slice(2);
  const preparing = ['--prepare', '--bootstrap'].includes(baseline);
  if (extra.length || (preparing && !output)) {
    throw new Error('Usage: check-directory-release.mjs {--prepare|--bootstrap} <output> | [<baseline>] [<output>]');
  }
  if (preparing) {
    const ids = baseline === '--bootstrap' ? await checkedInBaseline() : await liveBaseline();
    await save(output, ids);
    console.log(`Prepared directory release baseline: ${ids.length} websites.`);
  } else {
    const ids = readBuiltDirectoryIds(await readJson(builtDirectory), await readJson(builtGraph));
    const previous = baseline ? await readJson(baseline) : await liveBaseline();
    const removed = checkDirectoryRelease(ids, previous);
    if (output) await save(output, ids);
    console.log(`Directory release check passed: ${ids.length} websites; ${removed.length}/${previous.length} previous websites absent.`);
  }
} catch (error) {
  console.error(`Directory release blocked: ${error.message}`);
  process.exitCode = 1;
}
