# Marketing backlog

Priority order. The agent works top-down; the owner reorders or adds rows. Status: todo ·
doing · review · done. Deliverables are files under `studio/marketing/<area>/`; an Artifact
link, if any, sits beside the file path.

| # | item | area | status | files / links | notes |
|---|---|---|---|---|---|
| 1 | Brand identity decision pack, name open → D-001 | brand | review | `studio/marketing/brand/BRAND-PACK.md` (source of truth) · `brand-pack.html` · `table-cards.html` · `studio/decisions/D-001.md` · Artifact: https://claude.ai/artifact/4iBd3tGuc7tRpohcDMJ7rM | Revised 5 Dec on the owner's steer: no number in the name, weddings and corporate alike. Six number-free candidates with table-card mocks; ten more set aside. Registry look-ups done 5 Dec (rollcall.sg, saga.sg, flashback.sg taken; proof.sg, noretakes.sg, latent.sg free). Recommended Roll Call if rollcall.sg is parked, otherwise Proof. Owner does the IPOS, handle, ACRA and microphone checks (about 45 min per name). The 29 Nov pack (Ten Frames first) is superseded; its Artifact https://claude.ai/artifact/RxPSy2wGNqjMDqzg8PRCj1 is kept for reference only. |
| 2 | Pitch book (HTML + PDF), brand-neutral | pitch-book | review | `studio/marketing/pitch-book/pitch-book.html` + `.pdf` (12 pages, A4 landscape) · `leave-behind.html` + `.pdf` (1 page, A4) · rebuild: `node studio/marketing/pitch-book/build-pdf.mjs` · Artifacts: https://claude.ai/artifact/JCNiGziGkJhTWBeCdRhFMw (book), https://claude.ai/artifact/6nr2d7bqd3NExR4d2YjTG9 (leave-behind) | Placeholder wordmark until D-001. Every image is a marked slot: wanted file names are in `pitch-book/assets/README.md`. Package lines are tagged today / done by us / planned. Not to be sent until the owner approves. |
| 3 | Channel strategy, chronological 12 months → D-002 | channels | review | `studio/marketing/channels/PLAN.md` · `studio/decisions/D-002.md` · Artifact: https://claude.ai/artifact/CDyax1AxFX2whBER5pDG36 | Dec 2026 to Nov 2027, 11 channels. Lead numbers are estimates; no Singapore benchmark found. Waiting for D-002. |
| 4 | Pitch video: 90 s script, storyboard, shot list, 15 s cut → D-003 | video | todo | | production options with costs |
| 5 | Premium feature brainstorm (effort / impact / price effect) | engineering requests | todo | | ranked; file requests below |
| 6 | Landing page spec, then page + booking form as PR | landing | todo | | form output = ops/brief.schema.json shape |
| 7 | Lead-reply templates | templates | todo | | enquiry, quote, follow-up, after-event |
| 8 | Business structure and liability: sole proprietorship vs Pte Ltd, service terms with a liability cap, public liability and professional indemnity insurance → decision row | business | todo | | Owner asked 5 Dec. Agent drafts options with ACRA fees (sole prop SGD 115; Pte Ltd SGD 315 + secretary and filing each year), insurance quotes and a terms template; the owner confirms with a lawyer or accountant. Not legal advice. |
| 9 | Data-security proof for corporate buyers: what to hold now (PDPA notice, DPA, retention, access controls) and what to plan for (PDPC Data Protection Trustmark, vendor questionnaires, cyber insurance; ISO 27001 only if a client requires it) → decision row with costs | corporate | todo | | Owner's steer 5 Dec: corporates will ask. Builds on the privacy-pack engineering request below. |
| 10 | This repository is public: `studio/` (prices, strategy, decisions, run logs) is readable by anyone → owner decision | housekeeping | todo | | Found 5 Dec. Options: make the repo private (GitHub Pages for a user site then needs a paid plan), or move `studio/` and the app to a private repo and keep only the public site here. Until decided, nothing confidential goes into `studio/`; the owner's growth roadmap from the 5 Dec interview is held by the owner, not written here. |

## Engineering requests (from marketing to engineering)

| date | request | why | status |
|---|---|---|---|
| 2026-11-29 | Privacy pack for companies: privacy notice page, one-page security overview, data-processing agreement, deletion confirmation, venue consent signage | The pitch book's Studio package and the corporate outreach planned for May 2027 (PLAN.md, channel 7) depend on it. Shown as "in preparation" today. Wording needs the owner's approval. | requested |
| 2026-11-29 | Photo prompts on the guest camera, set per event | Listed in the proposed Premiere and Studio packages; not in the PRD. Shown as "planned" in the pitch book. | requested |
| 2026-11-29 | Participation report per event (guests, frames taken, by table or prompt) | Listed in the proposed Studio package; PRD section 9 puts participation stats out of scope. Shown as "planned". | requested |
| 2026-11-29 | Confirm 12-month retention as a sellable option (the brief allows 7 to 365 days; PRD PRIVACY-003 says 3 months) and what a project costs to keep for a year | Proposed Premiere package promises a 12-month gallery. Shown as "planned" until confirmed. | requested |
| 2026-11-29 | Demo event that stays open, with sample photos free of real guests, for screenshots and a "try it" QR | The pitch book has 12 empty image slots and a pending demo QR; the landing page and video will need the same. | requested |
