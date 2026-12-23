#!/usr/bin/env node
/**
 * Event Kit orchestrator: create, deploy and hand over a new event project from one
 * brief file. Every step is idempotent (check before create) and recorded in
 * events/<id>/manifest.json, so a failed run continues with --resume.
 *
 *   npm run new-event -- --brief events/<id>/brief.json [--resume] [--from <step>]
 *                        [--only <step>] [--dry-run] [--yes] [--verbose]
 *
 * Runbook: docs/OPERATIONS.md. Agent procedure: .claude/skills/new-event/SKILL.md.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadBrief, validateBrief } from './lib/brief.mjs';
import { buildEventDocs, newSalt, readEventDocs, writeEventDocs } from './lib/event-docs.mjs';
import { ensureAdmin, generatePassword } from './lib/admin-user.mjs';
import { renderQr } from './lib/qr.mjs';
import { probeCallable, smokeTest } from './lib/smoke.mjs';
import { writeKit } from './lib/kit.mjs';
import {
  ROOT, addSecret, ask, json, parseJsonLoose, run, setLogFile, logLine, sleep,
} from './lib/exec.mjs';
import {
  addFirebaseBucket, createDefaultBucket, getAuthConfig, getProjectNumber, initializeAuth, setAuthProviders,
} from './lib/google.mjs';
import {
  EVENTS_DIR, eventDir, loadManifest, manifestPath, markDone, markFailed, markManual, markStart, saveManifest,
} from './lib/manifest.mjs';
import {
  buildApp, deployWithRetry, installProblems, regionMismatch, viteEnv,
} from './lib/deploy.mjs';

/** Steps in run order. */
export const STEP_NAMES = [
  'validate', 'project', 'budget', 'firestore', 'storage', 'auth', 'webapp',
  'deploy', 'iam', 'seed', 'admins', 'verify', 'kit',
];

/** APIs every event project needs (enabled in the `project` step). */
export const SERVICES = [
  'firebase.googleapis.com', 'firestore.googleapis.com', 'storage.googleapis.com',
  'firebasestorage.googleapis.com', 'firebasehosting.googleapis.com', 'identitytoolkit.googleapis.com',
  'cloudfunctions.googleapis.com', 'cloudbuild.googleapis.com', 'artifactregistry.googleapis.com',
  'eventarc.googleapis.com', 'pubsub.googleapis.com', 'cloudscheduler.googleapis.com',
  'run.googleapis.com', 'billingbudgets.googleapis.com',
];

const WEB_APP_NAME = 'wedding-camera';
const DEFAULT_BUDGET = '25USD';
const SLOW = { project: '1–3 min', deploy: '5–15 min', verify: '~1 min' };

/** Fix hints printed when a step fails (the failure playbook, docs/OPERATIONS.md). */
const HINTS = {
  validate: 'Fix the listed fields in the brief and run the same command again.',
  project: 'Project ids are global: if the id is taken, set a different "id" in the brief. '
    + 'If billing linking failed, check you are a Billing Account User on the account '
    + '(console.cloud.google.com/billing) and that the project quota is not exhausted '
    + '(npm run preflight).',
  budget: 'Non-blocking. Create the budget by hand: Billing → Budgets & alerts → Create budget.',
  firestore: 'If "already exists" in another location, the region cannot be changed: retire the '
    + 'project and start again with a new id, or set the brief region to the existing location.',
  storage: 'Firebase console → Build → Storage → Get started → production mode → same region as Firestore.',
  auth: 'Firebase console → Build → Authentication → Get started → enable Anonymous and Email/Password.',
  webapp: 'Firebase console → Project settings → Your apps → </> Web, nickname wedding-camera; then --resume.',
  deploy: 'Read the tail above and events/<id>/run.log. Propagation errors are retried automatically; '
    + 'if it still fails wait 5 minutes and --resume. Missing installs: npm install (root and functions/).',
  iam: 'Cloud console → IAM → the -compute@developer.gserviceaccount.com principal → add role '
    + '"Service Account Token Creator". If the account does not exist yet, wait a minute and --resume.',
  seed: 'Run `gcloud auth application-default login` (Admin SDK credentials) and --resume.',
  admins: 'Run `gcloud auth application-default login`; check Authentication is initialised (auth step).',
  verify: 'See the failed check above. Hosting 404: re-run --only deploy. Anonymous read failing: auth step. '
    + 'Missing functions: re-run --only deploy.',
  kit: 'Re-run with --only kit.',
};

/* ------------------------------------------------------------------ helpers */

/** Tag a step result as needing a manual console action. */
function manual(instruction, outputs = {}, { blocking = false } = {}) {
  return { ...outputs, _manual: instruction, _blocking: blocking };
}

/** Split underscore-prefixed control keys from real outputs. */
function splitOutputs(result = {}) {
  const outputs = {};
  const control = {};
  for (const [k, v] of Object.entries(result || {})) {
    if (k.startsWith('_')) control[k.slice(1)] = v; else outputs[k] = v;
  }
  return { outputs, control };
}

function readJsonIfExists(path) {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8'));
}

