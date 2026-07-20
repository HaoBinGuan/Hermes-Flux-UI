import { describe, it, expect } from 'vitest';
import {
  MockHermesClient,
  RealHermesClient,
  createHermesClientFromEnv,
  type HermesToolCall,
} from '../src/hermes-client.js';

describe('MockHermesClient', () => {
  it('emits text delta + flux_ui.render tool call for a sales prompt', async () => {
    const client = new MockHermesClient();
    const deltas: string[] = [];
    const toolCalls: HermesToolCall[] = [];
    await client.chat({
      messages: [{ role: 'user', content: '给我看本周销售数据' }],
      onDelta: (t) => deltas.push(t),
      onToolCall: async (c) => {
        toolCalls.push(c);
      },
    });
    expect(deltas.length).toBeGreaterThan(0);
    expect(toolCalls).toHaveLength(1);
    expect(toolCalls[0]?.name).toBe('flux_ui.render');
    const args = JSON.parse(toolCalls[0]!.arguments) as { nodes: Array<{ component: string }> };
    expect(args.nodes.map((n) => n.component)).toEqual([
      'sales.metric-card',
      'sales.metric-card',
      'sales.metric-card',
      'sales.trend-chart',
    ]);
  });

  it('returns only text.delta for unmatched prompts', async () => {
    const client = new MockHermesClient();
    const deltas: string[] = [];
    const toolCalls: HermesToolCall[] = [];
    await client.chat({
      messages: [{ role: 'user', content: '天气如何？' }],
      onDelta: (t) => deltas.push(t),
      onToolCall: async (c) => {
        toolCalls.push(c);
      },
    });
    expect(deltas.length).toBeGreaterThan(0);
    expect(toolCalls).toHaveLength(0);
  });

  it('drilldown prompt triggers order-list follow-up', async () => {
    const client = new MockHermesClient();
    const toolCalls: HermesToolCall[] = [];
    await client.chat({
      messages: [{ role: 'user', content: '[agent.event: drilldown]' }],
      onToolCall: async (c) => {
        toolCalls.push(c);
      },
    });
    const args = JSON.parse(toolCalls[0]!.arguments) as { nodes: Array<{ component: string }> };
    expect(args.nodes[0]?.component).toBe('sales.order-list');
  });

  it.each([
    ['给我看品类占比', 'chart.pie'],
    ['输出一张热力图', 'chart.heatmap'],
    ['来一条审批看看', 'flow.approval-form'],
    ['帮我做个报销', 'fin.expense-form'],
    ['开一个任务卡', 'flow.task-card'],
    ['当前灰度发布状态', 'flow.release-card'],
    ['显示这位客户', 'crm.customer-card'],
  ])('catalog keyword %s → %s tool call', async (prompt, expected) => {
    const client = new MockHermesClient();
    const toolCalls: HermesToolCall[] = [];
    await client.chat({
      messages: [{ role: 'user', content: prompt }],
      onToolCall: async (c) => {
        toolCalls.push(c);
      },
    });
    expect(toolCalls.length).toBeGreaterThan(0);
    const args = JSON.parse(toolCalls[0]!.arguments) as { nodes: Array<{ component: string }> };
    expect(args.nodes[0]?.component).toBe(expected);
  });
});

describe('RealHermesClient (SSE parsing)', () => {
  it('parses text delta + tool call from OpenAI-compatible SSE', async () => {
    const encoder = new TextEncoder();
    const chunks = [
      `data: ${JSON.stringify({ choices: [{ delta: { content: 'Hello' } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: ' world' } }] })}\n\n`,
      `data: ${JSON.stringify({
        choices: [
          {
            delta: {
              tool_calls: [
                { index: 0, id: 'call_1', function: { name: 'flux_ui.render', arguments: '{"nodes"' } },
              ],
            },
          },
        ],
      })}\n\n`,
      `data: ${JSON.stringify({
        choices: [
          { delta: { tool_calls: [{ index: 0, function: { arguments: ':[]}' } }] }, finish_reason: 'tool_calls' },
        ],
      })}\n\n`,
      `data: [DONE]\n\n`,
    ];
    const stream = new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    });
    const fakeResponse = {
      ok: true,
      status: 200,
      body: stream,
      text: async () => '',
    } as unknown as Response;

    const client = new RealHermesClient({
      baseUrl: 'https://example.test/v1',
      apiKey: 'test',
      model: 'nous/hermes-3',
      fetchImpl: async () => fakeResponse,
    });

    const deltas: string[] = [];
    const toolCalls: HermesToolCall[] = [];
    await client.chat({
      messages: [{ role: 'user', content: 'hi' }],
      onDelta: (t) => deltas.push(t),
      onToolCall: async (c) => {
        toolCalls.push(c);
      },
    });
    expect(deltas.join('')).toBe('Hello world');
    expect(toolCalls).toHaveLength(1);
    expect(toolCalls[0]?.name).toBe('flux_ui.render');
    expect(toolCalls[0]?.arguments).toBe('{"nodes":[]}');
  });

  it('throws on non-2xx responses', async () => {
    const client = new RealHermesClient({
      baseUrl: 'https://example.test/v1',
      apiKey: 'x',
      model: 'm',
      fetchImpl: async () =>
        ({ ok: false, status: 401, body: null, text: async () => 'unauthorized' }) as unknown as Response,
    });
    await expect(
      client.chat({ messages: [{ role: 'user', content: 'x' }] }),
    ).rejects.toThrow(/401/);
  });
});

describe('createHermesClientFromEnv', () => {
  it('returns mock when no API key', () => {
    const c = createHermesClientFromEnv({});
    expect(c.kind).toBe('mock');
  });

  it('returns real when key + real forced', () => {
    const c = createHermesClientFromEnv({
      HERMES_API_KEY: 'x',
      HERMES_CLIENT: 'real',
      HERMES_MODEL: 'm',
    });
    expect(c.kind).toBe('openai-compatible');
  });

  it('mock takes precedence when explicitly forced', () => {
    const c = createHermesClientFromEnv({ HERMES_API_KEY: 'x', HERMES_CLIENT: 'mock' });
    expect(c.kind).toBe('mock');
  });
});
