/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CHAT_URL?: string;
  readonly VITE_STUDIO_URL?: string;
  readonly VITE_STUDIO_BIZ_URL?: string;
  readonly VITE_WEB_URL?: string;
  readonly VITE_ADMIN_URL?: string;
  readonly VITE_GATEWAY_URL?: string;
  readonly VITE_GATEWAY_HTTP?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