function writeJson(path, data, mode) {
  mkdirSync(resolve(path, '..'), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`, mode ? { mode } : undefined);
}

/** Working secrets for one event (PIN, salt, generated passwords); git-ignored. */
function secretsPath(id) {
  return join(eventDir(id), 'secrets.json');
}

function saveSecrets(ctx) {
  if (ctx.dryRun) return;
  writeJson(secretsPath(ctx.id), ctx.secrets, 0o600);
}

/** True when a gcloud/firebase "describe/list" call shows the resource exists. */
const exists = (ctx, res) => !ctx.dryRun && res.code === 0;

/** "Wedding Alex Sam" — a valid project display name (4–30 allowed characters). */
function projectDisplayName(brief) {
  const clean = String(brief.coupleNames || brief.label || brief.id)
    .normalize('NFKD').replace(/[^A-Za-z0-9 '!-]/g, ' ').replace(/\s+/g, ' ').trim();
  return `Wedding ${clean}`.slice(0, 30).trim();
}

/** Text of the resume command for this brief. */
function resumeCommand(ctx, extra = '--resume') {
  const briefArg = relative(ROOT, ctx.lockPath).split('\\').join('/');
  return `npm run new-event -- --brief ${briefArg} ${extra}`;
}

/** Public URLs of an event. */
function eventUrls(id, slug) {
  const hostingUrl = `https://${id}.web.app`;
  return {
    hostingUrl,
    cameraUrl: `${hostingUrl}/e/${slug}/`,
    galleryUrl: `${hostingUrl}/gallery/${slug}/`,
    adminUrl: `${hostingUrl}/admin/`,
  };
}

/**
 * Extract the web SDK config from `firebase apps:sdkconfig WEB <appId> --json` output.
 * Handles `{ result: { sdkConfig } }`, `{ result: { fileContents } }` (JSON or a JS
 * snippet such as `firebase.initializeApp({...})`), a bare config object, or raw text.
 * @param {any} data  parsed JSON (may be null)
 * @param {string} stdout  raw output
 * @returns {{ apiKey?: string, authDomain?: string, projectId?: string, storageBucket?: string, appId?: string }}
 */
export function parseSdkConfig(data, stdout = '') {
  const keys = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'appId'];
  const pick = (o) => (o && typeof o === 'object' && o.apiKey ? Object.fromEntries(keys.map((k) => [k, o[k]])) : null);
  const r = data && (data.result ?? data);
  const direct = pick(r?.sdkConfig) || pick(r);
  if (direct) return direct;
  const text = typeof r?.fileContents === 'string' ? r.fileContents : String(stdout || '');
  const asJson = pick(parseJsonLoose(text));
  if (asJson) return asJson;
  const out = {};
  for (const k of keys) {
    const m = new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`).exec(text);
    if (m) out[k] = m[1];
  }
  return out;
}

/** Lazily initialised Admin SDK app for the event project (ADC credentials). */
async function adminApp(ctx) {
  if (ctx.adminApp) return ctx.adminApp;
  // User ADC needs a quota project for identitytoolkit; firebase-admin honours this.
  process.env.GOOGLE_CLOUD_QUOTA_PROJECT = ctx.id;
  process.env.GOOGLE_CLOUD_PROJECT = ctx.id;
  const { initializeApp, applicationDefault } = await import('firebase-admin/app');
  ctx.adminApp = initializeApp({ credential: applicationDefault(), projectId: ctx.id }, `kit-${ctx.id}`);
  return ctx.adminApp;
}

/** Print an indented detail line (dry-run plans, notes). */
function detail(text) {
  console.log(`    ${text}`);
}

/* -------------------------------------------------------------------- steps */

/** validate: brief already validated during setup; record the resolved identity. */
async function stepValidate(ctx) {
  const b = ctx.brief;
  return {
    projectId: b.id,
    slug: b.slug,
    region: b.region,
    timeZone: b.timeZone,
    startAt: b.startAt.toISOString(),
    endAt: b.endAt.toISOString(),
    deleteBy: b.deleteBy.toISOString(),
    ...eventUrls(b.id, b.slug),
  };
}

/** project: create the GCP project, add Firebase, link billing, enable APIs. */
async function stepProject(ctx) {
  const { id } = ctx;
  const o = { dryRun: ctx.dryRun };
  const desc = await json('gcloud', ['projects', 'describe', id, '--format=json'], { ...o, allowFail: true });
  if (exists(ctx, desc)) {
    if (desc.data?.lifecycleState && desc.data.lifecycleState !== 'ACTIVE') {
      throw new Error(`project ${id} exists but is ${desc.data.lifecycleState} — pick a new id`);
    }
    detail(`project ${id} already exists`);
  } else {
    await run('gcloud', ['projects', 'create', id, `--name=${projectDisplayName(ctx.brief)}`], o);
  }

  const fbList = await json('firebase', ['projects:list', '--json'], { ...o, allowFail: true });
  const isFirebase = !ctx.dryRun && (fbList.data?.result || []).some((p) => p.projectId === id);
  if (!isFirebase) {
    const add = await run('firebase', ['projects:addfirebase', id, '--non-interactive'], { ...o, allowFail: true });
    if (add.code !== 0 && !/already|ALREADY_EXISTS/i.test(`${add.stdout}${add.stderr}`)) {
      throw new Error(`firebase projects:addfirebase failed:\n${(add.stderr || add.stdout).trim().split('\n').slice(-8).join('\n')}`);
    }
  }

  const bill = await json('gcloud', ['billing', 'projects', 'describe', id, '--format=json'], { ...o, allowFail: true });
  const wanted = `billingAccounts/${ctx.brief.billingAccount}`;
  if (!(exists(ctx, bill) && bill.data?.billingEnabled && bill.data?.billingAccountName === wanted)) {
    await run('gcloud', ['billing', 'projects', 'link', id, `--billing-account=${ctx.brief.billingAccount}`], o);
  }

  await run('gcloud', ['services', 'enable', ...SERVICES, `--project=${id}`], o);
  const num = await getProjectNumber(id, o);
  if (!num.ok) throw new Error(`could not read the project number: ${JSON.stringify(num.body).slice(0, 300)}`);
  return { projectNumber: num.projectNumber, billingAccount: ctx.brief.billingAccount };
}

/** budget: $25 budget with 50/90/100% alerts on this project (non-blocking manual fallback). */
async function stepBudget(ctx) {
  const { id } = ctx;
  const account = ctx.brief.billingAccount;
  const displayName = `Wedding camera ${id}`;
  const amount = ctx.brief.budgetAmount || DEFAULT_BUDGET;
  const o = { dryRun: ctx.dryRun, allowFail: true };
  const list = await json('gcloud', ['billing', 'budgets', 'list', `--billing-account=${account}`,
    `--billing-project=${id}`, '--format=json'], o);
  const found = exists(ctx, list) && (list.data || []).find((b) => b.displayName === displayName);
  if (found) return { budgetName: found.name, _status: 'skipped', _note: 'already exists' };
  const res = await json('gcloud', ['billing', 'budgets', 'create', `--billing-account=${account}`,
    `--billing-project=${id}`, `--display-name=${displayName}`, `--budget-amount=${amount}`,
    '--threshold-rule=percent=0.5', '--threshold-rule=percent=0.9', '--threshold-rule=percent=1.0',
    `--filter-projects=projects/${ctx.out.projectNumber}`, '--format=json'], o);
  if (res.code === 0) return { budgetName: res.data?.name || displayName };
  return manual(
    `Create the budget by hand: https://console.cloud.google.com/billing/${account}/budgets → `
    + `Create budget → name "${displayName}" → Projects: ${id} → amount ${amount} (in the billing `
    + 'account\'s currency) → thresholds 50%, 90%, 100% → Finish. '
    + `(gcloud said: ${(res.stderr || '').trim().split('\n').pop()})`,
  );
}

