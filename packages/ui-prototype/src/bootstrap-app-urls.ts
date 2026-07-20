import { configureAppUrls, type AppUrls } from "./app-links.js";

/** Canonical Vercel production origins — keep in sync with Vercel project names. */
export const VERCEL_APP_URLS = {
  chat: "https://hermes-flux-ui-chat-demo-ivory.vercel.app",
  studio: "https://hermes-flux-ui-studio.vercel.app",
  studioBiz: "https://hermes-flux-ui-studio-biz.vercel.app",
  web: "https://flux-ui-web.vercel.app",
  admin: "https://flux-ui-admin.vercel.app",
  gateway: "ws://127.0.0.1:8787/flux",
} as const satisfies AppUrls;

export type AppUrlEnv = {
  VITE_CHAT_URL?: string | undefined;
  VITE_STUDIO_URL?: string | undefined;
  VITE_STUDIO_BIZ_URL?: string | undefined;
  VITE_WEB_URL?: string | undefined;
  VITE_ADMIN_URL?: string | undefined;
  VITE_GATEWAY_URL?: string | undefined;
};

function envOverride(env: AppUrlEnv): Partial<AppUrls> {
  return Object.fromEntries(
    Object.entries({
      chat: env.VITE_CHAT_URL,
      studio: env.VITE_STUDIO_URL,
      studioBiz: env.VITE_STUDIO_BIZ_URL,
      web: env.VITE_WEB_URL,
      admin: env.VITE_ADMIN_URL,
      gateway: env.VITE_GATEWAY_URL,
    }).filter(([, value]) => typeof value === "string" && value.length > 0),
  ) as Partial<AppUrls>;
}

/** Bootstrap cross-app navigation URLs from Vite env (dev overrides + prod defaults). */
export function bootstrapAppUrls(env: AppUrlEnv, isProd: boolean): void {
  if (isProd) {
    configureAppUrls({ ...VERCEL_APP_URLS, ...envOverride(env) });
    return;
  }
  configureAppUrls(envOverride(env));
}
