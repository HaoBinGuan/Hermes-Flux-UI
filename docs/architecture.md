# Architecture

```
Hermes agent ──emit──▶ agent-gateway (WS) ──envelope──▶ sdk-transport
                                                             │
                                                        parseFrame
                                                             ▼
                                                       StreamEvent
                                                             │
                                                      EventDispatcher
                                                             │
                                                          CardTree ◀── immutable structuredClone patches
                                                             │
                                                    FluxUIProvider (React context)
                                                             │
                                                     FluxUIRenderer
                                                             │
                                                    LocalComponentRegistry
                                                             ▼
                                                        DOM output
```

## Layers

1. **protocol** — pure schema/constants; zero deps.
2. **sdk-transport** — WS client, ack every N events, exponential backoff with jitter, resume tokens.
3. **sdk-runtime** — In-memory card state. `CardTree` mutations are immutable via `structuredClone` + JSON Patch.
4. **sdk-react** — React glue. Renderer looks up refs in a `LocalComponentRegistry`.
5. **registry** — Semver-aware lookup with LRU cache and allow/deny lists.
6. **components-*** — Domain component kits (e.g. `components-sales`).
7. **agent-gateway** — Node WS server. Sessions carry an outbound queue keyed by `seq`; drops on ack.
8. **cli** — Wraps `pnpm --filter` and includes an `init` scaffolder.

## Envelope

```ts
type Envelope = {
  v: 1;
  session: string;
  msg: { protocol: 'flux-ui-stream.v1'; stream: true; event: StreamEvent } | { protocol: string; stream: false; message: unknown };
};
```

## Failure model

- WS drop → transport retries with backoff (`min=500ms, max=15s, factor=2, jitter=0.2`)
- Idle timeout (45 s no frames) → transport closes with 4000
- Server discards session state after grace period; resume tokens allow client to catch up.
