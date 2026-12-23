/**
 * Event Kit library (ops/lib) — pure unit tests, no emulator, no network.
 *   node --test tests/unit/
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtemp, readFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  makeProjectId, validateBrief, loadBrief, parseZonedDateTime, generateSlug, generatePin,
  zoneOffsetMinutes, BRIEF_SCHEMA_PATH,
} from '../../ops/lib/brief.mjs';
import { hashPin, newSalt, buildEventDocs } from '../../ops/lib/event-docs.mjs';
import { generatePassword } from '../../ops/lib/admin-user.mjs';
import { renderSummary, renderHandover, writeKit } from '../../ops/lib/kit.mjs';

const EXAMPLE = new URL('../../ops/brief.example.json', import.meta.url);
const DEFAULTS = { billingAccount: 'ABC123-DEF456-GHI789', admins: { owner: 'op@example.com' }, region: 'asia-southeast1', timeZone: 'Asia/Singapore' };
const minimal = (over = {}) => ({ coupleNames: 'Alex & Sam', startAt: '2026-12-12 14:00', endAt: '2026-12-13 12:00', ...over });
const errorsOf = (raw) => validateBrief(raw, DEFAULTS).errors;
const hasError = (raw, needle) => {
  const errs = errorsOf(raw);
  assert.ok(errs.some((e) => e.includes(needle)), `expected an error mentioning "${needle}", got ${JSON.stringify(errs)}`);
};

/* ----------------------------------------------------------- identifiers */

test('makeProjectId: tf-<yyyymm>-<short>-<4>, 6–30 chars, starts with a letter', () => {
  const id = makeProjectId('Alex & Sam', new Date(Date.UTC(2026, 11, 12)));
  assert.match(id, /^tf-202612-alexsam-[a-z0-9]{4}$/);
  const long = makeProjectId('Bartholomew & Maximiliana Featherstonehaugh', new Date(Date.UTC(2027, 0, 1)));
  assert.match(long, /^tf-202701-[a-z0-9]{1,10}-[a-z0-9]{4}$/);
  assert.ok(long.length >= 6 && long.length <= 30, long);
  assert.match(makeProjectId('Zoë & Chloé'), /^tf-\d{6}-zoechloe-[a-z0-9]{4}$/);
  assert.match(makeProjectId('李 & 王'), /^tf-\d{6}-event-[a-z0-9]{4}$/);
  assert.match(makeProjectId('A', new Date()), /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/);
  assert.notEqual(makeProjectId('x'), makeProjectId('x'));
});

test('slug and pin generation', () => {
  for (let i = 0; i < 200; i += 1) {
    const slug = generateSlug();
    assert.match(slug, /^[A-Za-z0-9]{6,32}$/);
    assert.equal(slug.length, 10);
    const pin = generatePin();
    assert.equal(typeof pin, 'string');
    assert.match(pin, /^\d{6}$/);
  }
  const { brief } = validateBrief(minimal(), DEFAULTS);
  assert.match(brief.slug, /^[A-Za-z0-9]{10}$/);
  assert.match(brief.pin, /^\d{6}$/);
  assert.match(brief.id, /^tf-202612-alexsam-[a-z0-9]{4}$/);
  const kept = validateBrief(minimal({ slug: 'MySecret42', pin: '0123', id: 'my-wedding-1' }), DEFAULTS).brief;
  assert.equal(kept.slug, 'MySecret42');
  assert.equal(kept.pin, '0123');
  assert.equal(kept.id, 'my-wedding-1');
});

/* ------------------------------------------------------------ time zones */

test('local-time parsing in the event time zone, independent of the machine zone', () => {
  assert.equal(parseZonedDateTime('2026-12-12 14:00', 'Asia/Singapore').toISOString(), '2026-12-12T06:00:00.000Z');
  assert.equal(parseZonedDateTime('2026-01-15 12:00', 'America/New_York').toISOString(), '2026-01-15T17:00:00.000Z');
  assert.equal(parseZonedDateTime('2026-07-15 12:00', 'America/New_York').toISOString(), '2026-07-15T16:00:00.000Z');
  assert.equal(parseZonedDateTime('2026-07-15 12:00', 'UTC').toISOString(), '2026-07-15T12:00:00.000Z');
  assert.equal(parseZonedDateTime('2026-07-15 12:00', 'Asia/Kolkata').toISOString(), '2026-07-15T06:30:00.000Z');
  // DST gap (02:30 does not exist) resolves forward; the fall-back hour picks the first.
  assert.equal(parseZonedDateTime('2026-03-08 02:30', 'America/New_York').toISOString(), '2026-03-08T07:30:00.000Z');
  assert.equal(parseZonedDateTime('2026-11-01 01:30', 'America/New_York').toISOString(), '2026-11-01T05:30:00.000Z');
  assert.equal(parseZonedDateTime('2026-12-12T06:00:00Z', 'America/New_York').toISOString(), '2026-12-12T06:00:00.000Z');
  assert.equal(parseZonedDateTime('2026-02-31 10:00', 'UTC'), null);
  assert.equal(parseZonedDateTime('12/12/2026 14:00', 'UTC'), null);
  assert.equal(parseZonedDateTime('2026-12-12 14:00', 'Mars/Olympus'), null);
  assert.equal(zoneOffsetMinutes(new Date('2026-06-01T00:00:00Z'), 'Asia/Singapore'), 480);
});

