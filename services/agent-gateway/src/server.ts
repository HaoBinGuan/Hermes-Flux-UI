import { WebSocketServer, WebSocket, type ServerOptions } from 'ws';
import type { IncomingMessage } from 'node:http';
import { EVENT_KIND, type ClientMessage } from '@hermes-flux/protocol';
import { AgentSession, type SessionSink } from './session.js';

export type AgentHandler = (session: AgentSession, req: IncomingMessage) => void | Promise<void>;
export type ClientMessageHandler = (session: AgentSession, msg: ClientMessage) => void;

/** Callback fired whenever any session emits an event; used for observability sinks (Observatory SSE, replay recorders). */
export type ObserverHook = (event: import('@hermes-flux/protocol').StreamEvent, session: AgentSession) => void;

export interface GatewayOptions extends Omit<ServerOptions, 'noServer'> {
  agent: AgentHandler;
  onClientMessage?: ClientMessageHandler;
  onError?: (err: Error) => void;
  /** Buffer size for each session. */
  bufferCap?: number;
  /** Observation hook invoked for every event pushed to any client. */
  onEmit?: ObserverHook;
}

/**
 * Minimal websocket gateway that spawns an AgentSession per connection
 * and delegates business logic to the supplied `agent` handler.
 */
export class FluxUIGateway {
  readonly wss: WebSocketServer;
  readonly ready: Promise<void>;
  private sessions = new Set<AgentSession>();

  constructor(private readonly opts: GatewayOptions) {
    const { agent, onClientMessage, onError, bufferCap, ...serverOpts } = opts;
    void agent;
    void onClientMessage;
    void onError;
    void bufferCap;
    this.wss = new WebSocketServer(serverOpts);
    this.ready = new Promise<void>((resolve, reject) => {
      if (this.wss.address()) {
        resolve();
        return;
      }
      this.wss.once('listening', () => resolve());
      this.wss.once('error', (err) => reject(err));
    });
    this.wss.on('connection', (ws, req) => this.onConnection(ws, req));
    this.wss.on('error', (e) => this.opts.onError?.(e));
  }

  get activeSessions(): number {
    return this.sessions.size;
  }

  /** Iterate all open sessions. Used by dev-only endpoints (e.g. /replay). */
  listSessions(): AgentSession[] {
    return [...this.sessions];
  }

  private onConnection(ws: WebSocket, req: IncomingMessage): void {
    const sessionId = extractSessionId(req.url) ?? `sess_${Math.random().toString(36).slice(2, 10)}`;
    const observer = this.opts.onEmit;
    let sessionRef: AgentSession | null = null;
    const sink: SessionSink = {
      send: (payload) => {
        if (ws.readyState === ws.OPEN) ws.send(payload);
        if (observer && sessionRef) {
          try {
            const parsed = JSON.parse(payload) as { event?: import('@hermes-flux/protocol').StreamEvent };
            if (parsed.event) observer(parsed.event, sessionRef);
          } catch {
            /* ignore malformed frames */
          }
        }
      },
      close: (code, reason) => ws.close(code, reason),
    };
    const session = new AgentSession(sessionId, sink, { bufferCap: this.opts.bufferCap ?? 128 });
    sessionRef = session;
    this.sessions.add(session);

    // Emit session.open first.
    try {
      session.emit({
        kind: EVENT_KIND.SessionOpen,
        sessionId,
        agentId: this.opts.agent.name || 'anonymous',
      });
    } catch (e) {
      this.opts.onError?.(e as Error);
    }

    ws.on('message', (data) => {
      const raw = typeof data === 'string' ? data : data.toString('utf8');
      const msg = session.handleClientRaw(raw);
      if (msg) this.opts.onClientMessage?.(session, msg);
    });
    ws.on('close', () => {
      this.sessions.delete(session);
    });
    ws.on('error', (e) => this.opts.onError?.(e as Error));

    Promise.resolve(this.opts.agent(session, req)).catch((e) => this.opts.onError?.(e as Error));
  }

  async close(): Promise<void> {
    for (const s of this.sessions) {
      try {
        s.close();
      } catch {
        /* ignore */
      }
    }
    this.sessions.clear();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
  }
}

function extractSessionId(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const q = url.split('?')[1];
  if (!q) return undefined;
  const params = new URLSearchParams(q);
  return params.get('session') ?? undefined;
}
