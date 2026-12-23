/**
 * Process runner for the Event Kit orchestrator.
 *
 * - Never uses a shell on macOS/Linux. On Windows, `.cmd` wrappers (gcloud.cmd,
 *   npx.cmd) can only be started through cmd.exe since Node 20.12 (CVE-2024-27980),
 *   so those are run with `shell: true` and every argument is quoted for cmd.exe.
 * - The Firebase CLI and npm are started as `node <script>` wherever possible, which
 *   needs no shell on any platform.
 * - Output is captured, appended to the run log with timestamps, and secrets are
 *   redacted (bearer tokens, ya29.* access tokens, anything registered with addSecret
 *   and env values whose name contains PASSWORD/SECRET/TOKEN).
 */
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Repository root (the `wedding-camera` folder). */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const IS_WIN = process.platform === 'win32';
const secrets = new Set();
let logFile = null;

/**
 * Register a value that must never appear in logs or console output.
 * @param {string|undefined|null} value
 */
export function addSecret(value) {
  if (typeof value === 'string' && value.length >= 4) secrets.add(value);
}

/**
 * Send every subsequent command and its output to this file (created if missing).
 * Pass null to stop logging to a file.
 * @param {string|null} path
 */
export function setLogFile(path) {
  logFile = path;
  if (path) mkdirSync(dirname(path), { recursive: true });
}

/**
 * Replace secrets in `text` with `***`.
 * @param {string} text
 * @param {string[]} [extra] additional values to hide
 * @returns {string}
 */
export function redact(text, extra = []) {
  let out = String(text ?? '')
    .replace(/ya29\.[\w-]+/g, 'ya29.***')
    .replace(/(Bearer\s+)[\w.~+/=-]+/gi, '$1***');
  for (const s of [...secrets, ...extra]) {
    if (s) out = out.split(s).join('***');
  }
  return out;
}

/**
 * Append timestamped lines to the run log (no-op when no log file is set).
 * @param {string} text
 */
export function logLine(text) {
  if (!logFile) return;
  const stamp = new Date().toISOString();
  const lines = redact(text).split(/\r?\n/).map((l) => `${stamp} ${l}`).join('\n');
  try {
    appendFileSync(logFile, `${lines}\n`);
  } catch {
    // Logging must never break a run.
  }
}

/** Secret-looking env values (by variable name) that must be hidden. */
function envSecrets(env = {}) {
  return Object.entries(env)
    .filter(([k, v]) => /PASSWORD|SECRET|TOKEN/i.test(k) && typeof v === 'string')
    .map(([, v]) => v);
}

/** Path of the Firebase CLI entry script in this repo, or null. */
function firebaseScript() {
  const p = join(ROOT, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js');
  return existsSync(p) ? p : null;
}

/** Path of npm's CLI script shipped next to the running node, or null. */
function npmScript() {
  if (process.env.npm_execpath && /npm-cli\.js$/.test(process.env.npm_execpath)) return process.env.npm_execpath;
  const candidates = [
    join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  return candidates.find((p) => existsSync(p)) || null;
}

/**
 * Resolve a logical command to what is actually spawned.
 * @param {string} cmd  'gcloud' | 'firebase' | 'npm' | anything else
 * @param {string[]} args
 * @returns {{ file: string, argv: string[], shell: boolean, display: string }}
 */
export function resolveCommand(cmd, args) {
  const display = [cmd, ...args].map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a)).join(' ');
  if (cmd === 'firebase') {
    const script = firebaseScript();
    if (script) return { file: process.execPath, argv: [script, ...args], shell: false, display };
    return { file: IS_WIN ? 'npx.cmd' : 'npx', argv: ['--yes', 'firebase-tools', ...args], shell: IS_WIN, display };
  }
  if (cmd === 'npm') {
    const script = npmScript();
    if (script) return { file: process.execPath, argv: [script, ...args], shell: false, display };
    return { file: IS_WIN ? 'npm.cmd' : 'npm', argv: args, shell: IS_WIN, display };
  }
  if (cmd === 'gcloud' && IS_WIN) return { file: 'gcloud.cmd', argv: args, shell: true, display };
  return { file: cmd, argv: args, shell: false, display };
}

/** Quote one argument for cmd.exe (only used for .cmd wrappers on Windows). */
function quoteForCmd(arg) {
  const s = String(arg);
  if (/^[\w\-./:=@,+]+$/.test(s)) return s;
  return `"${s.replace(/"/g, '""').replace(/%/g, '%%')}"`;
}

/**
 * Run a command and capture its output. Never throws for a non-zero exit when
 * `allowFail` is set; otherwise rejects with an Error carrying `.result`.
 *
 * @param {string} cmd
 * @param {string[]} [args]
 * @param {{ cwd?: string, env?: Record<string,string>, input?: string, allowFail?: boolean,
 *   dryRun?: boolean, log?: (line: string) => void, redact?: string[], timeoutMs?: number }} [opts]
 * @returns {Promise<{ code: number, stdout: string, stderr: string, command: string }>}
 */
