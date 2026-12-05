function checkedIds(ids, label) {
  if (!Array.isArray(ids) || !ids.length) throw new Error(`${label} directory is empty or missing.`);
  if (ids.some(id => typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) ||
      new Set(ids).size !== ids.length) throw new Error(`${label} directory contains invalid or duplicate website IDs.`);
  return ids;
}

export function readGraphIds(graph, label) {
  if (graph?.version !== 1 || !Array.isArray(graph.websites)) throw new Error(`${label} graph has an unsupported format.`);
  return checkedIds(graph.websites.map(site => site?.id), label);
}

export function readBuiltDirectoryIds(directory, graph) {
  if (!Array.isArray(directory) || !directory.length) throw new Error('Built directory.json is empty or missing.');
  const ids = readGraphIds(graph, 'Built');
  const urls = new Set(graph.websites.map(site => site.url));
  if (directory.length !== ids.length || urls.size !== ids.length ||
      directory.some(site => typeof site?.url !== 'string' || !urls.delete(site.url))) {
    throw new Error('Built directory.json and connections.json do not list the same websites.');
  }
  return ids;
}

export function checkDirectoryRelease(candidate, baseline) {
  const next = new Set(checkedIds(candidate, 'Built'));
  const previous = checkedIds(baseline, 'Baseline');
  const removed = previous.filter(id => !next.has(id));
  if (removed.length * 5 > previous.length) {
    throw new Error(`Built directory lost ${removed.length}/${previous.length} previously public websites (limit: 20%): ${removed.join(', ')}.`);
  }
  return removed;
}
