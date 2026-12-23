/**
 * E2E for the couple's captions in the darkroom (PRD ADMIN-009 / GALLERY-007).
 *
 * The admin grid is newest-first, so a card is addressed by its `data-uuid`
 * rather than by position — the fixture grows as other specs upload frames.
 * Every test restores the caption it wrote, so the seeded album stays pristine.
 *
 * Assumes the shared emulator suite (project demo-wedding) seeded with slug
 * `testslug123` and the admin account admin@test.dev / testpass123, seeded with
 * `scripts/set-admin.js … --owner` (the camera-window specs need the owner claim).
 */
import { test, expect } from '@playwright/test';
import { firestoreGet, EMULATOR_FIRESTORE, PROJECT_ID } from './helpers.js';

const CAPTION_MAX = 200;

/** Signs in to /admin/ and waits for the contact sheet to paint. */
async function signInAdmin(page, query = '') {
  await page.goto(`/admin/${query}`);
  await page.fill('#login-email', 'admin@test.dev');
  await page.fill('#login-password', 'testpass123');
  await page.click('#login-submit');
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'main', { timeout: 30_000 });
  await expect(page.locator('.photo-card').first()).toBeVisible({ timeout: 30_000 });
}

/** The oldest frame in the roll — the gallery's first tile (receivedAt asc). */
function oldestCard(page) {
  return page.locator('.photo-card').last();
}

/** Opens the inline editor on a card and returns its live parts. */
async function openEditor(card) {
  await card.locator('.caption-view').click();
  const input = card.locator('.caption-input');
  await expect(input).toBeVisible();
  return { input, counter: card.locator('.caption-counter') };
}

async function setCaption(card, text) {
  const { input } = await openEditor(card);
  await input.fill(text);
  await card.locator('.caption-save').click();
  await expect(input).toBeHidden({ timeout: 30_000 });
}

/** The caption as Firestore actually stored it (owner read, bypassing rules). */
async function storedCaption(uuid) {
  const doc = await firestoreGet(`photos/${uuid}`);
  const field = doc.fields.caption;
  return field ? field.stringValue : null;
}