test('validateBrief resolves the window and deleteBy = endAt + retentionDays', () => {
  const { ok, brief, errors } = validateBrief(minimal({ timeZone: 'America/New_York', retentionDays: 30 }), DEFAULTS);
  assert.ok(ok, errors.join('; '));
  assert.ok(brief.startAt instanceof Date);
  assert.equal(brief.startAt.toISOString(), '2026-12-12T19:00:00.000Z');
  assert.equal(brief.endAt.toISOString(), '2026-12-13T17:00:00.000Z');
  assert.equal(brief.deleteBy.getTime() - brief.endAt.getTime(), 30 * 24 * 3600 * 1000);
  assert.equal(brief.startAtLocal, '2026-12-12 14:00');
  const sg = validateBrief(minimal(), DEFAULTS).brief;
  assert.equal(sg.timeZone, 'Asia/Singapore');
  assert.equal(sg.deleteBy.toISOString(), '2027-03-13T04:00:00.000Z'); // 90 days default
  assert.equal(sg.eventDateText, 'Saturday, 12 December 2026');
});

test('defaults: ops/defaults.json values fill in, brief values win', () => {
  const { brief } = validateBrief(minimal({ region: 'europe-west2', admins: { client: 'c@example.com' } }), DEFAULTS);
  assert.equal(brief.billingAccount, DEFAULTS.billingAccount);
  assert.equal(brief.admins.owner, 'op@example.com');
  assert.equal(brief.admins.client, 'c@example.com');
  assert.equal(brief.region, 'europe-west2');
  assert.equal(brief.defaultSnaps, 10);
  assert.equal(brief.eventCap, 2500);
  assert.equal(brief.theme.font, 'system');
  assert.equal(brief.theme.colors.accent, '#e8b04b');
  assert.equal(brief.dateStamp, true);
});

test('the example brief and the schema are consistent and valid', async () => {
  const raw = loadBrief(EXAMPLE);
  const { ok, errors } = validateBrief(raw);
  assert.ok(ok, errors.join('; '));
  const schema = JSON.parse(await readFile(BRIEF_SCHEMA_PATH, 'utf8'));
  assert.equal(schema.$schema, 'http://json-schema.org/draft-07/schema#');
  const walk = (props, path) => {
    for (const [key, p] of Object.entries(props)) {
      for (const field of ['title', 'description', 'default']) assert.ok(field in p, `${path}${key} lacks ${field}`);
      if (p.properties) walk(p.properties, `${path}${key}.`);
    }
  };
  walk(schema.properties, '');
  for (const key of Object.keys(raw)) assert.ok(key in schema.properties, `example key ${key} not in schema`);
});

/* ------------------------------------------------------------ validation */

