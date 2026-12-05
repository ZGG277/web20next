import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutConnections } from '../src/lib/graph-layout.ts';
const records = ['a', 'b', 'c', 'alone'].map(id => ({id, website:{name:id, url:`https://${id}.example.org`, description:id}}));
const edge = (source, target, extra = {}) => ({source,target,mutual:false,stale:false,...extra});

test('graph retains unconnected websites, stays finite and bounded, and is deterministic', () => {
  const edges = [edge('a','b'),edge('b','c'),edge('missing','a')];
  const graph = layoutConnections(records, edges);
  assert.deepEqual(graph,layoutConnections(records,edges));
  assert.equal(graph.nodes.length,4);
  assert.equal(graph.edges.length,2);
  for (const node of graph.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
    assert.ok(node.x >= 94 && node.x <= graph.width-94);
    assert.ok(node.y >= 24 && node.y <= graph.height-72);
  }
  assert.deepEqual(layoutConnections([],[]).nodes,[]);
});

test('graph joins only confirmed mutual directions and preserves pending evidence', () => {
  const confirmed = [edge('a','b',{mutual:true}),edge('b','a',{mutual:true})];
  const graph = layoutConnections(records, confirmed);
  assert.equal(graph.edges.length,1);
  assert.equal(graph.edges[0].mutual,true);
  const pending = layoutConnections(records,[confirmed[0],{...confirmed[1],stale:true}]);
  assert.equal(pending.edges.length,2);
  assert.ok(pending.edges.every(edge => !edge.mutual));
  assert.equal(pending.edges.filter(edge=>edge.stale).length,1);
  assert.ok(pending.edges.every(edge=>!edge.path.includes('NaN')));
});
