---
'@hermes-flux/protocol': minor
'@hermes-flux/sdk-transport': minor
'@hermes-flux/sdk-runtime': minor
'@hermes-flux/sdk-react': minor
'@hermes-flux/registry': minor
'@hermes-flux/components-sales': minor
'@hermes-flux/agent-gateway': minor
'@hermes-flux/cli': minor
---

Initial `0.1.0` release of the `flux-ui-stream.v1` protocol and reference implementation:

- Streaming envelope + event schema, ack + resume + heartbeats.
- Browser SDK: `CardTree`, `EventDispatcher`, immutable patches, React renderer.
- Semver-aware component registry with allow/deny lists.
- Sales domain kit (metric card / order list / trend chart).
- Node WebSocket agent-gateway with ack replay + backoff.
- `hermes-flux` CLI with `init` scaffolding.
