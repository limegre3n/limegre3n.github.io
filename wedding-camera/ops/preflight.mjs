#!/usr/bin/env node
/**
 * Preflight: checks this PC can run `npm run new-event` and writes ops/defaults.json
 * (billing account, owner email, region, time zone) when the answer is unambiguous.
 *
 *   npm run preflight
 *
 * Prints a PASS/WARN/FAIL table; exits 1 when anything FAILs.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, json, run } from './lib/exec.mjs';

const DEFAULTS_PATH = join(ROOT, 'ops', 'defaults.json');
const PROJECT_WARN_AT = 10;

/**
 * Run every check and return the rows.
 * @returns {Promise<{ name: string, status: 'PASS'|'WARN'|'FAIL', info: string }[]>}
 */
export async function preflight() {
  const rows = [];
  const add = (name, status, info = '') => rows.push({ name, status, info });

  const major = Number(process.versions.node.split('.')[0]);
  add('Node.js ≥ 20', major >= 20 ? 'PASS' : 'FAIL', `v${process.versions.node}${major >= 20 ? '' : ' — install the LTS from nodejs.org'}`);

  const gver = await run('gcloud', ['--version'], { allowFail: true });
  const hasGcloud = gver.code === 0;
  add('gcloud CLI installed', hasGcloud ? 'PASS' : 'FAIL',
    hasGcloud ? gver.stdout.split('\n')[0] : 'install the Google Cloud SDK: https://cloud.google.com/sdk/docs/install');

  let account = null;
  if (hasGcloud) {
    const auth = await json('gcloud', ['auth', 'list', '--format=json'], { allowFail: true });
    account = (auth.data || []).find((a) => a.status === 'ACTIVE')?.account || null;
    add('gcloud logged in', account ? 'PASS' : 'FAIL', account || 'run: gcloud auth login');

    const adc = await run('gcloud', ['auth', 'application-default', 'print-access-token'], { allowFail: true });
    add('Application Default Credentials', adc.code === 0 ? 'PASS' : 'FAIL',
      adc.code === 0 ? 'present (used by the Admin SDK for seed/admins)' : 'run: gcloud auth application-default login');
  } else {
    add('gcloud logged in', 'FAIL', 'needs the gcloud CLI');
    add('Application Default Credentials', 'FAIL', 'needs the gcloud CLI');
  }

  const fver = await run('firebase', ['--version'], { allowFail: true });
  add('Firebase CLI available', fver.code === 0 ? 'PASS' : 'FAIL',
    fver.code === 0 ? `v${fver.stdout.trim()}` : 'run npm install in wedding-camera/ (firebase-tools is a dev dependency)');
  if (fver.code === 0) {
    const fl = await run('firebase', ['login:list'], { allowFail: true });
    const loggedIn = fl.code === 0 && /@/.test(fl.stdout) && !/No authorized accounts/i.test(fl.stdout);
    const who = (fl.stdout.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [])[0];
    add('Firebase CLI logged in', loggedIn ? 'PASS' : 'FAIL', loggedIn ? who || 'yes' : 'run: npx firebase login');
  } else {
    add('Firebase CLI logged in', 'FAIL', 'needs the Firebase CLI');
  }

  if (hasGcloud && account) {
    await checkBilling(add, account);
    await checkProjects(add);
  } else {
    add('Billing account', 'FAIL', 'needs gcloud login');
    add('Project quota', 'WARN', 'not checked (needs gcloud login)');
  }

  const rootMods = existsSync(join(ROOT, 'node_modules', 'vite')) && existsSync(join(ROOT, 'node_modules', 'firebase-admin'));
  add('node_modules (root)', rootMods ? 'PASS' : 'FAIL', rootMods ? '' : 'run: npm install   (in wedding-camera/)');
  const fnMods = existsSync(join(ROOT, 'functions', 'node_modules', 'firebase-functions'));
  add('node_modules (functions)', fnMods ? 'PASS' : 'FAIL', fnMods ? '' : 'run: cd functions && npm install && cd ..');
  return rows;
}

/** Billing accounts: write ops/defaults.json when exactly one is open. */
async function checkBilling(add, account) {
  const res = await json('gcloud', ['billing', 'accounts', 'list', '--format=json'], { allowFail: true });
  if (res.code !== 0) {
    add('Billing account', 'FAIL', `could not list billing accounts: ${(res.stderr || '').trim().split('\n').pop()}`);
    return;
  }
  const open = (res.data || []).filter((a) => a.open !== false);
  const ids = open.map((a) => ({ id: String(a.name || '').replace('billingAccounts/', ''), name: a.displayName }));
  if (existsSync(DEFAULTS_PATH)) {
    add('Billing account', ids.length ? 'PASS' : 'FAIL', ids.length ? 'ops/defaults.json exists (kept as is)' : 'no open billing account');
    return;
  }
  if (ids.length === 1) {
    const defaults = {
      billingAccount: ids[0].id,
      admins: { owner: account },
      region: 'asia-southeast1',
      timeZone: 'Asia/Singapore',
    };
    writeFileSync(DEFAULTS_PATH, `${JSON.stringify(defaults, null, 2)}\n`);
    add('Billing account', 'PASS', `${ids[0].id} (${ids[0].name}) → wrote ops/defaults.json`);
  } else if (ids.length === 0) {
    add('Billing account', 'FAIL', 'no open billing account — create one at https://console.cloud.google.com/billing');
  } else {
    const list = ids.map((a) => `${a.id} (${a.name})`).join(', ');
    add('Billing account', 'FAIL', `several open accounts: ${list}. Create ops/defaults.json with `
      + `{"billingAccount":"<one of them>","admins":{"owner":"${account}"},"region":"asia-southeast1","timeZone":"Asia/Singapore"}`);
  }
}

/** Project count against the default per-account quota. */
async function checkProjects(add) {
  const res = await json('gcloud', ['projects', 'list', '--format=json'], { allowFail: true });
  if (res.code !== 0) {
    add('Project quota', 'WARN', 'could not list projects');
    return;
  }
  const n = (res.data || []).length;
  add('Project quota', n >= PROJECT_WARN_AT ? 'WARN' : 'PASS',
    n >= PROJECT_WARN_AT
      ? `${n} projects — close to the default limit; retire old events or request more: https://console.cloud.google.com/iam-admin/quotas`
      : `${n} projects in use`);
}

function printTable(rows) {
  const w = Math.max(...rows.map((r) => r.name.length));
  console.log('\nEvent Kit preflight\n');
  for (const r of rows) console.log(`  ${r.status.padEnd(4)}  ${r.name.padEnd(w)}  ${r.info}`);
  console.log('');
}

async function main() {
  const rows = await preflight();
  printTable(rows);
  if (process.platform === 'win32') {
    console.log('Windows: PowerShell and Command Prompt both work. To set a variable for one window use');
    console.log('  PowerShell:      $env:OWNER_ADMIN_PASSWORD="value"');
    console.log('  Command Prompt:  set OWNER_ADMIN_PASSWORD=value\n');
  }
  const failed = rows.filter((r) => r.status === 'FAIL');
  if (failed.length) {
    console.log(`${failed.length} check(s) FAILED — fix them (see docs/OPERATIONS.md, "One-time setup") and run npm run preflight again.`);
    return 1;
  }
  console.log('All required checks passed — ready for: npm run new-event -- --brief events/<id>/brief.json');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error(`preflight crashed: ${err.stack || err.message}`);
    process.exit(1);
  });
}
