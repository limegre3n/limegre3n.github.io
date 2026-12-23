# wedding-camera — project memory for Claude sessions

Read this first. It records how this project is run so a fresh session does not re-derive it.

## What this is
A guest "QR disposable camera" web app for events (weddings first). Guests scan a QR, shoot ten frames in the browser with no preview, photos queue offline and upload; the server develops a film look + 90s date stamp; the host moderates and releases a PIN gallery; slideshow/TV mode; admin page. **One Firebase project per event.** Live first event: project `wedding-disposal-camera`, region `asia-southeast1`. Business plan and market deck live in the owner's Artifact ("Ten Frames Go-to-Market") and in `studio/marketing/research/gtm-deck.html`. **The brand is Roll Call**, chosen by the owner on 23 Dec 2026 with its logo (words with a coil as the O; the coil alone as the icon). Nothing is registered. Brand guide, logo files and booklet are on branch `studio/marketing` (PR #2).

## Studio agents (how the business runs itself)
- `studio/POLICY.md` is the contract: agents propose with cost scoping, the owner approves anything with cost, price, brand, public exposure or client contact. Plain files in the repo are the system of record; Artifacts are convenience views only.
- `studio/DECISIONS.md` (table, newest first; agents append, owner sets status), `studio/ROLES.md`, `studio/leads.csv`, `studio/marketing/{BACKLOG,RUNLOG}.md` and deliverables under `studio/marketing/<area>/`.
- Marketing Agent: `.claude/skills/marketing/SKILL.md` (root copy identical). Run with `/marketing <task>` on the PC, or fire the "Marketing Agent run" Routine for a cloud run without the PC. Cloud runs cannot touch Google Cloud, pay for anything or post publicly.
- Customer Success and other roles: deferred until the organisation brainstorm; notes in `studio/ROLES.md`.

## Where the code lives
- GitHub: `limegre3n/limegre3n.github.io`, folder `wedding-camera/`, branch **`claude/wedding-camera-discovery-nw1ze1`** (all work is on this branch; it is not merged to the default branch yet).
- Owner's PC: `C:\Users\xia0k\limegre3n.github.io\wedding-camera` (Windows, **PowerShell** prompt). Always `cd wedding-camera` before any command; `package.json` is not at the repo root.
- Cloud sessions: a fresh clone each time; `node_modules` must be reinstalled (`npm install` in root and in `functions/`).
- Per-event files: `events/<id>/` (brief, manifest, env, kit, secrets). Git-ignored. `ops/defaults.json` is git-ignored too.

## Routine commands (run inside `wedding-camera/`)
```
git pull
npm install
cd functions && npm install && cd ..
npm run build            # vite build app -> app/dist
npx firebase deploy      # hosting + rules + indexes + functions (first event project)
npm run preflight        # tooling/login/billing checks; writes ops/defaults.json
npm run new-event -- --brief events/<id>/brief.json   # or type /new-event in Claude Code
npm run update-event -- --id <id>
npm run retire-event -- --id <id> --i-have-the-zip
npm run demo-photos -- --id <demo id> --folder <photos>   # starter photos, demo project only
```
One-time sign-ins on a PC: `gcloud auth login`, `gcloud auth application-default login`, `npx firebase login`.
Shell note: PowerShell sets variables with `$env:NAME="value"`; Command Prompt with `set NAME=value`. The scripts themselves are shell-agnostic (no bash-isms).

## Warnings that are safe to ignore
- `npm install` prints dozens of audit vulnerabilities. They are in developer tooling (firebase-tools 13.x, vite 5, playwright), not in the shipped app bundle. Do not run `npm audit fix --force`.
- `EBADENGINE ... required node 22, current v24`: the functions folder declares Node 22 because Google runs them on 22. Local Node 24 is fine.

## Do not
- Do not run `npm audit fix --force` or upgrade `firebase-tools` across a major version without re-running the emulator suite: v15 broke the emulator's storage trigger (verified in this project).
- Do not run `firebase init` (overwrites firebase.json). Do not change `.firebaserc` by hand for client events; the Event Kit passes `--project`.
- Never commit `events/`, `ops/defaults.json`, `sa.json`, or any file with a PIN/password. Never paste PINs or passwords into chat, issues or screenshots.
- **The GitHub repository is public.** Never commit event photos, PDFs that contain them, or anything confidential.
- Never weaken the guard in `functions/demo.js` (`config/private.demo === true`). It is the only code that deletes accepted photos.
- Do not loosen `firestore.rules` / `storage.rules` as a quick fix; the window check already fails open on bad config.

## Testing notes
- Emulators: `npm run emulators` (project `demo-wedding`; auth 9099, firestore 8080, storage 9199, functions 5001). Seed with `scripts/seed.js`, `scripts/set-admin.js admin@test.dev testpass123 --owner` (the owner claim is what shows the Camera window card, ADMIN-012); sample photos via the populate harness in the session scratch files.
- Suites: `node --test tests/unit/`, `node --test tests/rules/` (one known failure: the locked-gallery PIN test when the emulator is seeded released), `node tests/poc/pipeline.mjs`, Playwright `tests/e2e/*.spec.js`.
- A frozen Storage emulator looks like a slideshow or gallery failure (requests to port 9199 time out). It freezes after roughly 40 to 160 rule-checked photo reads whatever the rules say (measured 23 Dec 2026), and at once if `storage.rules` is edited mid-run. Restart, re-seed, and give each suite a fresh emulator.
- The Storage emulator's rules runtime **wedges after heavy load** (server ZIP builds, long upload runs). Run `tests/e2e/gallery.spec.js` alone on a fresh emulator; the Download-all test is deliberately last.
- `tests/e2e/zz-demo.spec.js` rehearses a whole demo meeting and **wipes the emulator's album**: run it last, re-seed after.
- Phones: zoom lens mapping is heuristic; the camera page's `?diag=1` sheet is the way to collect device data.

## Docs
`README.md` (owner quick reference, shutdown), `docs/OPERATIONS.md` (Event Kit runbook), `docs/DEPLOYMENT.md` (manual reference), `docs/CONTRACTS.md` (data shapes, functions, film development), `docs/PRD.md` (requirements by ID), `.claude/skills/new-event/SKILL.md` (agent procedure).

## Open items
Controlled tooling upgrade (firebase-tools, vite) with the emulator suite; landing-page intake form that writes `brief.json`; multi-tenant studio (one project, many events); privacy pack for corporates (notice, DPA, retention options); merge the feature branch to the default branch; phone diagnostics from real iPhone/Android for zoom tuning.
