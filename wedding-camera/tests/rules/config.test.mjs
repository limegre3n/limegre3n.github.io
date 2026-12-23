/** config/event + config/private — CONTRACTS §2, PRD D13/D19. */
import { test, before, after, describe } from 'node:test';
import { assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, Timestamp } from 'firebase/firestore';
import { makeEnv, seedConfig, eventConfig, uid } from './helpers.mjs';

let env;
before(async () => { env = await makeEnv('cfg'); await seedConfig(env); });
after(async () => { await env.cleanup(); });

const asGuest = () => env.authenticatedContext(uid('g')).firestore();
const asGallery = () => env.authenticatedContext(uid('v'), { gallery: true }).firestore();
const asAdmin = () => env.authenticatedContext(uid('admin'), { admin: true }).firestore();
/** ADMIN-012: the business's login — admin plus the owner claim. */
const asOwner = () => env.authenticatedContext(uid('owner'), { admin: true, owner: true }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

describe('config/event', () => {
  test('any signed-in user may read it', async () => {
    await assertSucceeds(getDoc(doc(asGuest(), 'config', 'event')));
    await assertSucceeds(getDoc(doc(asGallery(), 'config', 'event')));
    await assertSucceeds(getDoc(doc(asAdmin(), 'config', 'event')));
  });

  test('unauthenticated read is denied', async () => {
    await assertFails(getDoc(doc(anon(), 'config', 'event')));
  });

  test('guest cannot write it (pause/release forgery)', async () => {
    const db = asGuest();
    await assertFails(updateDoc(doc(db, 'config', 'event'), { paused: true }));
    await assertFails(updateDoc(doc(db, 'config', 'event'), { galleryReleased: true }));
    await assertFails(updateDoc(doc(db, 'config', 'event'), { defaultSnaps: 500 }));
  });

  test('gallery viewer cannot write it', async () => {
    await assertFails(updateDoc(doc(asGallery(), 'config', 'event'), { galleryReleased: false }));
  });

  test('admin may pause/resume and release (ADMIN-004, ADMIN-007)', async () => {
    const db = asAdmin();
    await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { paused: true }));
    await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { paused: false }));
    await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { galleryReleased: true }));
    await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { galleryReleased: false }));
  });

  test('admin may edit display copy and a valid theme', async () => {
    const db = asAdmin();
    await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { coupleNames: 'Alex & Sam' }));
    await assertSucceeds(updateDoc(doc(db, 'config', 'event'), {
      theme: eventConfig().theme,
    }));
  });

  test('admin may switch the date stamp on and off (CONTRACTS §11)', async () => {
    const db = asAdmin();
    await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { dateStamp: false }));
    await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { dateStamp: true }));
    // Same type discipline as paused/galleryReleased: the develop pipeline branches on
    // it, so a truthy string must never get through.
    await assertFails(updateDoc(doc(db, 'config', 'event'), { dateStamp: 'yes' }));
    await assertFails(updateDoc(doc(db, 'config', 'event'), { dateStamp: 1 }));
  });

  test('every host may set the reveal; guests and nonsense are refused (ADMIN-013)', async () => {
    const ref = (db) => doc(db, 'config', 'event');
    await assertSucceeds(updateDoc(ref(asAdmin()), { revealMode: 'timed', revealAt: Timestamp.now() }));
    await assertSucceeds(updateDoc(ref(asAdmin()), { revealMode: 'later', revealAt: null }));
    await assertSucceeds(updateDoc(ref(asOwner()), { revealMode: 'live', revealAt: null }));
    await assertFails(updateDoc(ref(asAdmin()), { revealMode: 'never' }));
    await assertFails(updateDoc(ref(asAdmin()), { revealAt: 'half past nine' }));
    await assertFails(updateDoc(ref(asGuest()), { revealMode: 'live' }));
    await assertFails(updateDoc(ref(asGallery()), { revealMode: 'live' }));
  });

  test('no login can mark an event as a demo or change its session (CONTRACTS §13)', async () => {
    for (const db of [asGuest(), asAdmin(), asOwner()]) {
      await assertFails(updateDoc(doc(db, 'config', 'event'), { demo: true }));
      await assertFails(updateDoc(doc(db, 'config', 'event'), { demoEpoch: 2 }));
      await assertFails(updateDoc(doc(db, 'config', 'private'), { demo: true }));
    }
  });

  test('guest and gallery viewer cannot touch the date stamp', async () => {
    await assertFails(updateDoc(doc(asGuest(), 'config', 'event'), { dateStamp: false }));
    await assertFails(updateDoc(doc(asGallery(), 'config', 'event'), { dateStamp: false }));
  });

  test('admin cannot repoint the slug or inflate defaultSnaps', async () => {
    const db = asAdmin();
    await assertFails(updateDoc(doc(db, 'config', 'event'), { slug: 'otherslug99' }));
    await assertFails(updateDoc(doc(db, 'config', 'event'), { defaultSnaps: 5000 }));
  });

  test('admin cannot break field types', async () => {
    const db = asAdmin();
    await assertFails(updateDoc(doc(db, 'config', 'event'), { paused: 'yes' }));
    await assertFails(updateDoc(doc(db, 'config', 'event'), { galleryReleased: 1 }));
    await assertFails(updateDoc(doc(db, 'config', 'event'), { startAt: 'tomorrow' }));
  });

  test('admin theme writes are structured-only (D19)', async () => {
    const db = asAdmin();
    const bad = (patch) => updateDoc(doc(db, 'config', 'event'),
      { theme: { ...eventConfig().theme, ...patch } });
    // Colours land in CSS custom properties → must be plain hex, never CSS payloads.
    await assertFails(bad({ colors: { bg: 'red; background:url(//evil)', accent: '#fff', text: '#000' } }));
    await assertFails(bad({ colors: { bg: '#141210', accent: '#e8b04b', text: 'inherit' } }));
    // Font comes from the frozen safe list only.
    await assertFails(bad({ font: 'Comic Sans, cursive' }));
    await assertFails(bad({ font: '' }));
    // Hero image must live under theme/.
    await assertFails(bad({ heroImagePath: 'exports/secret.zip' }));
    await assertSucceeds(bad({ heroImagePath: 'theme/hero.jpg' }));
    await assertSucceeds(bad({ font: 'rounded' }));
    await assertSucceeds(bad({}));
  });

  describe('camera window is owner-only (ADMIN-012)', () => {
    const inHours = (h) => Timestamp.fromMillis(Date.now() + h * 3600000);

    test('owner may move startAt and endAt', async () => {
      const db = asOwner();
      await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { endAt: inHours(0) }));
      await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { startAt: inHours(-2) }));
      await assertSucceeds(updateDoc(doc(db, 'config', 'event'),
        { startAt: inHours(-1), endAt: inHours(24) }));
    });

    test('owner is still type-checked', async () => {
      await assertFails(updateDoc(doc(asOwner(), 'config', 'event'), { endAt: 'tomorrow' }));
      await assertFails(updateDoc(doc(asOwner(), 'config', 'event'), { slug: 'otherslug99' }));
    });

    test('admin without the owner claim cannot change startAt or endAt', async () => {
      const db = asAdmin();
      await assertFails(updateDoc(doc(db, 'config', 'event'), { startAt: inHours(-3) }));
      await assertFails(updateDoc(doc(db, 'config', 'event'), { endAt: inHours(48) }));
      await assertFails(updateDoc(doc(db, 'config', 'event'),
        { startAt: inHours(-3), endAt: inHours(48) }));
      // A forged `owner: false` claim is no owner either.
      const notOwner = env.authenticatedContext(uid('admin'), { admin: true, owner: false }).firestore();
      await assertFails(updateDoc(doc(notOwner, 'config', 'event'), { endAt: inHours(48) }));
    });

    test('admin without the owner claim keeps pause, release and theme', async () => {
      const db = asAdmin();
      await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { paused: true }));
      await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { paused: false }));
      await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { galleryReleased: true }));
      await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { galleryReleased: false }));
      await assertSucceeds(updateDoc(doc(db, 'config', 'event'), { theme: eventConfig().theme }));
    });

    test('guest and gallery viewer cannot move the window', async () => {
      await assertFails(updateDoc(doc(asGuest(), 'config', 'event'), { endAt: inHours(48) }));
      await assertFails(updateDoc(doc(asGallery(), 'config', 'event'), { startAt: inHours(-3) }));
      // An owner claim without admin is not enough.
      const ownerOnly = env.authenticatedContext(uid('o'), { owner: true }).firestore();
      await assertFails(updateDoc(doc(ownerOnly, 'config', 'event'), { endAt: inHours(48) }));
    });
  });

  test('nobody may create or delete config/event', async () => {
    await assertFails(deleteDoc(doc(asAdmin(), 'config', 'event')));
    await assertFails(setDoc(doc(asAdmin(), 'config', 'newdoc'), { x: 1 }));
  });
});

