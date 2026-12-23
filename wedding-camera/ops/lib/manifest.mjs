/**
 * Per-event run manifest: `events/<id>/manifest.json` records which provisioning steps
 * ran, when, how they ended, and the values they produced, so `--resume` can skip
 * finished work. Writes are atomic (temp file + rename) and skipped in dry-run.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './exec.mjs';

/** Folder holding every event's working files (git-ignored except README.md). */
export const EVENTS_DIR = join(ROOT, 'events');

/**
 * Folder for one event.
 * @param {string} id  project id
 */
export function eventDir(id) {
  return join(EVENTS_DIR, id);
}

/** Path of an event's manifest. */
export function manifestPath(id) {
  return join(eventDir(id), 'manifest.json');
}

/**
 * Load an event's manifest, or a fresh one when none exists.
 * @param {string} id
 * @returns {{ id: string, createdAt: string, updatedAt: string, steps: Record<string, object>, outputs: Record<string, any> }}
 */
export function loadManifest(id) {
  const path = manifestPath(id);
  if (existsSync(path)) {
    const m = JSON.parse(readFileSync(path, 'utf8'));
    return { steps: {}, outputs: {}, ...m };
  }
  const now = new Date().toISOString();
  return { id, createdAt: now, updatedAt: now, steps: {}, outputs: {} };
}

/**
 * Persist a manifest (no-op when `manifest.dryRun` is true).
 * @param {object} manifest
 */
export function saveManifest(manifest) {
  if (manifest.dryRun) return;
  const { dryRun, ...data } = manifest; // eslint-disable-line no-unused-vars
  data.updatedAt = new Date().toISOString();
  manifest.updatedAt = data.updatedAt;
  mkdirSync(eventDir(manifest.id), { recursive: true });
  const path = manifestPath(manifest.id);
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  renameSync(tmp, path);
}

/** Get (creating) a step record. */
function stepRecord(manifest, name) {
  manifest.steps[name] ||= { status: 'pending' };
  return manifest.steps[name];
}

/**
 * Mark a step as started.
 * @param {object} manifest
 * @param {string} name
 */
export function markStart(manifest, name) {
  const s = stepRecord(manifest, name);
  Object.assign(s, { status: 'pending', startedAt: new Date().toISOString() });
  delete s.finishedAt;
  delete s.error;
  delete s.manual;
  saveManifest(manifest);
}

/**
 * Mark a step as finished; `outputs` are stored on the step and merged into the
 * manifest-wide `outputs`.
 * @param {object} manifest
 * @param {string} name
 * @param {object} [outputs]
 * @param {'done'|'skipped'} [status]
 */
export function markDone(manifest, name, outputs = {}, status = 'done') {
  const s = stepRecord(manifest, name);
  Object.assign(s, { status, finishedAt: new Date().toISOString() });
  if (outputs && Object.keys(outputs).length) {
    s.outputs = outputs;
    Object.assign(manifest.outputs, outputs);
  }
  saveManifest(manifest);
}

/**
 * Mark a step as failed with an error message.
 * @param {object} manifest
 * @param {string} name
 * @param {Error|string} error
 */
export function markFailed(manifest, name, error) {
  const s = stepRecord(manifest, name);
  Object.assign(s, { status: 'failed', finishedAt: new Date().toISOString(), error: String(error?.message || error) });
  saveManifest(manifest);
}

/**
 * Mark a step as needing a manual action in a console; `instruction` says exactly what.
 * @param {object} manifest
 * @param {string} name
 * @param {string} instruction
 * @param {object} [outputs]
 */
export function markManual(manifest, name, instruction, outputs = {}) {
  const s = stepRecord(manifest, name);
  Object.assign(s, { status: 'manual', finishedAt: new Date().toISOString(), manual: instruction });
  if (outputs && Object.keys(outputs).length) {
    s.outputs = outputs;
    Object.assign(manifest.outputs, outputs);
  }
  saveManifest(manifest);
}
