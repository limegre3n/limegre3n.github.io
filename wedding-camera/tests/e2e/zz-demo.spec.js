/**
 * A whole demo meeting, end to end (PRD DEMO-001..003 + ADMIN-013).
 *
 * DESTRUCTIVE: it turns the shared emulator project into a demo and wipes it. The name
 * keeps it last. It puts the project back to a real event afterwards, but the seeded
 * album is gone: re-seed before running the other specs again.
 */
import { test, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { PROJECT_ID } from './helpers.js';

process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
const SHOTS = process.env.DEMO_SHOTS; // optional folder for screenshots
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null);

let db; let bucket; let FieldValue; let savedEvent; let savedPriv; let photoDir;

test.beforeAll(async () => {
  const [{ initializeApp }, fs, { getStorage }] = await Promise.all([
    import('firebase-admin/app'), import('firebase-admin/firestore'), import('firebase-admin/storage')]);
  const app = initializeApp({ projectId: PROJECT_ID, storageBucket: `${PROJECT_ID}.appspot.com` }, 'e2e-demo');
  db = fs.getFirestore(app); bucket = getStorage(app).bucket(); FieldValue = fs.FieldValue;
  savedEvent = (await db.doc('config/event').get()).data();
  savedPriv = (await db.doc('config/private').get()).data();
  await db.doc('config/private').update({ demo: true });
  await db.doc('config/event').update({ demo: true, demoEpoch: 1, defaultSnaps: 3, revealMode: 'later', revealAt: null });

  photoDir = await mkdtemp(path.join(tmpdir(), 'demo-photos-'));
  const sharp = createRequire(new URL('../../functions/package.json', import.meta.url))('sharp');
  for (const [i, background] of ['#b5532f', '#356b5c', '#c9a24a'].entries()) {
    await sharp({ create: { width: 1200, height: 900, channels: 3, background } })
      .withExif({ IFD0: { Copyright: 'must be stripped' } }).jpeg().toFile(path.join(photoDir, `p${i}.jpg`));
  }
});

test.afterAll(async () => {
  await db.doc('config/event').set(savedEvent);
  await db.doc('config/private').set(savedPriv);
  await rm(photoDir, { recursive: true, force: true });
});

async function signIn(page) {
  await page.goto('/admin/');
  await page.fill('#login-email', 'admin@test.dev');
  await page.fill('#login-password', 'testpass123');
  await page.click('#login-submit');
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'main', { timeout: 30_000 });
}

async function unlockGallery(page) {
  await page.goto('/gallery/index.html?slug=testslug123');
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'pin', { timeout: 30_000 });
  await page.fill('#pin-input', '2468');
  if (await page.locator('#app').getAttribute('data-state') === 'pin') await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'wall', { timeout: 30_000 });
}