/** firestore: the (default) Native database in the brief's region. */
async function stepFirestore(ctx) {
  const { id, region } = ctx;
  const o = { dryRun: ctx.dryRun };
  const desc = await json('gcloud', ['firestore', 'databases', 'describe', '--database=(default)',
    `--project=${id}`, '--format=json'], { ...o, allowFail: true });
  if (exists(ctx, desc)) {
    const loc = desc.data?.locationId;
    if (loc && loc !== region) {
      throw new Error(`Firestore already exists in ${loc}, but the brief says ${region}; the location cannot change`);
    }
    return { firestoreLocation: loc || region, _status: 'skipped', _note: 'already exists' };
  }
  await run('gcloud', ['firestore', 'databases', 'create', '--database=(default)', `--location=${region}`,
    '--type=firestore-native', `--project=${id}`], o);
  return { firestoreLocation: region };
}

/** storage: <id>.firebasestorage.app in the region, linked to Firebase. */
async function stepStorage(ctx) {
  const { id, region } = ctx;
  const bucket = `${id}.firebasestorage.app`;
  const o = { dryRun: ctx.dryRun };
  const manualText = 'Firebase console → https://console.firebase.google.com/project/'
    + `${id}/storage → Get started → "Start in production mode" → location ${region} → Done. `
    + `The bucket must be named ${bucket}. Then run: ${resumeCommand(ctx)}`;

  const desc = await json('gcloud', ['storage', 'buckets', 'describe', `gs://${bucket}`, `--project=${id}`,
    '--format=json'], { ...o, allowFail: true });
  let linked = false;
  if (!exists(ctx, desc)) {
    const created = await run('gcloud', ['storage', 'buckets', 'create', `gs://${bucket}`, `--project=${id}`,
      `--location=${region}`, '--uniform-bucket-level-access'], { ...o, allowFail: true });
    if (created.code !== 0) {
      logLine('bucket create via gcloud failed; trying the Firebase defaultBucket API');
      const def = await createDefaultBucket(id, region, o);
      if (!def.ok && def.status !== 409) {
        return manual(manualText, { bucket }, { blocking: true });
      }
      linked = true;
    }
  } else {
    const loc = String(desc.data?.location || '').toLowerCase();
    if (loc && loc !== region) throw new Error(`bucket ${bucket} is in ${loc}, not ${region}`);
  }
  if (!linked) {
    const add = await addFirebaseBucket(id, bucket, o);
    if (!add.ok && add.status !== 409) {
      return manual(`${manualText} (Linking via API failed: HTTP ${add.status})`, { bucket }, { blocking: true });
    }
  }
  return { bucket };
}

/** auth: Anonymous + Email/Password providers (non-blocking manual fallback). */
async function stepAuth(ctx) {
  const { id } = ctx;
  const o = { dryRun: ctx.dryRun };
  const manualText = `Firebase console → https://console.firebase.google.com/project/${id}/authentication `
    + '→ Get started → Sign-in method → Add new provider → Anonymous → Enable → Save; Add new provider '
    + '→ Email/Password → Enable (leave "Email link" off) → Save.';
  const current = await getAuthConfig(id, o);
  if (!ctx.dryRun && current.ok) {
    const s = current.body?.signIn || {};
    if (s.anonymous?.enabled && s.email?.enabled && s.email?.passwordRequired !== false) {
      return { authProviders: 'anonymous,email', _status: 'skipped', _note: 'already enabled' };
    }
  }
  if (ctx.dryRun || current.status === 404) {
    const init = await initializeAuth(id, o);
    if (!init.ok && init.status !== 409) logLine(`initializeAuth: HTTP ${init.status}`);
  }
  const res = await setAuthProviders(id, o);
  if (res.ok) return { authProviders: 'anonymous,email' };
  return manual(`${manualText} (API said HTTP ${res.status})`);
}

