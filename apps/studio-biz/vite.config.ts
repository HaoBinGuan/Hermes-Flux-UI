import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Port pinned to match cross-app nav (studio-biz / 低代码 → 5175).
export default defineConfig({
  plugins: [react()],
  server: { port: 5175, strictPort: true, host: '127.0.0.1' },
});
