import { validateWebsiteFiles } from '../lib/directory';

const files = import.meta.glob('/sites/*.json', { eager: true, import: 'default' });
const entries = Object.entries(files).sort(([a], [b]) => a.localeCompare(b)).map(([path, data]) => ({
  filename: path.split('/').pop()!, data,
}));
const sites = validateWebsiteFiles(entries);
export const submittedRecords = sites.map((website, index) => ({
  id: entries[index]!.filename.replace(/\.json$/, ''), website,
}));
