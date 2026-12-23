/**
 * Provisioning of the event configuration (DEPLOYMENT.md Step 6).
 * Writes config/event, config/private and counters/event with correct types, so
 * nobody has to hand-type ~30 fields into the Firestore console.
 *
 * Production:
 *   GOOGLE_APPLICATION_CREDENTIALS=sa.json GCLOUD_PROJECT=<project-id> node scripts/setup-event.js
 * Emulator:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/setup-event.js
 * From a brief (no prompts; see ops/brief.example.json):
 *   ... node scripts/setup-event.js --brief events/<id>/brief.json [--yes]
 *
 * Times are entered in the event's time zone (asked first, default: this computer's),
 * and existing values are shown back in that same zone.
 *
 * Re-running is safe: it shows the existing values as defaults and overwrites only
 * the three config documents (photos, devices and counters are never touched, except
 * counters/event which is created only if missing). Pressing Enter at the PIN prompt,
 * or a brief with "pin": null, keeps the current PIN.
 *
 * The document shapes and PIN hashing live in ops/lib/event-docs.mjs; validation and
 * time-zone parsing in ops/lib/brief.mjs.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { existsSync, readFileSync } from 'node:fs';
import readline from 'node:readline';
import { stdin, stdout, argv } from 'node:process';
import {
  FONTS, HEX_COLOUR, SLUG_PATTERN, PIN_PATTERN, validateBrief, loadBrief, generateSlug,
  parseZonedDateTime, formatZonedDateTime, isValidTimeZone,
} from '../ops/lib/brief.mjs';
import { buildEventDocs, readEventDocs, writeEventDocs } from '../ops/lib/event-docs.mjs';

const args = argv.slice(2);
const briefIdx = args.indexOf('--brief');
const briefPath = briefIdx >= 0 ? args[briefIdx + 1] : null;
const assumeYes = args.includes('--yes');
if (briefIdx >= 0 && !briefPath) { console.error('Usage: node scripts/setup-event.js [--brief <file> [--yes]]'); process.exit(1); }

const isEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
if (!isEmulator && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS=sa.json (production) or FIRESTORE_EMULATOR_HOST (emulator).');
  process.exit(1);
}
const projectId = process.env.GCLOUD_PROJECT || (isEmulator ? 'demo-wedding' : null);
if (!projectId) {
  console.error('Set GCLOUD_PROJECT=<your-firebase-project-id>.');
  process.exit(1);
}

// Personal (ADC) credentials must name a quota project or Google APIs answer 403.
if (!isEmulator && !process.env.GOOGLE_CLOUD_QUOTA_PROJECT) process.env.GOOGLE_CLOUD_QUOTA_PROJECT = projectId;
initializeApp({ projectId });
const db = getFirestore();

// Line reader that works both interactively and with piped/scripted input: lines that
// arrive before a question is asked are buffered instead of being lost.
const rl = readline.createInterface({ input: stdin, output: stdout, terminal: stdin.isTTY === true });
const pendingLines = [];
const waiters = [];
let closed = false;
rl.on('line', (line) => { const w = waiters.shift(); if (w) w(line); else pendingLines.push(line); });
rl.on('close', () => { closed = true; for (const w of waiters.splice(0)) w(null); });
function question(prompt) {
  stdout.write(prompt);
  if (pendingLines.length) { const l = pendingLines.shift(); if (!stdin.isTTY) stdout.write(`${l}\n`); return Promise.resolve(l); }
  if (closed) return Promise.resolve(null);
  return new Promise((resolve) => waiters.push(resolve));
}

async function ask(label, { def, validate } = {}) {
  for (;;) {
    const suffix = def !== undefined && def !== null && def !== '' ? ` [${def}]` : '';
    const answer = await question(`${label}${suffix}: `);
    if (answer === null) { console.error('\nInput ended before setup finished — nothing written.'); process.exit(1); }
    const raw = answer.trim();
    const value = raw === '' && def !== undefined && def !== null ? String(def) : raw;
    const problem = validate ? validate(value) : null;
    if (!problem) return value;
    console.log(`  ✗ ${problem}`);
  }
}

function finish(code) { rl.close(); process.exit(code); }

/** Defaults the orchestrator keeps in ops/defaults.json (not needed for Firestore). */
function opsDefaults() {
  const path = new URL('../ops/defaults.json', import.meta.url);
  try { return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}; } catch { return {}; }
}

