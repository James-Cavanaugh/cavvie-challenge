import { defineConfig } from "vitest/config";

// Unit tests for the pure helpers in src/lib. Screens are covered end to end
// by scripts/e2e.mjs (Playwright against the real Flask server).
export default defineConfig({
  define: { __THEME_LAB__: "false" },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    reporters: ["default"],
  },
});
