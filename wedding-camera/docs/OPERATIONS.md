# Operations — running events with the Event Kit

The Event Kit turns one **brief** (a small JSON file describing the event) into a live,
verified wedding camera in its own Firebase project, plus a handover kit for the couple.
It automates every step of [`DEPLOYMENT.md`](DEPLOYMENT.md); that guide remains the
reference for what each step means and for doing any of them by hand.

Each event gets **its own Google Cloud / Firebase project** (`tf-<yyyymm>-<names>-<rand>`),
so events never share data, logins or costs, and retiring one deletes everything at once.

---

## 1. One-time setup on your PC

Do this once per computer. Commands work in macOS/Linux terminals and in Windows
**PowerShell or Command Prompt** (set a variable with `$env:VAR="value"` in PowerShell, `set VAR=value` in Command Prompt).

1. **Node.js 20+** — nodejs.org → LTS installer. Check: `node --version`.
2. **Google Cloud SDK** (`gcloud`) — https://cloud.google.com/sdk/docs/install. On Windows
   use the installer and tick "Run gcloud init" off; open a new terminal window afterwards so `gcloud` is on the PATH.
3. **Sign in three times** (the same Google account that owns the billing account):
   ```
   gcloud auth login
   gcloud auth application-default login
   npx firebase login
   ```
   The first is for `gcloud` commands, the second for the Admin SDK (writing the event
   configuration and creating admin logins), the third for the Firebase CLI.
4. **Install the repo's dependencies** (inside `wedding-camera/`):
   ```
   npm install
   cd functions && npm install && cd ..
   ```
5. **Preflight:**
   ```
   npm run preflight
   ```
   It prints a PASS/WARN/FAIL table. If you have exactly one open billing account it
   writes `ops/defaults.json` (billing account, your email as owner admin, region
   `asia-southeast1`, time zone `Asia/Singapore`). With several accounts it lists them —
   create `ops/defaults.json` yourself:
   ```json
   { "billingAccount": "0X0X0X-0X0X0X-0X0X0X", "admins": { "owner": "you@example.com" },
     "region": "asia-southeast1", "timeZone": "Asia/Singapore" }
   ```
   `ops/defaults.json` is git-ignored; every brief inherits these values.

## 2. Per-event flow

1. **Write the brief.** Copy `ops/brief.example.json` to `events/<label>/brief.json` (any
   folder name is fine for the first run) and fill it in. Fields are documented in
   `ops/brief.schema.json`. Leave `id`, `slug` and `pin` as `null` to have them generated.
   Times are wall-clock times in the event's `timeZone` (`"2026-12-12 14:00"`).
2. **Dry run** (no network, no files) to see exactly what will be created:
   ```
   npm run new-event -- --brief events/<label>/brief.json --dry-run
   ```
3. **Run it:**
   ```
   npm run new-event -- --brief events/<label>/brief.json
   ```
   It shows the project id, billing account, budget, window and admins and asks you to
   type `yes` (`--yes` skips this). On the first run the brief is **pinned** to
   `events/<id>/brief.json` with the generated `id` and `slug` filled in; the PIN goes to
   `events/<id>/secrets.json`. Always resume with the pinned brief.
4. **Watch the step lines** — one line per step: `✔` done, `⚠` manual action needed,
   `✖` failed (with a fix hint and the exact resume command). A full run takes 15–25 min,
   most of it the first deploy. `--verbose` streams build/deploy output.
5. **Hand over** from `events/<id>/kit/`:
   - `summary.md` — owner copy with PIN and passwords. **Never paste or email it.**
   - `handover.md` — send this to the client.
   - `camera-qr.png/.svg` — for printing; `gallery-qr.png/.svg` — for after release.
   - Give the client their admin password through a separate channel (phone, password
     manager share). The PIN is shared with guests only after the gallery is released.
6. **Real-phone test** (mandatory, DEPLOYMENT.md Step 8b) on an iPhone and an Android.
7. **Camera window:** sign in to `/admin/` with the **owner** login — it is the only one
   with the **Camera window** card (Open now / Close now / new times). `/new-event` makes
   the brief's owner login an owner automatically; the client login never is.
   **Events created before this change** (including the live first event,
   `wedding-disposal-camera`) need the owner promoted once:
   `GCLOUD_PROJECT=<id> node scripts/set-admin.js <owner-email> --owner`
   (Application Default Credentials from `gcloud auth application-default login`, or
   `GOOGLE_APPLICATION_CREDENTIALS=sa.json`). Sign out and back in afterwards so the new
   claim reaches the browser. Leave the password argument off: an existing user's password is never changed.
8. **Calendar reminders:** the day before the event (window still right?) and the
   `deleteBy` date printed at the end (retire the project).

Exit codes: `0` ready · `1` failed (fix and `--resume`) · `2` manual action outstanding.

### Options

