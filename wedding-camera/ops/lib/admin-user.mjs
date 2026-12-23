/**
 * Admin logins for the /admin page: an Email/Password user carrying the
 * `{ admin: true }` custom claim (checked by firestore.rules isAdmin()). The business's
 * own login additionally carries `{ owner: true }` (isOwner(), PRD ADMIN-012): only the
 * owner can move the camera window.
 */
import crypto from 'node:crypto';

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const LETTERS_UPPER = /[A-Z]/;
const LETTERS_LOWER = /[a-z]/;
const DIGITS = /\d/;

/**
 * A 16-character password of letters and digits (crypto random; look-alike characters
 * such as 0/O and 1/l/I are left out so it can be read aloud or typed off paper).
 * Always contains at least one upper-case letter, one lower-case letter and one digit.
 * @returns {string}
 */
export function generatePassword() {
  for (;;) {
    let out = '';
    for (let i = 0; i < 16; i += 1) out += PASSWORD_ALPHABET[crypto.randomInt(PASSWORD_ALPHABET.length)];
    if (LETTERS_UPPER.test(out) && LETTERS_LOWER.test(out) && DIGITS.test(out)) return out;
  }
}

/** getUserByEmail, returning null instead of throwing when the user does not exist. */
async function findUser(auth, email) {
  try {
    return await auth.getUserByEmail(email);
  } catch (err) {
    if (err && err.code === 'auth/user-not-found') return null;
    throw err;
  }
}

/**
 * The custom claims an admin ends up with (ADMIN-012). Existing claims survive;
 * `owner` adds the owner claim, `revokeOwner` (and only that) removes it.
 * @param {object | undefined} existing
 * @param {{ owner?: boolean, revokeOwner?: boolean }} opts
 * @returns {object}
 */
export function mergeAdminClaims(existing, { owner = false, revokeOwner = false } = {}) {
  const claims = { ...(existing || {}), admin: true };
  if (owner) claims.owner = true;
  else if (revokeOwner) delete claims.owner;
  return claims;
}

/**
 * Get-or-create an admin user and make sure it can sign in to /admin.
 *
 * - New user: created with `password` (or a generated one, returned as `password`),
 *   `emailVerified: true` and `displayName` when given.
 * - Existing user: password untouched unless `resetPassword` is true; emailVerified is
 *   switched on if it was off.
 * - `{ admin: true }` is MERGED into the existing custom claims (e.g. a `gallery`
 *   claim survives). With `owner: true` the owner claim is merged too (ADMIN-012).
 *   Without it an existing owner claim is left alone; only `revokeOwner: true` removes it.
 *
 * @param {import('firebase-admin/auth').Auth} auth  Admin SDK Auth instance
 * @param {{ email: string, password?: string, displayName?: string, resetPassword?: boolean,
 *   owner?: boolean, revokeOwner?: boolean }} opts
 * @returns {Promise<{ uid: string, created: boolean, password?: string }>}
 *   `password` is present only when this call set one (created or reset).
 */
export async function ensureAdmin(auth, {
  email, password, displayName, resetPassword = false, owner = false, revokeOwner = false,
}) {
  if (typeof email !== 'string' || !email.includes('@')) throw new Error(`ensureAdmin: invalid email ${JSON.stringify(email)}`);
  let user = await findUser(auth, email);
  let created = false;
  let setPassword;
  if (!user) {
    setPassword = password || generatePassword();
    user = await auth.createUser({
      email, password: setPassword, emailVerified: true, ...(displayName ? { displayName } : {}),
    });
    created = true;
  } else {
    const update = {};
    if (!user.emailVerified) update.emailVerified = true;
    if (displayName && !user.displayName) update.displayName = displayName;
    if (resetPassword) {
      setPassword = password || generatePassword();
      update.password = setPassword;
    }
    if (Object.keys(update).length) user = await auth.updateUser(user.uid, update);
  }
  const claims = mergeAdminClaims(user.customClaims, { owner, revokeOwner });
  await auth.setCustomUserClaims(user.uid, claims);
  return {
    uid: user.uid, created, owner: claims.owner === true, ...(setPassword ? { password: setPassword } : {}),
  };
}
