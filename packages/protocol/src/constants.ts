/**
 * Protocol constants · immutable
 */

/** Wire-format version. Every envelope must carry this exact string. */
export const PROTOCOL_VERSION = 'flux-ui-stream.v1' as const;

/** Event kinds emitted by the agent, consumed by the renderer. */
export const EVENT_KIND = {
  SessionOpen: 'session.open',
  SessionClose: 'session.close',
  TextDelta: 'text.delta',
  UiStart: 'ui.start',
  UiPatch: 'ui.patch',
  UiDone: 'ui.done',
  ToolStart: 'tool.start',
  ToolResult: 'tool.result',
  ToolError: 'tool.error',
  AgentEvent: 'agent.event',
  Error: 'error',
  Heartbeat: 'heartbeat',
} as const;

export type EventKind = (typeof EVENT_KIND)[keyof typeof EVENT_KIND];

/** Client → server messages (ack, resume, cancel). */
export const CLIENT_KIND = {
  Ack: 'client.ack',
  Resume: 'client.resume',
  Cancel: 'client.cancel',
  AgentEvent: 'client.agent-event',
} as const;

export type ClientKind = (typeof CLIENT_KIND)[keyof typeof CLIENT_KIND];
