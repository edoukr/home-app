import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Firestore backend tests against the emulator: npm run test:emulator
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["src/**/*.emulator.test.ts"],
    testTimeout: 15000,
    coverage: {
      provider: "v8",
      include: ["src/lib/db/firestore.ts"],
      reporter: ["text"],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
