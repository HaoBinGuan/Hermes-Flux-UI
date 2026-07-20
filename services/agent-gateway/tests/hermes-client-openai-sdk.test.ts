/**
 * OpenAiSdkHermesClient smoke test · exercises the SDK branch with an
 * injected fake OpenAI-like client so we don't touch the network.
 *
 * Guards two things:
 *   1. Text delta chunks fan out to `onDelta` in order.
 *   2. Tool call arguments arriving across multiple chunks concatenate before
 *      being handed to `onToolCall` exactly once per tool call.
 */
import { describe, expect, it } from 'vitest';
import { OpenAiSdkHermesClient } from '../src/hermes-client-openai-sdk.js';

function makeStreamChunks(chunks: unknown[]): AsyncIterable<unknown> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const c of chunks) yield c;
    },
  };
}

describe('OpenAiSdkHermesClient', () => {
  it('streams text deltas and coalesces a single tool call across chunks', async () => {
    const chunks = [
      { choices: [{ delta: { content: '你好，' }, finish_reason: null }] },
      { choices: [{ delta: { content: '正在为你生成卡片。' }, finish_reason: null }] },
      {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: 'call_1',
                  function: { name: 'flux_ui.render', arguments: '{"nodes":' },
                },
              ],
            },
            finish_reason: null,
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [{ index: 0, function: { arguments: '[]}' } }],
            },
            finish_reason: 'tool_calls',
          },
        ],
      },
    ];

    const fake = {
      chat: {
        completions: {
          create: async () => makeStreamChunks(chunks),
        },
      },
    };

    const client = new OpenAiSdkHermesClient({
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'test',
      model: 'nousresearch/hermes-3-llama-3.1-70b',
      clientImpl: fake,
    });

    const deltas: string[] = [];
    const tools: Array<{ id: string; name: string; arguments: string }> = [];
    await client.chat({
      messages: [{ role: 'user', content: 'hi' }],
      tools: [],
      onDelta: (t) => deltas.push(t),
      onToolCall: (call) => {
        tools.push({ id: call.id, name: call.name, arguments: call.arguments });
      },
    });

    expect(deltas.join('')).toBe('你好，正在为你生成卡片。');
    expect(tools).toEqual([
      { id: 'call_1', name: 'flux_ui.render', arguments: '{"nodes":[]}' },
    ]);
  });

  it('supports tool_calls that only arrive at end-of-stream without an explicit finish_reason=tool_calls', async () => {
    const chunks = [
      {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: 'call_x',
                  function: { name: 'flux_ui.render', arguments: '{"nodes":[]}' },
                },
              ],
            },
            finish_reason: null,
          },
        ],
      },
    ];
    const fake = {
      chat: {
        completions: { create: async () => makeStreamChunks(chunks) },
      },
    };
    const client = new OpenAiSdkHermesClient({
      baseUrl: 'x',
      apiKey: 'x',
      model: 'x',
      clientImpl: fake,
    });
    const tools: string[] = [];
    await client.chat({
      messages: [{ role: 'user', content: 'x' }],
      onToolCall: (c) => {
        tools.push(`${c.name}:${c.arguments}`);
      },
    });
    expect(tools).toEqual(['flux_ui.render:{"nodes":[]}']);
  });
});
