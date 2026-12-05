import { connections, linkSnapshot } from '../data/connections';
import { siteRecords } from '../data/sites';

export function GET() {
  return new Response(JSON.stringify({
    version: 1,
    scannedAt: linkSnapshot.scannedAt,
    websites: siteRecords.map(({ id, website }) => ({ id, name: website.name, url: website.url })),
    connections,
  }, null, 2) + '\n', { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
