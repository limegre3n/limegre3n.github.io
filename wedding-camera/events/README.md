# events/

One folder per provisioned event, written by the Event Kit (`ops/new-event.mjs`):

```
events/<id>/
  brief.json      the brief, pinned: id and slug filled in (the PIN is NOT stored here)
  manifest.json   step status (pending/done/failed/manual/skipped, timestamps, errors) and
                  outputs: projectNumber, appId, bucket, hostingUrl, webConfig, URLs …
  env.json        VITE_FB_* build values for this project (public — they ship in the app)
  secrets.json    working secrets: gallery PIN, PIN salt, generated admin passwords (0600)
  run.log         every command run, with timestamps (tokens/passwords redacted)
  retired.json    written by npm run retire-event
  kit/
    summary.md    owner copy: URLs, window, gallery PIN, admin logins (CONTAINS SECRETS)
    handover.md   client copy: how to use admin, night-of checklist, privacy (no secrets)
    env.json      public web config (+ functionsRegion)
    secrets.json  gallery PIN and admin passwords for handover (mode 0600)
    camera-qr.png / camera-qr.svg     printable QR for the guest camera link
    gallery-qr.png / gallery-qr.svg   QR for the gallery link (share after release)
```

`<id>` is the Google Cloud project id (`tf-<yyyymm>-<names>-<rand>`).

## Rules

- This folder is **git-ignored** (everything except this README). Never commit an event.
- `secrets.json` (both copies) and `kit/summary.md` must **never be shared, pasted into chat, emailed or
  uploaded**. Send the client `handover.md` and give them their password through a
  separate channel.
- Back the folder up somewhere private; it is the only copy of the generated passwords
  and the PIN (Firestore stores only the PIN's salted hash).
- After the event's delete-by date, delete the Firebase project and then this folder.