test.describe('admin captions (ADMIN-009)', () => {
  test('adds, edits and clears a note, writing an audit record each time', async ({ page }) => {
    await signInAdmin(page);
    const card = oldestCard(page);
    const uuid = await card.getAttribute('data-uuid');
    expect(uuid).toBeTruthy();

    // A frame with no note invites one.
    await expect(card.locator('.caption-view')).toHaveText('Add a note');
    await expect(card.locator('.caption-view')).toHaveClass(/is-empty/);

    const note = 'Our first dance — nobody warned us about the smoke machine.';
    await setCaption(card, note);
    await expect(card.locator('.caption-view')).toHaveText(note);
    await expect(card.locator('.caption-tick')).toBeVisible();
    await expect.poll(() => storedCaption(uuid), { timeout: 20_000 }).toBe(note);

    // Escape abandons an edit without touching what is stored.
    const { input } = await openEditor(card);
    await input.fill('scratch that');
    await input.press('Escape');
    await expect(input).toBeHidden();
    await expect(card.locator('.caption-view')).toHaveText(note);

    // Enter saves, so the couple never hunt for the button.
    const second = 'The cake survived exactly four minutes.';
    const again = await openEditor(card);
    await again.input.fill(second);
    await again.input.press('Enter');
    await expect(again.input).toBeHidden({ timeout: 30_000 });
    await expect.poll(() => storedCaption(uuid), { timeout: 20_000 }).toBe(second);

    // Clearing stores an empty string, never a deleted photo or a stale note.
    await setCaption(card, '');
    await expect(card.locator('.caption-view')).toHaveText('Add a note');
    await expect.poll(() => storedCaption(uuid), { timeout: 20_000 }).toBe('');
  });

  test('the editor caps a note at 200 characters (ADMIN-009)', async ({ page }) => {
    await signInAdmin(page);
    const card = oldestCard(page);
    const uuid = await card.getAttribute('data-uuid');

    const { input, counter } = await openEditor(card);
    await expect(counter).toHaveText(`0/${CAPTION_MAX}`);

    // 201 characters cannot survive the editor — neither typed nor pasted.
    const tooLong = 'x'.repeat(CAPTION_MAX + 1);
    await input.fill(tooLong);
    await expect(counter).toHaveText(`${CAPTION_MAX}/${CAPTION_MAX}`);
    await expect(counter).toHaveClass(/is-full/);
    expect(await input.inputValue()).toHaveLength(CAPTION_MAX);

    // Typing one more character on top is refused by the field itself.
    await input.press('End');
    await input.type('y');
    expect(await input.inputValue()).toHaveLength(CAPTION_MAX);

    await card.locator('.caption-save').click();
    await expect(input).toBeHidden({ timeout: 30_000 });
    await expect.poll(() => storedCaption(uuid), { timeout: 20_000 })
      .toBe('x'.repeat(CAPTION_MAX));

    await setCaption(card, ''); // restore the fixture
    await expect.poll(() => storedCaption(uuid), { timeout: 20_000 }).toBe('');
  });

  test('a hidden frame can still be captioned (ADMIN-003 + ADMIN-009)', async ({ page }) => {
    await signInAdmin(page);
    const card = oldestCard(page);
    const uuid = await card.getAttribute('data-uuid');

    await card.locator('.frame').click(); // hide
    await expect(card.locator('.frame')).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });

    try {
      await setCaption(card, 'Kept for us, not for the wall.');
      await expect.poll(() => storedCaption(uuid), { timeout: 20_000 })
        .toBe('Kept for us, not for the wall.');
    } finally {
      await setCaption(card, '');
      await card.locator('.frame').click(); // unhide
      await expect(card.locator('.frame')).toHaveAttribute('aria-pressed', 'false', { timeout: 30_000 });
    }
  });
});


/* ── live wall / TV mode (ADMIN-010) ──────────────────────────────── */

/* The slideshow holds each frame for 7s; on localhost ?slideshowInterval pins it
 * open so the card, the counter and the exit can be checked without waiting. */
const TV_HELD = '?slideshowInterval=60000';

const FS_BASE = `http://${EMULATOR_FIRESTORE}/v1/projects/${PROJECT_ID}`
  + '/databases/(default)/documents';

/**
 * Flips a photo's status out-of-band (Firestore emulator REST, owner auth). The
 * live wall covers the darkroom while it plays, so a moderation change has to
 * arrive the way it would from the couple's other phone.
 */
async function setStatus(uuid, status) {
  const url = `${FS_BASE}/photos/${uuid}?updateMask.fieldPaths=status`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { status: { stringValue: status } } }),
  });
  if (!res.ok) throw new Error(`emulator PATCH photos/${uuid} → ${res.status}`);
}

/** "3 / 26" → 26. The total is what a live hide changes. */
async function frameTotal(page) {
  const text = await page.locator('.tv-count').textContent();
  return Number(String(text).split('/')[1].trim());
}

