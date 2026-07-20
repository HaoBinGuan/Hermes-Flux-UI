import { describe, it, expect } from 'vitest';
import WebSocket from 'ws';
import {
  CLIENT_KIND,
  EVENT_KIND,
  encodeClientMessage,
  serializeClientEnvelope,
  parseFrame,
} from '@hermes-flux/protocol';
import { AgentSession, FluxUIGateway, salesDashboardAgent, type SessionSink } from '../src/index.js';

function memorySink(sent: string[]): SessionSink {
  return {
    send: (p) => sent.push(p),
    close: () => {},
  };
}

describe('AgentSession', () => {
  it('assigns monotonic seq numbers', () => {
    const sent: string[] = [];
    const s = new AgentSession('sid', memorySink(sent));
    s.emit({ kind: EVENT_KIND.Heartbeat });
    s.emit({ kind: EVENT_KIND.Heartbeat });
    const parsed = sent.map((p) => JSON.parse(p) as { event: { seq: number } });
    expect(parsed.map((p) => p.event.seq)).toEqual([0, 1]);
  });

  it('buffers recent events and resumes', () => {
    const sent: string[] = [];
    const s = new AgentSession('sid', memorySink(sent), { bufferCap: 10 });
    s.emit({ kind: EVENT_KIND.Heartbeat });
    s.emit({ kind: EVENT_KIND.Heartbeat });
    s.emit({ kind: EVENT_KIND.Heartbeat });
    sent.length = 0;
    s.handleClient({ kind: CLIENT_KIND.Resume, sessionId: 'sid', lastSeq: 0 });
    expect(sent).toHaveLength(2);
  });

  it('purges acked events from buffer', () => {
    const sent: string[] = [];
    const s = new AgentSession('sid', memorySink(sent));
    s.emit({ kind: EVENT_KIND.Heartbeat });
    s.emit({ kind: EVENT_KIND.Heartbeat });
    s.handleClient({ kind: CLIENT_KIND.Ack, seq: 1 });
    sent.length = 0;
    s.handleClient({ kind: CLIENT_KIND.Resume, sessionId: 'sid', lastSeq: -1 });
    expect(sent).toHaveLength(0);
  });

  it('marks cancelled on client.cancel', () => {
    const s = new AgentSession('sid', memorySink([]));
    expect(s.isCancelled).toBe(false);
    s.handleClient({ kind: CLIENT_KIND.Cancel });
    expect(s.isCancelled).toBe(true);
  });

  it('passes agent-event through', () => {
    const s = new AgentSession('sid', memorySink([]));
    const out = s.handleClient({ kind: CLIENT_KIND.AgentEvent, name: 'x', payload: {} });
    expect(out.kind).toBe(CLIENT_KIND.AgentEvent);
  });

  it('handles duplicate ack idempotently', () => {
    const s = new AgentSession('sid', memorySink([]));
    s.emit({ kind: EVENT_KIND.Heartbeat });
    s.handleClient({ kind: CLIENT_KIND.Ack, seq: 0 });
    s.handleClient({ kind: CLIENT_KIND.Ack, seq: 0 });
  });

  it('handleClientRaw parses valid frame', () => {
    const s = new AgentSession('sid', memorySink([]));
    const raw = serializeClientEnvelope(encodeClientMessage({ kind: CLIENT_KIND.Cancel }));
    const parsed = s.handleClientRaw(raw);
    expect(parsed?.kind).toBe(CLIENT_KIND.Cancel);
  });

  it('handleClientRaw returns null on invalid frame', () => {
    const s = new AgentSession('sid', memorySink([]));
    expect(s.handleClientRaw('not-json')).toBeNull();
  });

  it('handleClientRaw returns null on wrong direction', () => {
    const s = new AgentSession('sid', memorySink([]));
    const raw = JSON.stringify({
      protocol: 'flux-ui-stream.v1',
      stream: 'server-to-client',
      event: { kind: EVENT_KIND.Heartbeat, seq: 0, ts: new Date().toISOString() },
    });
    expect(s.handleClientRaw(raw)).toBeNull();
  });

  it('close emits session.close and marks closed', () => {
    const sent: string[] = [];
    const s = new AgentSession('sid', memorySink(sent));
    s.close('completed');
    expect(s.isClosed).toBe(true);
    const last = JSON.parse(sent.at(-1)!) as { event: { kind: string } };
    expect(last.event.kind).toBe(EVENT_KIND.SessionClose);
  });

  it('emit after close throws', () => {
    const s = new AgentSession('sid', memorySink([]));
    s.close();
    expect(() => s.emit({ kind: EVENT_KIND.Heartbeat })).toThrow();
  });

  it('bufferCap keeps buffer bounded', () => {
    const sent: string[] = [];
    const s = new AgentSession('sid', memorySink(sent), { bufferCap: 2 });
    s.emit({ kind: EVENT_KIND.Heartbeat });
    s.emit({ kind: EVENT_KIND.Heartbeat });
    s.emit({ kind: EVENT_KIND.Heartbeat });
    sent.length = 0;
    s.handleClient({ kind: CLIENT_KIND.Resume, sessionId: 'sid', lastSeq: -1 });
    expect(sent.length).toBeLessThanOrEqual(2);
  });
});

describe('FluxUIGateway (real WebSocket)', () => {
  it('runs salesDashboardAgent and streams events end-to-end', async () => {
    const gateway = new FluxUIGateway({ port: 0, agent: salesDashboardAgent });
    await gateway.ready;
    const port = (gateway.wss.address() as { port: number }).port;
    const received: string[] = [];

    const ws = new WebSocket(`ws://localhost:${port}/flux`);
    ws.on('message', (data) => {
      received.push(data.toString('utf8'));
    });
    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => resolve());
      ws.on('error', reject);
    });

    let closed = false;
    await new Promise<void>((resolve) => {
      ws.on('close', () => {
        closed = true;
        resolve();
      });
    });

    expect(closed).toBe(true);
    const events = received.map((r) => (JSON.parse(r) as { event?: { kind?: string } }).event).filter(Boolean);
    const kinds = events.map((e) => e!.kind);
    expect(kinds).toContain(EVENT_KIND.SessionOpen);
    expect(kinds).toContain(EVENT_KIND.UiStart);
    expect(kinds).toContain(EVENT_KIND.UiPatch);
    expect(kinds).toContain(EVENT_KIND.UiDone);
    expect(kinds).toContain(EVENT_KIND.SessionClose);

    await gateway.close();
  }, 15_000);

  it('accepts client ack via WS', async () => {
    const clientMsgs: string[] = [];
    const gateway = new FluxUIGateway({
      port: 0,
      agent: async (session) => {
        session.emit({ kind: EVENT_KIND.Heartbeat });
        // Keep session open long enough for ack round-trip.
        await new Promise((r) => setTimeout(r, 100));
        session.close();
      },
      onClientMessage: (_s, m) => clientMsgs.push(m.kind),
    });
    await gateway.ready;
    const port = (gateway.wss.address() as { port: number }).port;
    const ws = new WebSocket(`ws://localhost:${port}/flux?session=abc`);
    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => resolve());
      ws.on('error', reject);
    });
    ws.send(serializeClientEnvelope(encodeClientMessage({ kind: CLIENT_KIND.Ack, seq: 0 })));
    await new Promise((r) => setTimeout(r, 200));
    await gateway.close();
    expect(clientMsgs).toContain(CLIENT_KIND.Ack);
  }, 15_000);
});