// Fields only the project-creation step needs; irrelevant when writing Firestore docs.
const PROVISIONING_ONLY = /^(billingAccount|admins\.|region|id )/;

function briefFromFile(path, existing) {
  const raw = loadBrief(path);
  // Re-running a brief must not silently rotate the secret link or the PIN.
  const keepSlug = (raw.slug === null || raw.slug === undefined) && existing.event?.slug;
  const keepPin = (raw.pin === null || raw.pin === undefined) && existing.priv?.galleryPinHash;
  const { brief, errors } = validateBrief(raw, opsDefaults());
  const relevant = errors.filter((e) => !PROVISIONING_ONLY.test(e));
  if (relevant.length) {
    console.error(`${path} has problems:\n${relevant.map((e) => `  ✗ ${e}`).join('\n')}`);
    finish(1);
  }
  if (keepSlug) brief.slug = existing.event.slug;
  if (keepPin) brief.pin = undefined;
  return brief;
}

async function briefFromPrompts(existing) {
  const ev = existing.event || {};
  const priv = existing.priv || {};
  const theme = ev.theme || {};
  const colors = theme.colors || {};
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const lenRule = (min, max, msg) => (v) => (v.length >= min && v.length <= max ? null : msg);

  const timeZone = await ask('Event time zone (IANA, e.g. Asia/Singapore)', {
    def: localZone, validate: (v) => (isValidTimeZone(v) ? null : 'Unknown time zone — try Asia/Singapore or Europe/London'),
  });
  const showAt = (ts) => (ts ? formatZonedDateTime(ts.toDate(), timeZone) : undefined);
  const parseAt = (v) => parseZonedDateTime(v, timeZone);

  const coupleNames = await ask('Couple names (e.g. Alex & Sam)', { def: ev.coupleNames, validate: lenRule(1, 200, '1–200 characters') });
  const eventDateText = await ask('Date as shown to guests (e.g. Saturday, 12 September 2026)', {
    def: ev.eventDateText, validate: lenRule(1, 200, '1–200 characters'),
  });
  const startAt = parseAt(await ask(`Camera opens (YYYY-MM-DD HH:MM in ${timeZone}, ~2h before ceremony)`, {
    def: showAt(ev.startAt), validate: (v) => (parseAt(v) ? null : 'Use the form 2026-09-12 14:00'),
  }));
  const endAt = parseAt(await ask(`Camera closes (YYYY-MM-DD HH:MM in ${timeZone}, ~noon the day after)`, {
    def: showAt(ev.endAt),
    validate: (v) => {
      const d = parseAt(v);
      if (!d) return 'Use the form 2026-09-13 12:00';
      return d > startAt ? null : 'Must be after the opening time';
    },
  }));
  const slug = await ask('Secret link slug (letters/digits; becomes the QR URL)', {
    def: ev.slug || generateSlug(), validate: (v) => (SLUG_PATTERN.test(v) ? null : '6–32 letters/digits, no spaces or symbols'),
  });
  const defaultSnaps = Number(await ask('Snaps per guest phone', {
    def: ev.defaultSnaps ?? 10, validate: (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= 100 ? null : 'Whole number 1–100'),
  }));
  const eventCap = Number(await ask('Event-wide photo cap (safety limit)', {
    def: priv.eventCap ?? 2500, validate: (v) => (/^\d+$/.test(v) && +v >= 10 ? null : 'Whole number ≥ 10'),
  }));
  const welcomeText = await ask('Welcome text', {
    def: theme.welcomeText || 'Grab the camera and catch the moments we’ll miss!', validate: lenRule(0, 500, 'Max 500 characters'),
  });
  const consentText = await ask('Consent line (shown before the first photo)', {
    def: theme.consentText || 'Photos you take will be shared with the couple and may appear in the wedding gallery.',
    validate: lenRule(10, 500, '10–500 characters — guests must see a consent notice'),
  });
  const monogramText = await ask('Monogram (e.g. A♥S)', { def: theme.monogramText || '', validate: lenRule(0, 16, 'Max 16 characters') });
  const dateStamp = (await ask('Burn a 90s orange date stamp into developed photos? (yes/no)', {
    def: ev.dateStamp === false ? 'no' : 'yes', validate: (v) => (/^(yes|no)$/i.test(v) ? null : 'yes or no'),
  })).toLowerCase() === 'yes';
  const font = await ask(`Font (${FONTS.join(' / ')})`, {
    def: theme.font || 'system', validate: (v) => (FONTS.includes(v) ? null : `One of: ${FONTS.join(', ')}`),
  });
  const hexAsk = (label, def) => ask(label, { def, validate: (v) => (HEX_COLOUR.test(v) ? null : 'Hex colour like #e8b04b') });
  const bg = await hexAsk('Background colour', colors.bg || '#141210');
  const accent = await hexAsk('Accent colour', colors.accent || '#e8b04b');
  const text = await hexAsk('Text colour', colors.text || '#f5efe6');
  const hasPin = typeof priv.galleryPinHash === 'string';
  const pin = await ask(hasPin ? 'Gallery PIN (4–6 digits; press Enter to keep the current one)' : 'Gallery PIN (4–6 digits)', {
    validate: (v) => ((v === '' && hasPin) || PIN_PATTERN.test(v) ? null : '4–6 digits'),
  });
  const deleteBy = parseAt(await ask(`Delete everything by (YYYY-MM-DD HH:MM in ${timeZone}, ~3 months after)`, {
    def: priv.deleteBy ? showAt(priv.deleteBy) : formatZonedDateTime(new Date(endAt.getTime() + 90 * 864e5), timeZone),
    validate: (v) => (parseAt(v) ? null : 'Use the form 2026-12-13 12:00'),
  }));
  return {
    timeZone, coupleNames, eventDateText, startAt, endAt, slug, defaultSnaps, eventCap, dateStamp, deleteBy,
    pin: pin || undefined,
    theme: { welcomeText, consentText, font, monogramText, heroImagePath: null, colors: { bg, accent, text } },
  };
}

