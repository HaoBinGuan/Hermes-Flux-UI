/**
 * @hermes-flux/sdk-transport · Entry
 *
 * WebSocket transport with:
 *   - Automatic reconnect (exponential backoff + jitter)
 *   - Sequence-based ordering & gap detection
 *   - Client → Server ack + resume
 *   - Pluggable WebSocket factory (works in browser, node/ws, mock)
 *   - Fully typed StreamEvent stream
 */
export * from './types.js';
export * from './backoff.js';
export * from './seq-tracker.js';
export * from './transport.js';