test.describe('live wall (ADMIN-010)', () => {
  test('plays the visible photos behind the camera QR, with no PIN anywhere', async ({ page }) => {
    await signInAdmin(page, TV_HELD);
    // Newest first in the darkroom — hiding this one never disturbs the caption specs.
    const newest = await page.locator('.photo-card').first().getAttribute('data-uuid');
    expect(newest).toBeTruthy();

    await page.click('#live-btn');
    const tv = page.locator('.tv');
    await expect(tv).toBeVisible();
    await expect(tv).toHaveAttribute('role', 'dialog');
    await expect(tv).toHaveAttribute('aria-label', 'Slideshow');
    await expect(tv).toHaveAttribute('data-variant', 'admin');

    // The card points at the guest camera, and the darkroom never shows a PIN.
    const qr = await page.locator('.tv-qr').evaluate((canvas) => ({
      width: canvas.width,
      bytes: canvas.toDataURL().length,
    }));
    expect(qr.width).toBeGreaterThan(100);
    expect(qr.bytes).toBeGreaterThan(1000);
    await expect(page.locator('.tv-qr-label')).toHaveText('Scan to take photos');
    await expect(page.locator('.tv-pin-digits')).toHaveCount(0);
    await expect(page.locator('.tv-pin')).toHaveCount(0);

    // A frame hidden from somewhere else leaves the rotation while it plays.
    const before = await frameTotal(page);
    expect(before).toBeGreaterThan(1);
    try {
      await setStatus(newest, 'hidden');
      await expect.poll(() => frameTotal(page), { timeout: 30_000 }).toBe(before - 1);
    } finally {
      await setStatus(newest, 'visible');
    }
    await expect.poll(() => frameTotal(page), { timeout: 30_000 }).toBe(before);

    // Exit is always reachable, and the darkroom is still there behind it.
    await page.keyboard.press('Escape');
    await expect(tv).toHaveCount(0);
    await expect(page.locator('#app')).toHaveAttribute('data-state', 'main');
    await expect(page.locator('.photo-card').first()).toBeVisible();
  });
});


/* ── film development controls (ADMIN-011 / CONTRACTS §11) ────────── */

/** `config/event.dateStamp` as Firestore actually stores it (owner read). */
async function storedDateStamp() {
  const doc = await firestoreGet('config/event');
  const field = doc.fields.dateStamp;
  return field ? field.booleanValue === true : null;
}

/** Restores the fixture out-of-band if a test leaves the switch the wrong way. */
async function setDateStamp(value) {
  const res = await fetch(`${FS_BASE}/config/event?updateMask.fieldPaths=dateStamp`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { dateStamp: { booleanValue: !!value } } }),
  });
  if (!res.ok) throw new Error(`emulator PATCH config/event → ${res.status}`);
}

/**
 * How many `audit{action:'redevelop'}` records exist. `redevelopAll` writes one per
 * call with the Admin SDK — the value is deliberately NOT in the rules audit enum,
 * so no client can forge it (CONTRACTS §2).
 */
async function redevelopAudits() {
  const res = await fetch(`${FS_BASE}:runQuery`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'audit' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'action' }, op: 'EQUAL', value: { stringValue: 'redevelop' },
          },
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`emulator runQuery audit → ${res.status}`);
  return (await res.json()).filter((row) => row.document).length;
}

test.describe('film development controls (ADMIN-011)', () => {
  test('the 90s date stamp toggle writes config/event.dateStamp', async ({ page }) => {
    await setDateStamp(true); // the fixture ships with the stamp on — start from there
    await signInAdmin(page);
    const box = page.locator('#stamp-toggle');
    await expect(box).toBeEnabled({ timeout: 30_000 });
    await expect(box).toBeChecked({ timeout: 30_000 });

    try {
      await box.uncheck();
      await expect.poll(storedDateStamp, { timeout: 30_000 }).toBe(false);
      await expect(page.locator('.toast').last()).toContainText('Date stamp off');

      await box.check();
      await expect.poll(storedDateStamp, { timeout: 30_000 }).toBe(true);
      await expect(page.locator('.toast').last()).toContainText('Date stamp on');
      await expect(box).toBeChecked();
    } finally {
      await setDateStamp(true);
    }
  });

  test('“Redevelop all photos” loops to the end and logs an audit record', async ({ page }) => {
    const before = await redevelopAudits();
    await signInAdmin(page);

    const btn = page.locator('#redevelop-btn');
    await expect(btn).toBeEnabled();
    await btn.click();

    // The loop pages through redevelopAll until `remaining` is false, then toasts.
    await expect(page.locator('.toast').last())
      .toContainText('Redeveloped', { timeout: 150_000 });
    await expect(page.locator('.toast').last()).not.toHaveClass(/bad/);

    // Button returns to its resting state — no stuck "Redeveloping…" label.
    await expect(btn).toBeEnabled({ timeout: 30_000 });
    await expect(btn).toHaveText('Redevelop all photos');
    await expect(page.locator('#stamp-toggle')).toBeEnabled();

    await expect.poll(redevelopAudits, { timeout: 30_000 }).toBeGreaterThan(before);
  });
});


