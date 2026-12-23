# Marketing run log

Newest first. Every run appends: Done / Waiting for the owner / Could not do / Next run.

## 2026-12-23 — Abstract logo directions, and a reveal that can be tonight or tomorrow

**Done (engineering session, at the owner's request):**
- The owner said in chat that **Roll Call is fine** as the name and asked for an artistic, abstract interpretation of the words. Three directions drawn in five rounds: `brand/rollcall/logos/abstract/` (words with a roll inside, coil, horn). Review page: https://claude.ai/artifact/NeSg2SeP5WPMHPTZ5ux6kT
- Pitch book and leave-behind reworded: the reveal is the host's choice, same night (about 30 minutes before the end) or overnight. The automatic countdown is built (PRD ADMIN-013) and described as available; each project gets it when it is next deployed. PDFs reprinted.
- On the owner's steer (once.film/wedding, "selling an emotion"): the booklet and handout now open on *See the night from every seat* and the moments a couple would miss; features come after. Notes: `research/once-film-2026-12-23.md`. 
- `pitch-book/assets/` now ignores image files, because this repository is public. PDFs containing event photos must not be committed either.
- **The owner picked the logo**: the words with the coil as the O, plus the coil alone as the icon. Applied to the booklet and handout, with the brand colours. Brand guide section 4 updated.
**Waiting for the owner:** D-001 status and owner note (agents do not set them); permission from the couple, and any photographer, for the family wedding photos.
**Could not do:** a trade mark similarity search; final production curves.
**Next run:** put the chosen logo on the table cards and signs; fill the image slots from the demo event; then the video script. The older pitch book Artifacts still show the November wording.

## 2026-12-10 — Review of the owner's go-to-market and monetisation primer

**Done:** Read the primer in full and set it against the research deck, `channels/PLAN.md` and the brand plan. Review in `research/primer-review-2026-12-10.md`: 13 takeaways with their impact, and 8 questions. Main findings: the plan holds (service-led, priced against the booth, partners central, web join avoids store fees and the Android gap); it needs a "versus a free shared album" position, one named beachhead, a post-event fit survey, and a re-timed calendar (SingStat shows Oct–Dec peaks and a September dip, against our September peak).
**Waiting for the owner:** answers to the 8 questions; then the channel plan and kill criteria are updated.
**Could not do:** Verify SingStat's monthly table directly; the primer's figures are used as cited there.
**Next run:** Re-time `channels/PLAN.md`, add the free-album line to the pitch book, file the PDPA engineering requests, once the owner answers.

## 2026-12-09 (later) — Symbol marks for Roll Call, five rounds

**Done:** The owner rejected the lettered marks as low-effort. Five rounds of symbol marks drawn as one-colour vectors, rendered on cream and black at 220, 64 and 24 px and beside the wordmark, rated 0–10 each round (`studio/marketing/brand/rollcall/logos/`, with the round sheets). Finalists: film speech bubble (9), peeking crowd (9), strip of film whose frames are people (9), smiling reel (8.5), tick in a film frame (8). Dropped with reasons: hand with lens, roll with leader, every RC monogram, round table, tally strips, audience under a screen. Canvas board 07 added; guide section 4 updated.
**Waiting for the owner:** a pick among the five (or a steer for a sixth round), D-001, D-004 for the designer's final drawing.
**Could not do:** Optical corrections and production artwork, which need a designer; image-generation tools were not used because they would spend the owner's credits.
**Next run:** Lockups, app icon and favicon exports for the chosen mark; reskin of cards and pitch book.

## 2026-12-09 — Roll Call brand identity and brand-side marketing plan

**Done:** On the owner's steer to build on Roll Call: `studio/marketing/brand/rollcall/BRAND-GUIDE.md` (colour from Sanzo Wada's *A Dictionary of Colour Combinations*, combinations 298, 325 and 340 with the book's CMYK; typography; logo system with construction, clear space and misuse; styling; voice) and `MARKETING-PLAN.md` (brand platform, architecture, audiences and pillars tied to PRD facts, verbal identity, touchpoints with costs, 90-day rollout, owning a common name in search, content pillars, planned product ideas, trade mark and business identity, D-004 budget, measures, risks). Claude Design canvas with six boards: https://claude.ai/artifact/1NpQc3U1rjLcjKMhu9p84u (source in `design-canvas/`). D-004 raised (brand rollout budget). Engineering requests filed: the guest reel (5–10 s clips auto-compiled into one reel) and product theme values. Backlog row 11.
**Waiting for the owner:** D-001 status (the owner's steer is Roll Call; the row is still Proposed until the owner sets it), the owner's checks, D-004, and the two open rows from 5 Dec (business structure, public repository).
**Could not do:** Final logo vectors (a designer's drawing, D-004); any look at who holds rollcall.sg; the owner's other roadmap items stay unrecorded while the repository is public.
**Next run:** On D-001 and D-004: brief the logo drawing, reskin the pitch book and cards, request the theme values; then the pitch video (D-003) and lead-reply templates.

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
