/**
 * Event brief: load, validate and normalise the one JSON file that describes a new
 * event (see ops/brief.schema.json and ops/brief.example.json).
 *
 * Everything here is pure — no network, no Firebase — so it is safe to call from the
 * orchestrator, from tests and (later) from a web intake form's server.
 *
 * Validation mirrors scripts/setup-event.js and firestore.rules so a brief that passes
 * here can always be written to config/event without tripping the rules.
 */
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Absolute path of the JSON Schema that documents the brief. */
export const BRIEF_SCHEMA_PATH = fileURLToPath(new URL('../brief.schema.json', import.meta.url));

export const FONTS = ['system', 'serif', 'mono', 'rounded'];
export const HEX_COLOUR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
export const SLUG_PATTERN = /^[A-Za-z0-9]{6,32}$/;
export const PIN_PATTERN = /^\d{4,6}$/;
export const PROJECT_ID_PATTERN = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
export const BILLING_PATTERN = /^[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}$/;
export const HERO_PATTERN = /^theme\/[^/]{1,200}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/;
const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const DAY_MS = 24 * 3600 * 1000;
const LOWER_ALNUM = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Built-in defaults, applied after ops/defaults.json values. */
export const BRIEF_DEFAULTS = Object.freeze({
  timeZone: 'Asia/Singapore',
  region: 'asia-southeast1',
  defaultSnaps: 10,
  eventCap: 2500,
  dateStamp: true,
  retentionDays: 90,
  theme: Object.freeze({
    welcomeText: 'Grab the camera and catch the moments we’ll miss!',
    consentText: 'Photos you take will be shared with the couple and may appear in the wedding gallery.',
    font: 'system',
    monogramText: '',
    heroImagePath: null,
    colors: Object.freeze({ bg: '#141210', accent: '#e8b04b', text: '#f5efe6' }),
  }),
});

/** A demo (`"demo": true`) hands out three frames and says what happens to them. */
export const DEMO_SNAPS = 3;
export const DEMO_CONSENT = 'This is a demo. Photos you take appear on the demo screen and gallery, and are deleted after the demo.';

/**
 * Read and JSON-parse a brief file.
 * @param {string} path
 * @returns {object} the raw (un-normalised) brief
 */
export function loadBrief(path) {
  const text = readFileSync(path, 'utf8');
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`${path} is not valid JSON: ${err.message}`);
  }
}

/** A string of `length` characters drawn uniformly from `alphabet` with crypto randomness. */
function randomString(length, alphabet = LOWER_ALNUM) {
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[crypto.randomInt(alphabet.length)];
  return out;
}

/**
 * A random secret-link slug: 10 lowercase letters/digits (matches ^[A-Za-z0-9]{6,32}$).
 * @returns {string}
 */
export function generateSlug() {
  // Always start with a letter so it never looks like a number in a spreadsheet.
  return randomString(1, 'abcdefghijklmnopqrstuvwxyz') + randomString(9);
}

/**
 * A random 6-digit gallery PIN as a string (leading zeros kept).
 * @returns {string}
 */
export function generatePin() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

/**
 * Year and month of `date` as seen in `timeZone` (falls back to UTC).
 * @returns {{ year: number, month: number }}
 */
function yearMonthIn(date, timeZone = 'UTC') {
  const p = zonedParts(date, timeZone);
  return { year: p.year, month: p.month };
}

/**
 * A Google Cloud project id for an event:
 * `tf-<yyyymm>-<shortname ≤10 lowercase>-<4 random [a-z0-9]>` (6–30 chars, starts with
 * a letter). `date` picks the yyyymm part (pass the event start for a readable id).
 * @param {string} label  e.g. "Alex & Sam"
 * @param {Date} [date=new Date()]
 * @param {string} [timeZone='UTC']  zone used to read the month off `date`
 * @returns {string}
 */
export function makeProjectId(label, date = new Date(), timeZone = 'UTC') {
  const ascii = String(label ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const short = ascii.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'event';
  const { year, month } = yearMonthIn(date, timeZone);
  return `tf-${year}${String(month).padStart(2, '0')}-${short}-${randomString(4)}`;
}

/* ------------------------------------------------------------- time zones */

const formatterCache = new Map();
function partsFormatter(timeZone) {
  if (!formatterCache.has(timeZone)) {
    formatterCache.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }));
  }
  return formatterCache.get(timeZone);
}