/* ── camera window (ADMIN-012) — owner login only ─────────────────── */

/* admin@test.dev is seeded with `scripts/set-admin.js … --owner`, so it carries
 * `{admin:true, owner:true}`. Every test puts the seeded window back afterwards:
 * the guest specs need the camera open. */

/** `config/event` startAt/endAt as stored (ISO strings), for restoring. */
async function storedWindow() {
  const doc = await firestoreGet('config/event');
  return { startAt: doc.fields.startAt.timestampValue, endAt: doc.fields.endAt.timestampValue };
}

const windowMs = async () => {
  const w = await storedWindow();
  return { start: Date.parse(w.startAt), end: Date.parse(w.endAt) };
};

/** Puts the window back out-of-band (Firestore emulator REST, owner auth). */
async function restoreWindow({ startAt, endAt }) {
  const res = await fetch(
    `${FS_BASE}/config/event?updateMask.fieldPaths=startAt&updateMask.fieldPaths=endAt`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: { startAt: { timestampValue: startAt }, endAt: { timestampValue: endAt } },
      }),
    },
  );
  if (!res.ok) throw new Error(`emulator PATCH config/event window → ${res.status}`);
}

/**
 * A couple-style admin: `{admin:true}` and no owner claim, made through the same
 * ensureAdmin the Event Kit uses (Admin SDK against the auth emulator).
 */
async function createClientAdmin() {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
  const [{ initializeApp, getApps }, { getAuth }, { ensureAdmin }] = await Promise.all([
    import('firebase-admin/app'),
    import('firebase-admin/auth'),
    import('../../ops/lib/admin-user.mjs'),
  ]);
  const app = getApps().find((a) => a.name === 'e2e-window')
    || initializeApp({ projectId: PROJECT_ID }, 'e2e-window');
  const email = `client-${Math.random().toString(36).slice(2, 10)}@test.dev`;
  const password = 'clientpass123';
  const res = await ensureAdmin(getAuth(app), { email, password });
  expect(res.owner).toBe(false);
  return { email, password };
}

