/** ADMIN-013 timing, DEMO-002 nightly rule, brief options and deploy-retry wording. Pure. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  fmtCountdown, revealModeOf, revealState, suggestRevealAt,
} from '../../app/src/lib/reveal.js';
import { validateBrief } from '../../ops/lib/brief.mjs';
import { buildEventDocs } from '../../ops/lib/event-docs.mjs';
import { RETRYABLE_DEPLOY, deployReason } from '../../ops/lib/deploy.mjs';

const { nightlyDue } = createRequire(import.meta.url)('../../functions/demo.js');
const T0 = Date.UTC(2026, 11, 12, 13, 0);
const ts = (ms) => ({ toMillis: () => ms });
const DEFAULTS = { billingAccount: 'ABC123-DEF456-GHI789', admins: { owner: 'op@example.com' } };
const brief = (over = {}) => validateBrief(
  { coupleNames: 'Alex & Sam', startAt: '2026-12-12 17:00', endAt: '2026-12-13 12:00', ...over }, DEFAULTS);

test('an event from before the reveal existed plays its wall as always', () => {
  assert.deepEqual(revealState({}, T0), { held: false, at: null });
  assert.deepEqual(revealState(null, T0), { held: false, at: null });
  assert.equal(revealModeOf({ revealMode: 'nonsense' }), 'live');
});

test('timed holds until the minute, then plays; without a time it keeps holding', () => {
  const cfg = { revealMode: 'timed', revealAt: ts(T0) };
  assert.deepEqual(revealState(cfg, T0 - 1), { held: true, at: T0 });
  assert.deepEqual(revealState(cfg, T0), { held: false, at: null });
  assert.deepEqual(revealState({ revealMode: 'timed', revealAt: null }, T0), { held: true, at: null });
  assert.deepEqual(revealState({ revealMode: 'later' }, T0), { held: true, at: null });
});

test('suggested time: 30 minutes before a same-day close, otherwise that evening', () => {
  assert.equal(suggestRevealAt({ startAt: ts(T0), endAt: ts(T0 + 5 * 3600e3) }).getTime(), T0 + 4.5 * 3600e3);
  const long = suggestRevealAt({ startAt: ts(new Date(2026, 11, 12, 17).getTime()), endAt: ts(new Date(2026, 11, 13, 12).getTime()) });
  assert.equal(long.getHours() * 60 + long.getMinutes(), 21 * 60 + 30);
  assert.equal(long.getDate(), 12);
  assert.equal(suggestRevealAt({}), null);
});

test('countdown text', () => {
  assert.deepEqual([3725000, 65000, 9400, 1, 0, -5].map(fmtCountdown), ['1:02:05', '1:05', '10', '1', '0', '0']);
});

test('nightly wipe: demo only, around 4 am in its own zone, once a night', () => {
  const four = Date.UTC(2026, 11, 12, 20, 10); // 04:10 in Singapore
  assert.equal(nightlyDue({ demo: true }, four), true);
  assert.equal(nightlyDue({ demo: true, demoResetAt: ts(four - 15 * 60e3) }, four), false);
  assert.equal(nightlyDue({ demo: true }, four + 2 * 3600e3), false);
  assert.equal(nightlyDue({ demo: false }, four), false);
  assert.equal(nightlyDue({}, four), false);
  assert.equal(nightlyDue(null, four), false);
  assert.equal(nightlyDue({ demo: 'true' }, four), false);
});

test('brief: a demo hands out three frames, says so in the consent, and starts held', () => {
  const { brief: b, errors } = brief({ demo: true });
  assert.deepEqual(errors, []);
  assert.equal(b.defaultSnaps, 3);
  assert.match(b.theme.consentText, /demo/i);
  const docs = buildEventDocs(b, { salt: 'a'.repeat(32) });
  assert.equal(docs.priv.demo, true);
  assert.equal(docs.event.demo, true);
  assert.equal(docs.event.revealMode, 'later');
});

test('brief: an ordinary event carries no demo or reveal fields at all', () => {
  const docs = buildEventDocs(brief().brief, { salt: 'a'.repeat(32) });
  for (const key of ['demo', 'demoEpoch', 'revealMode', 'revealAt']) assert.equal(key in docs.event, false, key);
  assert.equal('demo' in docs.priv, false);
});

test('a real event can never be turned into a wipeable demo by a re-run', () => {
  const real = buildEventDocs(brief().brief, { salt: 'a'.repeat(32) });
  const docs = buildEventDocs(brief({ demo: true }).brief, { existing: { event: real.event, priv: real.priv } });
  assert.equal('demo' in docs.priv, false);
  assert.equal('demo' in docs.event, false);
});

test('a re-run keeps the host’s reveal choice and the demo session', () => {
  const first = buildEventDocs(brief({ demo: true }).brief, { salt: 'a'.repeat(32) });
  first.event.demoEpoch = 7;
  first.event.revealMode = 'live';
  const again = buildEventDocs(brief({ demo: true, revealAt: '2026-12-12 21:30' }).brief, { existing: { event: first.event, priv: first.priv } });
  assert.equal(again.event.demoEpoch, 7);
  assert.equal(again.event.revealMode, 'live');
});

test('brief: revealAt is validated and becomes a timed reveal', () => {
  const docs = buildEventDocs(brief({ revealAt: '2026-12-12 21:30' }).brief, { salt: 'a'.repeat(32) });
  assert.equal(docs.event.revealMode, 'timed');
  assert.equal(docs.event.revealAt.toISOString(), '2026-12-12T13:30:00.000Z');
  assert.ok(brief({ revealAt: '9:30pm' }).errors.some((e) => e.includes('revealAt')));
  assert.ok(brief({ revealAt: '2026-12-12 09:00' }).errors.some((e) => e.includes('revealAt')));
});

test('deploy: only Google’s own “give it a minute” messages are waited out', () => {
  const banner = 'i  functions: ensuring required API eventarc.googleapis.com is enabled...\n✔  required API eventarc.googleapis.com is enabled\n';
  for (const real of ['Error: HTTP Error: 403, The caller does not have permission', 'Error: An unexpected error has occurred.',
    'Error: Failed to load function definition from source', 'Error: Cannot find module sharp']) {
    assert.equal(RETRYABLE_DEPLOY.test(banner + real), false, real);
  }
  for (const slow of ['Permission denied while using the Eventarc Service Agent. If you recently started to use Eventarc, it may take a few minutes before all necessary permissions are propagated to the Service Agent.',
    "Since this is your first time using 2nd gen functions, we need a little bit longer to finish setting everything up. Retry the deployment in a few minutes.",
    'Service account service-1@gcp-sa-eventarc.iam.gserviceaccount.com does not exist.']) {
    assert.equal(RETRYABLE_DEPLOY.test(banner + slow), true, slow);
  }
  assert.deepEqual(deployReason({ stdout: banner, stderr: 'Error: Cannot find module sharp' }), ['Error: Cannot find module sharp']);
});
