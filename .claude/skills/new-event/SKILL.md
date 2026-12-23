---
name: new-event
description: "Create, deploy and hand over a new client event project (Event Kit)"
---

# New event (Event Kit)

You are provisioning a wedding disposable-camera event in its **own** Firebase project,
from one brief file, with `ops/new-event.mjs`. Human runbook: `docs/OPERATIONS.md`
(read its step table and failure playbook if anything goes wrong). Work inside the
`wedding-camera/` folder. Commands must work in Windows PowerShell and Command Prompt: no bash-isms;
variables are `$env:VAR="value"` in PowerShell and `set VAR=value` in Command Prompt.

## Golden rules

- **Never print, paste or summarise secrets** (gallery PIN, admin passwords, the
  contents of `events/<id>/secrets.json`, `kit/secrets.json` or `kit/summary.md`). Point
  the user at the file path instead.
- Never commit anything under `events/` or `ops/defaults.json` (both git-ignored).
- Always show the brief and get an explicit "yes" before the real run; the run creates a
  billable project on the user's billing account.
- Never delete a project except through the retire procedure below, on the user's request.

## 1. Preflight

Run `npm run preflight`. Every row must be PASS (WARN is fine). For each FAIL, tell the
user the exact fix shown in the table (e.g. `gcloud auth application-default login`,
`npx firebase login`) — sign-ins open a browser, so the user runs them. If several
billing accounts are listed, ask which one and write `ops/defaults.json`:
`{"billingAccount":"…","admins":{"owner":"<their email>"},"region":"asia-southeast1","timeZone":"Asia/Singapore"}`.
Re-run preflight until it passes.

## 2. Interview

Ask these in one message (offer the defaults in brackets; accept "default" for any):

1. Couple / client names as guests should see them (e.g. "Alex & Sam").
2. Event date text shown to guests [generated from the start date, e.g. "Saturday, 12 December 2026"].
3. Camera opens — local date and time [2 hours before the ceremony].
4. Camera closes — local date and time [noon the day after].
5. Time zone [from ops/defaults.json, else Asia/Singapore].
6. Client admin email (the couple's login to /admin) [none — owner only].
7. Snaps per guest [10].
8. Colours: background, accent, text [#141210, #e8b04b, #f5efe6]; monogram (≤16 chars,
   e.g. "A♥S") [none]; font: system, serif, mono or rounded [system].
9. Welcome line [“Grab the camera and catch the moments we’ll miss!”] and consent line
   [“Photos you take will be shared with the couple and may appear in the wedding gallery.”]
   — a consent line is required.
10. Gallery PIN: auto-generate (recommended) or a 4–6 digit PIN they choose.
11. Retention after the camera closes, in days [90] (7–365).
12. Short label for the project id, ≤10 letters [derived from the names].
13. Reveal on the big screen: a time (about 30 minutes before the party ends works well), or
    photos as they arrive [as they arrive]. The host can change it later on the admin page.

If the user wants the **demo event** (one standing project for sales meetings), set
`"demo": true` and follow `docs/OPERATIONS.md` section 5a. Check `events/*/brief.json` first:
there should only ever be one demo. Never set it for a real event; the demo wipes itself nightly.

## 3. Write the brief

Copy `ops/brief.example.json` to `events/<label>/brief.json` and fill in the answers:
times as `"YYYY-MM-DD HH:MM"` in the event time zone; `"id": null`, `"slug": null`;
`"pin": null` for auto or the chosen PIN as a quoted string; `admins.client` null if none.
Remove `billingAccount` / `admins.owner` / `region` if `ops/defaults.json` provides them
(or keep them to override). Field rules: `ops/brief.schema.json`.

Show the brief (it has no secrets unless the user chose a PIN — then mask the PIN when
showing it) and run the dry run so the user sees the plan:

```
npm run new-event -- --brief events/<label>/brief.json --dry-run
```

Ask for an explicit yes, naming the billing account and the $25 budget.

## 4. Run

```
npm run new-event -- --brief events/<label>/brief.json --yes
```

It takes 15–25 minutes (deploy is the long part); use a long timeout or run it in the
background and poll. On the first run the brief is pinned to `events/<id>/brief.json`
(id + slug filled in). **From now on always use `--brief events/<id>/brief.json`.**

Interpret the result:

- Exit 0 — all steps `✔`. Go to hand-over.
- Exit 2 — a `⚠` manual step (storage, auth or budget). Relay the exact console
  instruction printed (it is also in `events/<id>/manifest.json` → `steps.<name>.manual`),
  wait for the user to confirm they did it, then run the printed `--resume` command.
- Exit 1 — a `✖` step. Read the error and the `Fix:` line, check the tail of
  `events/<id>/run.log`, apply the playbook below, then `--resume`.

`manifest.json` → `steps` shows each step's status (`done`, `skipped`, `failed`,
`manual`, `pending`) with `error`/`manual` text; `outputs` holds projectNumber, appId,
bucket, hostingUrl, webConfig and the URLs.

