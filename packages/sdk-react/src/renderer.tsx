import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useFluxCard, useFluxCards, useCardRuntime } from './hooks.js';
import { FluxUIContext } from './provider.js';
import type { CardNode } from '@hermes-flux/sdk-runtime';
import type { FluxErrorFallback, FluxFallback, FluxReactComponent } from './types.js';
import { useContext, useMemo } from 'react';

interface ErrorBoundaryProps {
  card: CardNode;
  Fallback: FluxErrorFallback;
  children: ReactNode;
}
interface ErrorBoundaryState {
  err: Error | null;
}
class CardErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { err: null };
  static getDerivedStateFromError(err: Error): ErrorBoundaryState {
    return { err };
  }
  componentDidCatch(_err: Error, _info: ErrorInfo): void {
    /* consumers who care hook via provider.onError */
  }
  render(): ReactNode {
    if (this.state.err) {
      const Fallback = this.props.Fallback;
      return <Fallback card={this.props.card} error={this.state.err} />;
    }
    return this.props.children;
  }
}

const DefaultFallback: FluxFallback = ({ card }) => (
  <div data-flux-fallback data-card-id={card.id}>Loading {card.component}…</div>
);
const DefaultErrorFallback: FluxErrorFallback = ({ card, error }) => (
  <div data-flux-error data-card-id={card.id} role="alert">
    <strong>Failed to render {card.component}</strong>
    <div>{error.message}</div>
  </div>
);

export interface FluxUICardProps {
  cardId: string;
  Fallback?: FluxFallback;
  ErrorFallback?: FluxErrorFallback;
}

/** Render a single Card by id. */
export function FluxUICard(props: FluxUICardProps): JSX.Element | null {
  const card = useFluxCard(props.cardId);
  const ctx = useContext(FluxUIContext);
  const runtime = useCardRuntime(props.cardId);
  const Fallback = props.Fallback ?? DefaultFallback;
  const ErrorFallback = props.ErrorFallback ?? DefaultErrorFallback;

  const componentName = card?.component;
  const impl = useMemo<FluxReactComponent | undefined>(() => {
    if (!componentName || !ctx) return undefined;
    // Try both fully-qualified name and bare-name lookup.
    const direct = ctx.components.get(componentName);
    if (direct) return direct;
    const bare = componentName.split('@')[0];
    return bare ? ctx.components.get(bare) : undefined;
  }, [componentName, ctx]);

  if (!card) return null;

  if (card.status === 'error' && card.error) {
    return <ErrorFallback card={card} error={new Error(`${card.error.code}: ${card.error.message}`)} />;
  }

  if (!impl) {
    return <Fallback card={card} />;
  }

  const Impl = impl;
  return (
    <CardErrorBoundary card={card} Fallback={ErrorFallback}>
      <Impl props={card.props} context={runtime} card={card} />
    </CardErrorBoundary>
  );
}

export interface FluxUIRendererProps {
  /** Filter which cards to render. Default: all. */
  filter?: (card: CardNode) => boolean;
  /** Sort order. Default: by createdAt ascending. */
  sort?: (a: CardNode, b: CardNode) => number;
  Fallback?: FluxFallback;
  ErrorFallback?: FluxErrorFallback;
  emptyState?: ReactNode;
}

/** Render the whole live CardTree. Great for a chat-style stream. */
export function FluxUIRenderer(props: FluxUIRendererProps): JSX.Element {
  const cards = useFluxCards();
  const filtered = props.filter ? cards.filter(props.filter) : cards;
  const sorted = props.sort
    ? [...filtered].sort(props.sort)
    : [...filtered].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  if (sorted.length === 0) {
    return <div data-flux-empty>{props.emptyState ?? null}</div>;
  }

  return (
    <div data-flux-stream>
      {sorted.map((c) => (
        <FluxUICard
          key={c.id}
          cardId={c.id}
          {...(props.Fallback ? { Fallback: props.Fallback } : {})}
          {...(props.ErrorFallback ? { ErrorFallback: props.ErrorFallback } : {})}
        />
      ))}
    </div>
  );
}
