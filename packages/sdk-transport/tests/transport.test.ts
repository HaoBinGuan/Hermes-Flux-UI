import { describe, it, expect, beforeEach } from 'vitest';
import {
  CLIENT_KIND,
  EVENT_KIND,
  encodeServerEvent,
  type StreamEvent,
} from '@hermes-flux/protocol';
import {
  FluxUITransport,
  SeqTracker,
  computeBackoff,
  backoffIterator,
  DEFAULT_BACKOFF,
  WS_STATE,
  type WSLike,
  type WSFactory,
  type TransportState,
} from '../src/index.js';

// ============= Mock WebSocket =============
class MockWS implements WSLike {
  static instances: MockWS[] = [];
  readyState: number = WS_STATE.CONNECTING;
  onopen: WSLike['onopen'] = null;
  onmessage: WSLike['onmessage'] = null;
  onerror: WSLike['onerror'] = null;
  onclose: WSLike['onclose'] = null;
  sent: string[] = [];

  constructor(public readonly url: string) {
    MockWS.instances.push(this);
  }

  simulateOpen(): void {
    this.readyState = WS_STATE.OPEN;
    this.onopen?.call(this, {});
  }
  simulateMessage(data: string): void {
    this.onmessage?.call(this, { data });
  }
  simulateClose(reason = 'peer-close', code = 1006): void {
    this.readyState = WS_STATE.CLOSED;
    this.onclose?.call(this, { reason, code });
  }
  send(data: string): void {
    if (this.readyState !== WS_STATE.OPEN) throw new Error('not open');
    this.sent.push(data);
  }
  close(code?: number, reason?: string): void {
    this.readyState = WS_STATE.CLOSED;
    this.onclose?.call(this, { reason: reason ?? '', code: code ?? 1000 });
  }
}

class ManualTimers {
  private id = 0;
  private queue: Array<{ id: number; at: number; fn: () => void }> = [];
  now = 0;

  setTimeout(fn: () => void, ms: number): unknown {
    const id = ++this.id;
    this.queue.push({ id, at: this.now + ms, fn });
    this.queue.sort((a, b) => a.at - b.at);
    return id;
  }
  clearTimeout(handle: unknown): void {
    this.queue = this.queue.filter((q) => q.id !== handle);
  }
  advance(ms: number): void {
    this.now += ms;
    while (this.queue.length && this.queue[0]!.at <= this.now) {
      const next = this.queue.shift()!;
      next.fn();
    }
  }
}

function frame(ev: StreamEvent): string {
  return JSON.stringify(encodeServerEvent(ev));
}

// ============= SeqTracker =============
describe('SeqTracker', () => {
  it('accepts first event with any seq', () => {
    const t = new SeqTracker();
    expect(t.observe(5)).toEqual({ action: 'accept', seq: 5 });
    expect(t.last).toBe(5);
    expect(t.processed).toBe(1);
  });

  it('accepts monotonic seq', () => {
    const t = new SeqTracker();
    t.observe(0);
    expect(t.observe(1).action).toBe('accept');
    expect(t.observe(2).action).toBe('accept');
  });

  it('detects gap', () => {
    const t = new SeqTracker();
    t.observe(0);
    const d = t.observe(3);
    expect(d.action).toBe('gap');
    if (d.action === 'gap') expect(d.expectedSeq).toBe(1);
  });

  it('detects duplicate', () => {
    const t = new SeqTracker();
    t.observe(5);
    const d = t.observe(5);
    expect(d.action).toBe('duplicate');
  });

  it('reset clears state', () => {
    const t = new SeqTracker();
    t.observe(9);
    t.reset();
    expect(t.last).toBe(-1);
    expect(t.processed).toBe(0);
  });

  it('rejects malformed seq', () => {
    const t = new SeqTracker();
    expect(t.observe(-1).action).toBe('duplicate');
    expect(t.observe(1.5).action).toBe('duplicate');
    expect(t.observe(NaN).action).toBe('duplicate');
  });

  it('forceAdvance moves pointer forward only', () => {
    const t = new SeqTracker();
    t.observe(0);
    t.forceAdvance(10);
    expect(t.last).toBe(10);
    t.forceAdvance(5);
    expect(t.last).toBe(10);
  });
});

