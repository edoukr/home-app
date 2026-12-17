import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    // Test light ids (the real ones live in Secret Manager, see src/lib/smart-home-lights.ts).
    env: { HA_LIGHTS: readFileSync(new URL("./src/lib/fixtures/ha-lights.json", import.meta.url), "utf8") },
    include: ["src/**/*.test.{ts,tsx}", ".github/scripts/**/*.test.mjs"],
    exclude: ["src/**/*.emulator.test.ts", "node_modules/**"],
    coverage: {
      provider: "v8",
      // Logic lives in src/lib and API routes: 100% required.
      // Pages and auth wiring are covered by Playwright (e2e/).
      include: ["src/lib/**", "src/app/api/health/**"],
      // Firestore impl is covered by the emulator run (vitest.emulator.config.ts).
      exclude: ["src/lib/db/firestore.ts", "src/lib/db/contract.ts", "src/lib/db/types.ts", "**/*.test.ts"],
      reporter: ["text", "json-summary"],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
