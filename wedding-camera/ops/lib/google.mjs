/**
 * Thin Google REST helpers for steps the gcloud/firebase CLIs do not cover.
 * Each helper returns `{ ok, status, body }` and never throws on an HTTP error — the
 * caller decides whether to fall back to a manual console instruction.
 * In dry-run nothing is sent: the request is printed and `{ ok: true, status: 0 }` returned.
 */
import { accessToken, json, logLine } from './exec.mjs';

/**
 * Send an authenticated JSON request with the active gcloud account's token.
 * @param {string} method
 * @param {string} url
 * @param {object|undefined} body
 * @param {{ dryRun?: boolean, projectId?: string }} [opts]
 * @returns {Promise<{ ok: boolean, status: number, body: any }>}
 */
export async function googleRequest(method, url, body, { dryRun = false, projectId } = {}) {
  if (dryRun) {
    console.log(`    ${method} ${url}${body ? ` ${JSON.stringify(body)}` : ''}`);
    logLine(`[dry-run] ${method} ${url}`);
    return { ok: true, status: 0, body: null };
  }
  let token;
  try {
    token = await accessToken();
  } catch (err) {
    return { ok: false, status: 0, body: `could not get an access token: ${err.message}` };
  }
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  // Bill quota to the event project itself (needed by some APIs for user credentials).
  if (projectId) headers['x-goog-user-project'] = projectId;
  logLine(`${method} ${url}`);
  try {
    const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let parsed = text;
    try { parsed = text ? JSON.parse(text) : null; } catch { /* keep text */ }
    logLine(`→ HTTP ${res.status} ${typeof parsed === 'string' ? parsed.slice(0, 2000) : JSON.stringify(parsed).slice(0, 2000)}`);
    return { ok: res.ok, status: res.status, body: parsed };
  } catch (err) {
    logLine(`→ network error ${err.message}`);
    return { ok: false, status: 0, body: `network error: ${err.message}` };
  }
}

/**
 * Link an existing Cloud Storage bucket to Firebase (makes it usable by the Firebase
 * SDKs and `firebase deploy --only storage`).
 * @param {string} projectId
 * @param {string} bucket  bucket name without gs://
 * @param {{ dryRun?: boolean }} [opts]
 */
export function addFirebaseBucket(projectId, bucket, opts = {}) {
  const url = `https://firebasestorage.googleapis.com/v1beta/projects/${projectId}/buckets/${bucket}:addFirebase`;
  return googleRequest('POST', url, {}, { ...opts, projectId });
}

/**
 * Fallback: ask Firebase to create the project's default `<id>.firebasestorage.app`
 * bucket (the console's "Get started" button). Used when `gcloud storage buckets create`
 * refuses the reserved domain-style name.
 * @param {string} projectId
 * @param {string} location  e.g. asia-southeast1
 * @param {{ dryRun?: boolean }} [opts]
 */
export function createDefaultBucket(projectId, location, opts = {}) {
  const url = `https://firebasestorage.googleapis.com/v1alpha/projects/${projectId}/defaultBucket`;
  return googleRequest('POST', url, { location, storageClass: 'STANDARD' }, { ...opts, projectId });
}

/**
 * Enable Anonymous and Email/Password sign-in (password required) for the project.
 * @param {string} projectId
 * @param {{ dryRun?: boolean }} [opts]
 */
export function setAuthProviders(projectId, opts = {}) {
  const mask = 'signIn.anonymous.enabled,signIn.email.enabled,signIn.email.passwordRequired';
  const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config?updateMask=${mask}`;
  const body = { signIn: { anonymous: { enabled: true }, email: { enabled: true, passwordRequired: true } } };
  return googleRequest('PATCH', url, body, { ...opts, projectId });
}

/**
 * Read the project's Auth config (to see which sign-in providers are enabled).
 * A 404 CONFIGURATION_NOT_FOUND means Authentication was never initialised.
 * @param {string} projectId
 * @param {{ dryRun?: boolean }} [opts]
 */
export function getAuthConfig(projectId, opts = {}) {
  const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config`;
  return googleRequest('GET', url, undefined, { ...opts, projectId });
}

/**
 * Initialise Identity Platform / Firebase Auth for a project that has never opened the
 * Authentication page (the console's "Get started"). Harmless if already initialised.
 * @param {string} projectId
 * @param {{ dryRun?: boolean }} [opts]
 */
export function initializeAuth(projectId, opts = {}) {
  const url = `https://identitytoolkit.googleapis.com/v2/projects/${projectId}/identityPlatform:initializeAuth`;
  return googleRequest('POST', url, {}, { ...opts, projectId });
}

/**
 * The numeric project number (`gcloud projects describe <id> --format=json`).
 * @param {string} projectId
 * @param {{ dryRun?: boolean }} [opts]
 * @returns {Promise<{ ok: boolean, status: number, body: any, projectNumber?: string }>}
 */
export async function getProjectNumber(projectId, { dryRun = false } = {}) {
  const res = await json('gcloud', ['projects', 'describe', projectId, '--format=json'], { allowFail: true, dryRun });
  if (dryRun) return { ok: true, status: 0, body: null, projectNumber: '000000000000' };
  const projectNumber = res.data?.projectNumber ? String(res.data.projectNumber) : undefined;
  return { ok: res.code === 0 && !!projectNumber, status: res.code, body: res.data ?? res.stderr, projectNumber };
}
