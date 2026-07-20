import { EVENT_KIND } from '@hermes-flux/protocol';
import type { AgentHandler } from './server.js';

/**
 * Demo agent: streams a sales-dashboard scenario used by chat-demo & E2E.
 *
 * Flow:
 *   1. text.delta "正在拉取本周销售数据…"
 *   2. tool.start (fetch-sales)
 *   3. tool.result
 *   4. ui.start (sales.metric-card × 3)
 *   5. ui.patch (数值渐增)
 *   6. ui.start (sales.trend-chart)
 *   7. ui.done
 *   8. text.delta "本周整体上升…"
 *   9. session.close (completed)
 */
export const salesDashboardAgent: AgentHandler = async (session) => {
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

  session.emit({ kind: EVENT_KIND.TextDelta, text: '正在拉取本周销售数据' });
  await sleep(50);
  session.emit({ kind: EVENT_KIND.TextDelta, text: '…' });

  session.emit({
    kind: EVENT_KIND.ToolStart,
    id: 'tool-fetch-1',
    tool: 'fetch-sales',
    args: { range: 'last-7-days' },
  });
  await sleep(80);
  session.emit({
    kind: EVENT_KIND.ToolResult,
    id: 'tool-fetch-1',
    tool: 'fetch-sales',
    ok: true,
    result: { rows: 7 },
  });

  const cards = [
    { id: 'card-rev', title: '销售额', value: 12500, delta: 8 },
    { id: 'card-orders', title: '订单数', value: 138, delta: 3 },
    { id: 'card-refund', title: '退款率', value: '1.4%', delta: -0.6 },
  ];
  for (const c of cards) {
    session.emit({
      kind: EVENT_KIND.UiStart,
      id: c.id,
      component: 'sales.metric-card@^1.0.0',
      props: { title: c.title, value: 0, delta: 0 },
    });
  }
  await sleep(30);
  for (const c of cards) {
    session.emit({
      kind: EVENT_KIND.UiPatch,
      id: c.id,
      patch: [
        { op: 'replace', path: '/value', value: c.value },
        { op: 'replace', path: '/delta', value: c.delta },
      ],
    });
    session.emit({ kind: EVENT_KIND.UiDone, id: c.id });
  }

  session.emit({
    kind: EVENT_KIND.UiStart,
    id: 'chart-trend',
    component: 'sales.trend-chart@^1.0.0',
    props: {
      title: '本周趋势',
      points: [
        { x: 'Mon', y: 1500 },
        { x: 'Tue', y: 1900 },
        { x: 'Wed', y: 1700 },
        { x: 'Thu', y: 2200 },
        { x: 'Fri', y: 2400 },
        { x: 'Sat', y: 1450 },
        { x: 'Sun', y: 1350 },
      ],
    },
  });
  session.emit({ kind: EVENT_KIND.UiDone, id: 'chart-trend' });

  session.emit({ kind: EVENT_KIND.TextDelta, text: '\n本周整体上升，周五达到峰值。' });
  session.close('completed');
};
Object.defineProperty(salesDashboardAgent, 'name', { value: 'sales-dashboard' });
