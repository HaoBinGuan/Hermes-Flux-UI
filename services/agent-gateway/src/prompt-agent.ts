/**
 * PromptAgent · gateway entry-point that binds a PromptRouter to each
 * AgentSession. Unlike the legacy salesDashboardAgent (which fires a canned
 * script on connect), this agent stays idle until the client sends a
 * `user.message` or `agent.event`, then dispatches through the router.
 */
import type { AgentHandler, ClientMessageHandler } from './server.js';
import { PromptRouter, type PromptRouterOptions } from './prompt-router.js';
import type { AgentSession } from './session.js';
import type { ClientMessage } from '@hermes-flux/protocol';

export interface PromptAgentBundle {
  /** AgentHandler passed to FluxUIGateway.agent. */
  agent: AgentHandler;
  /** ClientMessageHandler passed to FluxUIGateway.onClientMessage. */
  onClientMessage: ClientMessageHandler;
  /** Direct router lookup (for tests). */
  routerFor(session: AgentSession): PromptRouter;
}

/**
 * Build a PromptRouter per session lazily. We keep them in a WeakMap so a
 * dropped connection GCs the associated history.
 */
export function createPromptAgent(opts: PromptRouterOptions): PromptAgentBundle {
  const routers = new WeakMap<AgentSession, PromptRouter>();

  const routerFor = (session: AgentSession): PromptRouter => {
    let r = routers.get(session);
    if (!r) {
      r = new PromptRouter(opts);
      routers.set(session, r);
    }
    return r;
  };

  const agent: AgentHandler = (_session) => {
    // session.open is emitted by the gateway automatically; we intentionally
    // do NOT trigger a canned scenario on connect anymore.
  };
  Object.defineProperty(agent, 'name', { value: 'flux-prompt-agent' });

  const onClientMessage: ClientMessageHandler = (session, msg: ClientMessage) => {
    if (msg.kind === 'client.agent-event') {
      // Delegate; PromptRouter turns this back into a user turn.
      void routerFor(session).handleClientMessage(session, msg);
      return;
    }
    // Other kinds (ack / resume / cancel) are already handled by AgentSession.
  };

  return { agent, onClientMessage, routerFor };
}

/** Client-emitted event name we treat as "the user just typed something". */
export const USER_MESSAGE_EVENT = 'user.message';

/**
 * Utility for tests + custom pipelines: given a router + session, invoke a
 * plain-text user turn.
 */
export async function dispatchUserPrompt(
  router: PromptRouter,
  session: AgentSession,
  text: string,
): Promise<void> {
  await router.runTurn(session, text);
}
