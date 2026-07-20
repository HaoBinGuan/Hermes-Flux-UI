/**
 * PromptRouter · glue between AgentSession, HermesClient, and stream-orchestrator.
 *
 * Responsibilities per turn:
 *   1. Assemble the message history (system + prior user/assistant + this turn)
 *   2. Call HermesClient.chat with FLUX_UI_TOOLS registered
 *   3. Fan out `onDelta` → session.emit(text.delta) and
 *      `onToolCall('flux_ui.render')` → orchestrator.handleFluxUiRender
 *   4. On error: emit an `error` event so the UI can render a fallback card
 *
 * Client → Server messages of kind `client.agent-event` become a new user
 * message on the next turn, carrying the card id / payload as JSON so the LLM
 * (or the mock) can decide what to render next.
 */
import { EVENT_KIND, FLUX_UI_TOOLS, type ClientMessage } from '@hermes-flux/protocol';
import type { RegistryClient } from '@hermes-flux/registry';
import {
  createSalesRegistry,
  handleFluxUiEmit,
  handleFluxUiRender,
  type OrchestratorSession,
} from '@hermes-flux/stream-orchestrator';
import type { AgentSession } from './session.js';
import type { HermesChatMessage, HermesClient } from './hermes-client.js';

const DEFAULT_SYSTEM_PROMPT = `你是 Hermes-Flux 的销售看板助手。用户会向你询问销售数据、订单明细或经营复盘。

严格规则：
1. 你不能直接输出 React / JSX / Markdown 表格作为业务 UI。任何需要卡片、图表、表格、指标的地方，你必须调用 flux_ui.render 工具，并且 nodes 数组中的每个组件都必须来自已注册的组件（sales.metric-card / sales.order-list / sales.trend-chart）。
2. 每张卡片必须给出 id / component / versionRange / props；如需交互，在 actions 里加 { id, type: "agent.event", label }。不允许写 remoteEntry 或任意 URL。
3. 简短的说明性文字可用普通输出，不要把 JSON 塞在文本里。
4. 收到 client 的 drilldown / order.select 等 agent.event 时，视为用户希望看到明细，追加对应卡片。`;

export interface PromptRouterOptions {
  client: HermesClient;
  registry?: RegistryClient;
  systemPrompt?: string;
  /** Optional deterministic clock for tests. */
  now?: () => number;
}

export interface PromptTurnState {
  turnId: string;
  traceId: string;
  history: HermesChatMessage[];
}

/**
 * One PromptRouter per AgentSession. Keeps chat history in memory (Phase 0);
 * persistence + tenant scoping land in a later phase.
 */
export class PromptRouter {
  private history: HermesChatMessage[] = [];
  private turnCounter = 0;
  private readonly registry: RegistryClient;
  private readonly client: HermesClient;
  private readonly systemPrompt: string;
  private readonly now: () => number;

  constructor(opts: PromptRouterOptions) {
    this.client = opts.client;
    this.registry = opts.registry ?? createSalesRegistry();
    this.systemPrompt = opts.systemPrompt ?? DEFAULT_SYSTEM_PROMPT;
    this.now = opts.now ?? Date.now;
  }

  get hermesKind(): HermesClient['kind'] {
    return this.client.kind;
  }

  /** Handle any `client.*` message forwarded from FluxUIGateway. */
  async handleClientMessage(session: AgentSession, msg: ClientMessage): Promise<void> {
    if (msg.kind === 'client.agent-event') {
      if (msg.name === 'user.message') {
        const text = readUserMessageText(msg);
        if (text) await this.runTurn(session, text);
      } else {
        // Non-user agent events (drilldown / order.select / etc.) — surface
        // them to the LLM as a synthesized user turn so it can react.
        const text = renderAgentEventAsUserTurn(msg);
        await this.runTurn(session, text);
      }
    }
    // Ack / resume / cancel are handled inside AgentSession already.
  }

