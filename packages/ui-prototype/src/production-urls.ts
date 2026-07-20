import type { AppUrls } from "./app-links.js";

/** Canonical Vercel production origins — keep in sync with Vercel project names. */
export const VERCEL_APP_URLS = {
  chat: "https://hermes-flux-ui-chat-demo-ivory.vercel.app",
  studio: "https://hermes-flux-ui-studio.vercel.app",
  studioBiz: "https://hermes-flux-ui-studio-biz.vercel.app",
  web: "https://flux-ui-web.vercel.app",
  admin: "https://flux-ui-admin.vercel.app",
  gateway: "ws://127.0.0.1:8787/flux",
} as const satisfies AppUrls;

export function isLocalDevHost(hostname?: string): boolean {
  const host =
    hostname ??
    (typeof window !== "undefined" ? window.location.hostname : "localhost");
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

export function shouldUseProductionAppUrls(hostname?: string): boolean {
  return !isLocalDevHost(hostname);
}
