/**
 * @hermes-flux/mcp-server (E-07). MCP JSON-RPC 2.0 server that exposes
 * flux_ui.render + flux_ui.emit. Transport is decoupled from method
 * dispatch; cli.ts plugs stdin/stdout into dispatch() for stdio MCP.
 * When constructed with gatewayUrl, flux_ui.render forwards the DSL to
 * agent-gateway /replay so an MCP client can drive real UI streams.
 */
import { FLUX_UI_TOOLS, type FluxUiToolDefinition } from '@hermes-flux/protocol';

export const PROTOCOL_VERSION = '2024-11-05';

export interface McpServerOptions {
  name?: string;
  version?: string;
  gatewayUrl?: string | null;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export interface McpToolCallResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: number | string | null;
  method: string;
  params?: Record<string, unknown> | unknown[];
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: number | string | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

interface ToolJsonSchema {
  type?: string;
  required?: string[];
  properties?: Record<string, ToolJsonSchema>;
  items?: ToolJsonSchema;
  minItems?: number;
  enum?: string[];
  additionalProperties?: boolean;
}

function summariseToolArgs(name: string, args: Record<string, unknown>): Record<string, unknown> {
  if (name === 'flux_ui.render') {
    const nodes = Array.isArray(args['nodes'])
      ? (args['nodes'] as Array<{ component?: string; id?: string }>)
      : [];
    return {
      renderedNodes: nodes.length,
      components: nodes.map((n) => n.component).filter(Boolean),
      layout: (args['layout'] as string | undefined) ?? 'grid',
    };
  }
  if (name === 'flux_ui.emit') {
    return {
      name: (args['name'] as string | undefined) ?? '',
      cardId: (args['cardId'] as string | undefined) ?? null,
    };
  }
  return {};
}

function validateAgainstSchema(schema: ToolJsonSchema, value: unknown, path = '$'): string[] {
  const errors: string[] = [];
  if (schema.type === 'object') {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      errors.push(`${path}: expected object`);
      return errors;
    }
    const obj = value as Record<string, unknown>;
    for (const req of schema.required ?? []) {
      if (!(req in obj)) errors.push(`${path}.${req}: required`);
    }
    for (const [key, sub] of Object.entries(schema.properties ?? {})) {
      if (obj[key] !== undefined) errors.push(...validateAgainstSchema(sub, obj[key], `${path}.${key}`));
    }
    return errors;
  }
  if (schema.type === 'array') {
    if (!Array.isArray(value)) {
      errors.push(`${path}: expected array`);
      return errors;
    }
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${path}: expected at least ${schema.minItems} items`);
    }
    if (schema.items) {
      value.forEach((v, i) => errors.push(...validateAgainstSchema(schema.items!, v, `${path}[${i}]`)));
    }
    return errors;
  }
  if (schema.type === 'string') {
    if (typeof value !== 'string') errors.push(`${path}: expected string`);
    else if (schema.enum && !schema.enum.includes(value)) {
      errors.push(`${path}: expected one of ${schema.enum.join(', ')}`);
    }
  }
  return errors;
}

export class HermesFluxMcpServer {
  private readonly opts: {
    name: string;
    version: string;
    gatewayUrl: string | null;
    fetchImpl: typeof fetch | undefined;
    now: () => number;
  };

  constructor(opts: McpServerOptions = {}) {
    this.opts = {
      name: opts.name ?? '@hermes-flux/mcp-server',
      version: opts.version ?? '0.1.0',
      gatewayUrl: opts.gatewayUrl ?? null,
      fetchImpl: opts.fetchImpl,
      now: opts.now ?? Date.now,
    };
  }

  get tools(): readonly FluxUiToolDefinition[] {
    return FLUX_UI_TOOLS;
  }

  async dispatch(req: JsonRpcRequest): Promise<JsonRpcResponse | null> {
    const id = (req.id ?? null) as JsonRpcResponse['id'];
    const isNotification = req.id === undefined || req.id === null;
    try {
      if (req.method === 'initialize') {
        const params = (req.params ?? {}) as { protocolVersion?: string };
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: params.protocolVersion ?? PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: { name: this.opts.name, version: this.opts.version },
            instructions:
              'Emit UI cards via flux_ui.render (structured DSL) or use flux_ui.emit for text.delta / patch / done side channels.',
          },
        };
      }
      if (req.method === 'ping') return { jsonrpc: '2.0', id, result: {} };
      if (req.method === 'tools/list') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: FLUX_UI_TOOLS.map((t) => ({
              name: t.function.name,
              description: t.function.description,
              inputSchema: t.function.parameters,
            })),
          },
        };
      }
      if (req.method === 'tools/call') {
        const params = (req.params ?? {}) as { name?: string; arguments?: unknown };
        const name = params.name;
        const args = (params.arguments ?? {}) as Record<string, unknown>;
        if (!name) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'tools/call: `name` is required' },
          };
        }
        const result = await this.callTool(name, args);
        return { jsonrpc: '2.0', id, result };
      }
      if (req.method === 'shutdown') return { jsonrpc: '2.0', id, result: null };
      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${req.method}` },
      };
    } catch (err) {
      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: `Internal error: ${(err as Error).message}` },
      };
    }
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpToolCallResult> {
    const tool = FLUX_UI_TOOLS.find((t) => t.function.name === name);
    if (!tool) {
      return {
        isError: true,
        content: [{ type: 'text', text: `unknown tool: ${name}` }],
      };
    }
    const schemaErrors = validateAgainstSchema(tool.function.parameters as ToolJsonSchema, args);
    if (schemaErrors.length > 0) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `invalid arguments for ${name}:\n${schemaErrors.map((e) => `- ${e}`).join('\n')}`,
          },
        ],
      };
    }

    const summary = summariseToolArgs(name, args);

    if (name === 'flux_ui.render' && this.opts.gatewayUrl) {
      const fetchImpl = this.opts.fetchImpl ?? (globalThis.fetch as typeof fetch | undefined);
      if (fetchImpl) {
        try {
          const res = await fetchImpl(`${this.opts.gatewayUrl.replace(/\/$/, '')}/replay`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ nodes: args['nodes'], layout: args['layout'] ?? 'grid' }),
          });
          const bodyText = await res.text();
          if (!res.ok) {
            return {
              isError: true,
              content: [{ type: 'text', text: `gateway replay failed (${res.status}): ${bodyText}` }],
              structuredContent: { ...summary, gatewayStatus: res.status },
            };
          }
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(bodyText) as Record<string, unknown>;
          } catch {
            /* keep parsed empty */
          }
          return {
            content: [
              {
                type: 'text',
                text: `flux_ui.render dispatched via gateway · ${(summary['renderedNodes'] as number | undefined) ?? 0} nodes`,
              },
            ],
            structuredContent: { ...summary, gatewayStatus: res.status, gatewayResponse: parsed },
          };
        } catch (err) {
          return {
            content: [
              {
                type: 'text',
                text: `flux_ui.render prepared but gateway unreachable (${(err as Error).message}); nodes=${summary['renderedNodes']}`,
              },
            ],
            structuredContent: { ...summary, gatewayError: (err as Error).message },
          };
        }
      }
    }

    return {
      content: [
        {
          type: 'text',
          text:
            name === 'flux_ui.render'
              ? `flux_ui.render prepared · ${summary['renderedNodes']} nodes (no gateway wired; dry run)`
              : `flux_ui.emit accepted · name=${summary['name']} cardId=${summary['cardId']}`,
        },
      ],
      structuredContent: summary,
    };
  }
}

export { FLUX_UI_TOOLS };