/** Wall-clock fields of `date` in `timeZone`. */
function zonedParts(date, timeZone) {
  const out = {};
  for (const { type, value } of partsFormatter(timeZone).formatToParts(date)) {
    if (type !== 'literal') out[type] = Number(value);
  }
  return out;
}

/**
 * True when `timeZone` is an IANA zone this Node runtime knows.
 * @param {string} timeZone
 */
export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone) return false;
  try {
    partsFormatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

/**
 * Offset of `timeZone` from UTC at instant `date`, in minutes (Singapore → +480).
 * @param {Date} date
 * @param {string} timeZone
 * @returns {number}
 */
export function zoneOffsetMinutes(date, timeZone) {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const whole = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - whole) / 60000);
}

/**
 * Convert a wall-clock "YYYY-MM-DD HH:MM" in `timeZone` to the UTC instant, without
 * using the machine's local zone. Also accepts an ISO string that carries its own
 * zone ("…Z" / "…+08:00") or a Date. Returns null when unparseable or the zone is bad.
 * Nonexistent DST-gap times resolve forward; ambiguous fall-back times pick the first.
 * @param {string|Date} value
 * @param {string} [timeZone='Asia/Singapore']
 * @returns {Date|null}
 */
export function parseZonedDateTime(value, timeZone = BRIEF_DEFAULTS.timeZone) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (ISO_WITH_ZONE.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const m = LOCAL_DATETIME.exec(s);
  if (!m || !isValidTimeZone(timeZone)) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(wall);
  if (check.getUTCDate() !== d || check.getUTCMonth() !== mo - 1) return null; // e.g. 31 Feb
  // Two passes converge for every real zone (the offset can change at most once nearby).
  let t = wall - zoneOffsetMinutes(new Date(wall), timeZone) * 60000;
  const second = wall - zoneOffsetMinutes(new Date(t), timeZone) * 60000;
  if (second !== t) {
    // Prefer the candidate whose wall clock matches; otherwise (DST gap) take the later one.
    const matches = (c) => c + zoneOffsetMinutes(new Date(c), timeZone) * 60000 === wall;
    t = matches(t) && matches(second) ? Math.min(t, second) : matches(second) ? second
      : matches(t) ? t : Math.max(t, second);
  }
  return new Date(t);
}

/**
 * Format an instant as "YYYY-MM-DD HH:MM" wall-clock time in `timeZone`.
 * @param {Date} date
 * @param {string} [timeZone='Asia/Singapore']
 */
export function formatZonedDateTime(date, timeZone = BRIEF_DEFAULTS.timeZone) {
  const p = zonedParts(date, timeZone);
  const two = (n) => String(n).padStart(2, '0');
  return `${p.year}-${two(p.month)}-${two(p.day)} ${two(p.hour)}:${two(p.minute)}`;
}

/**
 * A human date for guests, e.g. "Saturday, 12 December 2026", in `timeZone`.
 * @param {Date} date
 * @param {string} timeZone
 */
export function humanDate(date, timeZone = BRIEF_DEFAULTS.timeZone) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(date).replace(/^(\w+) /, '$1, ');
}

/* ------------------------------------------------------------- validation */

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const pick = (...values) => values.find((v) => v !== undefined);