/** webapp: register the Web app, fetch its SDK config, make sure a Hosting site exists. */
async function stepWebapp(ctx) {
  const { id } = ctx;
  const o = { dryRun: ctx.dryRun };
  const list = await json('firebase', ['apps:list', 'WEB', '--project', id, '--json'], { ...o, allowFail: true });
  let appId = (list.data?.result || []).find((a) => a.displayName === WEB_APP_NAME)?.appId;
  if (!appId) {
    const created = await json('firebase', ['apps:create', 'WEB', WEB_APP_NAME, '--project', id, '--json'], o);
    appId = created.data?.result?.appId || (ctx.dryRun ? '1:000000000000:web:dryrun' : undefined);
    if (!appId) throw new Error('firebase apps:create did not return an appId');
  }
  const sdk = await json('firebase', ['apps:sdkconfig', 'WEB', appId, '--project', id, '--json'], o);
  let cfg = parseSdkConfig(sdk.data, sdk.stdout);
  if (ctx.dryRun) {
    cfg = { apiKey: 'DRY-RUN-API-KEY', authDomain: `${id}.firebaseapp.com`, projectId: id, appId };
  }
  const bucket = ctx.out.bucket || `${id}.firebasestorage.app`;
  if (cfg.storageBucket && cfg.storageBucket !== bucket) {
    detail(`⚠ SDK config reports storageBucket ${cfg.storageBucket}; using ${bucket}`);
  }
  const webConfig = {
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain || `${id}.firebaseapp.com`,
    projectId: cfg.projectId || id,
    storageBucket: bucket,
    appId: cfg.appId || appId,
  };
  if (!webConfig.apiKey) throw new Error('could not read apiKey from firebase apps:sdkconfig output (see run.log)');
  const env = viteEnv(webConfig, ctx.region);
  if (!ctx.dryRun) writeJson(join(eventDir(id), 'env.json'), env);
  else detail(`write events/${id}/env.json (${Object.keys(env).join(', ')})`);

  const sites = await json('firebase', ['hosting:sites:list', '--project', id, '--json'], { ...o, allowFail: true });
  const siteList = sites.data?.result?.sites || sites.data?.result || [];
  const hasSite = !ctx.dryRun && Array.isArray(siteList) && siteList.some((s) => String(s.name || '').endsWith(`/sites/${id}`));
  if (!hasSite) {
    const created = await run('firebase', ['hosting:sites:create', id, '--project', id, '--non-interactive'],
      { ...o, allowFail: true });
    if (created.code !== 0 && !/already|exists/i.test(`${created.stdout}${created.stderr}`)) {
      logLine('hosting:sites:create failed; firebase deploy will try to create the default site');
    }
  }
  return { appId, webConfig, hostingUrl: `https://${id}.web.app` };
}

/** deploy: build the app with this event's config and deploy everything. */
async function stepDeploy(ctx) {
  const mismatch = regionMismatch(ctx.region);
  if (mismatch) throw new Error(mismatch);
  const problems = installProblems();
  if (problems.length) throw new Error(problems.join('\n'));
  const envPath = join(eventDir(ctx.id), 'env.json');
  const env = ctx.dryRun ? viteEnv(ctx.out.webConfig, ctx.region) : readJsonIfExists(envPath);
  if (!env) throw new Error(`${envPath} missing — run --only webapp first`);
  const log = ctx.verbose ? (l) => console.log(`      ${l}`) : undefined;
  await buildApp(env, { dryRun: ctx.dryRun, log });
  const { attempts } = await deployWithRetry(ctx.id, {
    dryRun: ctx.dryRun,
    log,
    onRetry: (n, ms, why) => detail(`Google is still setting the project up — waiting ${ms / 1000}s, retry ${n}/3: ${why}`),
  });
  return { deployedAt: new Date().toISOString(), deployAttempts: attempts };
}

/** iam: let the functions' runtime account sign URLs (ZIP downloads). */
async function stepIam(ctx) {
  const { id } = ctx;
  const member = `serviceAccount:${ctx.out.projectNumber}-compute@developer.gserviceaccount.com`;
  const role = 'roles/iam.serviceAccountTokenCreator';
  const policy = await json('gcloud', ['projects', 'get-iam-policy', id, '--format=json'], { dryRun: ctx.dryRun, allowFail: true });
  const has = exists(ctx, policy) && (policy.data?.bindings || []).some((b) => b.role === role && (b.members || []).includes(member));
  if (has) return { tokenCreator: member, _status: 'skipped', _note: 'already granted' };
  const args = ['projects', 'add-iam-policy-binding', id, `--member=${member}`, `--role=${role}`,
    '--condition=None', '--format=json'];
  for (let attempt = 1; ; attempt += 1) {
    const res = await run('gcloud', args, { dryRun: ctx.dryRun, allowFail: true });
    if (res.code === 0) break;
    if (attempt >= 3 || !/does not exist|not found/i.test(res.stderr)) {
      throw new Error(`add-iam-policy-binding failed: ${res.stderr.trim().split('\n').slice(-4).join('\n')}`);
    }
    detail(`service account not visible yet — waiting 30s (${attempt}/3)`);
    await sleep(30000);
  }
  return { tokenCreator: member };
}

