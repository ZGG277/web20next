import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDirectoryRelease, readBuiltDirectoryIds } from '../scripts/lib/directory-release.mjs';

const baseline = Array.from({ length: 14 }, (_, i) => `site-${i}`);
const directory = baseline.map(id => ({ url: `https://${id}.example.org` }));
const graph = { version: 1, websites: directory.map((site, i) => ({ ...site, id: baseline[i] })) };

test('blocks empty or inconsistent public artifacts even with a healthy baseline', () => {
  assert.throws(() => readBuiltDirectoryIds([], graph), /empty/);
  assert.throws(() => readBuiltDirectoryIds(directory, { ...graph, websites: [] }), /empty/);
  assert.throws(() => readBuiltDirectoryIds([...directory.slice(1), directory[1]], graph), /same websites/);
  assert.throws(() => checkDirectoryRelease(baseline, []), /Baseline.*empty/);
  assert.deepEqual(readBuiltDirectoryIds(directory, graph), baseline);
});

test('blocks the observed 14-to-11 loss, even if new entries mask it', () => {
  for (const candidate of [baseline.slice(3), [...baseline.slice(3), 'fresh-a', 'fresh-b', 'fresh-c']]) {
    assert.throws(() => checkDirectoryRelease(candidate, baseline), /lost 3\/14/);
  }
  assert.deepEqual(checkDirectoryRelease(baseline.slice(2), baseline), baseline.slice(0, 2));
  assert.deepEqual(checkDirectoryRelease(baseline.slice(1, 5), baseline.slice(0, 5)), [baseline[0]]);
});
