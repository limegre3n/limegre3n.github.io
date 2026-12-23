/**
 * Loads starter photos into a DEMO project so its wall is never empty (CONTRACTS §13).
 *
 *   npm run demo-photos -- --id <demo project id> --folder <folder of photos>
 *
 * Photos go through the normal pipeline (film look, date stamp). They survive "Start a
 * new demo". Running it again replaces the earlier starter photos. Originals are
 * resized and stripped of location data on this PC before anything is uploaded.
 * Refuses to run against a project that is not marked as a demo.
 *
 * Get permission first: from the hosts, and from the photographer if a professional
 * took them. Never copy the folder into this repository; it is public.
 */
import { readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const SAMPLE_UID = 'demo-sample-guests'; // prefix is what functions/demo.js keeps
const MAX_PHOTOS = 40;
const EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const STOCKS = ['golden', 'seaside', 'portrait', 'silver', 'faded'];

const { values } = parseArgs({ options: {
  id: { type: 'string' }, folder: { type: 'string' }, bucket: { type: 'string' },
  name: { type: 'string', default: 'Sample photo' },
} });
if (!values.id || !values.folder) {
  console.error('Usage: npm run demo-photos -- --id <demo project id> --folder <folder of photos> [--name "Sample photo"]');
  process.exit(1);
}

async function main() {
  const { id } = values;
  process.env.GOOGLE_CLOUD_QUOTA_PROJECT = id;
  const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const bucketName = values.bucket || (emulator ? `${id}.appspot.com` : `${id}.firebasestorage.app`);
  initializeApp({ projectId: id, storageBucket: bucketName, ...(emulator ? {} : { credential: applicationDefault() }) });
  const db = getFirestore();
  const bucket = getStorage().bucket();

  const [priv, cfg] = await Promise.all([db.doc('config/private').get(), db.doc('config/event').get()]);
  if (priv.data()?.demo !== true) throw new Error(`${id} is not marked as a demo project. Nothing was uploaded.`);
  const start = cfg.data()?.startAt?.toMillis?.() ?? 0;
  const end = cfg.data()?.endAt?.toMillis?.() ?? Infinity;
  if (Date.now() < start || Date.now() > end) {
    throw new Error('The demo camera is closed. Press "Open now" on the admin page first, then run this again.');
  }

  const files = (await readdir(values.folder)).filter((f) => EXTENSIONS.has(extname(f).toLowerCase())).sort();
  if (!files.length) throw new Error('No JPG, PNG or WebP photos in that folder.');
  if (files.length > MAX_PHOTOS) console.log(`Using the first ${MAX_PHOTOS} of ${files.length} photos.`);
  const picks = files.slice(0, MAX_PHOTOS);

  const sharp = createRequire(new URL('../functions/package.json', import.meta.url))('sharp');

  const old = await db.collection('photos').where('deviceUid', '==', SAMPLE_UID).get();
  for (const d of old.docs) {
    await Promise.all([`uploads/${SAMPLE_UID}/${d.id}`, `developed/${d.id}`]
      .map((p) => bucket.file(p).delete({ ignoreNotFound: true }).catch(() => {})));
    await Promise.all([d.ref.delete(), db.doc(`results/${d.id}`).delete()]);
  }
  const now = Timestamp.now();
  await db.doc(`devices/${SAMPLE_UID}`).set({
    nickname: values.name.slice(0, 30), snapsRemaining: picks.length, snapsGranted: 0,
    createdAt: now, lastSeenAt: now, consentShownAt: now,
  });

  const ids = [];
  for (const [i, name] of picks.entries()) {
    // sharp drops all metadata unless asked to keep it; .rotate() bakes in the orientation.
    const bytes = await sharp(join(values.folder, name)).rotate()
      .resize(2560, 2560, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
    const uuid = randomUUID();
    await bucket.file(`uploads/${SAMPLE_UID}/${uuid}`).save(bytes, {
      resumable: false,
      metadata: { contentType: 'image/jpeg', metadata: {
        capturedAt: String(Date.now()), filter: STOCKS[i % STOCKS.length],
        tzOffsetMinutes: String(-new Date().getTimezoneOffset()),
      } },
    });
    ids.push(uuid);
    console.log(`  ${i + 1}/${picks.length} ${name}`);
  }

  for (let waited = 0; waited < 90; waited += 3) {
    const snaps = await db.getAll(...ids.map((u) => db.doc(`photos/${u}`)));
    const ready = snaps.filter((s) => s.exists && s.data().developPending !== true).length;
    if (ready === ids.length) { console.log(`Done. ${ready} starter photos are on the demo wall.`); return; }
    await new Promise((r) => { setTimeout(r, 3000); });
  }
  console.log('Uploaded. Some are still developing; they appear within 15 minutes.');
}

main().catch((err) => { console.error(`✖ ${err.message}`); process.exit(1); });
