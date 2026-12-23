/**
 * The reveal moment (PRD ADMIN-013) — pure helpers shared by the darkroom's
 * "Reveal" card and the live wall. No DOM, no Firebase, so it unit-tests in Node.
 *
 * `config/event` carries two OPTIONAL fields (CONTRACTS §2):
 *   revealMode: 'live'  photos play on the wall as they land (also: field absent)
 *               'timed' the wall holds until `revealAt`, then plays
 *               'later' the wall holds until the host reveals by hand
 *   revealAt:   Timestamp | null
 */
export const REVEAL_MODES = ['live', 'timed', 'later'];

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
/** "About 30 minutes before the end, while everyone is still in the room." */
export const REVEAL_LEAD_MS = 30 * MINUTE_MS;
/** "Reveal now" still counts the room in. */
export const REVEAL_COUNT_IN_MS = 10 * 1000;

function toMillis(ts) {
  if (!ts) return null;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  const ms = ts instanceof Date ? ts.getTime() : NaN;
  return Number.isFinite(ms) ? ms : null;
}

/** @returns {'live'|'timed'|'later'} anything unknown behaves like an old event: live. */
export function revealModeOf(config) {
  return REVEAL_MODES.includes(config?.revealMode) ? config.revealMode : 'live';
}

/**
 * What the wall should do right now.
 * @returns {{ held: boolean, at: number|null }} `at` is only set while a clock is running.
 */
export function revealState(config, now = Date.now()) {
  const mode = revealModeOf(config);
  if (mode === 'live') return { held: false, at: null };
  if (mode === 'later') return { held: true, at: null };
  const at = toMillis(config.revealAt);
  // 'timed' without a usable time keeps the surprise rather than spoiling it.
  if (at === null) return { held: true, at: null };
  return now >= at ? { held: false, at: null } : { held: true, at };
}

/**
 * A sensible first suggestion for the time field. The camera often stays open until
 * noon the next day, so the closing time only tells us when the party ends if the
 * window is short; otherwise suggest 9:30 pm on the first evening.
 * @returns {Date|null}
 */
export function suggestRevealAt(config) {
  const start = toMillis(config?.startAt);
  const end = toMillis(config?.endAt);
  if (start !== null && end !== null && end - start > REVEAL_LEAD_MS && end - start <= 14 * HOUR_MS) {
    return new Date(end - REVEAL_LEAD_MS);
  }
  if (start === null) return null;
  const evening = new Date(start);
  evening.setHours(21, 30, 0, 0);
  return evening.getTime() > start ? evening : null;
}

/** 3725000 → "1:02:05", 65000 → "1:05", 9400 → "10". Rounds up so it never shows 0 early. */
export function fmtCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  if (m > 0) return `${m}:${pad(s)}`;
  return String(s);
}
