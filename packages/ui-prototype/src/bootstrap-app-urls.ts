import { configureAppUrls, type AppUrls } from "./app-links.js";
import { shouldUseProductionAppUrls, VERCEL_APP_URLS } from "./production-urls.js";

export { VERCEL_APP_URLS, isLocalDevHost, shouldUseProductionAppUrls } from "./production-urls.js";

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

/** Optional dev-time overrides from Vite env. Production hostnames auto-resolve via APP_URLS. */
export function bootstrapAppUrls(env: AppUrlEnv = {}): void {
  if (shouldUseProductionAppUrls()) {
    configureAppUrls({ ...VERCEL_APP_URLS, ...envOverride(env) });
    return;
  }
  configureAppUrls(envOverride(env));
}
