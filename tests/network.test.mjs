import test from 'node:test';
import assert from 'node:assert/strict';
import { selectNetwork } from '../src/lib/network.ts';

const records = ['a', 'b', 'c', 'd'].map(id => ({ id, website: { name: id, url: `https://${id}.example.org`, description: id } }));
const edge = (source, target, stale = false, countsForMembership = !stale) => ({ source, target, stale, countsForMembership });
const ids = result => result.records.map(record => record.id);

test('a verified one-way reference qualifies the recipient even when its source is not public', () => {
  const result = selectNetwork(records, [edge('a', 'b'), edge('b', 'c')]);
  assert.deepEqual(ids(result), ['b', 'c']);
  assert.deepEqual(result.connections, [{ source: 'b', target: 'c', stale: false }]);
});

test('self references, unknown endpoints and expired references are not votes', () => {
  const result = selectNetwork(records, [edge('a', 'a'), edge('outside', 'b'), edge('b', 'outside'), edge('b', 'c', true), edge('d', 'a')]);
  assert.deepEqual(ids(result), ['a']);
  assert.deepEqual(result.connections, []);
});

test('a site stays listed with any remaining vote and returns when a vote is verified again', () => {
  assert.deepEqual(ids(selectNetwork(records, [edge('a', 'b', true), edge('c', 'b')])), ['b']);
  assert.deepEqual(ids(selectNetwork(records, [edge('a', 'b', true)])), []);
  assert.deepEqual(ids(selectNetwork(records, [edge('a', 'b')])), ['b']);
});

test('the graph can show an expired reference between sites that qualify through other votes', () => {
  const staleEdge = edge('b', 'c', true);
  const result = selectNetwork(records, [edge('a', 'b'), edge('a', 'c'), staleEdge]);
  assert.deepEqual(ids(result), ['b', 'c']);
  assert.deepEqual(result.connections, [{ source: 'b', target: 'c', stale: true }]);
});