/** Apply ops/defaults.json and built-in defaults to a raw brief (no validation yet). */
function applyDefaults(raw, defaults) {
  const theme = isPlainObject(raw.theme) ? raw.theme : {};
  const colors = isPlainObject(theme.colors) ? theme.colors : {};
  const admins = isPlainObject(raw.admins) ? raw.admins : {};
  const defAdmins = isPlainObject(defaults.admins) ? defaults.admins : {};
  const T = BRIEF_DEFAULTS.theme;
  return {
    ...raw,
    timeZone: pick(raw.timeZone, defaults.timeZone, BRIEF_DEFAULTS.timeZone),
    region: pick(raw.region, defaults.region, BRIEF_DEFAULTS.region),
    billingAccount: pick(raw.billingAccount, defaults.billingAccount),
    demo: pick(raw.demo, false),
    revealAt: pick(raw.revealAt, null),
    defaultSnaps: pick(raw.defaultSnaps, raw.demo === true ? DEMO_SNAPS : BRIEF_DEFAULTS.defaultSnaps),
    eventCap: pick(raw.eventCap, BRIEF_DEFAULTS.eventCap),
    dateStamp: pick(raw.dateStamp, BRIEF_DEFAULTS.dateStamp),
    retentionDays: pick(raw.retentionDays, BRIEF_DEFAULTS.retentionDays),
    pin: pick(raw.pin, null),
    admins: { ...admins, owner: pick(admins.owner, defAdmins.owner), client: pick(admins.client, null) },
    theme: {
      ...theme,
      welcomeText: pick(theme.welcomeText, T.welcomeText),
      consentText: pick(theme.consentText, raw.demo === true ? DEMO_CONSENT : T.consentText),
      font: pick(theme.font, T.font),
      monogramText: pick(theme.monogramText, T.monogramText),
      heroImagePath: pick(theme.heroImagePath, T.heroImagePath),
      colors: {
        bg: pick(colors.bg, T.colors.bg),
        accent: pick(colors.accent, T.colors.accent),
        text: pick(colors.text, T.colors.text),
      },
    },
  };
}

/** Push an error unless `v` is a string of `min`–`max` characters. */
function checkText(errors, name, v, min, max, hint = '') {
  if (typeof v !== 'string') errors.push(`${name} must be text${hint}`);
  else if (v.length < min || v.length > max) {
    errors.push(min > 0 ? `${name} must be ${min}–${max} characters${hint}` : `${name} must be at most ${max} characters${hint}`);
  }
}

function checkIntRange(errors, name, v, min, max) {
  const range = max === Infinity ? `at least ${min}` : `${min}–${max}`;
  if (!isInt(v) || v < min || v > max) errors.push(`${name} must be a whole number ${range}`);
}

function checkEmail(errors, name, v, required) {
  if (v === null || v === undefined || v === '') {
    if (required) errors.push(`${name} is required (an email address)`);
    return;
  }
  if (typeof v !== 'string' || !EMAIL_PATTERN.test(v)) errors.push(`${name} must be an email address like name@example.com`);
}

function checkTheme(errors, theme) {
  checkText(errors, 'theme.welcomeText', theme.welcomeText, 0, 500);
  checkText(errors, 'theme.consentText', theme.consentText, 10, 500, ' — guests must see a consent notice');
  if (!FONTS.includes(theme.font)) errors.push(`theme.font must be one of: ${FONTS.join(', ')}`);
  checkText(errors, 'theme.monogramText', theme.monogramText, 0, 16);
  if (theme.heroImagePath !== null && !(typeof theme.heroImagePath === 'string' && HERO_PATTERN.test(theme.heroImagePath))) {
    errors.push('theme.heroImagePath must be null or a path like theme/hero.jpg');
  }
  for (const key of ['bg', 'accent', 'text']) {
    const v = theme.colors[key];
    if (typeof v !== 'string' || !HEX_COLOUR.test(v)) errors.push(`theme.colors.${key} must be a hex colour like #e8b04b`);
  }
}

/** Validate and resolve the event window; returns { startAt, endAt } Dates or nulls. */
function resolveWindow(errors, b) {
  const tzOk = isValidTimeZone(b.timeZone);
  if (!tzOk) errors.push(`timeZone must be an IANA time zone like Asia/Singapore (got ${JSON.stringify(b.timeZone)})`);
  const zone = tzOk ? b.timeZone : 'UTC';
  const parse = (name, v) => {
    if (v === undefined || v === null || v === '') { errors.push(`${name} is required ("YYYY-MM-DD HH:MM" in the event time zone)`); return null; }
    const d = parseZonedDateTime(v, zone);
    if (!d) errors.push(`${name} must look like "2026-12-12 14:00" (event-local time)`);
    return d;
  };
  const startAt = parse('startAt', b.startAt);
  const endAt = parse('endAt', b.endAt);
  if (startAt && endAt && endAt <= startAt) errors.push('endAt must be after startAt');
  return { startAt, endAt, zone };
}

/** ADMIN-013: optional wall-clock reveal time; null leaves the live wall as it always was. */
function resolveReveal(errors, b, startAt, zone) {
  if (b.revealAt === null || b.revealAt === '') return null;
  const d = parseZonedDateTime(b.revealAt, zone);
  if (!d) errors.push('revealAt must be null or look like "2026-12-12 21:30" (event-local time)');
  else if (startAt && d <= startAt) errors.push('revealAt must be after startAt');
  return d;
}