test('validation: one human-readable error per broken rule', () => {
  assert.deepEqual(validateBrief('nope').errors, ['brief must be a JSON object']);
  hasError(minimal({ coupleNames: '' }), 'coupleNames');
  hasError(minimal({ coupleNames: 'x'.repeat(201) }), 'coupleNames must be 1–200');
  hasError(minimal({ eventDateText: 'x'.repeat(201) }), 'eventDateText');
  hasError(minimal({ defaultSnaps: 0 }), 'defaultSnaps');
  hasError(minimal({ defaultSnaps: 101 }), 'defaultSnaps');
  hasError(minimal({ defaultSnaps: 2.5 }), 'defaultSnaps must be a whole number 1–100');
  hasError(minimal({ eventCap: 9 }), 'eventCap must be a whole number at least 10');
  hasError(minimal({ theme: { welcomeText: 'x'.repeat(501) } }), 'theme.welcomeText');
  hasError(minimal({ theme: { consentText: 'short' } }), 'theme.consentText');
  hasError(minimal({ theme: { consentText: 'x'.repeat(501) } }), 'theme.consentText');
  hasError(minimal({ theme: { font: 'comic' } }), 'theme.font must be one of: system, serif, mono, rounded');
  hasError(minimal({ theme: { monogramText: 'x'.repeat(17) } }), 'theme.monogramText');
  hasError(minimal({ theme: { colors: { accent: 'gold' } } }), 'theme.colors.accent must be a hex colour like #e8b04b');
  hasError(minimal({ theme: { colors: { bg: '#12345' } } }), 'theme.colors.bg');
  hasError(minimal({ theme: { colors: { text: 'fff' } } }), 'theme.colors.text');
  hasError(minimal({ theme: { heroImagePath: 'other/hero.jpg' } }), 'theme.heroImagePath');
  hasError(minimal({ theme: { heroImagePath: 'theme/a/b.jpg' } }), 'theme.heroImagePath');
  hasError(minimal({ admins: { owner: 'not-an-email' } }), 'admins.owner');
  hasError(minimal({ admins: { client: 'nope' } }), 'admins.client');
  assert.ok(validateBrief(minimal(), { ...DEFAULTS, admins: {} }).errors.some((e) => e.includes('admins.owner is required')));
  hasError(minimal({ billingAccount: '1234-5678' }), 'billingAccount');
  hasError(minimal({ region: '' }), 'region');
  hasError(minimal({ retentionDays: 6 }), 'retentionDays');
  hasError(minimal({ retentionDays: 366 }), 'retentionDays');
  hasError(minimal({ dateStamp: 'yes' }), 'dateStamp');
  hasError(minimal({ pin: '12' }), 'pin');
  hasError(minimal({ pin: 2468 }), 'pin');
  hasError(minimal({ slug: 'bad slug!' }), 'slug');
  hasError(minimal({ id: 'Bad_ID' }), 'id must be');
  hasError(minimal({ timeZone: 'Mars/Olympus' }), 'timeZone');
  hasError(minimal({ startAt: '12 Dec 2026' }), 'startAt');
  hasError(minimal({ endAt: undefined }), 'endAt is required');
  hasError(minimal({ endAt: '2026-12-12 13:00' }), 'endAt must be after startAt');
  // Accepted edge values.
  const okRaw = minimal({ theme: { colors: { bg: '#fff', accent: '#e8b04b80', text: '#F5EFE6' }, heroImagePath: 'theme/hero.jpg' },
    defaultSnaps: 100, eventCap: 10, retentionDays: 7, pin: '1234', admins: { client: null } });
  assert.deepEqual(errorsOf(okRaw), []);
});

/* ------------------------------------------------------------ event docs */

test('hashPin matches functions/index.js (sha256 hex of salt + pin)', () => {
  const expected = crypto.createHash('sha256').update('test-salt' + '2468').digest('hex');
  assert.equal(hashPin('test-salt', '2468'), expected);
  assert.match(newSalt(), /^[0-9a-f]{32}$/);
  assert.notEqual(newSalt(), newSalt());
});

test('buildEventDocs: shapes satisfy firestore.rules expectations', () => {
  const { brief } = validateBrief(minimal({ pin: '2468' }), DEFAULTS);
  const { event, priv, counters } = buildEventDocs(brief, { salt: 'test-salt' });
  assert.deepEqual(Object.keys(event).sort(), ['coupleNames', 'dateStamp', 'defaultSnaps', 'endAt', 'eventDateText',
    'galleryReleased', 'paused', 'slug', 'startAt', 'theme'].sort());
  assert.ok(event.startAt instanceof Date && event.endAt instanceof Date);
  assert.equal(event.paused, false);
  assert.equal(event.galleryReleased, false);
  assert.equal(typeof event.dateStamp, 'boolean');
  assert.ok(Number.isInteger(event.defaultSnaps));
  assert.match(event.slug, /^[A-Za-z0-9]{6,32}$/);
  assert.ok(['system', 'serif', 'mono', 'rounded'].includes(event.theme.font));
  for (const k of ['welcomeText', 'consentText', 'monogramText']) assert.equal(typeof event.theme[k], 'string');
  assert.equal(event.theme.heroImagePath, null);
  for (const k of ['bg', 'accent', 'text']) assert.match(event.theme.colors[k], /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  assert.deepEqual(Object.keys(priv).sort(), ['deleteBy', 'eventCap', 'galleryPinHash', 'galleryPinSalt']);
  assert.equal(priv.galleryPinSalt, 'test-salt');
  assert.equal(priv.galleryPinHash, hashPin('test-salt', '2468'));
  assert.ok(priv.deleteBy instanceof Date);
  assert.deepEqual(counters, { photoCount: 0 });
});

test('buildEventDocs preserves paused, galleryReleased, heroImagePath and (with no pin) the PIN', () => {
  const { brief } = validateBrief(minimal(), DEFAULTS);
  const existing = {
    event: { paused: true, galleryReleased: true, theme: { heroImagePath: 'theme/hero.jpg' } },
    priv: { galleryPinSalt: 'old', galleryPinHash: 'oldhash' },
  };
  const { event, priv } = buildEventDocs({ ...brief, pin: undefined }, { existing });
  assert.equal(event.paused, true);
  assert.equal(event.galleryReleased, true);
  assert.equal(event.theme.heroImagePath, 'theme/hero.jpg');
  assert.equal(priv.galleryPinHash, 'oldhash');
  const fresh = buildEventDocs(brief, { existing });
  assert.notEqual(fresh.priv.galleryPinHash, 'oldhash');
  assert.match(fresh.priv.galleryPinSalt, /^[0-9a-f]{32}$/);
  assert.throws(() => buildEventDocs({ ...brief, pin: undefined }), /no existing PIN/);
});

/* ----------------------------------------------------------- admin + kit */

test('generatePassword: 16 letters/digits with mixed classes', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const p = generatePassword();
    assert.match(p, /^[A-Za-z0-9]{16}$/);
    assert.match(p, /[A-Z]/);
    assert.match(p, /[a-z]/);
    assert.match(p, /\d/);
    seen.add(p);
  }
  assert.equal(seen.size, 200);
});

