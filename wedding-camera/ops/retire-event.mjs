#!/usr/bin/env node
/**
 * Retire an event: delete every photo and Firestore document, remove the budget, then
 * delete the Google Cloud project (Google keeps it recoverable for 30 days, but the
 * data deleted first is gone immediately). Writes events/<id>/retired.json.
 *
 *   npm run retire-event -- --id <project-id> --i-have-the-zip [--confirm <project-id>] [--dry-run]
 *
 * Before running: open https://<id>.web.app/admin/ → Download ZIP, and store the ZIP in
 * two places. This script cannot recover anything afterwards.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { ask, logLine, run, setLogFile } from './lib/exec.mjs';
import { eventDir, loadManifest, saveManifest } from './lib/manifest.mjs';

const PREFIXES = ['uploads', 'developed', 'exports', 'theme'];
const USAGE = `Usage: npm run retire-event -- --id <project-id> --i-have-the-zip [--confirm <project-id>] [--dry-run]

  --i-have-the-zip   required: you pressed "Download ZIP" in admin and stored the file safely
  --confirm <id>     skip the typed confirmation (must equal --id)
  --export           print how to take the final ZIP, then stop`;

function line(ok, text) {
  console.log(`${ok ? '✔' : '⚠'} ${text}`);
}

/** Delete every top-level collection (and subcollections) with the Admin SDK. */
async function deleteFirestore(id) {
  process.env.GOOGLE_CLOUD_QUOTA_PROJECT = id;
  const { initializeApp, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const app = initializeApp({ credential: applicationDefault(), projectId: id }, `retire-${id}`);
  const db = getFirestore(app);
  const cols = await db.listCollections();
  for (const col of cols) await db.recursiveDelete(col);
  return cols.map((c) => c.id);
}

async function main() {
  const { values: args } = parseArgs({
    args: process.argv.slice(2),
    options: {
      id: { type: 'string' },
      confirm: { type: 'string' },
      'i-have-the-zip': { type: 'boolean', default: false },
      export: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (args.help || !args.id) { console.log(USAGE); return args.help ? 0 : 1; }
  const id = args.id;
  const dryRun = args['dry-run'];
  if (args.export || !args['i-have-the-zip']) {
    console.log(`Take the final backup first:
  1. Open https://${id}.web.app/admin/ and sign in.
  2. Press "Download ZIP" (choose Originals if the couple wants untouched files) and wait for the file.
  3. Store the ZIP in two places (and give the couple their copy).
  4. Run: npm run retire-event -- --id ${id} --i-have-the-zip`);
    return args.export ? 0 : 1;
  }

  const manifest = loadManifest(id);
  const bucket = manifest.outputs.bucket || `${id}.firebasestorage.app`;
  console.log(`\nRetiring ${id}${dryRun ? ' — DRY RUN' : ''}. This PERMANENTLY deletes:`);
  console.log(`  - every object under gs://${bucket}/{${PREFIXES.join(',')}}`);
  console.log('  - every Firestore document');
  console.log(`  - the budget${manifest.outputs.budgetName ? ` (${manifest.outputs.budgetName})` : ''}`);
  console.log(`  - the Google Cloud project ${id} (hosting, functions, logins)\n`);
  if (!dryRun) {
    const typed = args.confirm ?? await ask(`Type the project id (${id}) to confirm: `);
    if (typed !== id) { console.log('Not confirmed — nothing was deleted.'); return 1; }
    setLogFile(join(eventDir(id), 'run.log'));
    logLine(`=== retire-event ${id}`);
  }

  const report = { id, startedAt: new Date().toISOString(), storage: {}, firestore: null, budget: null, project: null };
  for (const prefix of PREFIXES) {
    const res = await run('gcloud', ['storage', 'rm', '-r', `gs://${bucket}/${prefix}/**`, `--project=${id}`],
      { dryRun, allowFail: true });
    const empty = /matched no objects|One or more URLs matched no objects|No URLs matched/i.test(res.stderr);
    report.storage[prefix] = res.code === 0 ? 'deleted' : empty ? 'empty' : `error: ${res.stderr.trim().split('\n').pop()}`;
    line(res.code === 0 || empty, `storage ${prefix}/ ${report.storage[prefix]}`);
  }

  if (dryRun) {
    console.log('    firebase-admin (ADC) → recursiveDelete every top-level collection');
  } else {
    try {
      report.firestore = await deleteFirestore(id);
      line(true, `firestore: deleted ${report.firestore.length} collection(s) ${report.firestore.join(', ')}`);
    } catch (err) {
      report.firestore = `error: ${err.message}`;
      line(false, `firestore: ${err.message} (the project deletion below still removes it)`);
    }
  }

  if (manifest.outputs.budgetName && manifest.outputs.billingAccount) {
    const res = await run('gcloud', ['billing', 'budgets', 'delete', manifest.outputs.budgetName,
      `--billing-account=${manifest.outputs.billingAccount}`, `--billing-project=${id}`, '--quiet'], { dryRun, allowFail: true });
    report.budget = res.code === 0 ? 'deleted' : `error: ${res.stderr.trim().split('\n').pop()}`;
    line(res.code === 0, `budget ${report.budget}`);
  }

  const del = await run('gcloud', ['projects', 'delete', id, '--quiet'], { dryRun, allowFail: true });
  report.project = del.code === 0 ? 'delete requested (recoverable for 30 days via gcloud projects undelete)' : `error: ${del.stderr.trim().split('\n').pop()}`;
  line(del.code === 0, `project ${report.project}`);
  report.finishedAt = new Date().toISOString();

  if (!dryRun) {
    if (!existsSync(eventDir(id))) return del.code === 0 ? 0 : 1;
    writeFileSync(join(eventDir(id), 'retired.json'), `${JSON.stringify(report, null, 2)}\n`);
    manifest.outputs.retiredAt = report.finishedAt;
    saveManifest(manifest);
    console.log(`\nWrote events/${id}/retired.json. Delete events/${id}/ once you no longer need the kit.`);
  }
  if (del.code !== 0) {
    console.log('✖ The project was not deleted — check the error above (you need the Owner role) and run again.');
    return 1;
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((c) => process.exit(c)).catch((err) => { console.error(`✖ ${err.message}`); process.exit(1); });
}