/** seed: write config/event, config/private, counters/event with the Admin SDK. */
async function stepSeed(ctx) {
  if (ctx.dryRun) {
    detail('firebase-admin (ADC) → write config/event, config/private (salted PIN hash), counters/event');
    return { seeded: true };
  }
  const { getFirestore } = await import('firebase-admin/firestore');
  const db = getFirestore(await adminApp(ctx));
  const existing = await readEventDocs(db);
  const salt = ctx.secrets.salt || existing.priv?.galleryPinSalt || newSalt();
  ctx.secrets.salt = salt;
  saveSecrets(ctx);
  const docs = buildEventDocs(ctx.brief, { salt, existing });
  const { counterCreated } = await writeEventDocs(db, docs);
  return { seededAt: new Date().toISOString(), counterCreated };
}

/**
 * Create/confirm one admin. The password is saved to secrets.json BEFORE the user is
 * created (so a crash cannot lose it) and dropped again if the user already existed,
 * because ensureAdmin never changes an existing user's password. `owner` adds the
 * owner claim (ADMIN-012: only the business's login can move the camera window).
 * @returns {Promise<string>} uid
 */
async function ensureOneAdmin(ctx, auth, { key, email, given, displayName, owner = false }) {
  const known = given || ctx.secrets[key];
  const password = known || generatePassword();
  addSecret(password);
  if (!given) { ctx.secrets[key] = password; saveSecrets(ctx); }
  const res = await ensureAdmin(auth, {
    email, password, owner, ...(displayName ? { displayName } : {}),
  });
  if (res.created) {
    if (given) ctx.secrets[key] = given;
    delete ctx.secrets[`${key}Note`];
  } else if (!known) {
    delete ctx.secrets[key];
    ctx.secrets[`${key}Note`] = 'user already existed — password unchanged';
  }
  saveSecrets(ctx);
  return res.uid;
}

/**
 * admins: owner + client logins with the admin claim. The owner login also gets the
 * owner claim (ADMIN-012: Camera window card); the client login never does.
 */
async function stepAdmins(ctx) {
  const { owner, client, clientPassword } = ctx.brief.admins;
  const envOwner = process.env.OWNER_ADMIN_PASSWORD || '';
  addSecret(envOwner);
  if (ctx.dryRun) {
    detail(`firebase-admin (ADC) → ensure admin + owner ${owner} (password: ${envOwner ? 'OWNER_ADMIN_PASSWORD' : 'generated'})`);
    if (client) detail(`firebase-admin (ADC) → ensure admin ${client}, no owner claim (password: ${clientPassword ? 'from brief' : 'generated'})`);
    return { ownerEmail: owner, clientEmail: client || null };
  }
  const { getAuth } = await import('firebase-admin/auth');
  const auth = getAuth(await adminApp(ctx));
  const out = { ownerEmail: owner, clientEmail: client || null };
  if (envOwner) {
    // The operator chose this password; do not copy it into files.
    const res = await ensureAdmin(auth, { email: owner, password: envOwner, owner: true });
    out.ownerUid = res.uid;
    delete ctx.secrets.ownerPassword;
    ctx.secrets.ownerPasswordNote = res.created ? 'set from OWNER_ADMIN_PASSWORD' : 'user already existed — password unchanged';
    saveSecrets(ctx);
  } else {
    out.ownerUid = await ensureOneAdmin(ctx, auth, { key: 'ownerPassword', email: owner, owner: true });
  }
  if (client) {
    out.clientUid = await ensureOneAdmin(ctx, auth, {
      key: 'clientPassword', email: client, given: clientPassword, displayName: ctx.brief.coupleNames,
    });
  }
  return out;
}

/** Fetch a URL a few times until it answers 200. */
async function fetchOk(url, tries = 4) {
  let status = 0;
  for (let i = 0; i < tries; i += 1) {
    try {
      status = (await fetch(url, { redirect: 'follow' })).status;
      if (status === 200) return { ok: true, status };
    } catch (err) {
      status = String(err.message);
    }
    await sleep(5000);
  }
  return { ok: false, status };
}

/** Anonymous guest read of config/event with the public web config. */
async function anonymousConfigRead(webConfig, slug) {
  const { initializeApp, deleteApp } = await import('firebase/app');
  const { getAuth, signInAnonymously } = await import('firebase/auth');
  const { getFirestore, doc, getDoc } = await import('firebase/firestore');
  const app = initializeApp(webConfig, `verify-${Date.now()}`);
  try {
    await signInAnonymously(getAuth(app));
    const snap = await getDoc(doc(getFirestore(app), 'config', 'event'));
    if (!snap.exists()) return { ok: false, info: 'config/event missing' };
    const same = snap.data().slug === slug;
    return { ok: same, info: same ? 'slug matches' : 'slug differs from the brief' };
  } catch (err) {
    return { ok: false, info: err.code || err.message };
  } finally {
    await deleteApp(app).catch(() => {});
  }
}

