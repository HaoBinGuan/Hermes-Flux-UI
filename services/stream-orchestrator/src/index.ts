/**
 * @hermes-flux/stream-orchestrator · Entry
 *
 * Turns validated UI DSL (from Hermes' flux_ui.render tool) into a stream of
 * flux-ui-stream.v1 events. Loaded in-process by agent-gateway; kept as a
 * separate package so validation/emit/registry pieces can move out later.
 */
export * from './validate.js';
export * from './emit.js';
export * from './tools.js';
export * from './registry-factory.js';
export type { OrchestratorSession, OrchestratorEmitContext } from './types.js';
