/**
 * Live smoke test — exercises a deployed backend exactly like a guest's phone, using
 * only the public web config (no service account). Network access: yes.
 */
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';

const TINY_JPEG_B64 = '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';
const DEFAULT_REGION = 'asia-southeast1';

/**
 * Read a Vite env file (app/.env.production) into the web config shape smokeTest wants.
 * @param {string|URL} path
 * @returns {{ apiKey: string, authDomain: string, projectId: string, storageBucket: string, appId: string, functionsRegion: string }}
 */
export function webConfigFromEnvFile(path) {
  const env = Object.fromEntries(readFileSync(path, 'utf8').split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
  return {
    apiKey: env.VITE_FB_API_KEY,
    authDomain: env.VITE_FB_AUTH_DOMAIN,
    projectId: env.VITE_FB_PROJECT_ID,
    storageBucket: env.VITE_FB_STORAGE_BUCKET,
    appId: env.VITE_FB_APP_ID,
    functionsRegion: env.VITE_FB_FUNCTIONS_REGION || DEFAULT_REGION,
  };
}

/** Initialise a uniquely named client app so repeated calls never collide. */
async function openApp(config, projectId) {
  const { initializeApp } = await import('firebase/app');
  const app = initializeApp({
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: projectId || config.projectId,
    storageBucket: config.storageBucket,
    appId: config.appId,
  }, `smoke-${crypto.randomUUID()}`);
  return app;
}

async function closeApp(app) {
  const { deleteApp } = await import('firebase/app');
  await deleteApp(app).catch(() => {});
}

/** Wait for results/{uuid} to appear, or reject after `timeoutMs`. */
function waitForResult(fs, db, uuid, timeoutMs) {
  return new Promise((resolve, reject) => {
    let unsub = () => {};
    const timer = setTimeout(() => { unsub(); reject(new Error(`no verdict after ${Math.round(timeoutMs / 1000)}s`)); }, timeoutMs);
    unsub = fs.onSnapshot(fs.doc(db, 'results', uuid), (s) => {
      if (s.exists()) { clearTimeout(timer); unsub(); resolve(s.data()); }
    }, (err) => { clearTimeout(timer); reject(err); });
  });
}

/** A hint for the operator, keyed off the error message. */
function hintFor(err) {
  const msg = String(err && err.message);
  if (/permission/i.test(msg)) return 'rules may not be deployed, or the event window is closed';
  if (/no verdict/i.test(msg)) return 'check Functions → Logs for onUploadFinalize; is counters/event present?';
  if (/admin-restricted|operation-not-allowed/i.test(msg)) return 'enable Authentication → Anonymous';
  return null;
}

/**
 * Run the guest pipeline end to end against a live project.
 *
 * Steps: anonymous sign-in → read config/event → (only if the window is open and not
 * paused) create devices/{uid} → upload a 1×1 JPEG to uploads/{uid}/{uuid} with
 * customMetadata { capturedAt, filter: 'clean', tzOffsetMinutes: '480' } → wait for
 * results/{uuid} → assert snapsRemaining went down by one. With `pin`, also checks
 * verifyGalleryPin accepts it.
 *
 * Leaves a "Smoke Test" device and photo behind — hide the photo in /admin.
 *
 * @param {{ apiKey: string, authDomain: string, projectId: string, storageBucket: string, appId: string }} config
 *   public web config (NOT read from app/.env.production here)
 * @param {{ projectId?: string, region?: string, timeoutMs?: number, log?: (line: string) => void, pin?: string }} [opts]
 * @returns {Promise<{ ok: boolean, skipped: 'window-closed'|'paused'|null, details: { step: string, ok: boolean, info?: string }[] }>}
 */
export async function smokeTest(config, { projectId, region = DEFAULT_REGION, timeoutMs = 90000, log = () => {}, pin } = {}) {
  const details = [];
  const step = (name, ok, info) => {
    details.push({ step: name, ok, ...(info ? { info } : {}) });
    log(`  ${ok ? '✓' : '✗'} ${name}${!ok && info ? ` — ${info}` : ''}`);
    return ok;
  };
  const app = await openApp(config, projectId);
  let skipped = null;
  try {
    const { getAuth, signInAnonymously } = await import('firebase/auth');
    const fs = await import('firebase/firestore');
    const { getStorage, ref, uploadBytes } = await import('firebase/storage');
    const auth = getAuth(app);
    const db = fs.getFirestore(app);

    const cred = await signInAnonymously(auth);
    step('anonymous sign-in works (Authentication → Anonymous is enabled)', !!cred.user.uid);
    const cfgSnap = await fs.getDoc(fs.doc(db, 'config', 'event'));
    if (!step('config/event exists and is readable', cfgSnap.exists(), 'run the event setup first')) {
      return { ok: false, skipped, details };
    }
    const cfg = cfgSnap.data();
    if (pin) {
      const probe = await probeCallable(config, region, 'verifyGalleryPin', { pin }, { app });
      step('verifyGalleryPin accepts the gallery PIN', probe.ok && probe.data && probe.data.ok === true,
        probe.error || JSON.stringify(probe.data));
    }
    const now = Date.now();
    const open = now >= cfg.startAt.toMillis() && now <= cfg.endAt.toMillis();
    if (!open) {
      skipped = 'window-closed';
      log(`  – event window is closed (${cfg.startAt.toDate().toISOString()} → ${cfg.endAt.toDate().toISOString()}); upload steps skipped`);
    } else if (cfg.paused === true) {
      skipped = 'paused';
      log('  – uploads are paused; upload steps skipped (resume in /admin)');
    }
    if (skipped) return { ok: details.every((d) => d.ok), skipped, details };

    const uid = auth.currentUser.uid;
    await fs.setDoc(fs.doc(db, 'devices', uid), {
      nickname: 'Smoke Test', snapsRemaining: cfg.defaultSnaps, snapsGranted: 0,
      createdAt: fs.serverTimestamp(), lastSeenAt: fs.serverTimestamp(), consentShownAt: fs.serverTimestamp(),
    });
    step(`device registered with ${cfg.defaultSnaps} snaps (Firestore rules deployed)`, true);

    const uuid = crypto.randomUUID();
    const verdict = waitForResult(fs, db, uuid, timeoutMs);
    verdict.catch(() => {}); // surfaced below; avoid an unhandled rejection if upload throws first
    await uploadBytes(ref(getStorage(app), `uploads/${uid}/${uuid}`), Buffer.from(TINY_JPEG_B64, 'base64'), {
      contentType: 'image/jpeg',
      customMetadata: { capturedAt: String(Date.now()), filter: 'clean', tzOffsetMinutes: '480' },
    });
    step('photo uploaded to Storage (Storage rules deployed, bucket reachable)', true);
    log('  … waiting for the finalize function (onUploadFinalize) verdict');
    const result = await verdict;
    step('finalize function accepted the photo', result.ok === true, `reason: ${result.reason}`);
    const dev = (await fs.getDoc(fs.doc(db, 'devices', uid))).data();
    step('one snap consumed (quota is authoritative server-side)', dev.snapsRemaining === cfg.defaultSnaps - 1,
      `snapsRemaining=${dev.snapsRemaining}`);
  } catch (err) {
    step(`${err.code || 'error'}: ${err.message}`, false, hintFor(err) || undefined);
  } finally {
    await closeApp(app);
  }
  return { ok: details.length > 0 && details.every((d) => d.ok), skipped, details };
}

/**
 * Call an HTTPS callable (e.g. verifyGalleryPin) as an anonymous guest.
 * @param {{ apiKey: string, authDomain: string, projectId: string, storageBucket: string, appId: string }} config
 * @param {string} region  functions region, e.g. asia-southeast1
 * @param {string} name    callable name
 * @param {any} data       request payload
 * @param {{ app?: object }} [opts]  reuse an already signed-in client app
 * @returns {Promise<{ ok: boolean, data?: any, error?: string, code?: string }>}
 */
export async function probeCallable(config, region, name, data, { app: given } = {}) {
  const app = given || await openApp(config);
  try {
    const { getAuth, signInAnonymously } = await import('firebase/auth');
    const { getFunctions, httpsCallable } = await import('firebase/functions');
    const auth = getAuth(app);
    if (!auth.currentUser) await signInAnonymously(auth);
    const res = await httpsCallable(getFunctions(app, region || DEFAULT_REGION), name)(data);
    return { ok: true, data: res.data };
  } catch (err) {
    return { ok: false, error: err.message, code: err.code };
  } finally {
    if (!given) await closeApp(app);
  }
}
