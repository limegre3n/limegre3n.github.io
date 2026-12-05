# Marketing run log

Newest first. Every run appends: Done / Waiting for the owner / Could not do / Next run.

## 2026-12-05 (evening) — Round 2 of names after the owner's interview

**Done:** The owner answered 23 interview questions (Roll Call liked in direction, weak in search; playful and premium; the reveal 1.5–2 h into the event; the limit permanent; English only, stands alone, .com for scale; logo must be an object or an act; lean into the different perspective). Four new names worked up with the same treatment plus logo-as-object sketches: Roomful (recommended), Hindsight, Guestside, Tableside (the owner's yes, flagged for search). Registry look-ups for nine names; web checks for conflicts. Pack section 13 / BRAND-PACK.md section 9, D-001 round-2 table, decisions row and Artifact updated. Backlog rows 8–10 added: business structure and liability (the owner's question), data-security proof for corporates, and the repository being public.
**Waiting for the owner:** D-001 with Roomful first; the owner's checks (section 10 of the pack) on Roomful, then Hindsight. Whether to make the repository private (backlog 10).
**Could not do:** .co, .app and .events look-ups (rate-limited or blocked from here); who holds roomful.com and hindsight.com. The growth roadmap the owner described is not logged because the repository is public; it stays with the owner until backlog 10 is decided.
**Next run:** On a name: reskin, option B row, logo row. Draft the business-structure options (backlog 8) with ACRA fees and insurance quotes for a decision row.

## 2026-12-05 — Brand identity pack revised on the owner's steer (D-001)

**Done:**
- The owner's steer taken: no number in the name (snaps per phone is a per-event setting, 1–100, `ops/brief.schema.json`; admins grant more on the night), and the name must suit weddings and corporate alike. "Ten Frames", recommended on 29 Nov, is withdrawn; that pack is superseded.
- New pack, `studio/marketing/brand/BRAND-PACK.md` (source of truth), `brand-pack.html` and `table-cards.html`: six number-free candidates across the deck's directions and new ones (Roll Call, Proof, Saga, Flashback, No Retakes, Latent), each with rationale, MC line and verdict in English and for a bilingual MC, wedding and corporate fit, risks, logo direction, palette, type, voice, sub-brand and an A6 table-card mock with a real QR to a demo link. Ten names considered and set aside with reasons (incl. Ten Frames, Wind-On, Sprocket, Light Leak, Unposed, Afterglow).
- Public registry look-ups (SGNIC and Verisign RDAP, 5 Dec): rollcall.sg registered 21 Nov 2026, saga.sg registered Jul 2026 (saga.com.sg since 2000), flashback.sg registered Jul 2025; proof.sg, noretakes.sg, latent.sg, rollcall.com.sg, flashback.com.sg free; all six .com addresses taken. Look-ups only; nothing registered.
- Manual checks for the owner with costs and sources: IPOS similar-mark search free, filing SGD 280 per class with pre-approved wording or 410 otherwise; ACRA SGD 15 + 100 a year; .sg about SGD 45–65 a year (estimate); .com about SGD 15 at cost; handles free.
- D-001 revised in `studio/DECISIONS.md` and `studio/decisions/D-001.md` with five options, SGD one-off and monthly, assumptions, time, the do-nothing case, and the recommendation: Roll Call if the owner's look at rollcall.sg shows it parked and IPOS is clear (trading on rollcall.com.sg), otherwise Proof; then option B (hold the address and handle, SGD 60–80 in year one).
- Private Artifact of the pack: https://claude.ai/artifact/4iBd3tGuc7tRpohcDMJ7rM. Reconciled with the 29 Nov run's branch (pitch book, channel plan and D-002 untouched) and pushed to `studio/marketing`; pull request #2 updated.

**Waiting for the owner:**
- **D-001**: pick a name (or send the agent back with a steer), run the checks (microphone, Google, IPOS, handle; one minute on rollcall.sg), and say whether option B is approved.
- **D-002** channel order (from 29 Nov).
- Pull request #2 `studio: brand identity pack (D-001)` against `claude/wedding-camera-discovery-nw1ze1`.
- Still open from 29 Nov: pitch book images (12 slots), the three questions (first event numbers and consent, existing registered business, three founding-event hosts).

