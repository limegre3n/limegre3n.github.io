#!/usr/bin/env node
/**
 * Redeploy an existing event with the current code (new features, fixes).
 * Reads events/<id>/env.json, builds the app with that event's config and deploys.
 * Photos and configuration are untouched.
 *
 *   npm run update-event -- --id <project-id> [--dry-run] [--verbose]
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { logLine, setLogFile } from './lib/exec.mjs';
import { eventDir, loadManifest, saveManifest } from './lib/manifest.mjs';
import { buildApp, deployWithRetry, installProblems, regionMismatch, webConfigFromEnv, viteEnv } from './lib/deploy.mjs';

const USAGE = 'Usage: npm run update-event -- --id <project-id> [--dry-run] [--verbose]';

async function main() {
  const { values: args } = parseArgs({
    args: process.argv.slice(2),
    options: {
      id: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      verbose: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (args.help || !args.id) { console.log(USAGE); return args.help ? 0 : 1; }
  const id = args.id;
  const dryRun = args['dry-run'];
  const envPath = join(eventDir(id), 'env.json');
  if (!existsSync(envPath)) {
    console.log(`✖ ${envPath} not found — was this event created with npm run new-event on this PC?`);
    console.log('  Recreate it with: npm run new-event -- --brief events/<id>/brief.json --only webapp');
    return 1;
  }
  const env = JSON.parse(readFileSync(envPath, 'utf8'));
  const manifest = loadManifest(id);
  const region = manifest.outputs.region || env.VITE_FB_FUNCTIONS_REGION || 'asia-southeast1';
  const mismatch = regionMismatch(region);
  if (mismatch) { console.log(`✖ ${mismatch}`); return 1; }
  const problems = installProblems();
  if (problems.length) { console.log(`✖ ${problems.join('\n  ')}`); return 1; }

  if (!dryRun) {
    setLogFile(join(eventDir(id), 'run.log'));
    logLine(`=== update-event ${id}`);
  }
  const log = args.verbose ? (l) => console.log(`      ${l}`) : undefined;
  const t0 = Date.now();
  console.log(`Updating ${id} (https://${id}.web.app)${dryRun ? ' — DRY RUN' : ''}`);
  try {
    // Rebuild the env from the stored web config so the region variable is always right.
    await buildApp(viteEnv(webConfigFromEnv(env), region), { dryRun, log });
    await deployWithRetry(id, {
      dryRun,
      log,
      onRetry: (n, ms, why) => console.log(`    Google is still setting this project up — waiting ${ms / 1000}s, retry ${n}/3\n      ${why}`),
    });
  } catch (err) {
    console.log(`✖ update failed after ${((Date.now() - t0) / 1000).toFixed(0)}s\n    ${err.message.split('\n').join('\n    ')}`);
    console.log(err.retryable
      ? `  Google is still setting this project up. Wait 10 minutes and run the same command again. Log: events/${id}/run.log`
      : `  Waiting will not fix this one. Send the lines above to your Claude session. Log: events/${id}/run.log`);
    return 1;
  }
  if (!dryRun) {
    manifest.outputs.lastUpdateAt = new Date().toISOString();
    saveManifest(manifest);
  }
  console.log(`✔ deployed in ${((Date.now() - t0) / 1000).toFixed(0)}s — open https://${id}.web.app/admin/ to check.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((c) => process.exit(c)).catch((err) => { console.error(`✖ ${err.message}`); process.exit(1); });
}
