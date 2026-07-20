import { describe, it, expect } from 'vitest';
import { EVENT_KIND, type StreamEvent } from '@hermes-flux/protocol';
import { CardTree, EventDispatcher, replayPage, serializeTree } from '../src/index.js';

function seedTree(): { tree: CardTree; dispatcher: EventDispatcher } {
  const tree = new CardTree();
  const dispatcher = new EventDispatcher(tree);
  const seed: StreamEvent[] = [
    {
      kind: EVENT_KIND.UiStart,
      seq: 0,
      ts: new Date().toISOString(),
      id: 'card_1',
      component: 'sales.metric-card@^1.0.0',
      props: { title: '销售额', value: '¥ 1.28M', delta: 18.2 },
    } as unknown as StreamEvent,
    {
      kind: EVENT_KIND.UiStart,
      seq: 1,
      ts: new Date().toISOString(),
      id: 'card_2',
      component: 'sales.trend-chart@^2.0.0',
      props: { title: '本周趋势', points: [{ x: 'Mon', y: 12 }] },
    } as unknown as StreamEvent,
  ];
  for (const ev of seed) dispatcher.dispatch(ev);
  return { tree, dispatcher };
}

describe('serializeTree', () => {
  it('produces a PageSchema with parsed component names + version ranges', () => {
    const { tree } = seedTree();
    const page = serializeTree(tree);
    expect(page.version).toBe(1);
    expect(page.layout).toBe('inline');
    expect(page.nodes).toHaveLength(2);
    expect(page.nodes[0]?.component).toBe('sales.metric-card');
    expect(page.nodes[0]?.versionRange).toBe('^1.0.0');
    expect(page.nodes[1]?.component).toBe('sales.trend-chart');
  });

  it('respects an explicit order', () => {
    const { tree } = seedTree();
    const page = serializeTree(tree, { order: ['card_2', 'card_1'] });
    expect(page.nodes.map((n) => n.id)).toEqual(['card_2', 'card_1']);
  });

  it('accepts a layout override + actions injector', () => {
    const { tree } = seedTree();
    const page = serializeTree(tree, {
      layout: 'grid',
      actionsFor: (card) =>
        card.component.startsWith('sales.metric-card')
          ? [{ id: 'drilldown', type: 'agent.event', label: '查看明细' }]
          : [],
    });
    expect(page.layout).toBe('grid');
    expect(page.nodes[0]?.actions?.[0]?.id).toBe('drilldown');
    expect(page.nodes[1]?.actions).toEqual([]);
  });
});

describe('replayPage', () => {
  it('round-trips: tree → schema → tree yields equivalent cards', () => {
    const { tree, dispatcher } = seedTree();
    const page = serializeTree(tree);
    const secondTree = new CardTree();
    const secondDispatcher = new EventDispatcher(secondTree);
    replayPage(secondDispatcher, page);
    const orig = tree.list().map((c) => ({
      id: c.id,
      component: c.component,
      props: c.props,
    }));
    const round = secondTree.list().map((c) => ({
      id: c.id,
      component: c.component,
      props: c.props,
    }));
    expect(round).toEqual(orig);
    void dispatcher;
  });

  it('rejects malformed schemas', () => {
    const tree = new CardTree();
    const dispatcher = new EventDispatcher(tree);
    expect(() => replayPage(dispatcher, { nodes: 'nope' })).toThrow();
  });
});

describe('CardTree.snapshotCards / restore', () => {
  it('is a decoupled deep clone', () => {
    const { tree } = seedTree();
    const snap = tree.snapshotCards();
    (snap[0]!.props as { title: string }).title = 'changed';
    expect(tree.get('card_1')?.props['title']).toBe('销售额');
  });

  it('restores a prior snapshot', () => {
    const { tree, dispatcher } = seedTree();
    const snap = tree.snapshotCards();
    dispatcher.dispatch({
      kind: EVENT_KIND.UiPatch,
      seq: 10,
      ts: new Date().toISOString(),
      id: 'card_1',
      patch: [{ op: 'replace', path: '/title', value: 'boom' }],
    } as unknown as StreamEvent);
    expect(tree.get('card_1')?.props['title']).toBe('boom');
    tree.restore(snap);
    expect(tree.get('card_1')?.props['title']).toBe('销售额');
    expect(tree.list()).toHaveLength(2);
  });
});
