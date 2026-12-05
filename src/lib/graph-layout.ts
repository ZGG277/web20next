import type { Connection, SiteRecord } from './connections.ts';

export interface GraphNode { id: string; x: number; y: number }
export interface GraphEdge { source: string; target: string; mutual: boolean; stale: boolean; path: string }

/** Stable, equal-size nodes; spacing includes the website labels. No degree-based sizing. */
export function layoutConnections(records: SiteRecord[], connections: Connection[]) {
  const columns = Math.max(1, Math.ceil(Math.sqrt(records.length * 1.4)));
  const rows = Math.max(1, Math.ceil(records.length / columns));
  const width = Math.max(900, columns * 210 + 60), height = Math.max(600, rows * 125 + 70);
  const nodes: GraphNode[] = records.map(({ id }, index) => {
    const angle = index * 2.399963229728653;
    const radius = Math.sqrt((index + .5) / Math.max(1, records.length));
    return { id, x: width / 2 + Math.cos(angle) * radius * (width / 2 - 110),
      y: height / 2 + Math.sin(angle) * radius * (height / 2 - 90) };
  });
  const byId = new Map(nodes.map(node => [node.id, node]));
  const valid = connections.filter(edge => edge.source !== edge.target && byId.has(edge.source) && byId.has(edge.target));
  // Gentle link attraction and label-aware repulsion settle once at build time.
  for (let tick = 0; tick < 700; tick++) {
    const forces = new Map(nodes.map(node => [node.id, { x: (width / 2 - node.x) * .001, y: (height / 2 - node.y) * .001 }]));
    for (const edge of valid) {
      const a = byId.get(edge.source)!, b = byId.get(edge.target)!;
      const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy) || 1;
      const strength = (distance - 220) * .002;
      forces.get(a.id)!.x += dx / distance * strength; forces.get(a.id)!.y += dy / distance * strength;
      forces.get(b.id)!.x -= dx / distance * strength; forces.get(b.id)!.y -= dy / distance * strength;
    }
    nodes.forEach((a, i) => nodes.slice(i + 1).forEach(b => {
      let dx = a.x - b.x, dy = a.y - b.y;
      if (Math.abs(dx) < 200 && Math.abs(dy) < 110) {
        if (Math.abs(dx) / 200 > Math.abs(dy) / 110) {
          const force = (200 - Math.abs(dx)) * .3 * (Math.sign(dx) || 1);
          forces.get(a.id)!.x += force; forces.get(b.id)!.x -= force;
        } else {
          const force = (110 - Math.abs(dy)) * .3 * (Math.sign(dy) || 1);
          forces.get(a.id)!.y += force; forces.get(b.id)!.y -= force;
        }
      }
    }));
    for (const node of nodes) {
      const force = forces.get(node.id)!;
      node.x = Math.max(100, Math.min(width - 100, node.x + force.x));
      node.y = Math.max(50, Math.min(height - 75, node.y + force.y));
    }
  }
  const directions = new Map(valid.map(edge => [`${edge.source}:${edge.target}`, edge]));
  const edges: GraphEdge[] = valid.flatMap(edge => {
    const reverse = directions.get(`${edge.target}:${edge.source}`);
    const mutual = !!(edge.mutual && reverse?.mutual && !edge.stale && !reverse.stale);
    if (mutual && edge.source > edge.target) return [];
    const a = byId.get(edge.source)!, b = byId.get(edge.target)!;
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
    const x1 = a.x + dx / length * 28, y1 = a.y + dy / length * 28;
    const x2 = b.x - dx / length * 30, y2 = b.y - dy / length * 30;
    const bend = mutual ? 12 : 24;
    return [{ source: edge.source, target: edge.target, mutual, stale: edge.stale,
      path: `M ${x1} ${y1} Q ${(x1 + x2) / 2 - dy / length * bend} ${(y1 + y2) / 2 + dx / length * bend} ${x2} ${y2}` }];
  });
  return { nodes, edges, width, height };
}
