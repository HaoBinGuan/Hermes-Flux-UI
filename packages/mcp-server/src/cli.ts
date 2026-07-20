#!/usr/bin/env node
/**
 * Stdio transport for @hermes-flux/mcp-server. Reads newline-delimited
 * JSON-RPC 2.0 frames from stdin, dispatches to HermesFluxMcpServer, and
 * writes responses back to stdout. Configuration via env vars:
 *   FLUX_MCP_GATEWAY_URL   Optional agent-gateway base URL to relay
 *                          flux_ui.render to /replay.
 *   FLUX_MCP_NAME          Server display name (default @hermes-flux/mcp-server).
 *   FLUX_MCP_VERSION       Server version (default 0.1.0).
 */
import { createInterface } from 'node:readline';
import { HermesFluxMcpServer, type JsonRpcRequest } from './index.js';

async function main(): Promise<void> {
  const server = new HermesFluxMcpServer({
    name: process.env['FLUX_MCP_NAME'] ?? '@hermes-flux/mcp-server',
    version: process.env['FLUX_MCP_VERSION'] ?? '0.1.0',
    gatewayUrl: process.env['FLUX_MCP_GATEWAY_URL'] ?? null,
  });

  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const write = (payload: unknown): void => {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
  };

  process.on('SIGINT', () => process.exit(0));
  process.on('SIGTERM', () => process.exit(0));

  for await (const raw of rl) {
    const line = raw.trim();
    if (!line) continue;
    let req: JsonRpcRequest;
    try {
      req = JSON.parse(line) as JsonRpcRequest;
    } catch (err) {
      write({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: `Parse error: ${(err as Error).message}` },
      });
      continue;
    }
    if (Array.isArray(req)) {
      const responses = await Promise.all(req.map((r) => server.dispatch(r)));
      const filtered = responses.filter((r): r is Exclude<typeof r, null> => r !== null);
      if (filtered.length > 0) write(filtered);
      continue;
    }
    const res = await server.dispatch(req);
    if (res) write(res);
  }
}

main().catch((err) => {
  process.stderr.write(`[hermes-flux-mcp] fatal: ${(err as Error).stack ?? String(err)}\n`);
  process.exit(1);
});