// ============= Backoff =============
describe('backoff', () => {
  it('grows exponentially', () => {
    const rand = () => 0.5;
    expect(computeBackoff(0, DEFAULT_BACKOFF, rand)).toBe(500);
    expect(computeBackoff(1, DEFAULT_BACKOFF, rand)).toBe(1000);
    expect(computeBackoff(2, DEFAULT_BACKOFF, rand)).toBe(2000);
    expect(computeBackoff(3, DEFAULT_BACKOFF, rand)).toBe(4000);
  });

  it('caps at max', () => {
    const rand = () => 0.5;
    expect(computeBackoff(100, DEFAULT_BACKOFF, rand)).toBe(DEFAULT_BACKOFF.max);
  });

  it('applies jitter deterministically', () => {
    const opts = { min: 1000, max: 10000, factor: 2, jitter: 0.2 };
    expect(computeBackoff(0, opts, () => 0)).toBe(800);
    expect(computeBackoff(0, opts, () => 1)).toBe(1200);
  });

  it('handles negative or non-finite attempts', () => {
    const rand = () => 0.5;
    expect(computeBackoff(-5, DEFAULT_BACKOFF, rand)).toBe(500);
    expect(computeBackoff(Number.NaN, DEFAULT_BACKOFF, rand)).toBe(500);
  });

  it('iterator yields successive delays', () => {
    const rand = () => 0.5;
    const gen = backoffIterator(DEFAULT_BACKOFF, rand);
    expect(gen.next().value).toBe(500);
    expect(gen.next().value).toBe(1000);
    expect(gen.next().value).toBe(2000);
  });
});