function kitCtx() {
  const { brief } = validateBrief(minimal({ pin: '482913', admins: { client: 'friend@example.com' } }), DEFAULTS);
  const host = `https://${brief.id}.web.app`;
  return {
    brief,
    projectId: brief.id,
    hostingUrl: host,
    cameraUrl: `${host}/e/${brief.slug}/`,
    galleryUrl: `${host}/gallery/${brief.slug}/`,
    adminUrl: `${host}/admin/`,
    pin: brief.pin,
    admins: [
      { email: 'op@example.com', password: 'OwnerPassw0rdXyz', role: 'owner' },
      { email: 'friend@example.com', password: 'ClientPassw0rdAb', role: 'client' },
    ],
    window: { startAt: brief.startAt, endAt: brief.endAt, timeZone: brief.timeZone },
    deleteBy: brief.deleteBy,
    functionsRegion: 'asia-southeast1',
    generatedAt: new Date('2026-11-29T00:00:00Z'),
    webConfig: { apiKey: 'AIza-test', authDomain: `${brief.id}.firebaseapp.com`, projectId: brief.id, storageBucket: `${brief.id}.appspot.com`, appId: '1:2:web:3' },
  };
}

test('renderSummary: URLs, event-zone times, PIN and logins', () => {
  const ctx = kitCtx();
  const md = renderSummary(ctx);
  for (const url of [ctx.cameraUrl, ctx.galleryUrl, ctx.adminUrl, ctx.hostingUrl]) assert.ok(md.includes(url), url);
  assert.ok(md.includes('482913'));
  assert.ok(md.includes('OwnerPassw0rdXyz'));
  assert.ok(md.includes('14:00 (Asia/Singapore)'), 'start shown in event zone');
  assert.ok(md.includes('13 Mar 2027'), 'deleteBy shown');
});

test('renderHandover: URLs present, never any password or the PIN', () => {
  const ctx = kitCtx();
  const md = renderHandover(ctx);
  for (const url of [ctx.cameraUrl, ctx.galleryUrl, ctx.adminUrl]) assert.ok(md.includes(url), url);
  assert.ok(!md.includes('ClientPassw0rdAb'));
  assert.ok(!md.includes('OwnerPassw0rdXyz'));
  assert.ok(!md.includes('482913'));
  assert.ok(md.includes('(sent separately)'));
  assert.ok(md.includes('Download ZIP'));
  assert.ok(md.includes('13 March 2027'));
});

test('writeKit writes four files; secrets are 0600', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kit-'));
  try {
    const ctx = kitCtx();
    const paths = await writeKit(join(dir, 'kit'), ctx, { secrets: { pin: ctx.pin, passwords: { 'friend@example.com': 'ClientPassw0rdAb' } } });
    const env = JSON.parse(await readFile(paths.env, 'utf8'));
    assert.equal(env.apiKey, 'AIza-test');
    assert.equal(env.projectId, ctx.projectId);
    const secrets = JSON.parse(await readFile(paths.secrets, 'utf8'));
    assert.equal(secrets.pin, '482913');
    assert.ok(!(await readFile(paths.handover, 'utf8')).includes('ClientPassw0rdAb'));
    if (process.platform !== 'win32') {
      assert.equal((await stat(paths.secrets)).mode & 0o777, 0o600);
      assert.equal((await stat(paths.summary)).mode & 0o777, 0o600);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
