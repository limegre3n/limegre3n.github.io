# Roll Call · brand guide (proposed)

Marketing Agent · 9 December 2026 · status: proposed under **D-001** (the owner has steered to
Roll Call; the decision row is still the owner's to set). Nothing registered, nothing spent.
Visual boards: Claude Design canvas https://claude.ai/artifact/1NpQc3U1rjLcjKMhu9p84u (source
files in `design-canvas/`). This file is the record if the two differ.

## 1. The idea in one line

A roll of film, and a roll call of everyone in the room. Guests scan the card on their table,
shoot a few frames with no previews and no retakes, and the whole room's view of the night lands
on the live wall before dessert. **Everyone's in the picture.**

## 2. Colour

All colours come from *A Dictionary of Colour Combinations* (Sanzo Wada, 1930s, republished by
Seigensha Art), using three of the book's own combinations. Hex values are the open dataset's
conversion of the book's CMYK (mattdesl/dictionary-of-colour-combinations, npm 1.0.1); print
from the CMYK, not the hex.

### Combination 298 · the core (every wedding surface)

| Role | Book name | Hex | CMYK |
|---|---|---|---|
| Ink: text, wordmark, grounds on dark surfaces | Black | #111314 | 20 / 10 / 15 / 100 |
| Signal: the canister yellow, sprocket strip, highlights | Lemon Yellow | #f8ed43 | 5 / 0 / 85 / 0 |
| Stamp: the date stamp, the live-wall "new" marker, one call to action per surface | Peach Red | #f15a30 | 0 / 80 / 90 / 0 |
| Warm support: labels, secondary text on cream, print rules | Raw Sienna | #bb7125 | 18 / 58 / 100 / 12 |

### Combination 325 · paper and the corporate variant

| Role | Book name | Hex | CMYK |
|---|---|---|---|
| Paper: the cream card stock and light grounds | Naples Yellow | #fbe6a0 | 2 / 7 / 44 / 0 |
| Print-safe yellow for uncoated paper and the corporate strip | Yellow Ocher | #e2b540 | 12 / 28 / 88 / 0 |
| Softer red for corporate stamps | Eugenia Red | #da525d | 0 / 80 / 50 / 10 |
| Corporate ground: the quieter room | Deep Slate Green | #112f2c | 80 / 50 / 60 / 70 |

### Combination 340 · interface and states (product only, never print)

| Role | Book name | Hex | CMYK |
|---|---|---|---|
| Live marker, errors that need attention | Peach Red (shared) | #f15a30 | 0 / 80 / 90 / 0 |
| "Sent", "released", success | Sea Green | #00b49b | 80 / 0 / 51 / 0 |
| Rules, chrome, disabled | Neutral Gray | #b6bfc1 | 29 / 18 / 20 / 0 |
| Ink (shared) | Black | #111314 | 20 / 10 / 15 / 100 |

White #ffffff is permitted as a ground for documents and the website body.

### Rules

- One combination per surface; never mix 298 and 325 on one card.
- Proportions on a wedding surface: paper 55, ink 25, yellow 12, orange 8. Corporate: slate green
  55, white 25, ocher 12, red 8. Yellow is the signal, never the ground.
- Peach Red is never body text on white (3.3:1). On Black, or at 24 px and above only.
- Text pairs that pass 4.5:1: Lemon Yellow on Black (15.5:1), Black on Lemon Yellow, Black on
  Naples Yellow (15:1), Naples Yellow on Deep Slate Green (12:1), Raw Sienna on White (4.6:1,
  labels only).
- No gradients; no tints below 100% except the paper itself. Photographs are never recoloured;
  the frame around them is.

## 3. Typography

| Role | Face | Setting |
|---|---|---|
| Display: wordmark, headlines, table numbers, wall title | Barlow Condensed 700 (600 for sub-heads) | uppercase, tracking +1% at display, +2% below 36 px, never below 20 px |
| Text | Public Sans 400 / 600 | headline 28/1.2, body 16/1.5, caption 13/1.5, buttons 15 sentence case |
| Numbers: date stamps, counters, prices, times, footers | IBM Plex Mono 400 / 500 | always tabular, never justified |

All three are on Google Fonts under the SIL Open Font Licence: free for print and web. Fallbacks:
Impact or Arial Narrow; system sans; any monospace. Chinese on bilingual cards: Noto Sans SC 500.
Hierarchy on any surface: one condensed headline, one sentence in Public Sans, numbers in mono;
nothing else competes with the photographs.

## 4. Logo system

**Chosen 23 December 2026 (this replaces the earlier marks and wordmark below).** Files and
rules: `logos/abstract/`.

- **Main logo:** `words-coil.svg`. ROLL over CALL in cut-paper shapes, the O a roll of film
  letting go of its frames. Cards, the wall, booklet, website. At least 60 px or 20 mm wide.
- **Icon:** `coil-small.svg` (`coil-dark.svg` on black). App icon, browser tab, profile picture.
  Use it in colour: in one colour, alone, it can look like a mosquito coil.
