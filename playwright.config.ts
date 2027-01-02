import { readFileSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

const PHONE = { ...devices["Pixel 7"] };
const CHORE_TICKS = /chores(-already|-no-names)?\.spec\.ts$/;
const BANK = /(riseup|inbox-stale-tap|inbox-toast-bar)\.spec\.ts$/;

export default defineConfig({
  testDir: "e2e",
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    {
      name: "mobile",
      testIgnore: [CHORE_TICKS, BANK],
      use: PHONE,
    },
    // These specs tick the same seeded chores. Run them one at a time, or one sees the other's ticks.
    {
      name: "chores",
      testMatch: CHORE_TICKS,
      workers: 1,
      use: PHONE,
    },
    // These specs reset the one fake bank and clear the one inbox. Run them one at a time,
    // or one spec's sync lands rows in the other's inbox.
    {
      name: "bank",
      testMatch: BANK,
      workers: 1,
      use: PHONE,
    },
  ],
  webServer: [
    {
      command: "node e2e/fake-riseup.mjs",
      url: "http://localhost:3101/health",
      reuseExistingServer: !process.env.CI,
    },
    {
    command: `npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    env: {
      AUTH_SECRET: "e2e-only-secret-not-used-anywhere-else",
      WEB_METRICS_RATE_LIMIT: "100000",
      AUTH_GOOGLE_ID: "e2e",
      AUTH_GOOGLE_SECRET: "e2e",
      AUTH_TRUST_HOST: "true",
      ALLOWED_EMAILS: "e2e@example.com,partner@example.com",
      ADMIN_EMAILS: "e2e@example.com",
      AUTH_E2E_LOGIN: "1",
      DATA_BACKEND: "memory",
      // Wednesday 2026-12-02, 12:00 in Jerusalem: chores run the same on any day (no Shabbat).
      CHORES_TEST_NOW: "1796205600000",
      // A public key only: with it the page shows the "turn on" button.
      VAPID_PUBLIC_KEY: "BJwxmMMjmSAG2HnA_R93eO8vhCbRxJFS5mNbj36CC2_Ie3Q3_p20CyYz3Zx4lgn13vaOpPGikm07-kANg1-XEmo",
      RISEUP_PAT: "e2e-token",
      RISEUP_API_BASE: "http://localhost:3101",
      // Fake Google (OAuth, Gmail) and Gemini, served by e2e/fake-riseup.mjs.
      GOOGLE_AUTH_BASE: "http://localhost:3101",
      GOOGLE_TOKEN_BASE: "http://localhost:3101",
      GMAIL_API_BASE: "http://localhost:3101",
      GEMINI_API_BASE: "http://localhost:3101",
      // Feedback goes to the same fake server, posing as GitHub.
      MONITORING_API_BASE: "http://localhost:3101",
      GITHUB_FEEDBACK_TOKEN: "e2e-token",
      GITHUB_API_BASE: "http://localhost:3101",
      // Decision deck: the deck branch and workflow dispatch, same fake server.
      DECK_BASE_URL: "http://localhost:3101/deck",
      GITHUB_DISPATCH_TOKEN: "e2e-token",
      // Fake Home Assistant (e2e/fake-ha.mjs), same server.
      HA_URL: "http://localhost:3101",
      HA_TOKEN: "e2e-token",
      // Test light ids (the real ones live in Secret Manager).
      HA_LIGHTS: readFileSync("src/lib/fixtures/ha-lights.json", "utf8"),
      // Fake TMDB (e2e/fake-tmdb.mjs), same server. The media bridge token is what the specs send.
      TMDB_TOKEN: "e2e-tmdb",
      TMDB_API_BASE: "http://localhost:3101/tmdb/3",
      TMDB_IMAGE_BASE: "http://localhost:3101/tmdb/img",
      MEDIA_BRIDGE_TOKEN: "e2e-bridge-token",
    },
  },
  ],
});
