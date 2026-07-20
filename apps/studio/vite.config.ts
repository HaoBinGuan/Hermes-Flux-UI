import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Port pinned to match cross-app nav (studio → 5174).
export default defineConfig({
  plugins: [react()],
  server: { port: 5174, strictPort: true, host: '127.0.0.1' },
});