| Option | Meaning |
|---|---|
| `--brief <path>` | brief file (required) |
| `--resume` | continue; skips steps already `done`/`skipped`, re-runs `failed`/`manual` ones |
| `--from <step>` | re-run from this step to the end, whatever its status |
| `--only <step>` | run a single step (e.g. `--only verify` during the window, `--only kit`) |
| `--dry-run` | print the plan; executes nothing, writes nothing |
| `--yes` | skip the confirmation |
| `--verbose` | stream command output |

## 3. The steps

Every step checks before it creates, so re-running is safe. State lives in
`events/<id>/manifest.json`; every command and its output is in `events/<id>/run.log`
(tokens and passwords redacted).

| Step | What it does | Manual fallback |
|---|---|---|
| `validate` | Validates the brief; checks the region matches `REGION` in `functions/index.js` | Fix the brief fields listed |
| `project` | `gcloud projects create`, `firebase projects:addfirebase`, links billing, enables 14 APIs, reads the project number | DEPLOYMENT.md Step 2 |
| `budget` | $25 budget (50/90/100 % alerts) scoped to the project. **Non-blocking** | Billing → Budgets & alerts → Create budget |
| `firestore` | `(default)` Native database in the brief region | DEPLOYMENT.md 3b |
| `storage` | Bucket `<id>.firebasestorage.app` in the region, linked to Firebase (falls back to Firebase's default-bucket API). **Blocking** | Console → Storage → Get started → production mode → same region (3c) |
| `auth` | Enables Anonymous + Email/Password via the Identity Toolkit API. **Non-blocking** | Console → Authentication → Sign-in method (3a) |
| `webapp` | Registers the `wedding-camera` web app, writes `events/<id>/env.json` (the five `VITE_FB_*` values), ensures the Hosting site | DEPLOYMENT.md Step 4 |
| `deploy` | `npm run build` with the event's env, then `firebase deploy --force`; on Eventarc/permission propagation errors waits 120 s and retries functions up to 3× | `npx firebase deploy --project <id>` |
| `iam` | Grants *Service Account Token Creator* to `<number>-compute@developer.gserviceaccount.com` (ZIP signed URLs) | DEPLOYMENT.md Step 5 "Required IAM grant" |
| `seed` | Writes `config/event`, `config/private` (salted PIN hash), `counters/event` with the Admin SDK | `scripts/setup-event.js` |
| `admins` | Creates owner + client logins with the `admin` claim; the owner login also gets the `owner` claim (Camera window card, PRD ADMIN-012); passwords generated (owner: `OWNER_ADMIN_PASSWORD` if set) | `scripts/set-admin.js` (owner: add `--owner`) |
| `verify` | Hosting 200, anonymous guest can read `config/event`, `onUploadFinalize` + `verifyGalleryPin` deployed, wrong PIN rejected, guest smoke test **only while the window is open** | DEPLOYMENT.md Step 8 |
| `kit` | QR codes + `summary.md`, `handover.md`, `env.json`, `secrets.json` | `scripts/make-qr.js` |

A **non-blocking** manual step lets the run continue and is listed at the end (exit 2).
A **blocking** one stops the run; do the console action, then `--resume`.

## 4. Failure playbook

| Symptom | Fix |
|---|---|
| `validate`: field errors | Edit the brief; re-run the same command |
| `validate`: region mismatch | Use `asia-southeast1`, or change `REGION` in `functions/index.js` (and keep it for every redeploy of that event) |
| `project`: id already in use | Project ids are global and never reusable. Set a new `id` in the pinned brief (or delete `events/<id>/` and start from the original brief) |
| `project`: billing link refused | You need *Billing Account User* on the account; check `ops/defaults.json` has the right id |
| `project`: quota exceeded | Retire old events, or request more projects: https://console.cloud.google.com/iam-admin/quotas |
| `project`: organisation policy / parent required | Workspace accounts may require a folder: create the project in the console, put its id in the brief, `--resume` |
| `budget` ⚠ | Usually currency (account not in USD → set `"budgetAmount": "25SGD"` in the brief) or permissions. Create it in the console; nothing else depends on it |
| `firestore`: exists in another location | The location is permanent. Use that region, or retire and start with a new id |
| `storage` ⚠ | Console → Storage → Get started (production mode, same region), then `--resume` |
| `auth` ⚠ | Console → Authentication → Get started → enable both providers, then `--resume` |
| `deploy`: Eventarc / service agent / permission | Retried automatically 3× over 6 min. If it still fails, wait 5 min and `--resume` |
| `deploy`: "cannot listen to a bucket in region" | Region mismatch — see `validate` above |
| `deploy`: missing node_modules | `npm install` in `wedding-camera/` and in `functions/` |
| `iam`: service account does not exist | Functions not deployed yet, or still propagating: `--from deploy` |
| `seed`/`admins`: credentials / quota project | `gcloud auth application-default login` and `--resume` |
| `verify`: hosting 404 | `--only deploy`, then `--only verify` |
| `verify`: anonymous read denied | Auth step not done, or rules not deployed (`--only deploy`) |
| `verify`: smoke test skipped | Normal before the event. Run `--only verify` inside the window (it leaves a "Smoke Test" photo — hide it in admin) |

Anything else: read the tail of `events/<id>/run.log`, then the matching DEPLOYMENT.md step.

## 5. Updating a live event (new code)

```
git pull
npm install
cd functions && npm install && cd ..
npm run update-event -- --id <project-id>
```
Rebuilds with `events/<id>/env.json` and deploys hosting, rules, indexes and functions.
Photos and configuration are untouched. To change the event itself (times, theme, PIN),
edit `events/<id>/brief.json` and run `npm run new-event -- --brief events/<id>/brief.json --only seed`
(changing the PIN: set `"pin"` in the brief; `paused`/`galleryReleased` are preserved),
then `--only kit` to refresh the handover files.

If it stops, read the lines it prints: the real error now comes first. It only waits and
retries when Google says a new project is still being set up. Anything else needs a fix.

## 5a. The demo event

One project, reused for every couple. The QR code never changes, so print it once.

**Set it up (once).** Run `/new-event` and say it is the demo, or put these in the brief:
`"demo": true`, `"coupleNames": "Alex & Sam"`, `"eventDateText": "Demo"`, an opening time of
today and a closing time of tomorrow. It gives 3 photos per phone and a consent line that
says it is a demo. Then add starter photos, with the camera open:
```
npm run demo-photos -- --id <demo project id> --folder "C:\path\to\photos"
```
Ask permission first: from the hosts, and from the photographer if a professional took them.
Keep that folder outside this repository, which is public.

**A meeting (about 5 minutes).**
1. Admin page → Camera window → **Open now**.
2. On the laptop or TV: admin page → **Live wall**. It shows "The photos are developing".
3. The couple scan the QR code and take 3 photos each.
4. On your phone: admin page → **Reveal now**. The wall counts down and plays.
5. **Release gallery**, then let them open it with the PIN.
6. When they leave: **Start a new demo**, then Camera window → **Close now**.

If you forget step 6, it wipes itself at about 4 am. The camera stays open until its closing time.

## 6. Quotas

- **Projects per account:** usually ~10–30 by default. Preflight warns at 10. Retired
  projects count against the quota for 30 days. Request more at
  https://console.cloud.google.com/iam-admin/quotas (or the "project quota increase" form
  shown in the error).
