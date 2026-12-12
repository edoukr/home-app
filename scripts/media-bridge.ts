// Home PC bridge: sends media requests from the app to Sonarr/Radarr.
// Run: node scripts/media-bridge.ts <path-to-env-file>   (see README.md, "Media bridge")
import { BridgeAuthError, ROUND_EVERY_MS, newState, readConfig, runRound } from "../src/lib/media-bridge.ts";

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);

const envFile = process.argv[2];
if (envFile) process.loadEnvFile(envFile);
const read = readConfig(process.env);
if (!read.ok) {
  console.error(`Missing or bad settings: ${read.problems.join(", ")}`);
  process.exit(1);
}

const ctx = { cfg: read.config, fetchFn: fetch, log, now: Date.now };
const state = newState();
log(`media bridge started, app ${read.config.appUrl}`);

for (;;) {
  try {
    await runRound(state, ctx);
  } catch (e) {
    if (e instanceof BridgeAuthError) {
      log(`stopping: ${e.message}. Check MEDIA_BRIDGE_TOKEN.`);
      process.exit(1);
    }
    log(`retry later: ${e instanceof Error ? e.message : String(e)}`);
  }
  await new Promise((r) => setTimeout(r, ROUND_EVERY_MS));
}
