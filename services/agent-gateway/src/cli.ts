#!/usr/bin/env node
import { FluxUIGateway } from './server.js';
import { salesDashboardAgent } from './demo-agent.js';
import { createPromptAgent } from './prompt-agent.js';
import { createHermesClientFromEnv } from './hermes-client.js';
import type { AgentHandler, ClientMessageHandler } from './server.js';
import type { IncomingMessage } from 'node:http';
import { createServer as createHttpServer, type ServerResponse } from 'node:http';
import type { AgentSession } from './session.js';
import type { ClientMessage } from '@hermes-flux/protocol';
import {
  createSalesRegistry,
  handleFluxUiRender,
  type OrchestratorSession,
} from '@hermes-flux/stream-orchestrator';
import { PublishStore, type SubmissionState, type SubmissionEntry } from './publish-store.js';
import { DevOverrideStore } from './dev-override-store.js';
import { ConversationStore, type ConversationRecord } from './conversations-store.js';
import { UsageStore, type UsageRange } from './usage-store.js';
import { SchemaStore } from './schema-store.js';
import { homedir } from 'node:os';
import { resolve as resolvePath } from 'node:path';

const port = Number(process.env['PORT'] ?? 8787);
const host = process.env['HOST'] ?? '127.0.0.1';

// --- Observatory event fan-out ------------------------------------------
// Any HTTP client subscribing to GET /events over Server-Sent Events will
// receive a mirrored copy of every event pushed to every active session.
// This is the concrete implementation of §3.8 M-07 ("Observatory 接 gateway
// WS 订阅"), swapping the hard-coded STREAM_EVENTS array for real data.
type ObservabilityClient = { write: (payload: string) => boolean; close: () => void };
const observers = new Set<ObservabilityClient>();

// --- Studio submission / studio-biz publish in-memory store ---------------
// Cross-origin bridge for Studio (:5174) / Studio-biz (:5175) → DevCenter
// (:5181). Extracted into `PublishStore` so the transition graph is unit-
// testable without booting a socket server (see tests/publish-store.test.ts).
function pickPublishFile(): string | null {
  const explicit = process.env['FLUX_PUBLISH_FILE'];
  if (explicit) return resolvePath(explicit);
  try {
    return resolvePath(homedir(), '.flux-ui', 'publish.json');
  } catch {
    return null;
  }
}
const publishStore = new PublishStore({ file: pickPublishFile() });
function pickOverrideFile(): string | null {
  const explicit = process.env['FLUX_OVERRIDE_FILE'];
  if (explicit) return resolvePath(explicit);
  try {
    return resolvePath(homedir(), '.flux-ui', 'dev-overrides.json');
  } catch {
    return null;
  }
}
const overrideStore = new DevOverrideStore({ file: pickOverrideFile() });

// --- UI Schema Service (S-14) --------------------------------------------
// Disk-backed store for Studio-exported PageSchema payloads. Provides HTTP
// endpoints used by Studio "保存到网关" / CLI `hermes-flux schema *`.
function pickSchemaFile(): string | null {
  const explicit = process.env['FLUX_SCHEMA_FILE'];
  if (explicit) return resolvePath(explicit);
  try {
    return resolvePath(homedir(), '.flux-ui', 'schemas.json');
  } catch {
    return null;
  }
}
const schemaStore = new SchemaStore({ file: pickSchemaFile() });

// --- Chat conversation persistence (A02-15) --------------------------------
// Disk-backed conversation store — replays state across `pnpm dev`
// restarts so chat-demo / any host doesn't lose history on a hot reload.
// The file location is configurable through `FLUX_CONVERSATIONS_FILE`;
// otherwise it falls back to `~/.flux-ui/conversations.json`. In-memory
// only (no file) if we can't resolve a home directory.
function pickConversationsFile(): string | null {
  const explicit = process.env['FLUX_CONVERSATIONS_FILE'];
  if (explicit) return resolvePath(explicit);
  try {
    return resolvePath(homedir(), '.flux-ui', 'conversations.json');
  } catch {
    return null;
  }
}
const conversationsFile = pickConversationsFile();
const conversationStore = new ConversationStore({ file: conversationsFile });
function upsertConversation(record: ConversationRecord): ConversationRecord {
  const out = conversationStore.upsert(record);
  usageStore.record('conversation');
  return out;
}
// (state machine + push/transition/list now live in publish-store.ts)

