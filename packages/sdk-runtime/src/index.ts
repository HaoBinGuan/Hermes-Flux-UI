/**
 * @hermes-flux/sdk-runtime · Entry
 *
 * Renderer-agnostic runtime:
 *   - CardTree: manages a live collection of Cards keyed by id
 *   - CardNode: one card's state (component, props, status)
 *   - CardRuntimeContext: the API exposed to hosted components
 *     (emitEvent, requestTool, useProp, etc.)
 *   - EventDispatcher: routes StreamEvent → tree mutations
 *
 * React bindings live in @hermes-flux/sdk-react.
 */
export * from './tree.js';
export * from './dispatcher.js';
export * from './context.js';
export * from './types.js';
export * from './serialize.js';