/** verify: hosting, anonymous read, functions present, PIN callable, smoke test if open. */
async function stepVerify(ctx) {
  const { id, region } = ctx;
  const urls = eventUrls(id, ctx.brief.slug);
  if (ctx.dryRun) {
    detail(`GET ${urls.hostingUrl} and ${urls.cameraUrl} → expect 200`);
    detail('anonymous sign-in + read config/event (public web config)');
    await run('gcloud', ['functions', 'list', `--project=${id}`, '--format=json'], { dryRun: true });
    detail('callable verifyGalleryPin with a wrong PIN → expect { ok: false }');
    detail('smoke test (upload a tiny photo) only if the event window is open now');
    return { verified: true };
  }
  const webConfig = ctx.out.webConfig;
  const checks = [];
  const add = (name, ok, info = '') => {
    checks.push({ name, ok, info });
    detail(`${ok ? '✔' : '✖'} ${name}${info ? ` — ${info}` : ''}`);
  };

  const home = await fetchOk(urls.hostingUrl);
  add('hosting answers 200', home.ok, `HTTP ${home.status}`);
  const cam = await fetchOk(urls.cameraUrl, 2);
  add('camera URL answers 200', cam.ok, `HTTP ${cam.status}`);

  const read = await anonymousConfigRead(webConfig, ctx.brief.slug);
  add('anonymous guest can read config/event', read.ok, read.info);

  const fns = await json('gcloud', ['functions', 'list', `--project=${id}`, '--format=json'], { allowFail: true });
  const names = (fns.data || []).map((f) => String(f.name || '').split('/').pop());
  for (const fn of ['onUploadFinalize', 'verifyGalleryPin']) add(`function ${fn} deployed`, names.includes(fn));

  const wrongPin = ctx.brief.pin === '000000' ? '111111' : '000000';
  const probe = await probeCallable(webConfig, region, 'verifyGalleryPin', { pin: wrongPin });
  add('verifyGalleryPin rejects a wrong PIN', probe.ok && probe.data?.ok === false, probe.error || '');

  let smoke = 'skipped';
  const now = Date.now();
  if (now >= ctx.brief.startAt.getTime() && now <= ctx.brief.endAt.getTime()) {
    const res = await smokeTest(webConfig, { projectId: id, region, log: (l) => logLine(`smoke: ${l}`), pin: undefined });
    smoke = res.skipped ? `skipped (${res.skipped})` : res.ok ? 'passed' : 'failed';
    add('guest smoke test (upload → verdict → quota)', res.ok || !!res.skipped,
      res.details.filter((d) => !d.ok).map((d) => d.step).join('; '));
  } else {
    detail(`⚠ smoke test skipped: the event window is not open now. During the window run: ${resumeCommand(ctx, '--only verify')}`);
  }
  const failed = checks.filter((c) => !c.ok);
  if (failed.length) throw new Error(`verification failed: ${failed.map((c) => c.name).join('; ')}`);
  return { verifiedAt: new Date().toISOString(), smoke };
}

/** Context object for the kit renderer (renderSummary/renderHandover/writeKit). */
function kitContext(ctx) {
  const b = ctx.brief;
  const admins = [{ role: 'owner', email: b.admins.owner, password: ctx.secrets.ownerPassword }];
  if (b.admins.client) admins.push({ role: 'client', email: b.admins.client, password: ctx.secrets.clientPassword });
  return {
    brief: b,
    projectId: ctx.id,
    ...eventUrls(ctx.id, b.slug),
    pin: b.pin,
    admins,
    window: { startAt: b.startAt, endAt: b.endAt, timeZone: b.timeZone },
    deleteBy: b.deleteBy,
    functionsRegion: ctx.region,
    webConfig: ctx.out.webConfig,
    generatedAt: new Date(),
  };
}

/** kit: QR codes + summary/handover/secrets in events/<id>/kit/. */
async function stepKit(ctx) {
  const dir = join(eventDir(ctx.id), 'kit');
  const k = kitContext(ctx);
  const rel = relative(ROOT, dir).split('\\').join('/');
  if (ctx.dryRun) {
    detail(`QR ${k.cameraUrl} → ${rel}/camera-qr.png, camera-qr.svg`);
    detail(`QR ${k.galleryUrl} → ${rel}/gallery-qr.png, gallery-qr.svg`);
    detail(`write ${rel}/summary.md, handover.md, env.json, secrets.json`);
    return { kitDir: rel };
  }
  await renderQr(k.cameraUrl, { pngPath: join(dir, 'camera-qr.png'), svgPath: join(dir, 'camera-qr.svg') });
  await renderQr(k.galleryUrl, { pngPath: join(dir, 'gallery-qr.png'), svgPath: join(dir, 'gallery-qr.svg') });
  const passwords = Object.fromEntries(k.admins.filter((a) => a.password).map((a) => [a.email, a.password]));
  await writeKit(dir, k, { secrets: { pin: k.pin, passwords, notes: pickNotes(ctx.secrets) } });
  return { kitDir: rel };
}

function pickNotes(secrets) {
  return Object.fromEntries(Object.entries(secrets).filter(([key]) => /Note$/.test(key)));
}

const STEPS = {
  validate: stepValidate,
  project: stepProject,
  budget: stepBudget,
  firestore: stepFirestore,
  storage: stepStorage,
  auth: stepAuth,
  webapp: stepWebapp,
  deploy: stepDeploy,
  iam: stepIam,
  seed: stepSeed,
  admins: stepAdmins,
  verify: stepVerify,
  kit: stepKit,
};

/* --------------------------------------------------------------------- CLI */

const USAGE = `Usage: npm run new-event -- --brief <path> [options]

  --brief <path>   event brief JSON (see ops/brief.example.json)          [required]
  --resume         continue an earlier run, skipping finished steps
  --from <step>    re-run from this step onwards
  --only <step>    run just this step
  --dry-run        print the command plan; no network calls, no files written
  --yes            skip the confirmation prompt
  --verbose        stream command output (build/deploy) to the console

Steps: ${STEP_NAMES.join(' → ')}`;

function parseCli(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      brief: { type: 'string' },
      resume: { type: 'boolean', default: false },
      from: { type: 'string' },
      only: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      yes: { type: 'boolean', default: false },
      verbose: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    strict: true,
  });
  return values;
}

/** ops/defaults.json (written by preflight), or {}. */
function loadDefaults() {
  return readJsonIfExists(join(ROOT, 'ops', 'defaults.json')) || {};
}

/**
 * Load + validate the brief, pinning generated values (id, slug, PIN) so that a
 * resumed run produces the same event.
 */
