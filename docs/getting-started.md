# Getting Started

## Install

```bash
pnpm add @hermes-flux/sdk-react @hermes-flux/sdk-runtime @hermes-flux/sdk-transport @hermes-flux/protocol
```

## Minimal client

```tsx
import { CardTree, EventDispatcher } from '@hermes-flux/sdk-runtime';
import { FluxUIProvider, FluxUIRenderer, LocalComponentRegistry } from '@hermes-flux/sdk-react';
import { registerSalesComponents } from '@hermes-flux/components-sales';
import { StreamTransport } from '@hermes-flux/sdk-transport';

const tree = new CardTree();
const dispatcher = new EventDispatcher(tree);
const components = new LocalComponentRegistry();
registerSalesComponents(components);

const transport = new StreamTransport({ url: 'ws://localhost:8787/flux' });
transport.setEventSink((event) => dispatcher.dispatch(event));
transport.open();

export default function Chat() {
  return (
    <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
      <FluxUIRenderer />
    </FluxUIProvider>
  );
}
```

## Server side (Hermes agent-gateway)

```bash
pnpm --filter @hermes-flux/agent-gateway dev
# ws://localhost:8787/flux
```

Emitting an event from an agent:

```ts
import { emit } from '@hermes-flux/agent-gateway';
emit(sessionId, { kind: 'ui.start', id: 'card_1', component: 'sales.metric-card', props: { title: '销售额', value: 999, unit: '元' } });
```
