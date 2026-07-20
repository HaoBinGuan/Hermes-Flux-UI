import { describe, it, expect } from 'vitest';
import {
  EVENT_KIND,
  validateStreamEvent,
  safeValidateStreamEvent,
  encodeServerEvent,
  decodeServerEnvelope,
  encodeClientMessage,
  decodeClientEnvelope,
  wrapHermes,
  unwrapHermes,
  serializeServerEnvelope,
  parseFrame,
  applyPatchSafe,
  validatePatch,
  parseComponentRef,
  ComponentRefSchema,
  ComponentManifestSchema,
  PROTOCOL_VERSION,
  EnvelopeMismatchError,
  EventValidationError,
  PatchValidationError,
  ProtocolError,
  CLIENT_KIND,
  type UiStartEvent,
  type UiPatchEvent,
  type UiDoneEvent,
  type TextDeltaEvent,
} from '../src/index.js';

const now = () => new Date().toISOString();

describe('constants', () => {
  it('PROTOCOL_VERSION is stable', () => {
    expect(PROTOCOL_VERSION).toBe('flux-ui-stream.v1');
  });
  it('EVENT_KIND has all required kinds', () => {
    expect(EVENT_KIND.UiStart).toBe('ui.start');
    expect(EVENT_KIND.UiPatch).toBe('ui.patch');
    expect(EVENT_KIND.UiDone).toBe('ui.done');
    expect(EVENT_KIND.TextDelta).toBe('text.delta');
  });
});

describe('validateStreamEvent · happy paths', () => {
  it('accepts session.open', () => {
    const e = validateStreamEvent({
      kind: EVENT_KIND.SessionOpen,
      seq: 0,
      ts: now(),
      sessionId: 'sess-1',
      agentId: 'agent-x',
    });
    expect(e.kind).toBe(EVENT_KIND.SessionOpen);
  });

  it('accepts text.delta', () => {
    const e = validateStreamEvent({
      kind: EVENT_KIND.TextDelta,
      seq: 1,
      ts: now(),
      text: 'hello',
    }) as TextDeltaEvent;
    expect(e.text).toBe('hello');
  });

  it('accepts ui.start with component ref', () => {
    const e = validateStreamEvent({
      kind: EVENT_KIND.UiStart,
      seq: 2,
      ts: now(),
      id: 'card_1',
      component: 'sales.metric-card@^1.0.0',
      props: { title: 'Sales', value: 100 },
    }) as UiStartEvent;
    expect(e.component).toBe('sales.metric-card@^1.0.0');
  });

  it('accepts ui.patch with valid JSON Patch', () => {
    const e = validateStreamEvent({
      kind: EVENT_KIND.UiPatch,
      seq: 3,
      ts: now(),
      id: 'card_1',
      patch: [{ op: 'replace', path: '/props/value', value: 200 }],
    }) as UiPatchEvent;
    expect(e.patch).toHaveLength(1);
  });

  it('accepts ui.done', () => {
    const e = validateStreamEvent({
      kind: EVENT_KIND.UiDone,
      seq: 4,
      ts: now(),
      id: 'card_1',
      metrics: { renderedInMs: 42, patchCount: 3 },
    }) as UiDoneEvent;
    expect(e.metrics?.renderedInMs).toBe(42);
  });

  it('accepts tool.start / tool.result / tool.error', () => {
    for (const kind of [EVENT_KIND.ToolStart, EVENT_KIND.ToolResult, EVENT_KIND.ToolError]) {
      const base = { kind, seq: 5, ts: now(), id: 'card_1', tool: 'foo.bar' };
      const extra =
        kind === EVENT_KIND.ToolResult
          ? { ok: true }
          : kind === EVENT_KIND.ToolError
            ? { code: 'X', message: 'y' }
            : {};
      const e = validateStreamEvent({ ...base, ...extra });
      expect(e.kind).toBe(kind);
    }
  });

  it('accepts heartbeat and error', () => {
    expect(validateStreamEvent({ kind: EVENT_KIND.Heartbeat, seq: 9, ts: now() }).kind).toBe(EVENT_KIND.Heartbeat);
    expect(
      validateStreamEvent({ kind: EVENT_KIND.Error, seq: 10, ts: now(), code: 'X', message: 'y', fatal: true }).kind,
    ).toBe(EVENT_KIND.Error);
  });
});

