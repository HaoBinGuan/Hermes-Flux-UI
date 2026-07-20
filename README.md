# Hermes-Flux UI

> **TL;DR** — TypeScript monorepo that ships a streaming-first UI runtime for Hermes-based agents. Agents emit `flux-ui-stream.v1` events over WebSocket; browsers subscribe and render live component trees.

## Packages

| Path | Role |
|---|---|
| `packages/protocol` | Envelope + event contract (Zod-validated), `flux-ui-stream.v1` |
| `packages/sdk-transport` | Browser WS client · ack + resume + backoff |
| `packages/sdk-runtime` | `CardTree` + `EventDispatcher` + immutable patches |
| `packages/sdk-react` | `FluxUIProvider` + `FluxUIRenderer` + hooks |
| `packages/registry` | Component registry (semver + LRU + allow/deny) |
| `packages/components-sales` | Reference domain kit (metric-card / order-list / trend-chart) |
| `packages/cli` | `hermes-flux init | dev | build` |
| `services/agent-gateway` | Node WebSocket gateway bridging Hermes → browsers |
| `apps/chat-demo` | v02 chat surface (streaming answer + cards) |
| `apps/studio` | v03 developer studio |
| `apps/studio-biz` | v11 low-code business builder |
| `tools/qa-agent` | Strict QA gate (score ≥ 90, coverage ≥ 80%) |
| `tools/foreman` | Auto-supervisor cron |

## Quick start

```bash
pnpm install
cp .env.example .env             # fill in HERMES_API_KEY to hit real Hermes; leave empty for Mock
pnpm dev                         # `turbo run dev --parallel` — starts gateway + every app
```

Fixed ports (also documented in `.env.example`):

| Service | Port | URL |
|---|---|---|
| `services/agent-gateway` | 8787 | `ws://localhost:8787` (WS) + `http://localhost:8787/healthz` + `POST /replay` (dev) |
| `apps/chat-demo` | 5173 | http://localhost:5173 |
| `apps/studio` | 5174 | http://localhost:5174 |
| `apps/studio-biz` | 5175 | http://localhost:5175 |
| `apps/flux-ui-web` | 5176 | http://localhost:5176 |
| `apps/admin` | 5177 | http://localhost:5177 |

To run just one app: `pnpm --filter @hermes-flux/chat-demo dev` (or the gateway, studio, etc.).

### Hermes vs Mock

`services/agent-gateway` picks its LLM client from env:

- `HERMES_API_KEY` **empty** → `MockHermesClient` (deterministic keyword routing, works offline / in CI).
- `HERMES_API_KEY` set → `RealHermesClient` streams from `HERMES_BASE_URL/chat/completions` (default OpenRouter; any OpenAI-compatible endpoint works: Ollama, vLLM, a Hermes-hosted proxy, etc.).
- `HERMES_MODEL` defaults to `nousresearch/hermes-3-llama-3.1-70b`; swap in `nousresearch/hermes-4-405b` or your local model id.

### Studio → gateway replay (dev)

In Studio (`:5174`) build a card layout, click **导出 JSON**, then:

```bash
curl -X POST http://localhost:8787/replay \
  -H 'content-type: application/json' \
  --data @exported.json
```

Every active chat-demo tab receives the DSL and materializes the same cards.

## Protocol

The wire contract is `flux-ui-stream.v1` (see `packages/protocol/src/constants.ts`).

Envelope:

```jsonc
{
  "v": 1,
  "session": "sess_abc",
  "msg": { "protocol": "flux-ui-stream.v1", "stream": true, "event": { /* StreamEvent */ } }
}
```

Event kinds: `session.open` / `session.close` / `text.delta` / `ui.start` / `ui.patch` / `ui.done` / `tool.start` / `tool.result` / `tool.error` / `agent.event` / `error` / `heartbeat`.

## Testing

```bash
pnpm -r test               # every package's vitest
pnpm qa:stage <stage>      # strict QA on one stage
pnpm test:e2e              # Playwright end-to-end
```

## Release

Uses [changesets](https://github.com/changesets/changesets):

```bash
pnpm changeset             # describe the change
pnpm changeset version     # bump versions
pnpm -r build
pnpm changeset publish     # publish to registry
```

## License

MIT
