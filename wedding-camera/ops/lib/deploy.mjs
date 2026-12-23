/**
 * Build + deploy helpers shared by ops/new-event.mjs and ops/update-event.mjs.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, logLine, run, sleep } from './exec.mjs';

/** Region the client falls back to when VITE_FB_FUNCTIONS_REGION is unset (app/src/lib/firebase.js). */
export const CLIENT_DEFAULT_REGION = 'asia-southeast1';

/**
 * Failures worth waiting out on a brand-new project: Google's own "give it a few
 * minutes" messages. Deliberately whole phrases — every deploy, good or bad, prints
 * "ensuring required API eventarc.googleapis.com is enabled", so matching the bare word
 * made a permanent error look like a slow one and hid it for six minutes.
 */
export const RETRYABLE_DEPLOY = new RegExp([
  'using the Eventarc Service Agent',
  'permissions are propagated',
  'first time using 2nd gen functions',
  'retry the deployment in a few minutes',
  'service (?:agent|account|identity)\\b.{0,120}\\bdoes not exist',
].join('|'), 'i');

/** The lines a person needs to see from a failed deploy, errors first. */
export function deployReason(result, max = 12) {
  const lines = `${result.stderr || ''}\n${result.stdout || ''}`.split(/\r?\n/)
    .map((l) => l.trim()).filter(Boolean);
  const errors = [...new Set(lines.filter((l) => /\berror\b|failed|denied|not found|unable to|invalid/i.test(l)))];
  return (errors.length ? errors : lines).slice(-max);
}

/**
 * The REGION constant hard-coded in functions/index.js (where every function deploys).
 * @returns {string|null}
 */
export function functionsRegion() {
  const src = readFileSync(join(ROOT, 'functions', 'index.js'), 'utf8');
  const m = /const\s+REGION\s*=\s*['"]([a-z0-9-]+)['"]/.exec(src);
  return m ? m[1] : null;
}

/**
 * Error message when an event's region cannot be served by this checkout, else null.
 * The storage trigger must run in the bucket's region, and REGION is a code constant.
 * @param {string} region  the event's Firestore/Storage region
 */
export function regionMismatch(region) {
  const fnRegion = functionsRegion();
  if (fnRegion === region) return null;
  return `This event's region is ${region}, but functions/index.js deploys to REGION = '${fnRegion}'. `
    + 'The storage trigger must run in the bucket\'s region. Either use region '
    + `"${fnRegion}" in the brief, or change REGION at the top of functions/index.js to '${region}' `
    + '(and keep that change for every redeploy of this event) before running again.';
}

/**
 * Vite build environment for one event: the five VITE_FB_* values, plus
 * VITE_FB_FUNCTIONS_REGION when it differs from the client default.
 * @param {{ apiKey: string, authDomain: string, projectId: string, storageBucket: string, appId: string }} webConfig
 * @param {string} region
 * @returns {Record<string,string>}
 */
export function viteEnv(webConfig, region) {
  const env = {
    VITE_FB_API_KEY: webConfig.apiKey,
    VITE_FB_AUTH_DOMAIN: webConfig.authDomain,
    VITE_FB_PROJECT_ID: webConfig.projectId,
    VITE_FB_STORAGE_BUCKET: webConfig.storageBucket,
    VITE_FB_APP_ID: webConfig.appId,
  };
  if (region && region !== CLIENT_DEFAULT_REGION) env.VITE_FB_FUNCTIONS_REGION = region;
  return env;
}

/**
 * Turn an events/<id>/env.json (VITE_FB_* map) back into a web config.
 * @param {Record<string,string>} env
 */
export function webConfigFromEnv(env) {
  return {
    apiKey: env.VITE_FB_API_KEY,
    authDomain: env.VITE_FB_AUTH_DOMAIN,
    projectId: env.VITE_FB_PROJECT_ID,
    storageBucket: env.VITE_FB_STORAGE_BUCKET,
    appId: env.VITE_FB_APP_ID,
  };
}

/**
 * Problems that would make a build/deploy fail before it starts (missing installs).
 * @returns {string[]}
 */
export function installProblems() {
  const problems = [];
  if (!existsSync(join(ROOT, 'node_modules', 'vite'))) problems.push('root node_modules missing — run `npm install` in wedding-camera/');
  if (!existsSync(join(ROOT, 'functions', 'node_modules', 'firebase-functions'))) {
    problems.push('functions/node_modules missing — run `npm install` inside wedding-camera/functions/');
  }
  return problems;
}

/**
 * `npm run build` with the event's VITE_FB_* values in the process environment
 * (they take priority over any app/.env.production left from another event).
 * @param {Record<string,string>} env
 * @param {{ dryRun?: boolean, log?: (l: string) => void }} [opts]
 */
export function buildApp(env, { dryRun = false, log } = {}) {
  if (dryRun) console.log(`    (env ${Object.keys(env).join(', ')})`);
  return run('npm', ['run', 'build'], { env, dryRun, log });
}

/**
 * `firebase deploy` for one project. On a first-deploy propagation failure it waits and
 * retries `--only functions` up to `retries` times, then re-deploys the other targets
 * once so hosting is released even if the first full deploy stopped at functions.
 * @param {string} projectId
 * @param {{ dryRun?: boolean, log?: (l: string) => void, waitMs?: number, retries?: number,
 *   onRetry?: (attempt: number, waitMs: number, reason: string) => void }} [opts]
 * @returns {Promise<{ attempts: number }>}
 */
export async function deployWithRetry(projectId, { dryRun = false, log, waitMs = 120000, retries = 3, onRetry } = {}) {
  const base = ['deploy', '--project', projectId, '--non-interactive', '--force'];
  const first = await run('firebase', base, { dryRun, log, allowFail: true });
  if (first.code === 0) return { attempts: 1 };
  const output = `${first.stdout}\n${first.stderr}`;
  if (!RETRYABLE_DEPLOY.test(output)) throw deployError(first);
  let last = first;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    if (onRetry) onRetry(attempt, waitMs, deployReason(last, 1)[0] || '');
    logLine(`deploy: propagation failure, waiting ${waitMs / 1000}s before retry ${attempt}/${retries}`);
    await sleep(waitMs);
    last = await run('firebase', [...base, '--only', 'functions'], { log, allowFail: true });
    if (last.code === 0) {
      await run('firebase', [...base, '--only', 'hosting,firestore,storage'], { log });
      return { attempts: attempt + 1 };
    }
    if (!RETRYABLE_DEPLOY.test(`${last.stdout}\n${last.stderr}`)) break;
  }
  throw deployError(last);
}

function deployError(result) {
  const err = new Error(`firebase deploy failed (exit ${result.code}):\n${deployReason(result).join('\n')}`);
  err.retryable = RETRYABLE_DEPLOY.test(`${result.stdout}\n${result.stderr}`);
  err.result = result;
  return err;
}
