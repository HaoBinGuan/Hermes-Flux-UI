/**
 * @hermes-flux/protocol · Entry
 *
 * Single source of truth for the flux-ui-stream.v1 wire format.
 * All producers (agent-gateway) and consumers (sdk-transport, sdk-runtime, sdk-react)
 * MUST import types & validators from here.
 */
export * from './constants.js';
export * from './events.js';
export * from './envelope.js';
export * from './patch.js';
export * from './registry.js';
export * from './errors.js';
export * from './ui-dsl.js';