describe('config/galleryExport', () => {
  // Written by exportGalleryZip (Admin SDK). It names an object under exports/, which
  // no client may read, so the metadata doc is server-only for admins too.
  test('no client may read it — not guests, not gallery viewers, not admin', async () => {
    await assertFails(getDoc(doc(asGuest(), 'config', 'galleryExport')));
    await assertFails(getDoc(doc(asGallery(), 'config', 'galleryExport')));
    await assertFails(getDoc(doc(asAdmin(), 'config', 'galleryExport')));
    await assertFails(getDoc(doc(anon(), 'config', 'galleryExport')));
  });

  test('no client may write it (cache poisoning)', async () => {
    await assertFails(setDoc(doc(asAdmin(), 'config', 'galleryExport'), { path: 'exports/x.zip' }));
    await assertFails(setDoc(doc(asGallery(), 'config', 'galleryExport'), { path: 'exports/x.zip' }));
    await assertFails(setDoc(doc(asGuest(), 'config', 'galleryExport'), { path: 'exports/x.zip' }));
  });
});

describe('config/private', () => {
  test('no client may read it — not guests, not gallery viewers, not admin', async () => {
    await assertFails(getDoc(doc(asGuest(), 'config', 'private')));
    await assertFails(getDoc(doc(asGallery(), 'config', 'private')));
    await assertFails(getDoc(doc(asAdmin(), 'config', 'private')));
    await assertFails(getDoc(doc(anon(), 'config', 'private')));
  });

  test('no client may write it', async () => {
    await assertFails(updateDoc(doc(asAdmin(), 'config', 'private'), { eventCap: 999999 }));
    await assertFails(setDoc(doc(asGuest(), 'config', 'private'), { eventCap: 1 }));
  });
});