test('a demo meeting: starter photos, shoot, hold, reveal, gallery, start again', async ({ page, browser }) => {
  await test.step('starter photos load through the real pipeline', async () => {
    const run = promisify(execFile);
    const { stdout } = await run(process.execPath, ['scripts/demo-photos.mjs', '--id', PROJECT_ID, '--folder', photoDir],
      { cwd: path.resolve(new URL('../..', import.meta.url).pathname), timeout: 120_000 });
    expect(stdout).toContain('3 starter photos');
  });

  const couple = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await test.step('the couple shoot a frame', async () => {
    await couple.goto('/e/testslug123/');
    await expect(couple.locator('#app')).toHaveAttribute('data-state', 'welcome', { timeout: 30_000 });
    await couple.fill('#guest-nickname', 'Happy Couple');
    await couple.click('.btn--primary');
    await expect(couple.locator('#app')).toHaveAttribute('data-state', 'viewfinder', { timeout: 45_000 });
    await couple.locator('.shutter').click();
    await expect.poll(async () => (await db.collection('photos').where('nickname', '==', 'Happy Couple').get()).size,
      { timeout: 60_000 }).toBe(1);
  });

  await signIn(page);
  await expect(page.locator('#demo-card')).toBeVisible();
  await expect(page.locator('#reveal-status')).toHaveText('The wall is waiting for you.');
  await shot(page, '1-host-page');

  const tvPage = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const tv = tvPage.locator('.tv');
  await test.step('the wall holds and shows no photo at all', async () => {
    await signIn(tvPage);
    await tvPage.click('#live-btn');
    await expect(tv).toHaveAttribute('data-held', 'true');
    await expect(tvPage.locator('.tv-hold-title')).toHaveText('The photos are developing');
    await expect(tvPage.locator('.tv-hold-count')).toContainText('waiting to be seen');
    await expect(tvPage.locator('.tv-qr')).toBeVisible();
    await tvPage.keyboard.press('ArrowRight'); // the keyboard cannot peek either
    expect(await tvPage.locator('.tv-photo[src]').count()).toBe(0);
    await expect(tvPage.locator('.tv-layer.is-on')).toHaveCount(0);
    await shot(tvPage, '2-wall-waiting');
  });

  await test.step('a time set from the host page appears on the wall', async () => {
    const at = new Date(Date.now() + 3 * 3600_000);
    const p = (n) => String(n).padStart(2, '0');
    await page.check('#reveal-timed');
    await page.fill('#reveal-at', `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}T${p(at.getHours())}:${p(at.getMinutes())}`);
    await page.click('#reveal-save-btn');
    await expect(page.locator('#reveal-status')).toContainText('The wall is waiting until');
    await expect(tvPage.locator('.tv-hold-clock')).toHaveText(/^2:5\d:\d\d$|^3:00:00$/);
    await shot(tvPage, '3-wall-countdown');
    await shot(page, '3b-host-timed');
  });

  await test.step('Reveal now counts in, then plays', async () => {
    await page.click('#reveal-now-btn');
    await page.click('#modal-confirm');
    await expect(tvPage.locator('.tv-hold-title')).toHaveText('Here they come');
    await expect(tv).toHaveAttribute('data-held', 'false', { timeout: 20_000 });
    await expect(tvPage.locator('.tv-layer.is-on .tv-photo')).toHaveAttribute('src', /.+/, { timeout: 20_000 });
    await expect(page.locator('#reveal-pill')).toHaveText('Showing', { timeout: 20_000 });
    await tvPage.waitForTimeout(1200);
    await shot(tvPage, '4-wall-playing');
  });

  const viewer = await (await browser.newContext()).newPage();
  await test.step('the couple open the gallery', async () => {
    await db.doc('config/event').update({ galleryReleased: true });
    await unlockGallery(viewer);
  });

  await test.step('Start a new demo clears people and photos, keeps the starters', async () => {
    await page.click('#demo-reset-btn');
    await page.click('#modal-confirm');
    await expect(page.locator('#demo-status')).toHaveText('Ready. 3 starter photos on the wall.', { timeout: 60_000 });
    const photos = await db.collection('photos').get();
    expect(photos.size).toBe(3);
    expect(photos.docs.every((d) => d.data().deviceUid.startsWith('demo-sample-'))).toBe(true);
    expect((await db.collection('devices').get()).docs.map((d) => d.id)).toEqual(['demo-sample-guests']);
    const [uploads] = await bucket.getFiles({ prefix: 'uploads/' });
    expect(uploads).toHaveLength(3);
    expect((await db.doc('counters/event').get()).data().photoCount).toBe(3);
    await expect(tv).toHaveAttribute('data-held', 'true');
  });

  await test.step('the last couple’s phone is a new guest again', async () => {
    await expect(couple.locator('#app')).toHaveAttribute('data-state', 'welcome', { timeout: 30_000 });
  });

  await test.step('and their gallery access does not reach the next demo', async () => {
    await expect(viewer.locator('#app')).toHaveAttribute('data-state', 'locked', { timeout: 30_000 });
    await db.doc('config/event').update({ galleryReleased: true, touched: FieldValue.delete() });
    await expect(viewer.locator('#app')).toHaveAttribute('data-state', 'pin', { timeout: 30_000 });
    await viewer.reload();
    await expect(viewer.locator('#app')).toHaveAttribute('data-state', 'pin', { timeout: 30_000 });
    // Typing the PIN again is a fresh unlock and works.
    await unlockGallery(viewer);
  });
});
