/**
 * The three Firestore documents that configure an event — config/event (public to
 * signed-in guests), config/private (server-only) and counters/event — built from a
 * normalised brief (ops/lib/brief.mjs validateBrief().brief).
 *
 * `buildEventDocs` is pure: it returns plain objects with JS Dates. `writeEventDocs`
 * is the only function that talks to Firestore (Admin SDK) and converts the Dates.
 */
import crypto from 'node:crypto';

/**
 * Gallery PIN hash — identical to verifyGalleryPin in functions/index.js:
 * sha256(salt + pin) as lowercase hex.
 * @param {string} salt
 * @param {string} pin
 * @returns {string}
 */
export function hashPin(salt, pin) {
  return crypto.createHash('sha256').update(String(salt) + String(pin)).digest('hex');
}

/**
 * A fresh random salt: 32 hex characters (16 crypto-random bytes).
 * @returns {string}
 */
export function newSalt() {
  return crypto.randomBytes(16).toString('hex');
}

/** theme.heroImagePath: an explicit brief value wins, else keep what the admin uploaded. */
function resolveHero(brief, existingEvent) {
  const fromBrief = brief.theme && brief.theme.heroImagePath;
  if (typeof fromBrief === 'string') return fromBrief;
  const fromExisting = existingEvent.theme && existingEvent.theme.heroImagePath;
  return typeof fromExisting === 'string' ? fromExisting : null;
}

/** PIN salt/hash: hash the brief PIN, or keep the stored pair when the brief has none. */
function resolvePin(brief, salt, existingPriv) {
  if (typeof brief.pin === 'string' && brief.pin) {
    const s = salt || newSalt();
    return { galleryPinSalt: s, galleryPinHash: hashPin(s, brief.pin) };
  }
  if (typeof existingPriv.galleryPinHash === 'string' && typeof existingPriv.galleryPinSalt === 'string') {
    return { galleryPinSalt: existingPriv.galleryPinSalt, galleryPinHash: existingPriv.galleryPinHash };
  }
  throw new Error('buildEventDocs: brief.pin is missing and there is no existing PIN to keep');
}

/** Accept a Date, a Firestore Timestamp (toDate) or an ISO string; return a Date. */
function toDate(v, name) {
  const d = v instanceof Date ? v : v && typeof v.toDate === 'function' ? v.toDate() : new Date(v);
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) throw new Error(`buildEventDocs: ${name} is not a date`);
  return d;
}

/**
 * Build the event documents from a normalised brief.
 *
 * Preserved from `existing.event` when present (as setup-event.js always did):
 * `paused`, `galleryReleased`, and `theme.heroImagePath` (unless the brief names one).
 * If `brief.pin` is empty the existing salt/hash in `existing.priv` are kept.
 *
 * @param {object} brief  normalised brief (startAt/endAt/deleteBy as Dates)
 * @param {{ salt?: string, existing?: { event?: object, priv?: object } }} [opts]
 * @returns {{ event: object, priv: object, counters: { photoCount: number } }}
 */
export function buildEventDocs(brief, { salt, existing = {} } = {}) {
  const existingEvent = existing.event || {};
  const existingPriv = existing.priv || {};
  const theme = brief.theme;
  const event = {
    slug: brief.slug,
    coupleNames: brief.coupleNames,
    eventDateText: brief.eventDateText,
    startAt: toDate(brief.startAt, 'startAt'),
    endAt: toDate(brief.endAt, 'endAt'),
    paused: existingEvent.paused === true,
    defaultSnaps: brief.defaultSnaps,
    galleryReleased: existingEvent.galleryReleased === true,
    dateStamp: brief.dateStamp !== false,
    theme: {
      welcomeText: theme.welcomeText,
      consentText: theme.consentText,
      font: theme.font,
      monogramText: theme.monogramText,
      heroImagePath: resolveHero(brief, existingEvent),
      colors: { bg: theme.colors.bg, accent: theme.colors.accent, text: theme.colors.text },
    },
  };
  // ADMIN-013: once the host has chosen when to reveal, a re-run never overrides it.
  if (existingEvent.revealMode) {
    event.revealMode = existingEvent.revealMode;
    event.revealAt = existingEvent.revealAt ?? null;
  } else if (brief.revealAt) {
    event.revealMode = 'timed';
    event.revealAt = toDate(brief.revealAt, 'revealAt');
  } else if (brief.demo === true) {
    event.revealMode = 'later'; // a demo always starts with the wall waiting
    event.revealAt = null;
  }
  // CONTRACTS §13. The public flag only shows the button; config/private is the guard.
  // An existing real event can never be turned into a wipeable demo by a re-run.
  const demo = brief.demo === true && (!existing.priv || existingPriv.demo === true);
  if (demo) {
    event.demo = true;
    event.demoEpoch = existingEvent.demoEpoch || 1;
  }
  const priv = {
    ...(demo ? { demo: true, timeZone: brief.timeZone } : {}),
    ...(demo && existingPriv.demoResetAt ? { demoResetAt: existingPriv.demoResetAt } : {}),
    eventCap: brief.eventCap,
    ...resolvePin(brief, salt, existingPriv),
    deleteBy: toDate(brief.deleteBy, 'deleteBy'),
  };
  return { event, priv, counters: { photoCount: 0 } };
}

/** Recursively replace Dates with Firestore Timestamps. */
function withTimestamps(value, Timestamp) {
  if (value instanceof Date) return Timestamp.fromDate(value);
  if (Array.isArray(value)) return value.map((v) => withTimestamps(v, Timestamp));
  if (value && typeof value === 'object' && value.constructor === Object) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withTimestamps(v, Timestamp)]));
  }
  return value;
}

/**
 * Read the current config docs (for `buildEventDocs(..., { existing })`).
 * @param {import('firebase-admin/firestore').Firestore} db
 * @returns {Promise<{ event: object|undefined, priv: object|undefined }>}
 */
export async function readEventDocs(db) {
  const [event, priv] = await Promise.all([db.doc('config/event').get(), db.doc('config/private').get()]);
  return { event: event.data(), priv: priv.data() };
}

/**
 * Write the docs with the Admin SDK: set config/event and config/private (full
 * overwrite), and create counters/event `{ photoCount: 0 }` only if it is missing.
 * @param {import('firebase-admin/firestore').Firestore} db
 * @param {{ event: object, priv: object, counters?: object }} docs  from buildEventDocs
 * @returns {Promise<{ counterCreated: boolean }>}
 */
export async function writeEventDocs(db, docs) {
  const { Timestamp } = await import('firebase-admin/firestore');
  await db.doc('config/event').set(withTimestamps(docs.event, Timestamp));
  await db.doc('config/private').set(withTimestamps(docs.priv, Timestamp));
  const counterRef = db.doc('counters/event');
  const counterCreated = await db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    if (snap.exists) return false;
    tx.set(counterRef, docs.counters || { photoCount: 0 });
    return true;
  });
  return { counterCreated };
}
