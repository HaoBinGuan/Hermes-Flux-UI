import { describe, it, expect } from 'vitest';
import { HermesFluxMcpServer, PROTOCOL_VERSION } from '../src/index.js';

describe('HermesFluxMcpServer · JSON-RPC surface', () => {
  it('responds to initialize with server info and protocolVersion', async () => {
    const server = new HermesFluxMcpServer({ name: 'test', version: '9.9.9' });
    const res = await server.dispatch({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(res?.id).toBe(1);
    const result = res?.result as {
      protocolVersion: string;
      serverInfo: { name: string; version: string };
      capabilities: Record<string, unknown>;
    };
    expect(result.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(result.serverInfo).toEqual({ name: 'test', version: '9.9.9' });
    expect(result.capabilities.tools).toBeDefined();
  });

  it('lists both flux_ui tools with inputSchemas', async () => {
    const server = new HermesFluxMcpServer();
    const res = await server.dispatch({ jsonrpc: '2.0', id: 'list', method: 'tools/list' });
    const result = res?.result as { tools: Array<{ name: string; inputSchema: unknown }> };
    const names = result.tools.map((t) => t.name).sort();
    expect(names).toEqual(['flux_ui.emit', 'flux_ui.render']);
    for (const t of result.tools) expect(t.inputSchema).toBeDefined();
  });

  it('returns method-not-found for unknown methods', async () => {
    const server = new HermesFluxMcpServer();
    const res = await server.dispatch({ jsonrpc: '2.0', id: 7, method: 'garbage/method' });
    expect(res?.error?.code).toBe(-32601);
    expect(res?.error?.message).toMatch(/garbage\/method/);
  });

  it('ping returns empty result', async () => {
    const server = new HermesFluxMcpServer();
    const res = await server.dispatch({ jsonrpc: '2.0', id: 2, method: 'ping' });
    expect(res?.result).toEqual({});
  });

  it('tools/call flux_ui.render dry-run returns summary text + structured content', async () => {
    const server = new HermesFluxMcpServer();
    const res = await server.dispatch({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'flux_ui.render',
        arguments: {
          nodes: [
            { id: 'a', component: 'sales.metric-card', versionRange: '^1.0.0', props: { title: 'X' } },
          ],
        },
      },
    });
    const result = res?.result as {
      content: Array<{ type: string; text: string }>;
      structuredContent?: Record<string, unknown>;
      isError?: boolean;
    };
    expect(result.isError).toBeUndefined();
    expect(result.content[0]?.text).toMatch(/dry run|dispatched/);
    expect(result.structuredContent?.renderedNodes).toBe(1);
    expect(result.structuredContent?.components).toEqual(['sales.metric-card']);
  });

  it('tools/call flux_ui.render forwards to gateway when gatewayUrl is set', async () => {
    let seenBody: unknown;
    const fakeFetch = async (url: string, init?: { method?: string; body?: string }) => {
      expect(url).toBe('http://gw.local/replay');
      expect(init?.method).toBe('POST');
      seenBody = JSON.parse(init?.body ?? '{}');
      return new Response(
        JSON.stringify({ ok: true, dispatched: 2 }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    const server = new HermesFluxMcpServer({
      gatewayUrl: 'http://gw.local',
      fetchImpl: fakeFetch as unknown as typeof fetch,
    });
    const res = await server.dispatch({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'flux_ui.render',
        arguments: {
          nodes: [
            { id: 'a', component: 'sales.metric-card', versionRange: '^1.0.0', props: {} },
            { id: 'b', component: 'sales.trend-chart', versionRange: '^2.0.0', props: {} },
          ],
          layout: 'grid',
        },
      },
    });
    const result = res?.result as { structuredContent?: { gatewayStatus?: number; gatewayResponse?: { ok?: boolean; dispatched?: number } } };
    expect(result.structuredContent?.gatewayStatus).toBe(200);
    expect(result.structuredContent?.gatewayResponse?.ok).toBe(true);
    expect((seenBody as { nodes: unknown[] }).nodes).toHaveLength(2);
  });

  it('tools/call rejects unknown tool and bad arguments', async () => {
    const server = new HermesFluxMcpServer();
    const bogus = await server.dispatch({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'not_a_tool' },
    });
    expect((bogus?.result as { isError?: boolean }).isError).toBe(true);

    const badArgs = await server.dispatch({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'flux_ui.render', arguments: { layout: 42 } },
    });
    const r = badArgs?.result as { isError?: boolean; content?: Array<{ text: string }> };
    expect(r.isError).toBe(true);
    expect(r.content?.[0]?.text).toMatch(/nodes: required/);
  });

  it('flux_ui.emit is echoed back with structured summary', async () => {
    const server = new HermesFluxMcpServer();
    const res = await server.dispatch({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'flux_ui.emit', arguments: { name: 'drilldown', cardId: 'card_1' } },
    });
    const r = res?.result as { structuredContent?: { name: string; cardId: string }; content: Array<{ text: string }> };
    expect(r.structuredContent?.name).toBe('drilldown');
    expect(r.structuredContent?.cardId).toBe('card_1');
    expect(r.content[0]?.text).toMatch(/flux_ui\.emit accepted/);
  });

  it('notifications (id undefined) return null and never emit responses', async () => {
    const server = new HermesFluxMcpServer();
    const res = await server.dispatch({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(res).toBeNull();
  });
});
