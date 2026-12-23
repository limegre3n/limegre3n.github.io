/**
 * Generate the printable QR code for the guest link.
 *   node scripts/make-qr.js            (reads the slug from config/event via app/.env.production)
 *   node scripts/make-qr.js <slug>     (explicit slug)
 * Writes wedding-qr.png (1200×1200, high error correction — survives small prints and
 * dim light) and wedding-qr.svg (for designers/printers) into the wedding-camera folder.
 * Rendering lives in ops/lib/qr.mjs.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderQr } from '../ops/lib/qr.mjs';
import { webConfigFromEnvFile } from '../ops/lib/smoke.mjs';
import { SLUG_PATTERN } from '../ops/lib/brief.mjs';

const envPath = new URL('../app/.env.production', import.meta.url);
if (!existsSync(envPath)) { console.error('app/.env.production not found — complete DEPLOYMENT.md Step 4 first.'); process.exit(1); }
const config = webConfigFromEnvFile(envPath);

/** Read config/event.slug as an anonymous guest would. */
async function slugFromConfig() {
  const { initializeApp } = await import('firebase/app');
  const { getAuth, signInAnonymously } = await import('firebase/auth');
  const { getFirestore, doc, getDoc } = await import('firebase/firestore');
  const { functionsRegion, ...options } = config; // eslint-disable-line no-unused-vars
  const app = initializeApp(options);
  await signInAnonymously(getAuth(app));
  const snap = await getDoc(doc(getFirestore(app), 'config', 'event'));
  if (!snap.exists()) { console.error('config/event not found — run scripts/setup-event.js first, or pass the slug.'); process.exit(1); }
  return snap.data().slug;
}

const slug = process.argv[2] || await slugFromConfig();
if (!SLUG_PATTERN.test(slug)) { console.error(`Suspicious slug "${slug}" — expected 6–32 letters/digits.`); process.exit(1); }

const url = `https://${config.projectId}.web.app/e/${slug}/`;
await renderQr(url, {
  pngPath: fileURLToPath(new URL('../wedding-qr.png', import.meta.url)),
  svgPath: fileURLToPath(new URL('../wedding-qr.svg', import.meta.url)),
  size: 1200,
});
console.log(`✓ wedding-qr.png and wedding-qr.svg written for\n  ${url}\nPrint ≥ 4×4 cm and test-scan from paper with an iPhone and an Android before printing the batch.`);
process.exit(0);
