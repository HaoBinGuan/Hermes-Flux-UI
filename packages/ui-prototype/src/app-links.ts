import type { NavLink } from "./AppTopNav.js";

/** Default dev ports — align with playwright.config.ts and STATUS.md */
export const DEFAULT_APP_URLS = {
  chat: "http://localhost:5173",
  studio: "http://localhost:5174",
  studioBiz: "http://localhost:5175",
  web: "http://localhost:5180",
  admin: "http://localhost:5181",
  gateway: "ws://127.0.0.1:8787/flux",
} as const;

export type AppUrls = {
  [K in keyof typeof DEFAULT_APP_URLS]: string;
};

export function resolveAppUrls(overrides?: Partial<AppUrls>): AppUrls {
  return { ...DEFAULT_APP_URLS, ...overrides } as AppUrls;
}

/** Lazy singleton — apps may call `configureAppUrls()` at bootstrap. */
let configured: AppUrls = { ...DEFAULT_APP_URLS };

export function configureAppUrls(overrides: Partial<AppUrls>): void {
  configured = resolveAppUrls(overrides);
}

export const APP_URLS = {
  chat: () => configured.chat,
  studio: () => configured.studio,
  studioBiz: () => configured.studioBiz,
  web: () => configured.web,
  admin: () => configured.admin,
  devCenter: () => `${configured.admin}/devcenter`,
  observatory: () => `${configured.admin}/observatory`,
  marketplace: () => `${configured.web}/marketplace`,
  docs: () => `${configured.web}/docs`,
  landing: () => configured.web,
  gateway: () => configured.gateway,
} as const;

export type AppNavContext = "web" | "chat" | "studio" | "studio-biz" | "admin";

/** Shared top-nav links for cross-app product navigation. */
export function productNavLinks(active: AppNavContext): NavLink[] {
  const web = APP_URLS.web();
  const isWeb = active === "web";

  const href = (path: string, external: string) => (isWeb ? path : external);

  return [
    { label: "产品", href: href("/", web), active: active === "web" },
    { label: "Chat", href: APP_URLS.chat(), active: active === "chat" },
    { label: "组件市场", href: href("/marketplace", `${web}/marketplace`), active: false },
    { label: "Studio", href: APP_URLS.studio(), active: active === "studio" },
    { label: "低代码", href: APP_URLS.studioBiz(), active: active === "studio-biz" },
    { label: "开发者中心", href: APP_URLS.devCenter(), active: active === "admin" },
    { label: "文档", href: href("/docs", `${web}/docs`), active: false },
  ];
}