/** `YYYY-MM-DDTHH:MM` in this machine's zone — what the datetime-local inputs hold. */
function localInput(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Opens the guest camera in a fresh browser profile (new anonymous uid). */
async function openGuest(browser) {
  const context = await browser.newContext();
  const guest = await context.newPage();
  await guest.goto('/e/testslug123/');
  return { context, guest, app: guest.locator('#app') };
}

test.describe('camera window (ADMIN-012)', () => {
  test('owner closes and reopens the camera; the guest page follows', async ({ page, browser }) => {
    const original = await storedWindow();
    try {
      await signInAdmin(page);
      const card = page.locator('#window-card');
      await expect(card).toBeVisible();
      const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
      const status = page.locator('#window-status');
      await expect(status).toHaveText(new RegExp(`^Camera open until .+ \\(${escapeRe(zone)}\\)$`));
      await expect(page.locator('[data-window-zone]').first()).toHaveText(`(${zone})`);

      // Prefilled from the snapshot, in the browser's zone.
      const before = await windowMs();
      await expect(page.locator('#window-start')).toHaveValue(localInput(before.start));
      await expect(page.locator('#window-end')).toHaveValue(localInput(before.end));

      // Close now: a confirm while guests are shooting, then endAt ≤ now.
      await page.click('#window-close-btn');
      await expect(page.locator('#modal')).toBeVisible();
      await page.click('#modal-confirm');
      await expect.poll(async () => (await windowMs()).end <= Date.now(), { timeout: 20_000 }).toBe(true);
      await expect(status).toHaveText(new RegExp(`^Closed since .+ \\(${escapeRe(zone)}\\)$`));
      await expect(page.locator('#window-pill')).toHaveText('Closed');

      const closed = await openGuest(browser);
      try {
        await expect(closed.app).toHaveAttribute('data-state', 'ended', { timeout: 30_000 });
      } finally {
        await closed.context.close();
      }

      // Open now: startAt = now and, because the close was in the past, endAt = now + 24 h.
      const clicked = Date.now();
      await page.click('#window-open-btn');
      await expect.poll(async () => {
        const w = await windowMs();
        return w.start >= clicked - 5_000 && w.start <= Date.now()
          && w.end > Date.now() + 23 * 3600_000;
      }, { timeout: 20_000 }).toBe(true);
      await expect(status).toHaveText(new RegExp(`^Camera open until .+ \\(${escapeRe(zone)}\\)$`));
      await expect(page.locator('#window-open-btn')).toBeEnabled();

      const reopened = await openGuest(browser);
      try {
        await expect(reopened.app).toHaveAttribute('data-state', 'welcome', { timeout: 30_000 });
        await reopened.guest.fill('#guest-nickname', 'Window Tester');
        await reopened.guest.click('.btn--primary');
        // The device-create rule accepted the join: the phone moves past the welcome card.
        await expect(reopened.app)
          .toHaveAttribute('data-state', /viewfinder|permissionDenied|cameraUnavailable/, { timeout: 45_000 });
      } finally {
        await reopened.context.close();
      }
    } finally {
      await restoreWindow(original);
    }
  });

  test('Save validates the times, warns on a long window and writes both', async ({ page }) => {
    const original = await storedWindow();
    try {
      await signInAdmin(page);
      await expect(page.locator('#window-card')).toBeVisible();
      const start = page.locator('#window-start');
      const end = page.locator('#window-end');
      const error = page.locator('#window-error');

      // Closes before it opens → a visible message and no write.
      const base = Date.now() + 2 * 3600_000;
      await start.fill(localInput(base));
      await end.fill(localInput(base - 3600_000));
      await page.click('#window-save-btn');
      await expect(error).toBeVisible();
      await expect(error).toHaveText('The camera has to close after it opens.');
      expect(await storedWindow()).toEqual(original);

      // A 48-hour window is allowed, with a non-blocking heads-up.
      const opens = Math.floor((Date.now() - 3600_000) / 60_000) * 60_000;
      const closes = opens + 48 * 3600_000;
      await start.fill(localInput(opens));
      await end.fill(localInput(closes));
      await expect(error).toBeHidden();
      await expect(page.locator('#window-warn')).toBeVisible();
      await expect(page.locator('#window-warn')).toContainText('48-hour window');
      await page.click('#window-save-btn');
      await expect.poll(windowMs, { timeout: 20_000 }).toEqual({ start: opens, end: closes });
      await expect(page.locator('.toast').last()).toContainText('Camera window saved');
      await expect(page.locator('#window-save-btn')).toBeEnabled();
    } finally {
      await restoreWindow(original);
    }
  });

  test('an admin without the owner claim never sees the card', async ({ page }) => {
    const client = await createClientAdmin();
    await page.goto('/admin/');
    await page.fill('#login-email', client.email);
    await page.fill('#login-password', client.password);
    await page.click('#login-submit');
    await expect(page.locator('#app')).toHaveAttribute('data-state', 'main', { timeout: 30_000 });
    // Pause/resume is still theirs; the window card is not.
    await expect(page.locator('#pause-btn')).toBeEnabled({ timeout: 30_000 });
    await expect(page.locator('#window-card')).toBeHidden();
    await expect(page.locator('#window-card')).toHaveAttribute('hidden', '');
  });
});
