import type { ComponentType } from 'react';
import type { CardNode, CardRuntimeContext } from '@hermes-flux/sdk-runtime';

/** Props flux-ui components receive when hosted. */
export interface FluxComponentProps<TProps extends Record<string, unknown> = Record<string, unknown>> {
  props: TProps;
  context: CardRuntimeContext;
  card: CardNode;
}

/** A component registered with the flux-ui runtime. */
export type FluxReactComponent<TProps extends Record<string, unknown> = Record<string, unknown>> = ComponentType<
  FluxComponentProps<TProps>
>;

/** Fallback shown while a component is being resolved / loaded. */
export type FluxFallback = ComponentType<{ card: CardNode }>;

/** Fallback shown when a component fails to load / render. */
export type FluxErrorFallback = ComponentType<{ card: CardNode; error: Error }>;
