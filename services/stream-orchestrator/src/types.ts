import type { StreamEvent } from '@hermes-flux/protocol';

/**
 * Minimal `AgentSession`-shaped interface. Duck-typed so we don't drag
 * @hermes-flux/agent-gateway in as a dep (which would flip the workspace graph).
 */
export interface OrchestratorSession {
  emit(event: Omit<StreamEvent, 'seq' | 'ts'> & { seq?: number; ts?: string }): StreamEvent;
  readonly sessionId: string;
}

/**
 * Per-turn / per-tool context — every stream event inherits these
 * Hermes-compatible correlation ids. See plan/策划/方案.md §5.1.
 */
export interface OrchestratorEmitContext {
  turnId?: string;
  traceId?: string;
  toolCallId?: string;
}
