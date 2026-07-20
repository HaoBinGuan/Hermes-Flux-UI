import { act, render, type RenderResult } from '@testing-library/react';
import { CardTree, EventDispatcher } from '@hermes-flux/sdk-runtime';
import { FluxUIProvider, FluxUIRenderer, LocalComponentRegistry } from '@hermes-flux/sdk-react';
import { EVENT_KIND, type StreamEvent } from '@hermes-flux/protocol';
import { registerCatalogComponents } from '../src/register-all.js';

export interface CatalogSession {
  tree: CardTree;
  dispatcher: EventDispatcher;
  components: LocalComponentRegistry;
}

export function makeSession(): CatalogSession {
  const tree = new CardTree();
  const dispatcher = new EventDispatcher(tree);
  const components = new LocalComponentRegistry();
  registerCatalogComponents(components);
  return { tree, dispatcher, components };
}

export function mountSession(session: CatalogSession): RenderResult {
  return render(
    <FluxUIProvider tree={session.tree} dispatcher={session.dispatcher} components={session.components}>
      <FluxUIRenderer />
    </FluxUIProvider>,
  );
}

export function uiStart(id: string, component: string, props: Record<string, unknown>): StreamEvent {
  return {
    kind: EVENT_KIND.UiStart,
    seq: 0,
    ts: new Date().toISOString(),
    id,
    component,
    props,
  } as unknown as StreamEvent;
}

export function dispatch(session: CatalogSession, ev: StreamEvent): void {
  act(() => {
    session.dispatcher.dispatch(ev);
  });
}