### Playbook

| Failed step | Do |
|---|---|
| validate | Fix the listed brief fields; region mismatch → use asia-southeast1 or ask the user before changing `REGION` in `functions/index.js` |
| project: id in use | Set a new `"id"` (pattern `tf-<yyyymm>-<label>-<4 chars>`) in the pinned brief, move the folder to the new id, `--resume` |
| project: billing | User needs Billing Account User; verify `ops/defaults.json` |
| project: quota | Suggest retiring old events or the quota link from preflight |
| budget ⚠ | Non-blocking; relay the console instruction (currency mismatch → `"budgetAmount": "25SGD"`) |
| firestore: other location | Permanent — ask the user: adopt that region or start over with a new id |
| storage ⚠ / auth ⚠ | Relay the console instruction, then `--resume` |
| deploy | Google's "still setting up" errors are retried automatically. Any other error is printed as is: fix it, waiting will not help. Missing installs → `npm install` (root and `functions/`) |
| iam | `--from deploy` if functions are missing, else wait a minute and `--resume` |
| seed / admins | User runs `gcloud auth application-default login`, then `--resume` |
| verify | Hosting 404 → `--only deploy`; anonymous read denied → check auth step; smoke test skipped is normal before the window |

## 5. Hand over

Read `events/<id>/kit/summary.md` yourself but **report only non-secret facts**: the
camera, gallery and admin URLs, the window, the delete-by date and the file paths:

- `events/<id>/kit/handover.md` — send to the client (no secrets).
- `events/<id>/kit/camera-qr.png` / `.svg` — print ≥ 4×4 cm, test-scan from paper.
- PIN and passwords: "in `events/<id>/kit/secrets.json` — give the client their password
  by phone or a password-manager share, and share the PIN with guests only after release."

Remind the user to: test on a real iPhone and Android (DEPLOYMENT.md Step 8b); run
`npm run new-event -- --brief events/<id>/brief.json --only verify` during the window for
the smoke test (then hide the "Smoke Test" photo in admin); and **schedule the retire on
the delete-by date** (offer to create a reminder/scheduled task for that date).

## 6. Update an event (new code)

After pulling code: `npm install`, `cd functions && npm install && cd ..`, then
`npm run update-event -- --id <id>`. To change event settings (times, theme, PIN), edit
`events/<id>/brief.json`, run `npm run new-event -- --brief events/<id>/brief.json --only seed`
then `--only kit`.

## 7. Retire an event

Only when the user asks (normally at the delete-by date):

1. Ask the user to confirm the final ZIP was downloaded from admin (**Download ZIP**) and
   stored in two places. If not, run `npm run retire-event -- --id <id> --export` and relay it.
2. Show the plan: `npm run retire-event -- --id <id> --i-have-the-zip --dry-run`.
3. After an explicit yes naming the project id:
   `npm run retire-event -- --id <id> --i-have-the-zip --confirm <id>`.
4. Report `events/<id>/retired.json`; suggest deleting `events/<id>/` once the kit is no
   longer needed.

## Future intake

A landing-page intake form will later produce the same `brief.json` (same schema,
`ops/brief.schema.json`). When given such a file, skip the interview: validate it with
the dry run, show it, confirm, and continue from step 4.