// --- Usage time-series store (M-04) ---------------------------------------
// Feeds the DevCenter "组件调用趋势" panel with a real (though seeded)
// rolling counter. See usage-store.ts for the bucket layout.
const usageStore = new UsageStore();

// Real prompt-driven agent (Hermes or Mock).
const client = createHermesClientFromEnv();
const promptBundle = createPromptAgent({ client });

// The `demo` scenario is retained for E2E parity: connect with
// `ws://…/flux?scenario=demo` to trigger the legacy canned stream.
function pickHandlers(req: IncomingMessage | undefined): {
  agent: AgentHandler;
  onClientMessage: ClientMessageHandler;
} {
  const url = req?.url ?? '';
  if (url.includes('scenario=demo')) {
    return {
      agent: salesDashboardAgent,
      onClientMessage: () => {
        /* demo scenario ignores inbound events */
      },
    };
  }
  return { agent: promptBundle.agent, onClientMessage: promptBundle.onClientMessage };
}

/**
 * Wrap the two handler pickers so the same FluxUIGateway can serve both
 * default (Hermes) and demo scenarios. FluxUIGateway does not natively expose
 * per-connection agent selection, so we branch inside a thin delegating
 * handler.
 */
const dispatchAgent: AgentHandler = (session: AgentSession, req: IncomingMessage) => {
  const chosen = pickHandlers(req);
  return chosen.agent(session, req);
};
Object.defineProperty(dispatchAgent, 'name', { value: 'flux-dispatch' });

const dispatchOnMessage: ClientMessageHandler = (session, msg) => {
  // Count inbound agent.event traffic before dispatching so the DevCenter
  // usage panel reflects real interaction load, even on scenarios where
  // the prompt-agent does not run.
  const kind = (msg as { kind?: string } | null)?.kind;
  if (kind === 'agent.event') usageStore.record('agent-event');
  const chosen = { onClientMessage: promptBundle.onClientMessage };
  chosen.onClientMessage(session, msg as ClientMessage);
};

// ---------------------------------------------------------------------------
// Shared HTTP server: hosts WS upgrades AND dev-only endpoints on port `port`.
// ---------------------------------------------------------------------------
//
// `POST /replay` accepts a UI DSL payload (as produced by Studio's "导出 JSON")
// and re-emits it to every currently open agent session. This lets a designer
// hand-craft a card layout in Studio, ship the JSON to the gateway, and see it
// materialize in chat-demo without going through Hermes.
//
// Body shape (any of):
//   { nodes: UINode[], layout?: 'inline'|'grid'|'dashboard' }
//   { page: { nodes: [...], layout: ... } }        // wire-format page
//
// Only mounted when NODE_ENV !== 'production' (or when FLUX_ENABLE_REPLAY=1).
const replayEnabled =
  process.env['NODE_ENV'] !== 'production' || process.env['FLUX_ENABLE_REPLAY'] === '1';
const replayRegistry = createSalesRegistry();

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
  });
  res.end(JSON.stringify(body));
}