/** Fill id/slug/pin when absent, validating the ones that were supplied. */
function resolveIdentity(errors, b, startAt, zone) {
  let { id, slug, pin } = b;
  if (id === undefined || id === null || id === '') {
    id = makeProjectId(b.label ?? b.coupleNames, startAt ?? new Date(), zone);
  } else if (typeof id !== 'string' || !PROJECT_ID_PATTERN.test(id)) {
    errors.push('id must be a Google Cloud project id: 6–30 lowercase letters, digits or hyphens, starting with a letter');
  }
  if (slug === undefined || slug === null || slug === '') slug = generateSlug();
  else if (typeof slug !== 'string' || !SLUG_PATTERN.test(slug)) errors.push('slug must be 6–32 letters or digits (no spaces or symbols)');
  if (pin === null) pin = generatePin();
  else if (typeof pin !== 'string' || !PIN_PATTERN.test(pin)) errors.push('pin must be null (generate one) or a quoted string of 4–6 digits, e.g. "2468"');
  return { id, slug, pin };
}

/**
 * Validate a raw brief and return a normalised copy with defaults applied and secrets
 * generated. Never throws on bad input — problems come back in `errors`.
 *
 * Normalised extras: `startAt`/`endAt`/`deleteBy` become Dates (UTC instants), the
 * original wall-clock strings are kept as `startAtLocal`/`endAtLocal`, and `id`,
 * `slug`, `pin`, `eventDateText` are filled when absent.
 *
 * @param {object} brief  raw brief (as loaded from JSON)
 * @param {{ billingAccount?: string, admins?: { owner?: string }, region?: string, timeZone?: string }} [defaults]
 * @returns {{ ok: boolean, errors: string[], brief: object }}
 */
export function validateBrief(brief, defaults = {}) {
  if (!isPlainObject(brief)) return { ok: false, errors: ['brief must be a JSON object'], brief: null };
  const errors = [];
  const b = applyDefaults(brief, isPlainObject(defaults) ? defaults : {});

  checkText(errors, 'coupleNames', b.coupleNames, 1, 200);
  const { startAt, endAt, zone } = resolveWindow(errors, b);
  const eventDateText = b.eventDateText ?? (startAt ? humanDate(startAt, zone) : undefined);
  if (eventDateText !== undefined || startAt) checkText(errors, 'eventDateText', eventDateText, 1, 200);
  checkIntRange(errors, 'defaultSnaps', b.defaultSnaps, 1, 100);
  checkIntRange(errors, 'eventCap', b.eventCap, 10, Infinity);
  checkIntRange(errors, 'retentionDays', b.retentionDays, 7, 365);
  if (typeof b.dateStamp !== 'boolean') errors.push('dateStamp must be true or false');
  if (typeof b.demo !== 'boolean') errors.push('demo must be true or false');
  const revealAt = resolveReveal(errors, b, startAt, zone);
  checkTheme(errors, b.theme);
  checkEmail(errors, 'admins.owner', b.admins.owner, true);
  checkEmail(errors, 'admins.client', b.admins.client, false);
  if (typeof b.billingAccount !== 'string' || !BILLING_PATTERN.test(b.billingAccount)) {
    errors.push('billingAccount must look like 0X0X0X-0X0X0X-0X0X0X (Cloud Billing account id)');
  }
  if (typeof b.region !== 'string' || !/^[a-z]+(-[a-z]+)+\d+$/.test(b.region)) {
    errors.push('region must be a Google Cloud region like asia-southeast1');
  }
  const identity = resolveIdentity(errors, b, startAt, zone);
  const deleteBy = endAt && isInt(b.retentionDays) ? new Date(endAt.getTime() + b.retentionDays * DAY_MS) : null;

  const normalised = {
    ...b,
    ...identity,
    eventDateText,
    startAtLocal: startAt ? formatZonedDateTime(startAt, zone) : b.startAt,
    endAtLocal: endAt ? formatZonedDateTime(endAt, zone) : b.endAt,
    startAt,
    endAt,
    revealAt,
    deleteBy,
  };
  return { ok: errors.length === 0, errors, brief: normalised };
}
