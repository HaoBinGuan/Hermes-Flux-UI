import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Port pinned to match the AppTopNav external link in flux-ui-web (see
// plan/策划/交互完善.md §8: chat-demo → 5173). Do NOT change without also
// updating those links.
export default defineConfig({
  plugins: [react()],
  // Bind to 127.0.0.1 explicitly. The default `localhost` in some Node
  // resolvers/OS combinations binds only to ::1, which breaks tools that
  // connect to 127.0.0.1 (in-app browser, some curl builds).
  server: { port: 5173, strictPort: true, host: '127.0.0.1' },
});