function prepare(args) {
  const briefPath = resolve(args.brief);
  const original = loadBrief(briefPath);
  const raw = { ...original };
  let secrets = {};
  let manifestSlug;
  if (raw.id) {
    secrets = readJsonIfExists(secretsPath(raw.id)) || {};
    manifestSlug = readJsonIfExists(manifestPath(raw.id))?.outputs?.slug;
    if ((raw.pin === null || raw.pin === undefined || raw.pin === '') && secrets.pin) raw.pin = secrets.pin;
    if (!raw.slug && manifestSlug) raw.slug = manifestSlug;
  }
  const result = validateBrief(raw, loadDefaults());
  return { briefPath, original, result, secrets };
}

/** An events/<id>/ already started from this (id-less) brief, or null. */
function findStartedEvent(original) {
  if (!existsSync(EVENTS_DIR)) return null;
  for (const name of readdirSync(EVENTS_DIR)) {
    const locked = readJsonIfExists(join(EVENTS_DIR, name, 'brief.json'));
    if (locked && locked.id === name && locked.coupleNames === original.coupleNames
      && locked.startAt === original.startAt && (locked.label ?? null) === (original.label ?? null)) return name;
  }
  return null;
}

/** Write events/<id>/brief.json with id and slug filled in (never the PIN). */
function lockBrief(ctx, original) {
  const needsLock = !original.id || !original.slug || resolve(ctx.briefPath) !== resolve(ctx.lockPath);
  if (!needsLock || ctx.dryRun) return;
  const locked = { ...original, id: ctx.id, slug: ctx.brief.slug };
  writeJson(ctx.lockPath, locked);
}

function printPlan(ctx, selected) {
  const b = ctx.brief;
  const urls = eventUrls(ctx.id, b.slug);
  console.log(`\nEvent Kit — ${b.coupleNames}${ctx.dryRun ? '  (DRY RUN: nothing is created)' : ''}`);
  console.log(`  project id      ${ctx.id}  ("${projectDisplayName(b)}")`);
  console.log(`  billing account ${b.billingAccount}  (budget ${b.budgetAmount || DEFAULT_BUDGET}, alerts 50/90/100%)`);
  console.log(`  region          ${ctx.region}   time zone ${b.timeZone}`);
  console.log(`  window          ${b.startAtLocal} → ${b.endAtLocal}   delete by ${b.deleteBy.toISOString().slice(0, 10)}`);
  console.log(`  admins          ${b.admins.owner}${b.admins.client ? `, ${b.admins.client}` : ''}`);
  console.log(`  camera URL      ${urls.cameraUrl}`);
  console.log(`  steps           ${selected.join(' → ')}`);
  console.log('  creates         GCP project + Firebase, billing link, budget, Firestore, Storage bucket,');
  console.log('                  Auth providers, web app, Hosting site, Cloud Functions, admin logins\n');
}

function selectSteps(args, manifest) {
  for (const s of [args.from, args.only].filter(Boolean)) {
    if (!STEP_NAMES.includes(s)) throw new Error(`unknown step "${s}". Steps: ${STEP_NAMES.join(', ')}`);
  }
  if (args.only) return [args.only];
  if (args.from) return STEP_NAMES.slice(STEP_NAMES.indexOf(args.from));
  if (args.resume) {
    return STEP_NAMES.filter((s) => !['done', 'skipped'].includes(manifest.steps[s]?.status));
  }
  return STEP_NAMES;
}

function fmtSecs(t0) {
  return `${((Date.now() - t0) / 1000).toFixed(1)}s`;
}

/** Run one step, record it, print its line. Returns 'ok' | 'manual' | 'blocked'. */
async function runStep(ctx, name) {
  const t0 = Date.now();
  const tty = process.stdout.isTTY && !ctx.dryRun && !ctx.verbose;
  const label = name.padEnd(9);
  const slow = SLOW[name] && !ctx.dryRun ? ` (can take ${SLOW[name]})` : '';
  if (ctx.dryRun || !tty) console.log(`→ ${label}${slow}`);
  else process.stdout.write(`… ${label}${slow}`);
  const clear = () => { if (tty) process.stdout.write('\r\x1b[K'); };
  markStart(ctx.manifest, name);
  let result;
  try {
    result = await STEPS[name](ctx);
  } catch (err) {
    clear();
    markFailed(ctx.manifest, name, err);
    console.log(`✖ ${label} ${fmtSecs(t0)}`);
    console.log(`    ${String(err.message || err).split('\n').join('\n    ')}`);
    console.log(`\n  Fix: ${HINTS[name].replace('<id>', ctx.id)}`);
    if (!ctx.dryRun) console.log(`  Log: ${relative(ROOT, join(eventDir(ctx.id), 'run.log'))}`);
    console.log(`  Then: ${resumeCommand(ctx)}\n`);
    return 'failed';
  }
  clear();
  const { outputs, control } = splitOutputs(result);
  if (control.manual) {
    markManual(ctx.manifest, name, control.manual, outputs);
    console.log(`⚠ ${label} ${fmtSecs(t0)}  manual action needed${control.blocking ? ' (blocking)' : ''}`);
    console.log(`    ${control.manual}`);
    return control.blocking ? 'blocked' : 'manual';
  }
  markDone(ctx.manifest, name, outputs, control.status === 'skipped' ? 'skipped' : 'done');
  console.log(`✔ ${label} ${fmtSecs(t0)}${control.note ? `  (${control.note})` : ''}`);
  return 'ok';
}