export function run(cmd, args = [], opts = {}) {
  const { cwd = ROOT, env, input, allowFail = false, dryRun = false, log, timeoutMs } = opts;
  const hide = [...(opts.redact || []), ...envSecrets(env)];
  const resolved = resolveCommand(cmd, args);
  const command = redact(resolved.display, hide);
  if (dryRun) {
    console.log(`    $ ${command}`);
    logLine(`[dry-run] $ ${command}`);
    return Promise.resolve({ code: 0, stdout: '', stderr: '', command });
  }
  logLine(`$ ${command}`);
  return new Promise((resolvePromise, reject) => {
    // With `shell: true` Node 24 deprecates passing an args array (DEP0190): the
    // arguments would only be concatenated, so quote them ourselves and hand cmd.exe
    // one command line. Without a shell the array goes through untouched.
    const argv = resolved.shell ? [] : resolved.argv;
    const file = resolved.shell
      ? [quoteForCmd(resolved.file), ...resolved.argv.map(quoteForCmd)].join(' ')
      : resolved.file;
    let child;
    try {
      child = spawn(file, argv, {
        cwd,
        env: { ...process.env, ...(env || {}) },
        shell: resolved.shell,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err) {
      finish(127, '', String(err.message || err));
      return;
    }
    let stdout = '';
    let stderr = '';
    let timer = null;
    if (timeoutMs) timer = setTimeout(() => child.kill(), timeoutMs);
    const onData = (which) => (chunk) => {
      const text = chunk.toString();
      if (which === 'out') stdout += text; else stderr += text;
      if (log) for (const l of redact(text, hide).split(/\r?\n/)) if (l.trim()) log(l);
    };
    child.stdout.on('data', onData('out'));
    child.stderr.on('data', onData('err'));
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      const missing = err.code === 'ENOENT' ? `command not found: ${cmd}` : String(err.message || err);
      finish(127, stdout, `${stderr}${missing}`);
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      finish(code ?? 1, stdout, stderr);
    });
    if (input !== undefined) child.stdin.end(input); else child.stdin.end();

    function finish(code, out, err) {
      if (finish.done) return;
      finish.done = true;
      const result = { code, stdout: out, stderr: err, command };
      logLine(`exit ${code}`);
      if (out.trim()) logLine(`stdout:\n${out.trimEnd()}`);
      if (err.trim()) logLine(`stderr:\n${err.trimEnd()}`);
      if (code === 0 || allowFail) { resolvePromise(result); return; }
      const tail = redact(`${err || out}`.trim().split(/\r?\n/).slice(-15).join('\n'), hide);
      const error = new Error(`${command} exited with ${code}${tail ? `:\n${tail}` : ''}`);
      error.result = result;
      reject(error);
    }
  });
}

/**
 * Run a command that prints JSON (e.g. `--format=json` or `--json`) and parse stdout.
 * Returns `{ ...result, data }`; `data` is null when the output is not JSON or the
 * command failed with `allowFail`. In dry-run `data` is null.
 * @param {string} cmd
 * @param {string[]} args
 * @param {object} [opts] same as run()
 */
export async function json(cmd, args = [], opts = {}) {
  const result = await run(cmd, args, opts);
  return { ...result, data: parseJsonLoose(result.stdout) };
}

/**
 * Parse JSON that may be preceded by warnings/banners (some CLIs print notices first).
 * @param {string} text
 * @returns {any|null}
 */
export function parseJsonLoose(text) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    const start = s.search(/[[{]/);
    if (start < 0) return null;
    for (let end = s.length; end > start; end -= 1) {
      const ch = s[end - 1];
      if (ch !== '}' && ch !== ']') continue;
      try {
        return JSON.parse(s.slice(start, end));
      } catch {
        // keep shrinking
      }
    }
    return null;
  }
}

/**
 * An OAuth access token for the active gcloud account (`gcloud auth print-access-token`).
 * Registered as a secret so it never reaches the log. Returns 'DRY-RUN-TOKEN' in dry-run.
 * @param {{ dryRun?: boolean }} [opts]
 * @returns {Promise<string>}
 */
export async function accessToken({ dryRun = false } = {}) {
  if (dryRun) return 'DRY-RUN-TOKEN';
  const { stdout } = await run('gcloud', ['auth', 'print-access-token']);
  const token = stdout.trim();
  addSecret(token);
  return token;
}

/**
 * Promise that resolves after `ms` milliseconds.
 * @param {number} ms
 */
export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Ask one question on the terminal and return the trimmed answer ('' when stdin is
 * not interactive or closes).
 * @param {string} question
 * @returns {Promise<string>}
 */
export async function ask(question) {
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } catch {
    return '';
  } finally {
    rl.close();
  }
}