describe('validateStreamEvent · failures', () => {
  it('throws on unknown kind', () => {
    expect(() => validateStreamEvent({ kind: 'nope', seq: 0, ts: now() })).toThrow(EventValidationError);
  });

  it('throws on negative seq', () => {
    expect(() =>
      validateStreamEvent({ kind: EVENT_KIND.Heartbeat, seq: -1, ts: now() }),
    ).toThrow(EventValidationError);
  });

  it('throws on non-datetime ts', () => {
    expect(() =>
      validateStreamEvent({ kind: EVENT_KIND.Heartbeat, seq: 0, ts: 'not-a-date' }),
    ).toThrow(EventValidationError);
  });

  it('safeValidateStreamEvent returns ok:false without throwing', () => {
    const r = safeValidateStreamEvent({ kind: 'nope' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBeInstanceOf(EventValidationError);
  });
});

describe('envelope encode/decode', () => {
  it('encodes and decodes a server event symmetrically', () => {
    const ev = validateStreamEvent({
      kind: EVENT_KIND.UiStart,
      seq: 0,
      ts: now(),
      id: 'c1',
      component: 'sales.metric-card@^1.0.0',
      props: {},
    });
    const env = encodeServerEvent(ev);
    expect(env.protocol).toBe(PROTOCOL_VERSION);
    const s = serializeServerEnvelope(env);
    const parsed = decodeServerEnvelope(parseFrame(s));
    expect(parsed.event.kind).toBe(EVENT_KIND.UiStart);
  });

  it('rejects a mismatched protocol', () => {
    expect(() =>
      decodeServerEnvelope({ protocol: 'wrong.v0', stream: 'server-to-client', event: {} }),
    ).toThrow(EnvelopeMismatchError);
  });

  it('rejects invalid JSON', () => {
    expect(() => parseFrame('not-json{')).toThrow(EnvelopeMismatchError);
  });

  it('encodes and decodes client ack', () => {
    const env = encodeClientMessage({ kind: CLIENT_KIND.Ack, seq: 5, sessionId: 's' });
    const round = decodeClientEnvelope(env);
    expect(round.message.kind).toBe(CLIENT_KIND.Ack);
  });

  it('encodes and decodes client resume + cancel + agent-event', () => {
    const resume = decodeClientEnvelope(
      encodeClientMessage({ kind: CLIENT_KIND.Resume, sessionId: 's', lastSeq: 42 }),
    );
    expect(resume.message.kind).toBe(CLIENT_KIND.Resume);

    const cancel = decodeClientEnvelope(encodeClientMessage({ kind: CLIENT_KIND.Cancel, sessionId: 's' }));
    expect(cancel.message.kind).toBe(CLIENT_KIND.Cancel);

    const agent = decodeClientEnvelope(
      encodeClientMessage({ kind: CLIENT_KIND.AgentEvent, sessionId: 's', name: 'drilldown', payload: { x: 1 } }),
    );
    expect(agent.message.kind).toBe(CLIENT_KIND.AgentEvent);
  });
});

describe('hermes framework wrapping', () => {
  it('wraps and unwraps transparently', () => {
    const inner = { protocol: PROTOCOL_VERSION, stream: 'server-to-client', event: { kind: 'heartbeat', seq: 0, ts: now() } };
    const framed = wrapHermes(inner, 'hermes-1');
    expect(framed.v).toBe(1);
    expect(framed.session).toBe('hermes-1');
    const back = unwrapHermes(framed);
    expect(back).toEqual(inner);
  });

  it('unwrapHermes passes through non-hermes payloads', () => {
    const raw = { protocol: PROTOCOL_VERSION };
    expect(unwrapHermes(raw)).toBe(raw);
  });

  it('decodeServerEnvelope accepts hermes-wrapped frames', () => {
    const ev = { kind: EVENT_KIND.Heartbeat, seq: 0, ts: now() };
    const framed = wrapHermes(encodeServerEvent(ev), 'hermes-2');
    const back = decodeServerEnvelope(framed);
    expect(back.event.kind).toBe(EVENT_KIND.Heartbeat);
  });
});

describe('JSON Patch', () => {
  it('validates a well-formed patch', () => {
    const p = validatePatch([{ op: 'replace', path: '/a', value: 1 }]);
    expect(p).toHaveLength(1);
  });

  it('rejects empty patch', () => {
    expect(() => validatePatch([])).toThrow(PatchValidationError);
  });

  it('rejects unknown op', () => {
    expect(() => validatePatch([{ op: 'ninja', path: '/a' }])).toThrow(PatchValidationError);
  });

  it('applies patch immutably', () => {
    const target = { a: 1, b: { c: 2 } };
    const out = applyPatchSafe(target, validatePatch([{ op: 'replace', path: '/b/c', value: 42 }]));
    expect(out.b.c).toBe(42);
    expect(target.b.c).toBe(2); // original unchanged
  });

  it('throws on invalid path', () => {
    const target = { a: 1 };
    expect(() =>
      applyPatchSafe(target, validatePatch([{ op: 'replace', path: '/nope/deep', value: 1 }])),
    ).toThrow(PatchValidationError);
  });
});

describe('registry helpers', () => {
  it('validates a well-formed component ref', () => {
    expect(ComponentRefSchema.safeParse('sales.metric-card@^1.0.0').success).toBe(true);
    expect(ComponentRefSchema.safeParse('chart.trend-line@~2.1.0').success).toBe(true);
    expect(ComponentRefSchema.safeParse('fin.recon-card@1.0.0-rc.1').success).toBe(true);
  });

  it('rejects malformed refs', () => {
    expect(ComponentRefSchema.safeParse('nope').success).toBe(false);
    expect(ComponentRefSchema.safeParse('a@1.0').success).toBe(false);
    expect(ComponentRefSchema.safeParse('a.b@1').success).toBe(false);
  });

  it('parseComponentRef splits name/range', () => {
    const r = parseComponentRef('sales.metric-card@^1.0.0');
    expect(r).toEqual({ name: 'sales.metric-card', range: '^1.0.0' });
  });

  it('validates manifest', () => {
    const m = ComponentManifestSchema.parse({
      name: 'sales.metric-card',
      version: '1.0.3',
      remoteEntry: 'https://cdn.example.com/remoteEntry.js',
      exposed: './Component',
      shared: { react: '^18.0.0' },
      propsSchema: {},
    });
    expect(m.name).toBe('sales.metric-card');
  });
});

describe('errors hierarchy', () => {
  it('EnvelopeMismatchError extends ProtocolError', () => {
    const e = new EnvelopeMismatchError('x', 'y');
    expect(e).toBeInstanceOf(ProtocolError);
    expect(e.code).toBe('ENVELOPE_MISMATCH');
  });
});

describe('branch coverage · edge cases', () => {
  it('decodeClientEnvelope throws on bad payload', () => {
    expect(() => decodeClientEnvelope({ protocol: 'wrong', stream: 'client-to-server', message: {} })).toThrow(
      EnvelopeMismatchError,
    );
  });

  it('decodeClientEnvelope throws on empty payload', () => {
    expect(() => decodeClientEnvelope({})).toThrow(EnvelopeMismatchError);
  });

  it('wrapHermes works without sessionId', () => {
    const framed = wrapHermes({ foo: 1 });
    expect(framed.session).toBeUndefined();
    expect(framed.v).toBe(1);
  });

  it('unwrapHermes returns null unchanged', () => {
    expect(unwrapHermes(null)).toBeNull();
  });

  it('unwrapHermes returns primitives unchanged', () => {
    expect(unwrapHermes(42)).toBe(42);
    expect(unwrapHermes('str')).toBe('str');
  });

  it('safeValidateStreamEvent extracts kind from object shape', () => {
    const r = safeValidateStreamEvent({ kind: 'x.y', seq: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain('x.y');
  });

  it('safeValidateStreamEvent handles non-object input', () => {
    const r = safeValidateStreamEvent(null);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain('unknown');
  });

  it('validateStreamEvent handles non-object input', () => {
    expect(() => validateStreamEvent(null)).toThrow(EventValidationError);
    expect(() => validateStreamEvent(undefined)).toThrow(EventValidationError);
    expect(() => validateStreamEvent(42)).toThrow(EventValidationError);
  });

  it('parseComponentRef returns null for malformed refs', () => {
    expect(parseComponentRef('no-at-sign')).toBeNull();
    expect(parseComponentRef('@only-range')).toBeNull();
    expect(parseComponentRef('no-range@')).toBeNull();
  });

  it('applyPatchSafe surfaces non-Error thrown values', () => {
    // Trigger patch failure via `test` op mismatch which throws
    const target = { a: 1 };
    const bad = validatePatch([{ op: 'test', path: '/a', value: 999 }]);
    expect(() => applyPatchSafe(target, bad)).toThrow(PatchValidationError);
  });

  it('decodeServerEnvelope throws when protocol matches but event is invalid', () => {
    expect(() =>
      decodeServerEnvelope({
        protocol: PROTOCOL_VERSION,
        stream: 'server-to-client',
        event: { kind: 'nope', seq: 0, ts: 'bad-ts' },
      }),
    ).toThrow(EnvelopeMismatchError);
  });
});