async function main() {
  let args;
  try {
    args = parseCli(process.argv.slice(2));
  } catch (err) {
    console.error(`${err.message}\n\n${USAGE}`);
    return 1;
  }
  if (args.help || !args.brief) {
    console.log(USAGE);
    return args.help ? 0 : 1;
  }
  const dryRun = args['dry-run'];
  const { briefPath, original, result, secrets } = prepare(args);
  const started = !original.id && !dryRun ? findStartedEvent(original) : null;
  if (started) {
    console.log(`This brief was already started as ${started}. Use the pinned copy so the same project is reused:`);
    console.log(`  npm run new-event -- --brief events/${started}/brief.json --resume`);
    return 1;
  }
  if (!result.ok) {
    console.log('✖ validate  the brief has problems:');
    for (const e of result.errors) console.log(`    - ${e}`);
    console.log(`\n  Fix: ${HINTS.validate}`);
    return 1;
  }
  const brief = result.brief;
  const id = brief.id;
  const manifest = loadManifest(id);
  manifest.dryRun = dryRun;
  const ctx = {
    id,
    brief,
    region: brief.region,
    briefPath,
    lockPath: join(eventDir(id), 'brief.json'),
    dryRun,
    verbose: args.verbose,
    manifest,
    out: manifest.outputs,
    secrets: { ...secrets, pin: brief.pin },
  };
  if (dryRun) {
    ctx.out.projectNumber ||= '000000000000';
    ctx.out.webConfig ||= {
      apiKey: 'DRY-RUN-API-KEY', authDomain: `${id}.firebaseapp.com`, projectId: id,
      storageBucket: `${id}.firebasestorage.app`, appId: '1:000000000000:web:dryrun',
    };
  }
  addSecret(brief.pin);
  for (const k of ['ownerPassword', 'clientPassword', 'salt']) addSecret(ctx.secrets[k]);

  const mismatch = regionMismatch(ctx.region);
  if (mismatch) {
    console.log(`✖ validate  ${mismatch}`);
    return 1;
  }

  const hasHistory = Object.values(manifest.steps).some((s) => s.status !== 'pending');
  if (hasHistory && !args.resume && !args.from && !args.only && !dryRun) {
    console.log(`An earlier run of ${id} exists (${relative(ROOT, manifestPath(id))}).`);
    console.log(`Continue it with:  ${resumeCommand(ctx)}`);
    console.log(`or redo from a step: ${resumeCommand(ctx, '--from <step>')}`);
    return 1;
  }

  let selected;
  try {
    selected = selectSteps(args, manifest);
  } catch (err) {
    console.error(err.message);
    return 1;
  }
  printPlan(ctx, selected);
  if (!args.yes && !dryRun) {
    const answer = await ask(`Create/update these resources for ${id} and link billing account ${brief.billingAccount}? Type yes: `);
    if (answer.toLowerCase() !== 'yes') {
      console.log('Cancelled — nothing was changed.');
      return 1;
    }
  }

  if (!dryRun) {
    mkdirSync(eventDir(id), { recursive: true });
    setLogFile(join(eventDir(id), 'run.log'));
    logLine(`=== new-event ${id} ${process.argv.slice(2).join(' ')}`);
    lockBrief(ctx, original);
    saveSecrets(ctx);
    saveManifest(manifest);
    if (resolve(briefPath) !== resolve(ctx.lockPath)) {
      console.log(`  Brief pinned to ${relative(ROOT, ctx.lockPath)} (id + slug filled in) — use it for --resume.\n`);
    }
  }

  const manualSteps = [];
  for (const name of selected) {
    if (args.resume && ['done', 'skipped'].includes(manifest.steps[name]?.status)) continue;
    const outcome = await runStep(ctx, name);
    if (outcome === 'failed') return 1;
    if (outcome === 'blocked') {
      console.log(`\n  Do the manual step above, then: ${resumeCommand(ctx)}\n`);
      return 2;
    }
    if (outcome === 'manual') manualSteps.push(name);
  }
  return finish(ctx, manualSteps);
}

function finish(ctx, manualSteps) {
  const urls = eventUrls(ctx.id, ctx.brief.slug);
  const kitDir = relative(ROOT, join(eventDir(ctx.id), 'kit')).split('\\').join('/');
  console.log('');
  if (ctx.dryRun) {
    console.log('Dry run complete — no commands were executed and no files were written.');
    return 0;
  }
  console.log(`Event ${ctx.id} is ${manualSteps.length ? 'deployed with manual steps outstanding' : 'ready'}.`);
  console.log(`  Camera   ${urls.cameraUrl}`);
  console.log(`  Gallery  ${urls.galleryUrl}`);
  console.log(`  Admin    ${urls.adminUrl}`);
  console.log(`  Kit      ${kitDir}/summary.md (owner copy) · ${kitDir}/handover.md (client copy)`);
  console.log(`  Secrets  PIN and passwords are in ${kitDir}/secrets.json — never paste them into chat or email.`);
  if (ctx.out.smoke === 'passed') console.log('  Note     the smoke test left a "Smoke Test" photo — hide it in admin.');
  console.log(`  Retire   by ${ctx.brief.deleteBy.toISOString().slice(0, 10)}: npm run retire-event -- --id ${ctx.id}`);
  if (manualSteps.length) {
    console.log('\n  Outstanding manual steps:');
    for (const s of manualSteps) console.log(`    ⚠ ${s}: ${ctx.manifest.steps[s].manual}`);
    console.log(`  After doing them: ${resumeCommand(ctx)}`);
    return 2;
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code ?? 0)).catch((err) => {
    console.error(`✖ ${err.stack || err.message}`);
    process.exit(1);
  });
}
