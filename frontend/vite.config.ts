import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode, command }) => ({
  // The hosted preview is served from a sub-path, so its assets load relatively.
  base: mode === "artifact" ? "./" : "/",
  // Theme Lab exists on the dev server only, unless a build asks for it with VITE_THEME_LAB=1.
  define: { __THEME_LAB__: JSON.stringify(command === "serve" || process.env.VITE_THEME_LAB === "1") },
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // `npm run dev` for frontend work: the Flask server (python run.py) answers /api and live updates.
    proxy: {
      "/api": { target: "http://127.0.0.1:5000", changeOrigin: false },
      "/socket.io": { target: "http://127.0.0.1:5000", ws: true, changeOrigin: false },
    },
  },
}));