// ============= Transport =============
describe('FluxUITransport', () => {
  let received: StreamEvent[];
  let state: TransportState[];
  let errors: Error[];
  let timers: ManualTimers;
  let factory: WSFactory;

  beforeEach(() => {
    MockWS.instances = [];
    received = [];
    state = [];
    errors = [];
    timers = new ManualTimers();
    factory = (url) => new MockWS(url);
  });

  function makeTransport(overrides: Record<string, unknown> = {}): FluxUITransport {
    return new FluxUITransport(
      {
        url: 'ws://localhost/flux',
        wsFactory: factory,
        onEvent: (e) => received.push(e),
        onStateChange: (s) => state.push(s),
        onError: (e) => errors.push(e),
        ackEvery: 3,
        ackFlushMs: 500,
        idleTimeoutMs: 10000,
        backoff: { min: 100, max: 1000, factor: 2, jitter: 0 },
        ...overrides,
      },
      timers,
      () => 0.5,
    );
  }

  it('opens, receives events, and delivers them in order', () => {
    const t = makeTransport();
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    expect(t.currentState).toBe('open');

    ws.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 0, ts: new Date().toISOString() }));
    ws.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 1, ts: new Date().toISOString() }));
    expect(received).toHaveLength(2);
    expect(t.lastSeq).toBe(1);
  });

  it('drops duplicate events (replay after resume)', () => {
    const t = makeTransport();
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    ws.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 0, ts: new Date().toISOString() }));
    ws.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 0, ts: new Date().toISOString() }));
    expect(received).toHaveLength(1);
  });

  it('detects gap and sends client.resume', () => {
    const t = makeTransport();
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    ws.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 0, ts: new Date().toISOString() }));
    ws.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 5, ts: new Date().toISOString() }));

    expect(received).toHaveLength(1);
    const sent = ws.sent.map((s) => JSON.parse(s) as { message: { kind: string; lastSeq?: number } });
    const resumes = sent.filter((m) => m.message.kind === CLIENT_KIND.Resume);
    expect(resumes.length).toBeGreaterThan(0);
    expect(resumes[0]!.message.lastSeq).toBe(0);
  });

  it('flushes ack every N events', () => {
    const t = makeTransport({ ackEvery: 2 });
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    ws.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 0, ts: new Date().toISOString() }));
    ws.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 1, ts: new Date().toISOString() }));
    const acks = ws.sent
      .map((s) => JSON.parse(s) as { message: { kind: string; seq?: number } })
      .filter((m) => m.message.kind === CLIENT_KIND.Ack);
    expect(acks.length).toBe(1);
    expect(acks[0]!.message.seq).toBe(1);
  });

  it('flushes ack on timer if count not reached', () => {
    const t = makeTransport({ ackEvery: 100, ackFlushMs: 200 });
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    ws.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 0, ts: new Date().toISOString() }));
    timers.advance(200);
    const acks = ws.sent
      .map((s) => JSON.parse(s) as { message: { kind: string } })
      .filter((m) => m.message.kind === CLIENT_KIND.Ack);
    expect(acks.length).toBe(1);
  });

  it('reconnects after close and requests resume', () => {
    const t = makeTransport();
    t.open();
    const ws1 = MockWS.instances[0]!;
    ws1.simulateOpen();
    ws1.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 0, ts: new Date().toISOString() }));
    ws1.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 1, ts: new Date().toISOString() }));

    ws1.simulateClose();
    expect(t.currentState).toBe('reconnecting');

    timers.advance(200); // enough for first backoff (100ms with jitter=0)
    expect(MockWS.instances).toHaveLength(2);

    const ws2 = MockWS.instances[1]!;
    ws2.simulateOpen();
    const resumes = ws2.sent
      .map((s) => JSON.parse(s) as { message: { kind: string; lastSeq?: number } })
      .filter((m) => m.message.kind === CLIENT_KIND.Resume);
    expect(resumes.length).toBe(1);
    expect(resumes[0]!.message.lastSeq).toBe(1);
    expect(t.currentState).toBe('open');
  });

  it('does not reconnect after user close', () => {
    const t = makeTransport();
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    t.close();
    expect(t.currentState).toBe('closed');
    timers.advance(10_000);
    expect(MockWS.instances).toHaveLength(1);
  });

  it('gives up after maxRetries', () => {
    const t = makeTransport({ maxRetries: 2 });
    t.open();
    // Trigger enough failures to exceed maxRetries.
    // Attempts: 1 (fail), 2 (fail), 3 (fail) → attempt > maxRetries → failed
    for (let i = 0; i < 4; i++) {
      const ws = MockWS.instances.at(-1);
      if (!ws) break;
      ws.simulateOpen();
      ws.simulateClose();
      timers.advance(5000);
      if (t.currentState === 'failed') break;
    }
    expect(t.currentState).toBe('failed');
  });

  it('emits error and skips invalid JSON frames', () => {
    const t = makeTransport();
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    ws.simulateMessage('not-json{');
    expect(errors.length).toBeGreaterThan(0);
    expect(received).toHaveLength(0);
    // Transport survives; next valid frame still processed.
    ws.simulateMessage(frame({ kind: EVENT_KIND.Heartbeat, seq: 0, ts: new Date().toISOString() }));
    expect(received).toHaveLength(1);
  });

  it('emits error on schema-invalid event', () => {
    const t = makeTransport();
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    ws.simulateMessage(
      JSON.stringify({ protocol: 'flux-ui-stream.v1', stream: 'server-to-client', event: { kind: 'ninja' } }),
    );
    expect(errors.length).toBeGreaterThan(0);
    expect(received).toHaveLength(0);
  });

  it('sendAgentEvent emits a client.agent-event frame', () => {
    const t = makeTransport();
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    t.sendAgentEvent('drilldown', { region: 'east' }, 'card_1');
    const parsed = ws.sent.map((s) => JSON.parse(s) as { message: { kind: string; name?: string; id?: string } });
    const evs = parsed.filter((m) => m.message.kind === CLIENT_KIND.AgentEvent);
    expect(evs.length).toBe(1);
    expect(evs[0]!.message.name).toBe('drilldown');
    expect(evs[0]!.message.id).toBe('card_1');
  });

  it('cancel emits client.cancel', () => {
    const t = makeTransport();
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    t.cancel();
    const cancels = ws.sent
      .map((s) => JSON.parse(s) as { message: { kind: string } })
      .filter((m) => m.message.kind === CLIENT_KIND.Cancel);
    expect(cancels.length).toBe(1);
  });

  it('idle timeout forces reconnect', () => {
    const t = makeTransport({ idleTimeoutMs: 500 });
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    timers.advance(600);
    expect(errors.some((e) => e.message === 'idle-timeout')).toBe(true);
  });

  it('sessionId auto-generated', () => {
    const t = makeTransport();
    expect(t.sessionId).toMatch(/^sess_/);
  });

  it('emits state transitions', () => {
    const t = makeTransport();
    t.open();
    const ws = MockWS.instances[0]!;
    ws.simulateOpen();
    expect(state).toContain('connecting');
    expect(state).toContain('open');
  });

  it('is idempotent for open()', () => {
    const t = makeTransport();
    t.open();
    t.open();
    expect(MockWS.instances).toHaveLength(1);
  });
});
