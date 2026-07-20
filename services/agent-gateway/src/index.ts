/**
 * @hermes-flux/agent-gateway
 *
 * Node WebSocket server that:
 *   - Accepts client connections
 *   - Runs registered AgentSessions (each session drives a stream)
 *   - Emits server envelopes (via encodeServerEvent)
 *   - Handles client messages: ack / resume / cancel / agent-event
 *
 * Comes with a built-in demo "sales-dashboard" agent used by chat-demo.
 */
export * from './session.js';
export * from './server.js';
export * from './demo-agent.js';
export * from './hermes-client.js';
export * from './prompt-router.js';
export * from './prompt-agent.js';
