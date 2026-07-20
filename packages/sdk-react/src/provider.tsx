import { createContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CardTree, EventDispatcher } from '@hermes-flux/sdk-runtime';
import type { RegistryClient } from '@hermes-flux/registry';
import type { FluxUITransport } from '@hermes-flux/sdk-transport';
import type { StreamEvent } from '@hermes-flux/protocol';
import { LocalComponentRegistry, localComponents as defaultLocal } from './register.js';

export interface FluxUIContextValue {
  tree: CardTree;
  dispatcher: EventDispatcher;
  transport?: FluxUITransport;
  registry?: RegistryClient;
  components: LocalComponentRegistry;
  /**
   * Optional local sink for card `context.emit()` calls. When set, every
   * emit invocation fires this callback in addition to the transport
   * (or in place of it, when no transport is present).
   */
  onAgentEvent?: (event: {
    name: string;
    payload: Record<string, unknown>;
    cardId: string;
  }) => void;
}

export const FluxUIContext = createContext<FluxUIContextValue | null>(null);

export interface FluxUIProviderProps {
  /**
   * Optional transport. When omitted, the provider still works: it just
   * won't have upstream events. Useful for storybook / test.
   */
  transport?: FluxUITransport;
  /** Manifest registry (semver resolution). Optional for local-only apps. */
  registry?: RegistryClient;
  /** Bring-your-own dispatcher (for advanced routing). */
  dispatcher?: EventDispatcher;
  /** Bring-your-own tree (for hydration). */
  tree?: CardTree;
  /** Local React component registry. Defaults to the module-global one. */
  components?: LocalComponentRegistry;
  /**
   * Optional local sink for card `context.emit()`. Useful for hosts that
   * want to react to agent events without a live gateway connection
   * (Studio, Studio-biz, docs playground, etc.).
   */
  onAgentEvent?: (event: {
    name: string;
    payload: Record<string, unknown>;
    cardId: string;
  }) => void;
  children: ReactNode;
}

/**
 * Installs the runtime + wires transport events into the dispatcher.
 * Idempotent: multiple providers share the same underlying tree if passed in.
 */
export function FluxUIProvider(props: FluxUIProviderProps): JSX.Element {
  const treeRef = useRef<CardTree>();
  const dispatcherRef = useRef<EventDispatcher>();

  if (!treeRef.current) treeRef.current = props.tree ?? new CardTree();
  if (!dispatcherRef.current) dispatcherRef.current = props.dispatcher ?? new EventDispatcher(treeRef.current);

  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);

  // Bind transport.onEvent to dispatcher.dispatch.
  useEffect(() => {
    if (!props.transport) return;
    const disp = dispatcherRef.current!;
    const originalOnEvent = props.transport.setEventSink((e: StreamEvent) => disp.dispatch(e));
    return () => {
      if (originalOnEvent) props.transport!.setEventSink(originalOnEvent);
    };
  }, [props.transport]);

  const value = useMemo<FluxUIContextValue>(() => {
    return {
      tree: treeRef.current!,
      dispatcher: dispatcherRef.current!,
      ...(props.transport ? { transport: props.transport } : {}),
      ...(props.registry ? { registry: props.registry } : {}),
      ...(props.onAgentEvent ? { onAgentEvent: props.onAgentEvent } : {}),
      components: props.components ?? defaultLocal,
    };
  }, [props.transport, props.registry, props.components, props.onAgentEvent, ready]);

  return <FluxUIContext.Provider value={value}>{props.children}</FluxUIContext.Provider>;
}
