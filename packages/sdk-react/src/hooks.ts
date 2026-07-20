import { useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { CardNode } from '@hermes-flux/sdk-runtime';
import { createCardRuntimeContext, type CardRuntimeContext } from '@hermes-flux/sdk-runtime';
import { FluxUIContext, type FluxUIContextValue } from './provider.js';

function useCtx(): FluxUIContextValue {
  const v = useContext(FluxUIContext);
  if (!v) throw new Error('useFlux* hooks must be used inside <FluxUIProvider>');
  return v;
}

/** Latest snapshot of all cards. Re-renders on any change. */
export function useFluxCards(): readonly CardNode[] {
  const ctx = useCtx();
  return useSyncExternalStore<readonly CardNode[]>(
    (onChange) => ctx.tree.subscribe(() => onChange()),
    () => ctx.tree.list(),
    () => ctx.tree.list(),
  );
}

/** Latest snapshot of one card (undefined if not present). */
export function useFluxCard(cardId: string): CardNode | undefined {
  const ctx = useCtx();
  return useSyncExternalStore<CardNode | undefined>(
    (onChange) => ctx.tree.subscribeCard(cardId, () => onChange()),
    () => ctx.tree.get(cardId),
    () => ctx.tree.get(cardId),
  );
}

/** Text buffer (from text.delta events). Optionally scoped to a cardId. */
export function useAgentText(cardId?: string): string {
  const ctx = useCtx();
  const [text, setText] = useState<string>(() => ctx.dispatcher.getTextBuffer(cardId));
  useEffect(() => {
    const off = ctx.dispatcher.subscribeStream(() => {
      setText(ctx.dispatcher.getTextBuffer(cardId));
    });
    return off;
  }, [ctx, cardId]);
  return text;
}

/** Access the raw transport (nullable). */
export function useFluxTransport() {
  return useCtx().transport;
}

/**
 * Build a stable CardRuntimeContext for a given cardId.
 * Recreates only when cardId changes.
 */
export function useCardRuntime(cardId: string): CardRuntimeContext {
  const ctx = useCtx();
  const [runtime] = useState(() =>
    createCardRuntimeContext({
      cardId,
      tree: ctx.tree,
      dispatcher: ctx.dispatcher,
      ...(ctx.transport ? { transport: ctx.transport } : {}),
      ...(ctx.onAgentEvent ? { onAgentEvent: ctx.onAgentEvent } : {}),
    }),
  );
  return runtime;
}