- **Billing account links:** a billing account can have a limited number of linked
  projects (often 5 by default for new accounts) — unlink/retire old events.

## 7. Costs

Blaze plan, pay-as-you-go; the free tier covers most of a wedding. Typical spend per
event is a few dollars (function invocations for photo development, storage of a few GB
for three months, gallery downloads). The `budget` step sets a $25 alert (it alerts, it
does not stop spending). Retiring on time keeps storage costs at zero.

## 8. Retiring an event (by `deleteBy`)

1. The couple (or you) opens `https://<id>.web.app/admin/` → **Download ZIP**; store it in
   two places.
2. ```
   npm run retire-event -- --id <project-id> --i-have-the-zip
   ```
   Type the project id to confirm (or pass `--confirm <project-id>`). It deletes all
   Storage objects (uploads, developed, exports, theme), all Firestore data, the budget,
   then the project (recoverable for 30 days with `gcloud projects undelete`, but the data
   is already gone). It writes `events/<id>/retired.json`.
3. Delete `events/<id>/` once you no longer need the kit.

## Where the code lives

- GitHub `limegre3n/limegre3n.github.io`, folder `wedding-camera/`, branch `claude/wedding-camera-discovery-nw1ze1`.
- Owner's PC: `C:\Users\xia0k\limegre3n.github.io\wedding-camera`. Always `cd wedding-camera` first; the repo root has no `package.json`.
- Per-event files are written to `events/<id>/` and are git-ignored; keep that folder backed up like any other secret (it holds the PIN and admin passwords).

## Known warnings and what to do

| You see | Meaning | Action |
|---|---|---|
| `npm install` ends with "N vulnerabilities (… high, … critical)" | Advisories in developer tooling (deploy tool, build tool, test runner), not in the app guests load | Ignore. Never run `npm audit fix --force`; a newer deploy tool broke the local emulator in testing. Tooling is upgraded deliberately, with the test suite. |
| `EBADENGINE … required node 22, current v24` | `functions/` declares Node 22 because Google runs it on 22 | Ignore; local Node 24 is fine |
| `gcloud : The term 'gcloud' is not recognized` | Google Cloud SDK not installed, or the terminal was opened before installing it | Install the SDK, open a new terminal window, re-run |
| `Already logged in as …` from `npx firebase login` | Firebase CLI is signed in | Nothing to do |
| `DEP0040 punycode` / other Node deprecation warnings | Old dependencies inside the tooling | Ignore |
| `identitytoolkit.googleapis.com API requires a quota project` (403) | Personal sign-in credentials need a project to count API calls against | Fixed in the scripts (they set it to the target project). If it still appears, run `gcloud auth application-default set-quota-project <project-id>` once. |
| Preflight `FAIL Billing account` | `gcloud` not signed in, or more than one billing account | Sign in; if several accounts, put the right one in `ops/defaults.json` |

