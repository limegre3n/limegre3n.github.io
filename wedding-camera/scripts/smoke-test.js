/**
 * Production smoke test — exercises the LIVE backend exactly like a guest's phone does,
 * using only the public web config from app/.env.production (no service account needed).
 *
 *   node scripts/smoke-test.js [--pin <gallery-pin>]
 *
 * It signs in anonymously, registers a device named "Smoke Test", uploads a tiny JPEG,
 * waits for the finalize function's verdict, and confirms the quota was decremented.
 * Afterwards, hide the "Smoke Test" photo in the admin page (it never reaches the
 * gallery unless released while visible). The upload steps need the event window to be
 * OPEN (startAt <= now <= endAt) and uploads not paused — otherwise they are skipped and
 * the script exits 2. Logic lives in ops/lib/smoke.mjs.
 */
import { existsSync } from 'node:fs';
import { smokeTest, webConfigFromEnvFile } from '../ops/lib/smoke.mjs';

const envPath = new URL('../app/.env.production', import.meta.url);
if (!existsSync(envPath)) { console.error('app/.env.production not found — complete DEPLOYMENT.md Step 4 first.'); process.exit(1); }
const config = webConfigFromEnvFile(envPath);
const pinIdx = process.argv.indexOf('--pin');
const pin = pinIdx > 0 ? process.argv[pinIdx + 1] : undefined;

console.log(`Smoke test against ${config.projectId} (https://${config.projectId}.web.app)\n`);
const result = await smokeTest(config, { region: config.functionsRegion, pin, log: (line) => console.log(line) });
const failed = result.details.filter((d) => !d.ok).length;
if (!result.ok) console.log(`\n${failed} problem(s) found.`);
else if (result.skipped) console.log(`\nPartial pass — upload steps skipped (${result.skipped}). Widen the window temporarily to test the full pipeline.`);
else console.log('\n✓ Backend pipeline is live. Now hide the "Smoke Test" photo in the admin page.');
process.exit(!result.ok ? 1 : result.skipped ? 2 : 0);