- **Grounds:** the plain files on white or Naples Yellow, `-dark` on Black, `-mono` for one colour.
- **Small brown text** on white uses #96560f, a darker Raw Sienna: #bb7125 is only about 3.8:1.
- **Headlines** in Barlow Condensed 600, sentence case, so tender lines are not shouted.

**Symbol marks (9 Dec, round 5).** The owner asked for a real mark, not styled letters. Five
symbols were drawn as vectors and rated over five rounds; files, round sheets and scores are in
`logos/README.md`. Recommended: **the film speech bubble** (primary symbol, 9/10), **the strip of
film whose frames are people** (device mark for registration and print, 9/10), **the peeking
crowd** (the playful face, 9/10), the smiling reel (app icon and wall badge, 8.5) and the tick in
a film frame (corporate alternative, 8). The wordmark below is the lockup beside the symbol:
symbol at cap height, one sprocket row of clear space between. Canvas board 07.

**Wordmark.** Direction for a designer's final drawing (freelancer SGD 150–600, estimate), not
final artwork.

- **Primary wordmark, stacked.** ROLL over CALL in Barlow Condensed 700, framed above and below
  by sprocket rows, so the word sits in a 35 mm strip like a frame. Cards, signage, app splash.
- **Horizontal.** The word on one line with a single sprocket row beneath. Headers, the live-wall
  corner, email, the website.
- **Monogram.** One frame of the strip with "RC" inside and the date-stamp dot in the corner.
  App icon, favicon, the QR card's corner, the wall's "new frame" badge. Works at 16 px.
- **Construction.** Sprocket hole 1 unit wide, 0.6 high, gap 0.6; strip height 0.14 of cap
  height; the strip always runs the full width of the word.
- **Clear space and size.** Clear space all round = one sprocket row. Minimum wordmark width
  28 mm print, 120 px screen; monogram 6 mm or 16 px.
- **Colour versions.** Black on paper (default). Lemon Yellow on Black (wall, dark surfaces).
  Naples Yellow on Deep Slate Green (corporate). One-colour black. Never in Peach Red.
- **Never.** Outline, shadow, gradient, 3D, rotation, a photo behind the mark, another typeface,
  sentence case inside the mark, camera clip-art. The strip is the camera.
- **Trade mark.** The words plus the stylised strip can be filed as a device mark; the strip and
  monogram are what make a common phrase ownable.

## 5. Styling

- Layout: edge-to-edge grounds, generous margins, one yellow strip along one edge of every
  surface (bottom of cards and the wall; top of documents). The strip is the recurring motif;
  it is never decorative anywhere else.
- Photography: guests' frames shown as they are, developed look included; never filtered to
  the palette, never cropped square unless the surface demands it; a thin Naples Yellow or Black
  frame, never a drop shadow.
- Corners: 6 px on screen, square in print. Rules: 1 px Neutral Gray on screen, 0.3 mm Raw
  Sienna in print.
- Icons: thin stroke, black, one weight; no illustration style, no emoji.
- Motion (product and video): the wind-on click, the strip advancing one frame, the reveal as a
  frame "developing" from Naples Yellow to the photo. One move per surface.

## 6. Voice

Speaks like a good MC: short, warm, a little brisk. Playful and premium, never calm, never cute.

- Vocabulary: frames (not photos when the mechanic matters), the roll, the wall, the reveal,
  before dessert, everyone. Avoid: app, upload, content, UGC, snap (a competitor's word).
- Lines: "Everyone's in the picture." · "Scan. Shoot. See it before dessert." · "No previews,
  no retakes, no one left out." · "The whole room's view of the night." · "See the night from
  every seat."
- MC line: "Scan the Roll Call card on your table. Everyone gets a few shots. You'll see them on
  the wall before dessert." Mandarin: 点名.
- Corporate register: the same voice with the jokes turned down one notch: "Scan. Shoot. See it
  on the wall tonight. No app, no account. Photos stay private to this event and are deleted
  after it."

## 7. Applications (boards 05)

A6 table card (wedding, cream; corporate, slate green), live wall 16:9 with the camera QR only
(never a PIN, PRD ADMIN-010), slideshow end card, Instagram 1:1 reveal post, quote and invoice
header, email signature, WhatsApp Business profile, kit box label, MC script card. Templates
follow the final logo drawing.

## 8. Sources

- *A Dictionary of Colour Combinations*, Sanzo Wada, Seigensha Art; dataset: Matt DesLauriers,
  `dictionary-of-colour-combinations` 1.0.1 on npm (fork of Dain M. Blodorn Kim's data), read
  9 Dec 2026. Combinations 298, 325, 340.
- Product facts: `docs/PRD.md` (ADMIN-010 live wall and QR, UPLOAD-001/009 offline queue and
  sweep, CAMERA-008 metadata stripping, GALLERY-002 PIN, PRIVACY-003 deletion).
- Round-1 and round-2 naming work and registry look-ups: `../BRAND-PACK.md`, `../../../decisions/D-001.md`.
