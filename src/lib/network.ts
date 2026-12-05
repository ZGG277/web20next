import type { ObservedConnection, SiteRecord } from './connections.ts';

export function selectNetwork(records: SiteRecord[], connections: ObservedConnection[]) {
  const known = new Set(records.map(record => record.id));
  const edges = connections.filter(edge => edge.source !== edge.target && known.has(edge.source) && known.has(edge.target));
  const members = new Set(edges.filter(edge => edge.countsForMembership).map(edge => edge.target));
  return {
    records: records.filter(({ id }) => members.has(id)),
    connections: edges.filter(edge => members.has(edge.source) && members.has(edge.target))
      .map(({ countsForMembership, ...edge }) => edge),
  };
}
