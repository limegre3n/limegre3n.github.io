/**
 * The event kit: an owner summary (has secrets), a client handover (no secrets) and the
 * machine-readable files, all written into events/<id>/kit/.
 */
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const asDate = (v) => (v instanceof Date ? v : new Date(v));

/** "Sat, 12 Dec 2026, 14:00 (Asia/Singapore)" — always in the event's zone. */
function when(value, timeZone) {
  const d = asDate(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const text = new Intl.DateTimeFormat('en-GB', {
    timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(d);
  return `${text} (${timeZone})`;
}

/** "12 March 2027" in the event's zone. */
function day(value, timeZone) {
  const d = asDate(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

const zoneOf = (ctx) => (ctx.window && ctx.window.timeZone) || (ctx.brief && ctx.brief.timeZone) || 'UTC';
const names = (ctx) => (ctx.brief && ctx.brief.coupleNames) || ctx.projectId;

function adminRows(admins = []) {
  return admins.map((a) => `| ${a.role || 'admin'} | ${a.email} | ${a.password ? `\`${a.password}\`` : '(unchanged / sent separately)'} |`);
}

/**
 * Owner-facing markdown: every URL, the window in the event's time zone, the PIN,
 * admin logins (with passwords when known), retention, and next steps.
 * CONTAINS SECRETS — keep it out of chat and email.
 * @param {object} ctx  { brief, projectId, hostingUrl, cameraUrl, galleryUrl, adminUrl, pin,
 *   admins: [{ email, password?, role }], window: { startAt, endAt, timeZone }, deleteBy,
 *   functionsRegion, generatedAt }
 * @returns {string}
 */
export function renderSummary(ctx) {
  const tz = zoneOf(ctx);
  const b = ctx.brief || {};
  const lines = [
    `# Event kit — ${names(ctx)}`,
    '',
    '> Owner copy. Contains the gallery PIN and admin passwords: do not forward, paste or commit.',
    '',
    '## Links',
    '',
    `- Guest camera (QR code): ${ctx.cameraUrl}`,
    `- Gallery: ${ctx.galleryUrl}`,
    `- Admin: ${ctx.adminUrl}`,
    `- Hosting: ${ctx.hostingUrl}`,
    `- Firebase console: https://console.firebase.google.com/project/${ctx.projectId}/overview`,
    '',
    '## Event',
    '',
    `- Project id: \`${ctx.projectId}\``,
    `- Couple: ${names(ctx)}${b.eventDateText ? ` — ${b.eventDateText}` : ''}`,
    `- Camera opens: ${when(ctx.window.startAt, tz)}`,
    `- Camera closes: ${when(ctx.window.endAt, tz)} (late film still uploads for 7 days)`,
    ...(b.defaultSnaps ? [`- Snaps per phone: ${b.defaultSnaps}; event cap: ${b.eventCap}`] : []),
    `- Functions region: ${ctx.functionsRegion}`,
    '',
    '## Secrets',
    '',
    `- Gallery PIN: \`${ctx.pin}\``,
    '',
    '| Role | Login | Password |',
    '| --- | --- | --- |',
    ...adminRows(ctx.admins),
    '',
    '## Retention',
    '',
    `- Delete everything by: ${when(ctx.deleteBy, tz)}`,
    `- Retention: ${b.retentionDays ?? '?'} days after the camera closes.`,
    '- Deleting the Firebase project removes every photo, the gallery and all logins.',
    '',
    '## Next steps',
    '',
    '1. Print the QR code (≥ 4×4 cm) and test-scan it from paper with an iPhone and an Android.',
    '2. Smoke test on two real phones inside the window (or run the smoke test after temporarily widening it).',
    `3. Send the client the handover (handover.md) and their admin password through a separate channel.`,
    `4. Calendar reminders: the day before the event (check the window), and ${day(ctx.deleteBy, tz)} (delete the project).`,
    '',
    `_Generated ${asDate(ctx.generatedAt || new Date()).toISOString()}_`,
    '',
  ];
  return lines.join('\n');
}

/**
 * Client-facing markdown: how to use /admin, moderate, release the gallery, download
 * the ZIP, the night-of checklist and the privacy line. Contains NO secrets: the
 * client's password is always shown as "(sent separately)".
 * @param {object} ctx  same shape as renderSummary
 * @returns {string}
 */
export function renderHandover(ctx) {
  const tz = zoneOf(ctx);
  const client = (ctx.admins || []).find((a) => a.role === 'client') || (ctx.admins || [])[0];
  const lines = [
    `# Your wedding camera — ${names(ctx)}`,
    '',
    'Guests scan the QR code, take a handful of "disposable camera" shots on their own phone, and the',
    'film develops into your private gallery. Here is everything you need on the day and after.',
    '',
    '## Links',
    '',
    `- Guest camera (what the QR code opens): ${ctx.cameraUrl}`,
    `- Your admin page: ${ctx.adminUrl}`,
    `- Gallery (for guests, after you release it): ${ctx.galleryUrl}`,
    '',
    `The camera opens ${when(ctx.window.startAt, tz)} and closes ${when(ctx.window.endAt, tz)}.`,
    '',
    '## Opening the admin page',
    '',
    `1. Go to ${ctx.adminUrl}`,
    `2. Sign in with ${client ? client.email : 'your email'} and your password (sent separately).`,
    '',
    '## Moderating photos',
    '',
    '- New photos appear in admin as they arrive. Tap a photo to hide it from the gallery; tap again to unhide.',
    '- Hidden photos are never shown to guests and are left out of the guest download.',
    '',
    '## Releasing the gallery',
    '',
    '- When you are happy with the selection, press **Release gallery** in admin (you can keep hiding photos afterwards).',
    '- Guests open the gallery link and enter the gallery PIN (we will give you the PIN separately).',
    '- **Download ZIP** in admin saves every visible photo at full quality — do this before the deletion date.',
    '',
    '## Night-of checklist',
    '',
    '- [ ] **Pause uploads** from admin if anything goes wrong (**Resume uploads** with one tap).',
    '- [ ] **Grant film** to a guest who ran out: admin → guest devices → **+snaps** next to their name.',
    '- [ ] Before you leave, open the guest link once on your phone to check it still works.',
    '',
    '## Privacy',
    '',
    `Photos are kept until ${day(ctx.deleteBy, tz)}, then everything — photos, gallery and logins — is deleted.`,
    'Only you (admin) can see every photo. Guests see only their own shots until you release the gallery,',
    'and then only the photos you have not hidden, and only with the PIN. No ads, no trackers.',
    '',
  ];
  return lines.join('\n');
}

/** The public web config, restricted to the keys the client SDK needs. */
function publicWebConfig(ctx) {
  const env = ctx.webConfig || {};
  return {
    apiKey: env.apiKey, authDomain: env.authDomain, projectId: env.projectId || ctx.projectId,
    storageBucket: env.storageBucket, appId: env.appId, functionsRegion: ctx.functionsRegion,
  };
}

/** Write a file readable by the owner only (0600), enforcing the mode on POSIX. */
async function writePrivate(path, text) {
  await writeFile(path, text, { mode: 0o600 });
  if (process.platform !== 'win32') await chmod(path, 0o600);
}

/**
 * Write the kit into `dir` (created if needed): summary.md (0600, has secrets),
 * handover.md, env.json (public web config from `ctx.webConfig`) and secrets.json
 * (0600: `secrets`, e.g. { pin, passwords: { email: password } }).
 * @param {string} dir
 * @param {object} ctx  renderSummary ctx, plus optional `webConfig` { apiKey, authDomain, projectId, storageBucket, appId }
 * @param {{ secrets?: object }} [opts]
 * @returns {Promise<{ summary: string, handover: string, env: string, secrets: string }>} written paths
 */
export async function writeKit(dir, ctx, { secrets } = {}) {
  await mkdir(dir, { recursive: true });
  const paths = {
    summary: join(dir, 'summary.md'),
    handover: join(dir, 'handover.md'),
    env: join(dir, 'env.json'),
    secrets: join(dir, 'secrets.json'),
  };
  const defaultSecrets = {
    pin: ctx.pin,
    passwords: Object.fromEntries((ctx.admins || []).filter((a) => a.password).map((a) => [a.email, a.password])),
  };
  await writePrivate(paths.summary, renderSummary(ctx));
  await writeFile(paths.handover, renderHandover(ctx));
  await writeFile(paths.env, `${JSON.stringify(publicWebConfig(ctx), null, 2)}\n`);
  await writePrivate(paths.secrets, `${JSON.stringify(secrets || defaultSecrets, null, 2)}\n`);
  return paths;
}