**Could not do:**
- IPOS register, ACRA names and Instagram or TikTok handles: not checked from the cloud; they are the owner's checks by policy. Who holds rollcall.sg, saga.sg and flashback.sg could not be seen (registrant details are withheld); a web search found no Singapore event or photo business under any of the three names.
- Pitch book reskin: waits for the name.

**Next run:**
- On D-001 approval: put the name into the pitch book, leave-behind and table cards, reprint the PDFs, raise the address-and-handle row (option B) and the logo row.
- Backlog 4, pitch video (D-003); backlog 5, premium feature brainstorm.

## 2026-11-29 — First run: brand pack, pitch book and channel plan, all ready for review

**Done:**
- Backlog 1, brand identity pack: `studio/marketing/brand/brand-pack.html` with six names (Ten Frames, Guest Roll, Kept Frames, Safelight, Kaki Cam, Filmwind), each with the MC line, logo direction, palette, type, voice and an A6 table-card mock; eight more names checked and left out; manual checks and costs. Raised **D-001**, recommending Ten Frames with Guest Roll as fallback. Brief: `studio/decisions/D-001.md`. Artifact: https://claude.ai/artifact/RxPSy2wGNqjMDqzg8PRCj1
- Backlog 2, pitch book: `studio/marketing/pitch-book/pitch-book.html` and `pitch-book.pdf` (12 pages), `leave-behind.html` and `leave-behind.pdf` (1 page), and `build-pdf.mjs` to reprint them. Placeholder wordmark, proposed packages with each line tagged today / done by us / planned, claims held to the PRD and README. Artifacts: https://claude.ai/artifact/JCNiGziGkJhTWBeCdRhFMw and https://claude.ai/artifact/6nr2d7bqd3NExR4d2YjTG9
- Backlog 3, channel plan: `studio/marketing/channels/PLAN.md`, December 2026 to November 2027, eleven channels with cost, time, lead estimate, first action and kill criteria. Raised **D-002**, recommending the proof-first order (about SGD 100 to 150 one-off, nothing monthly). Brief: `studio/decisions/D-002.md`.
- Filed five engineering requests in the backlog (privacy pack, prompts, participation report, 12-month retention, demo event).
- No approved decisions existed at the start of the run, so none were acted on.

**Waiting for the owner:**
- **D-001** brand name. Before approving, about 40 minutes of checks only you can do: IPOS similar-mark search, ACRA name search, Instagram and TikTok usernames, say it aloud to two people.
- **D-002** channel order.
- Pitch book images: 12 slots are empty. File names wanted are listed in `studio/marketing/pitch-book/assets/README.md`.
- Questions: (1) Has the first event taken place? If so, how many photos were taken and how many were delivered, and may the couple's frames be shown? The pitch book's delivery-record slot stays empty until there is a real number. (2) Do you already have a registered business to trade under, or would the brand need an ACRA business name (SGD 115)? (3) Who are three hosts you know with dates between February and May for founding events?
- The work is **not on GitHub**. The push was refused (see below). The Artifact links above and the files sent with this run are the only copies until the repository is added to the Routine's sources and the run is repeated, or the patch is applied on the PC.

**Could not do:**
- Check the IPOS trade mark register, ACRA names, Instagram and TikTok handles: no access from a cloud run. Address status came from the registries' public look-up only.
- Use real screenshots or photos: `assets/` is empty, so every image is a marked placeholder.
- Find directory rates (except Blissful Brides), fair booth prices (except one 2025 range), the Carousell services listing fee, Singapore referral norms, or any survey of where Singapore couples find vendors. Listed in PLAN.md.
- Push the branch or open a pull request. The push of `studio/marketing` was refused: "limegre3n/limegre3n.github.io is not in this session's authorized repository set". The commit exists only inside this cloud session, which is deleted afterwards. Fix: add the repository to the "Marketing Agent run" Routine's sources (the session had to clone it anonymously). To keep this run's work, apply the patch file sent with the run on the PC: `git checkout -b studio/marketing claude/wedding-camera-discovery-nw1ze1` then `git am studio-marketing-2026-11-29.patch`.

**Next run:**
- First, if this run's commit is not on the branch: redo nothing by hand; ask the owner for the patch or rebuild from the Artifacts.
- If D-001 is approved: put the name into the pitch book and leave-behind, reprint the PDFs, and raise the address and handles row.
- Backlog 4, pitch video: 90-second script, storyboard, shot list, 15-second cut, production options with costs (D-003).
- Backlog 5, premium feature brainstorm, ranked.
