/**
 * OpenAiSdkHermesClient · alternative HermesClient implementation that uses
 * the official `openai` npm SDK instead of hand-rolled fetch + SSE parsing.
 *
 * Why keep both:
 *   - The default `RealHermesClient` (fetch + SSE) is dependency-free and
 *     runs anywhere Node 20+ runs. That is what CI and the sandboxed dev
 *     environments use.
 *   - Some users (see plan/策划/可执行.md) prefer the official SDK for its
 *     retry policy, better tool-call schema types, and its `.stream()` /
 *     `.runTools()` conveniences. When `openai` is available in the
 *     resolvable module graph we switch to it transparently.
 *
 * Wire: set `HERMES_CLIENT=openai-sdk` (or `openai`) in the environment. The
 * client uses the same `HERMES_BASE_URL` / `HERMES_API_KEY` / `HERMES_MODEL`
 * env vars as `RealHermesClient` so the surface stays identical for the
 * rest of the gateway.
 *
 * Notes:
 *   - The `openai` package is imported dynamically so the workspace has no
 *     hard dependency on it. If the package is missing we log a helpful
 *     error and let the caller fall back to `RealHermesClient` / mock.
 *   - Streaming uses `client.chat.completions.create({ stream: true })`
 *     because that path is stable across SDK versions (v4.x). The newer
 *     `client.chat.completions.stream(...)` helper works too but its
 *     surface has shifted between minor versions.
 */
import type {
  HermesChatRequest,
  HermesClient,
  RealHermesClientOptions,
} from './hermes-client.js';

export interface OpenAiSdkHermesOptions extends RealHermesClientOptions {
  /** Optional pre-constructed SDK instance for tests. */
  clientImpl?: OpenAiLike;
}

/** Minimal shape of the OpenAI SDK we consume. Kept structural so we don't
 * pull the `openai` types into this file. */
interface OpenAiLike {
  chat: {
    completions: {
      create(params: unknown): Promise<AsyncIterable<OpenAiStreamChunk>>;
    };
  };
}

interface OpenAiStreamChunk {
  choices?: Array<{
    delta?: {
      content?: string;
      tool_calls?: Array<{
        index: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
    finish_reason?: string | null;
  }>;
}

export class OpenAiSdkHermesClient implements HermesClient {
  readonly kind = 'openai-compatible' as const;
  private clientPromise: Promise<OpenAiLike> | null = null;

  constructor(private readonly opts: OpenAiSdkHermesOptions) {}

  private async getClient(): Promise<OpenAiLike> {
    if (this.opts.clientImpl) return this.opts.clientImpl;
    if (!this.clientPromise) {
      this.clientPromise = (async () => {
        // Dynamic import so the SDK stays an optional peer dependency.
        // `import('openai')` is intentionally hidden behind Function() so
        // TypeScript does not fail the build when the package isn't
        // installed (its types resolve at runtime only).
        let mod: { default: unknown; OpenAI?: unknown } | undefined;
        try {
          const dynImport = new Function('spec', 'return import(spec)') as (
            spec: string,
          ) => Promise<{ default: unknown; OpenAI?: unknown }>;
          mod = await dynImport('openai');
        } catch (e) {
          throw new Error(
            `HERMES_CLIENT=openai-sdk requires the "openai" package to be installed. ` +
              `Run \`pnpm --filter @hermes-flux/agent-gateway add openai\` first. ` +
              `Underlying error: ${(e as Error).message}`,
          );
        }
        const Ctor =
          (mod?.default as { new (init: unknown): OpenAiLike } | undefined) ??
          (mod?.OpenAI as { new (init: unknown): OpenAiLike } | undefined);
        if (!Ctor) {
          throw new Error('Loaded "openai" module has no default/OpenAI export');
        }
        return new Ctor({
          apiKey: this.opts.apiKey,
          baseURL: this.opts.baseUrl,
        });
      })();
    }
    return this.clientPromise;
  }

  async chat(request: HermesChatRequest): Promise<void> {
    const client = await this.getClient();
    const params: Record<string, unknown> = {
      model: this.opts.model,
      messages: request.messages,
      stream: true,
    };
    if (request.tools) {
      params['tools'] = request.tools;
      params['tool_choice'] = 'auto';
    }
    if (this.opts.temperature !== undefined) params['temperature'] = this.opts.temperature;
    if (this.opts.maxTokens !== undefined) params['max_tokens'] = this.opts.maxTokens;

    const stream = await client.chat.completions.create(params);
    const pending = new Map<number, { id?: string; name?: string; arguments: string }>();

    for await (const chunk of stream) {
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      if (choice.delta?.content && request.onDelta) {
        request.onDelta(choice.delta.content);
      }
      if (choice.delta?.tool_calls) {
        for (const tc of choice.delta.tool_calls) {
          const prev = pending.get(tc.index) ?? { arguments: '' };
          if (tc.id) prev.id = tc.id;
          if (tc.function?.name) prev.name = tc.function.name;
          if (tc.function?.arguments) prev.arguments += tc.function.arguments;
          pending.set(tc.index, prev);
        }
      }
      if (
        (choice.finish_reason === 'tool_calls' || choice.finish_reason === 'stop') &&
        pending.size > 0
      ) {
        for (const call of pending.values()) {
          if (call.name && request.onToolCall) {
            await request.onToolCall({
              id: call.id ?? `call_${Math.random().toString(36).slice(2, 10)}`,
              name: call.name,
              arguments: call.arguments || '{}',
            });
          }
        }
        pending.clear();
      }
    }
    for (const call of pending.values()) {
      if (call.name && request.onToolCall) {
        await request.onToolCall({
          id: call.id ?? `call_${Math.random().toString(36).slice(2, 10)}`,
          name: call.name,
          arguments: call.arguments || '{}',
        });
      }
    }
  }
}