  /** Entry point invoked by the gateway for a fresh user prompt. */
  async runTurn(session: AgentSession, userText: string): Promise<void> {
    this.turnCounter += 1;
    const turnId = `turn_${this.turnCounter}`;
    const traceId = `trace_${this.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

    // Assemble history.
    const messages: HermesChatMessage[] = [
      { role: 'system', content: this.systemPrompt },
      ...this.history,
      { role: 'user', content: userText },
    ];
    this.history.push({ role: 'user', content: userText });

    const orchestratorSession: OrchestratorSession = {
      sessionId: session.sessionId,
      emit: (input) => session.emit(input as never),
    };

    let assistantText = '';
    try {
      await this.client.chat({
        messages,
        tools: FLUX_UI_TOOLS,
        traceId,
        onDelta: (chunk) => {
          assistantText += chunk;
          orchestratorSession.emit({
            kind: EVENT_KIND.TextDelta,
            text: chunk,
            turnId,
            traceId,
          } as never);
        },
        onToolCall: async (call) => {
          const ctx = { turnId, traceId, toolCallId: call.id };
          if (call.name === 'flux_ui.render') {
            const startedAt = this.now();
            // Emit a wire-level tool.start so the chat surface can render its
            // "调用中" strip; the UI folds a matching tool.result back onto it.
            orchestratorSession.emit({
              kind: EVENT_KIND.ToolStart,
              id: call.id,
              tool: call.name,
              args: safeParseArgs(call.arguments),
              turnId,
              traceId,
              toolCallId: call.id,
            } as never);
            const r = await handleFluxUiRender({
              session: orchestratorSession,
              argumentsRaw: call.arguments,
              registry: this.registry,
              context: ctx,
            });
            if (r.ok) {
              this.history.push({
                role: 'assistant',
                content: '',
                tool_calls: [
                  {
                    id: call.id,
                    type: 'function',
                    function: { name: call.name, arguments: call.arguments },
                  },
                ],
              });
              this.history.push({
                role: 'tool',
                tool_call_id: call.id,
                content: JSON.stringify({ ok: true, rendered: r.args.nodes.length }),
              });
            }
            orchestratorSession.emit({
              kind: EVENT_KIND.ToolResult,
              id: call.id,
              tool: call.name,
              ok: r.ok,
              result: r.ok
                ? { rows: r.args.nodes.length, durationMs: this.now() - startedAt }
                : { issue: r.issue, durationMs: this.now() - startedAt },
              durationMs: this.now() - startedAt,
              turnId,
              traceId,
              toolCallId: call.id,
            } as never);
          } else if (call.name === 'flux_ui.emit') {
            handleFluxUiEmit({
              session: orchestratorSession,
              argumentsRaw: call.arguments,
              context: ctx,
            });
          } else {
            orchestratorSession.emit({
              kind: EVENT_KIND.Error,
              code: 'UNKNOWN_TOOL',
              message: `Tool "${call.name}" is not registered`,
              turnId,
              traceId,
              toolCallId: call.id,
            } as never);
          }
        },
      });
      if (assistantText) {
        this.history.push({ role: 'assistant', content: assistantText });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      orchestratorSession.emit({
        kind: EVENT_KIND.Error,
        code: 'HERMES_CHAT_FAILED',
        message,
        turnId,
        traceId,
      } as never);
    }
  }
}

function renderAgentEventAsUserTurn(msg: ClientMessage): string {
  if (msg.kind !== 'client.agent-event') return '';
  const cardPart = msg.id ? ` on card ${msg.id}` : '';
  return `[agent.event: ${msg.name}${cardPart}] ${JSON.stringify(msg.payload ?? {})}`;
}

function readUserMessageText(msg: ClientMessage): string {
  if (msg.kind !== 'client.agent-event') return '';
  const raw = msg.payload?.['text'];
  if (typeof raw === 'string') return raw;
  return '';
}

function safeParseArgs(raw: string | object): Record<string, unknown> {
  if (typeof raw === 'object' && raw !== null) return raw as Record<string, unknown>;
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
