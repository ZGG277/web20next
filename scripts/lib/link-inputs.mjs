import { readdir, readFile } from 'node:fs/promises';
import { validateWebsiteFiles } from '../../src/lib/directory.ts';

const root = new URL('../../', import.meta.url);
export const snapshotFile = new URL('data/link-snapshot.json', root);
export const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

export async function readLinkInputs() {
  const directory = new URL('sites/', root);
  const filenames = (await readdir(directory)).filter(filename => filename.endsWith('.json')).sort();
  const entries = await Promise.all(filenames.map(async filename => ({
    filename, data: await readJson(new URL(filename, directory)),
  })));
  const records = validateWebsiteFiles(entries).map((website, index) => ({
    id: filenames[index].slice(0, -5), website,
  }));
  return { records, discoveries: await readJson(new URL('data/link-discovery.json', root)) };
}