const existing = await readEventDocs(db);
console.log(`\nWedding camera — event setup for project "${projectId}"${isEmulator ? ' (EMULATOR)' : ''}`);
if (!briefPath) console.log('Press Enter to accept a [default].\n');
const brief = briefPath ? briefFromFile(briefPath, existing) : await briefFromPrompts(existing);
const docs = buildEventDocs(brief, { existing });
const fmt = (d) => `${formatZonedDateTime(d, brief.timeZone)} ${brief.timeZone}`;
const { event, priv } = docs;

console.log('\nAbout to write:');
console.log(`  Couple:      ${event.coupleNames} — ${event.eventDateText}`);
console.log(`  Window:      ${fmt(event.startAt)}  →  ${fmt(event.endAt)}  (+7 days upload grace)`);
console.log(`  Slug:        ${event.slug}`);
console.log(`  Snaps/phone: ${event.defaultSnaps}   Event cap: ${priv.eventCap}`);
console.log(`  Theme:       ${event.theme.font}, ${event.theme.colors.bg} / ${event.theme.colors.accent} / ${event.theme.colors.text}, monogram "${event.theme.monogramText}"`);
console.log(`  Date stamp:  ${event.dateStamp ? 'on' : 'off'}`);
console.log(`  Gallery PIN: ${brief.pin || '(unchanged)'}   Delete by: ${fmt(priv.deleteBy)}`);
if (!assumeYes) {
  const ok = await ask('Write these to Firestore? (yes/no)', { validate: (v) => (/^(yes|no)$/i.test(v) ? null : 'yes or no') });
  if (ok.toLowerCase() !== 'yes') { console.log('Cancelled — nothing written.'); finish(0); }
}

await writeEventDocs(db, docs);
const host = isEmulator ? 'http://localhost:5173' : `https://${projectId}.web.app`;
console.log('\n✓ Event configuration written.');
console.log(`  Guest / QR link:  ${host}/e/${event.slug}/`);
console.log(`  Admin:            ${host}/admin/`);
console.log(`  Gallery:          ${host}/gallery/${event.slug}/   PIN: ${brief.pin || '(unchanged)'}`);
console.log('\nNext: create the admin login (scripts/set-admin.js), then run scripts/smoke-test.js.');
finish(0);
