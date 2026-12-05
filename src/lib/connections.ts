import type { Website } from './directory.ts';

export interface LinkEvidence {
  url: string;
  text: string;
  firstSeenAt: string;
  lastSeenAt: string;
  misses: number;
}
export interface LinkScan {
  siteUrl: string;
  config: NonNullable<Website['linkDiscovery']>;
  status: 'ok' | 'empty' | 'error';
  checkedAt: string;
  lastSuccessAt?: string;
  finalPageUrl?: string;
  error?: string;
  links: LinkEvidence[];
}
export interface LinkSnapshot { version: 1; scannedAt: string | null; sites: Record<string, LinkScan> }
export interface SiteRecord { id: string; website: Website }
export interface DiscoveryRecord { siteUrl: string; resolvedUrl?: string; checkedAt: string; status: string; inspectedUrls: string[]; note: string }
export interface Connection {
  source: string; target: string; sourcePage: string; targetUrl: string;
  firstSeenAt: string; lastSeenAt: string; stale: boolean; mutual: boolean;
}

export interface ObservedConnection extends Connection { countsForMembership: boolean }

const EVIDENCE_MAX_AGE = 7 * 86400000;
const evidenceRank = (edge: ObservedConnection) => !edge.stale ? 2 : edge.countsForMembership ? 1 : 0;

export interface MutualPair { forward: Connection; reverse: Connection }

export function mutualPairs(edges: Connection[]): MutualPair[] {
  const byDirection = new Map(edges.map((edge) => [`${edge.source}:${edge.target}`, edge]));
  return edges.flatMap((edge) => {
    const reverse = byDirection.get(`${edge.target}:${edge.source}`);
    if (edge.source >= edge.target || edge.stale || !edge.mutual || !reverse?.mutual || reverse.stale) return [];
    return [{ forward: edge, reverse }];
  });
}

export function groupSiteConnections(id: string, edges: Connection[]) {
  const mutual = mutualPairs(edges).flatMap(({ forward, reverse }) => {
    if (forward.source === id) return [{ forward, reverse }];
    if (reverse.source === id) return [{ forward: reverse, reverse: forward }];
    return [];
  });
  const neighbours = new Set(mutual.map(({ forward }) => forward.target));
  return {
    mutual,
    outgoing: edges.filter((edge) => edge.source === id && !neighbours.has(edge.target)),
    incoming: edges.filter((edge) => edge.target === id && !neighbours.has(edge.source)),
  };
}

export function sameConfig(a: Website['linkDiscovery'], b: Website['linkDiscovery']): boolean {
  return !!a && !!b && a.pageUrl === b.pageUrl && a.selector === b.selector;
}

function urlKey(value: string): { host: string; path: string; search: string } | null {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return { host: url.host.toLowerCase().replace(/\.$/, ''), path: url.pathname.replace(/\/$/, ''), search: url.search };
  } catch { return null; }
}

export function matchMember(value: string, records: SiteRecord[], discoveries: Record<string, DiscoveryRecord> = {}): string | undefined {
  const candidate = urlKey(value);
  if (!candidate) return;
  const matches = records.flatMap(({ id, website }) => {
    const discovery = discoveries[id];
    const aliases = [website.url];
    // Only explicitly observed homepage redirects establish aliases. No blanket
    // www stripping, registrable-domain matching or merging of shared hosts.
    if (discovery?.siteUrl === website.url && discovery.resolvedUrl) aliases.push(discovery.resolvedUrl);
    return aliases.flatMap((alias) => {
      const key = urlKey(alias);
      if (!key || key.host !== candidate.host || (key.search && key.search !== candidate.search)) return [];
      if (candidate.path !== key.path && !candidate.path.startsWith(`${key.path}/`)) return [];
      return [{ id, specificity: key.path.length }];
    });
  }).sort((a, b) => b.specificity - a.specificity);
  if (!matches.length) return;
  const best = matches.filter((match) => match.specificity === matches[0]!.specificity);
  return new Set(best.map((match) => match.id)).size === 1 ? best[0]!.id : undefined;
}

export function updateScan(previous: LinkScan | undefined, siteUrl: string, config: NonNullable<Website['linkDiscovery']>, result: { links?: { url: string; text: string }[]; finalPageUrl?: string; error?: string }, now: string): LinkScan {
  const old = previous?.siteUrl === siteUrl && sameConfig(previous.config, config) ? previous : undefined;
  const base = { siteUrl, config, checkedAt: now, links: old?.links ?? [], ...(old?.lastSuccessAt ? { lastSuccessAt: old.lastSuccessAt } : {}), ...(old?.finalPageUrl ? { finalPageUrl: old.finalPageUrl } : {}) };
  if (result.error) return { ...base, status: 'error', error: result.error };
  if (!result.links?.length) return { ...base, status: 'empty', error: 'No usable links matched; review the page and selector.' };
  const current = new Map(result.links.map((link) => [link.url, link]));
  const oldLinks = new Map(old?.links.map((link) => [link.url, link]));
  const links: LinkEvidence[] = [...current.values()].map((link) => ({ ...link, firstSeenAt: oldLinks.get(link.url)?.firstSeenAt ?? now, lastSeenAt: now, misses: 0 }));
  for (const link of old?.links ?? []) {
    // Remove missing links only after two successful, nonempty scans.
    if (!current.has(link.url) && link.misses < 1) links.push({ ...link, misses: link.misses + 1 });
  }
  return { siteUrl, config, checkedAt: now, status: 'ok', lastSuccessAt: now, finalPageUrl: result.finalPageUrl ?? config.pageUrl, links: links.sort((a, b) => a.url.localeCompare(b.url)) };
}

export function buildConnections(records: SiteRecord[], snapshot: LinkSnapshot, discoveries: Record<string, DiscoveryRecord> = {}, now = new Date()): ObservedConnection[] {
  const edges = new Map<string, ObservedConnection>();
  for (const { id, website } of records) {
    const scan = snapshot.sites[id];
    if (!website.linkDiscovery || !scan || scan.siteUrl !== website.url || !sameConfig(scan.config, website.linkDiscovery)) continue;
    for (const link of scan.links) {
      const target = matchMember(link.url, records, discoveries);
      if (!target || target === id) continue;
      const age = now.getTime() - Date.parse(link.lastSeenAt);
      const countsForMembership = age >= 0 && age <= EVIDENCE_MAX_AGE && link.misses < 2;
      const edge: ObservedConnection = {
        source: id, target, sourcePage: scan.finalPageUrl ?? scan.config.pageUrl, targetUrl: link.url,
        firstSeenAt: link.firstSeenAt, lastSeenAt: link.lastSeenAt, countsForMembership,
        stale: !countsForMembership || scan.status !== 'ok' || link.misses > 0, mutual: false,
      };
      const key = `${id}:${target}`;
      const existing = edges.get(key);
      if (!existing || evidenceRank(edge) > evidenceRank(existing) ||
          (evidenceRank(edge) === evidenceRank(existing) && Date.parse(edge.lastSeenAt) > Date.parse(existing.lastSeenAt))) edges.set(key, edge);
    }
  }
  for (const edge of edges.values()) edge.mutual = !edge.stale && edges.get(`${edge.target}:${edge.source}`)?.stale === false;
  return [...edges.values()].sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target));
}
