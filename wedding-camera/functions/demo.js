/**
 * Demo events (PRD DEMO-001..003, CONTRACTS §13).
 *
 * One standing project is reused for every prospective couple; `resetDemo` puts it back
 * to a clean start between them. This is the only code in the system that deletes
 * accepted photos, so every entry point goes through `assertDemo`: the server-only
 * `config/private.demo === true` flag, which no client can write and which the Event
 * Kit sets only from a brief that says `"demo": true`.
 */
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const logger = require('firebase-functions/logger');

/** Starter photos (scripts/demo-photos.mjs). Firebase Auth never issues such a uid. */
const SAMPLE_UID_PREFIX = 'demo-sample-';
const NIGHTLY_HOUR = 4;
const NIGHTLY_MIN_GAP_MS = 20 * 60 * 60 * 1000;
const DELETE_BATCH = 400;

const isSampleUid = (uid) => typeof uid === 'string' && uid.startsWith(SAMPLE_UID_PREFIX);

class NotDemoError extends Error {}

async function assertDemo(db) {
  const snap = await db.doc('config/private').get();
  if (!snap.exists || snap.data().demo !== true) {
    throw new NotDemoError('This project is not marked as a demo. Nothing was deleted.');
  }
  return snap.data();
}

/** Deletes every doc of a collection except those `keep` returns true for. */
async function clearCollection(db, name, keep = () => false) {
  const snap = await db.collection(name).get();
  const doomed = snap.docs.filter((d) => !keep(d));
  for (let i = 0; i < doomed.length; i += DELETE_BATCH) {
    const batch = db.batch();
    for (const d of doomed.slice(i, i + DELETE_BATCH)) batch.delete(d.ref);
    await batch.commit();
  }
  return { deleted: doomed.length, kept: snap.size - doomed.length };
}

/**
 * @returns {Promise<{ guests: number, photos: number, samples: number }>}
 */
async function resetDemoEvent({ reason, now = Date.now() } = {}) {
  const db = getFirestore();
  await assertDemo(db);

  // 1. Shut the doors first: gallery locked, wall held, earlier gallery sessions void.
  await db.doc('config/event').update({
    galleryReleased: false,
    paused: false,
    revealMode: 'later',
    revealAt: null,
    demoEpoch: FieldValue.increment(1),
  });
  // 2. Guests next. From here a late upload has no device, so finalize refuses and
  //    deletes it instead of leaking one couple's photo into the next demo.
  const guests = await clearCollection(db, 'devices', (d) => isSampleUid(d.id));
  // 3. Photos and everything derived from them.
  const photoSnap = await db.collection('photos').get();
  const sampleIds = new Set(photoSnap.docs
    .filter((d) => isSampleUid(d.data().deviceUid)).map((d) => d.id));
  const photos = await clearCollection(db, 'photos', (d) => sampleIds.has(d.id));
  await clearCollection(db, 'results', (d) => sampleIds.has(d.id));
  for (const name of ['audit', 'pinAttempts', 'galleryExportAttempts']) {
    await clearCollection(db, name);
  }
  await db.doc('config/galleryExport').delete();
  // 4. The files themselves. Starter photos keep both original and developed copy.
  const bucket = getStorage().bucket();
  for (const prefix of ['uploads/', 'developed/', 'exports/']) {
    const [files] = await bucket.getFiles({ prefix });
    for (const file of files) {
      const parts = file.name.split('/');
      const isSample = prefix !== 'exports/' && sampleIds.has(parts[parts.length - 1]);
      if (!isSample) await file.delete({ ignoreNotFound: true });
    }
  }
  await db.doc('counters/event').set({ photoCount: sampleIds.size });
  await db.doc('config/private').update({ demoResetAt: new Date(now) });

  const stats = { guests: guests.deleted, photos: photos.deleted, samples: sampleIds.size };
  logger.info('demo reset', { reason, ...stats });
  return stats;
}

/** Hour of day in the event's zone; Singapore unless the brief said otherwise. */
function hourIn(timeZone, now) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' })
    .format(new Date(now)));
}

function nightlyDue(priv, now = Date.now()) {
  if (!priv || priv.demo !== true) return false;
  const last = priv.demoResetAt && priv.demoResetAt.toMillis ? priv.demoResetAt.toMillis() : 0;
  return hourIn(priv.timeZone || 'Asia/Singapore', now) === NIGHTLY_HOUR
    && now - last >= NIGHTLY_MIN_GAP_MS;
}

/** Called from the 15-minute sweep, so a demo needs no scheduled job of its own. */
async function maybeNightlyReset(now = Date.now()) {
  const snap = await getFirestore().doc('config/private').get();
  if (!nightlyDue(snap.exists ? snap.data() : null, now)) return null;
  return resetDemoEvent({ reason: 'nightly', now });
}

module.exports = {
  NotDemoError, SAMPLE_UID_PREFIX, resetDemoEvent, maybeNightlyReset, nightlyDue,
};
