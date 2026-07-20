/**
 * @hermes-flux/sdk-react · Entry
 *
 * React binding for the flux-ui runtime:
 *   - <FluxUIProvider>  installs transport + dispatcher + registry
 *   - <FluxUIRenderer>  renders the live CardTree
 *   - <FluxUICard>      renders a single Card by id
 *   - hooks:            useFluxCards, useFluxCard, useFluxTransport,
 *                       useAgentText, useCardRuntime
 *   - registerComponent turns a plain React component into a hostable
 *     flux-ui component that receives a CardRuntimeContext prop.
 */
export * from './provider.js';
export * from './renderer.js';
export * from './hooks.js';
export * from './register.js';
export * from './types.js';