let gateway: FluxUIGateway;
const httpServer = createHttpServer((req, res) => {
    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {});
      return;
    }
    if (!req.url) {
      sendJson(res, 404, { error: 'not found' });
      return;
    }
    const url = new URL(req.url, `http://localhost:${port}`);

    if (req.method === 'GET' && url.pathname === '/healthz') {
      sendJson(res, 200, {
        ok: true,
        sessions: gateway ? gateway.activeSessions : 0,
        hermes: client.kind,
        observers: observers.size,
        conversations: conversationStore.size(),
        submissions: publishStore.size(),
        overrides: overrideStore.size(),
        schemas: schemaStore.size(),
        usage: usageStore.snapshot('24h').total,
      });
      return;
    }

    // Server-Sent Events feed used by flux-ui-admin Observatory.
    if (req.method === 'GET' && url.pathname === '/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        'connection': 'keep-alive',
        'access-control-allow-origin': '*',
      });
      const write = (payload: string): boolean => {
        try {
          if (!res.writableEnded) {
            res.write(payload);
            return true;
          }
        } catch {
          /* ignore */
        }
        return false;
      };
      // Announce so the client can render "已连接".
      write(
        'event: hello\n' +
          'data: ' +
          JSON.stringify({ hermes: client.kind, sessions: gateway.activeSessions }) +
          '\n\n',
      );
      const heartbeat = setInterval(() => {
        if (!write(': hb\n\n')) clearInterval(heartbeat);
      }, 15000);
      const client_: ObservabilityClient = {
        write,
        close: () => {
          try {
            res.end();
          } catch {
            /* ignore */
          }
        },
      };
      observers.add(client_);
      req.on('close', () => {
        clearInterval(heartbeat);
        observers.delete(client_);
      });
      return;
    }

    // List / receive Studio submissions (cross-origin bridge from Studio/-biz to DevCenter).
    if (req.method === 'GET' && url.pathname === '/publish/list') {
      sendJson(res, 200, { items: publishStore.list() });
      return;
    }
    // --- Schema Service (S-14) -----------------------------------------
    // GET  /schemas               list every stored schema
    // GET  /schemas/:id           fetch one
    // POST /schemas               { label?, source?, page }
    // DELETE /schemas/:id         remove
    if (req.method === 'GET' && url.pathname === '/schemas') {
      sendJson(res, 200, { items: schemaStore.list() });
      return;
    }
    if (req.method === 'GET' && url.pathname.startsWith('/schemas/')) {
      const id = decodeURIComponent(url.pathname.slice('/schemas/'.length));
      const rec = schemaStore.find(id);
      if (!rec) {
        sendJson(res, 404, { error: 'not found' });
        return;
      }
      sendJson(res, 200, { item: rec });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/schemas') {
      let raw = '';
      req.on('data', (c) => {
        raw += c;
        if (raw.length > 1_000_000) req.destroy();
      });
      req.on('end', () => {
        try {
          const body = JSON.parse(raw || '{}') as {
            label?: string;
            source?: 'studio' | 'studio-biz' | 'cli' | 'other';
            page?: unknown;
          };
          if (!body.page) {
            sendJson(res, 400, { error: 'page required' });
            return;
          }
          const rec = schemaStore.save({
            page: body.page,
            ...(body.label !== undefined ? { label: body.label } : {}),
            ...(body.source !== undefined ? { source: body.source } : {}),
          });
          usageStore.record('publish');
          sendJson(res, 200, { ok: true, item: rec });
        } catch {
          sendJson(res, 400, { error: 'invalid json' });
        }
      });
      return;
    }
    if (req.method === 'DELETE' && url.pathname.startsWith('/schemas/')) {
      const id = decodeURIComponent(url.pathname.slice('/schemas/'.length));
      const r = schemaStore.remove(id);
      if (!r.ok) {
        sendJson(res, 404, r);
        return;
      }
      sendJson(res, 200, r);
      return;
    }
    // --- Usage trend (M-04) --------------------------------------------
    // GET /usage/trend?range=24h|7d|30d
    //   -> { range, buckets: [{label, startedAt, total, counts}], total }
    if (req.method === 'GET' && url.pathname === '/usage/trend') {
      const raw = (url.searchParams.get('range') || '30d').toLowerCase();
      const range: UsageRange = raw === '24h' || raw === '7d' || raw === '30d' ? raw : '30d';
      sendJson(res, 200, usageStore.snapshot(range));
      return;
    }
    // --- Dev Override (S-16 + E-06) -------------------------------------
    // GET /dev-override                    — list registered overrides
    // GET /dev-override/:id                — fetch single by id
    // POST /dev-override                   — register/update (idempotent by component)
    // DELETE /dev-override/:id             — remove
    if (req.method === 'GET' && url.pathname === '/dev-override') {
      sendJson(res, 200, { items: overrideStore.list() });
      return;
    }
    if (req.method === 'GET' && url.pathname.startsWith('/dev-override/')) {
      const id = decodeURIComponent(url.pathname.slice('/dev-override/'.length));
      const rec = overrideStore.find(id);
      if (!rec) {
        sendJson(res, 404, { error: 'not found' });
        return;
      }
      sendJson(res, 200, { item: rec });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/dev-override') {
      let raw = '';
      req.on('data', (c) => {
        raw += c;
        if (raw.length > 500_000) req.destroy();
      });
      req.on('end', () => {
        try {
          const body = JSON.parse(raw || '{}') as {
            component?: string;
            local?: string;
            version?: string;
            by?: string;
          };
          if (!body.component || typeof body.component !== 'string') {
            sendJson(res, 400, { error: 'component required' });
            return;
          }
          if (!body.local || typeof body.local !== 'string') {
            sendJson(res, 400, { error: 'local (remoteEntry) required' });
            return;
          }
          const rec = overrideStore.register(body.component, body.local, {
            ...(body.version !== undefined ? { version: body.version } : {}),
            ...(body.by !== undefined ? { by: body.by } : {}),
          });
          sendJson(res, 200, { ok: true, item: rec });
        } catch {
          sendJson(res, 400, { error: 'invalid json' });
        }
      });
      return;
    }
    if (req.method === 'DELETE' && url.pathname.startsWith('/dev-override/')) {
      const id = decodeURIComponent(url.pathname.slice('/dev-override/'.length));
      const r = overrideStore.remove(id);
      if (!r.ok) {
        sendJson(res, 404, r);
        return;
      }
      sendJson(res, 200, r);
      return;
    }
    // --- Registry HTTP (P-15) --------------------------------------------
    // List everything the in-memory manifest provider knows about, and
    // resolve a specific `name@versionRange` pair. Real deployments would
    // point admin / dev-override CLIs at this endpoint.
    if (req.method === 'GET' && url.pathname === '/registry/manifests') {
      const provider = replayRegistry.provider as unknown as {
        list?: () => unknown[];
      };
      const listed = typeof provider.list === 'function' ? provider.list() : [];
      sendJson(res, 200, { items: listed });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/registry/resolve') {
      const name = url.searchParams.get('name');
      const range = url.searchParams.get('versionRange') ?? '*';
      if (!name) {
        sendJson(res, 400, { error: 'name required' });
        return;
      }
      void (async () => {
        try {
          const resolved = await replayRegistry.resolve(`${name}@${range}`);
          // Dev-override winner: if a local remoteEntry is registered for
          // this component, layer it on top so hosts (or sdk-card-loader)
          // see the local URL first while keeping the manifest metadata.
          const override = overrideStore.findByComponent(name);
          if (override) {
            const rBase = resolved as { manifest?: Record<string, unknown> };
            const base = rBase.manifest ?? {};
            sendJson(res, 200, {
              ok: true,
              manifest: { ...resolved, override: { ...override, remoteEntry: override.local } },
              overridden: {
                remoteEntry: override.local,
                original: (base as { remoteEntry?: unknown }).remoteEntry,
                by: override.by,
                at: override.updatedAt,
              },
            });
            return;
          }
          sendJson(res, 200, { ok: true, manifest: resolved });
        } catch (e) {
          sendJson(res, 404, { ok: false, error: (e as Error).message });
        }
      })();
      return;
    }
    // --- Conversations (A02-15) --------------------------------------
    if (req.method === 'GET' && url.pathname === '/conversations') {
      const items = conversationStore
        .list()
        .map(({ id, title, createdAt, updatedAt, messages }) => ({
          id,
          title,
          createdAt,
          updatedAt,
          messageCount: messages.length,
        }));
      sendJson(res, 200, { items });
      return;
    }
    if (req.method === 'GET' && url.pathname.startsWith('/conversations/')) {
      const id = decodeURIComponent(url.pathname.slice('/conversations/'.length));
      const rec = conversationStore.get(id);
      if (!rec) {
        sendJson(res, 404, { error: 'not found' });
        return;
      }
      sendJson(res, 200, { item: rec });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/conversations') {
      let raw = '';
      req.on('data', (c) => {
        raw += c;
        if (raw.length > 2_000_000) req.destroy();
      });
      req.on('end', () => {
        try {
          const body = JSON.parse(raw || '{}') as {
            id?: string;
            title?: string;
            messages?: ConversationRecord['messages'];
          };
          const now = new Date().toISOString();
          const id = body.id ?? `conv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
          const existing = conversationStore.get(id);
          const record: ConversationRecord = {
            id,
            title: body.title ?? existing?.title ?? '未命名对话',
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
            messages: Array.isArray(body.messages) ? body.messages : (existing?.messages ?? []),
          };
          upsertConversation(record);
          sendJson(res, 200, { ok: true, item: record });
        } catch {
          sendJson(res, 400, { error: 'invalid json' });
        }
      });
      return;
    }
    // Fetch a single submission with full history.
    if (req.method === 'GET' && url.pathname.startsWith('/publish/item/')) {
      const id = decodeURIComponent(url.pathname.slice('/publish/item/'.length));
      const item = publishStore.find(id);
      if (!item) {
        sendJson(res, 404, { error: 'not found' });
        return;
      }
      sendJson(res, 200, { item });
      return;
    }
    // Advance a submission through the Review state machine (S-15).
    if (
      req.method === 'POST' &&
      url.pathname.startsWith('/publish/') &&
      url.pathname.endsWith('/transition')
    ) {
      const id = decodeURIComponent(
        url.pathname.slice('/publish/'.length, url.pathname.length - '/transition'.length),
      );
      let raw = '';
      req.on('data', (c) => {
        raw += c;
        if (raw.length > 200_000) req.destroy();
      });
      req.on('end', () => {
        try {
          const body = JSON.parse(raw || '{}') as {
            state?: SubmissionState;
            reason?: string;
          };
          if (!body.state) {
            sendJson(res, 400, { error: 'state required' });
            return;
          }
          const result = publishStore.transition(id, body.state, body.reason);
          if ('error' in result) {
            sendJson(res, 409, { error: result.error });
            return;
          }
          usageStore.record('publish');
          sendJson(res, 200, { ok: true, item: result });
        } catch {
          sendJson(res, 400, { error: 'invalid json' });
        }
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/publish') {
      let raw = '';
      req.on('data', (c) => {
        raw += c;
        if (raw.length > 1_000_000) req.destroy();
      });
      req.on('end', () => {
        try {
          const body = JSON.parse(raw || '{}') as {
            source?: 'studio' | 'studio-biz';
            title?: string;
            env?: 'canary' | 'production' | 'draft';
            page?: { nodes?: unknown[]; layout?: string };
          };
          const source = body.source === 'studio-biz' ? 'studio-biz' : 'studio';
          const page = body.page ?? { nodes: [], layout: 'grid' };
          const nodes = Array.isArray(page.nodes) ? page.nodes.length : 0;
          const entry: Omit<SubmissionEntry, 'id' | 'state' | 'history'> = {
            source,
            submittedAt: new Date().toISOString(),
            nodes,
            page,
          };
          if (page.layout) entry.layout = page.layout;
          if (body.title) entry.title = body.title;
          if (body.env === 'canary' || body.env === 'production' || body.env === 'draft') {
            entry.env = body.env;
          }
          const stored = publishStore.push(entry);
          usageStore.record('publish');
          sendJson(res, 200, { ok: true, item: stored });
        } catch {
          sendJson(res, 400, { error: 'invalid json' });
        }
      });
      return;
    }

    if (replayEnabled && req.method === 'POST' && url.pathname === '/replay') {
      let raw = '';
      req.on('data', (chunk) => {
        raw += chunk;
        if (raw.length > 1_000_000) {
          req.destroy();
        }
      });
      req.on('end', async () => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw || '{}');
        } catch {
          sendJson(res, 400, { error: 'invalid json' });
          return;
        }
        const payload = parsed as {
          nodes?: unknown;
          layout?: unknown;
          page?: { nodes?: unknown; layout?: unknown };
        };
        const page = payload.page ?? payload;
        const argumentsRaw = JSON.stringify({
          nodes: page.nodes ?? [],
          layout: page.layout ?? 'grid',
        });

        const sessions = gateway.listSessions();
        if (sessions.length === 0) {
          sendJson(res, 202, { ok: true, replayed: 0, note: 'no active sessions' });
          return;
        }
        const turnId = `replay_${Date.now()}`;
        const traceId = `trace_replay_${Math.random().toString(36).slice(2, 8)}`;
        let totalRendered = 0;
        for (const session of sessions) {
          const orchestratorSession: OrchestratorSession = {
            sessionId: session.sessionId,
            emit: (input) => session.emit(input as never),
          };
          const result = await handleFluxUiRender({
            session: orchestratorSession,
            argumentsRaw,
            registry: replayRegistry,
            context: { turnId, traceId, toolCallId: `replay_${session.sessionId}` },
          });
          if (result.ok) totalRendered += result.args.nodes.length;
        }
        sendJson(res, 200, {
          ok: true,
          sessions: sessions.length,
          rendered: totalRendered,
          turnId,
          traceId,
        });
      });
      req.on('error', () => {
        try {
          sendJson(res, 500, { error: 'stream error' });
        } catch {
          /* ignore */
        }
      });
      return;
    }

    sendJson(res, 404, { error: 'not found' });
});

gateway = new FluxUIGateway({
  server: httpServer,
  agent: dispatchAgent,
  onClientMessage: dispatchOnMessage,
  onError: (e) => console.error('[gateway]', e),
  onEmit: (event, session) => {
    // Count usage-worthy StreamEvents. `ui.done` is the natural "one card
    // rendered" tick; `text.delta` is just chatter and not counted here.
    const kind = (event as { kind?: string }).kind;
    if (kind === 'ui.done') usageStore.record('render');
    if (observers.size === 0) return;
    const payload =
      'data: ' +
      JSON.stringify({
        sessionId: session.sessionId,
        event,
        ts: new Date().toISOString(),
      }) +
      '\n\n';
    for (const o of observers) {
      const ok = o.write(payload);
      if (!ok) observers.delete(o);
    }
  },
});

httpServer.listen(port, host, () => {
  // eslint-disable-next-line no-console
  console.log(
    `[hermes-flux-gateway] listening on http://${host}:${port} (ws + /healthz${
      replayEnabled ? ' + POST /replay' : ''
    }) hermes=${client.kind}`,
  );
});
httpServer.on('error', (e) => {
  // eslint-disable-next-line no-console
  console.warn('[hermes-flux-gateway] http server error:', (e as Error).message);
});

process.on('SIGTERM', async () => {
  // eslint-disable-next-line no-console
  console.log('[hermes-flux-gateway] shutting down');
  await gateway.close();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  process.exit(0);
});
