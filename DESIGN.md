# Wapas design system (V1)

Personality: **quick, warm, practical. Not corporate, not cute.** Phone first. Light theme only in V1.

> The full visual direction (exact screen layouts) is still open. Phase 2 runs `design-shotgun` on the feed and item page, and phase 4 on the post form. When a direction is picked, record it at the bottom of this file under "Chosen direction" and keep the tokens below unless the founder changes them.

## Colour tokens

| Token | Hex | Use |
|---|---|---|
| `teal` | `#0F5E54` | Brand colour. Header, links, primary text accents, poster background |
| `lime` | `#C8F04A` | The "tag". Main action button (＋ I found something, Post), block labels on cards. **Fill only, never text on paper** |
| `ink` | `#13201D` | Body text; text on lime |
| `paper` | `#F7F6F1` | Page background |
| `stone` | `#5B6B67` | Secondary text, timestamps, hints |
| `white` | `#FFFFFF` | Cards, sheets, inputs |
| `alert` | `#B3261E` | Errors, report actions, "theft? go to security" note |
| `line` | `#E3E1D9` | Borders and dividers |
| `teal-deep` | `#0A453E` | Pressed and hover state of teal fills |
| `teal-soft` | `#E4EFEB` | Tint behind active nav items, status pills, icon circles, hover on secondary buttons. Teal text sits on it |
| `lime-deep` | `#B6E02F` | Hover state of the lime action. Still fill only |
| `paper-deep` | `#EEECE4` | Image and skeleton placeholders, footer band |
| `alert-soft` | `#FBECEA` | Panel behind the "stolen? go to security" note |

Checked contrast (WCAG): ink on paper 15.5 · teal on paper 7.1 · stone on paper 5.2 · ink on lime 12.8 · white on teal 7.6 · **lime on paper 1.2 (fails, so lime is never text)**.

Define these once as theme tokens in the global CSS and use only the tokens. No other colours without updating this file.

**Never use:** orange or yellow (LPU's colours), navy, indigo or violet (every rival uses them), gradients, the LPU logo or crest.

## Type

| Role | Font | Weight | Size (phone) |
|---|---|---|---|
| Display / headings | Bricolage Grotesque | 700 | 28 / 22 / 18 px |
| Body, labels, buttons | Atkinson Hyperlegible | 400 / 700 | 16 px body, 14 px small, never below 13 px |
| Numbers that matter ("41 seconds", return count) | Bricolage Grotesque | 700 | 32 px+ |

Load both from Google Fonts with the framework's font loader (self-hosted at build, no runtime request). Lowercase wordmark: "wapas".

## Shape and spacing

- Spacing scale: 4, 8, 12, 16, 24, 32, 48 px. Screen side padding 16 px.
- Radius: 16 px cards and sheets (`rounded-card`), 10 px inner pieces like thumbnails and skeleton bones (`rounded-inner`), 999 px chips and the main button.
- Touch targets at least 44 × 44 px. Chips at least 40 px tall.
- Flat: no gradients. Shadows only for things that float or respond: sheets, the bottom bar's lime button (`shadow-fab`), and a soft lift on cards when hovered with a mouse (`shadow-lift`). Resting cards stay flat.

## Components

- **Main button (lime pill):** lime fill, ink text, bold, full width on forms. One per screen.
- **Secondary button:** white fill, teal 1.5 px border, teal text.
- **Chip (block, category):** white, `line` border; selected = teal fill, white text. Categories: one horizontal scroll row.
- **Place picker:** one search field ("Block number, Library, Hostel…") with a few chips under it (recent places, then what fits the search) and "Somewhere else", where the finder types the spot. Once picked it folds to one chip and "Change". Home filters blocks with one dropdown.
- **What is it?:** a short text field in the finder's words, with the category chips under it as quick picks. The category is guessed from the words unless a chip is tapped.
- **Home search:** one rounded search field above the filters ("Search: bottle, charger, jacket…"). It looks in the finder's words, the typed spot and the category, and keeps the block and category filters.
- **Item card:** photo (4:3, rounded top), lime tag label in a corner showing the block ("Block 34"), category, "2 h ago", status line ("With the finder" / "At Block 34 security post" / "Left where found"). ID cards: icon instead of photo + "Photo hidden to protect the owner".
- **Bottom bar:** Found · **＋ I found something** (centre, larger lime circle) · Lost something? · Me. Bell (inbox) top right with unread dot.
- **No footer.** The pages about Wapas (How it works · Safety · Looking for · Returners · About · Privacy · Terms) are one row of plain links at the end of Me, then the independence line in stone: "Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University." The line is also on About, Privacy, Terms and the desk posters.
- **Empty state:** never a dead end. Show the block's desk and one action ("Tell me when something turns up" / "Post it in a minute").
- **Timer line (F-2):** "Posted in **41 seconds**. Thank you, Aman." Big number in Bricolage.

## Logo

Concept: a luggage tag whose string hole is a curved back-arrow, in teal, next to the lowercase wordmark. **Not final** (needs a vector redraw and trademark check). In V1 use the wordmark "wapas" in Bricolage Grotesque 700, teal, plus a simple tag icon you draw as SVG.

## Imagery and icons

- Real, slightly worn everyday student items in daylight. No faces, no stock people.
- One icon set, outline style, 1.5–2 px stroke (pick one library in phase 1 and stick to it).

## Voice in the interface

- Short, warm, practical. Second person. Praise, never shame or guilt.
- Good: "Found it? Post it." · "Takes about a minute." · "Thank you, Aman." · "Nothing here yet. Found something? Post it in a minute."
- Never: "official", "LPU's lost and found", fake urgency ("Hurry!"), guilt ("Don't be that person"), inflated numbers.

## Chosen direction

**Feed and item page: Direction A, "photo cards"** (picked by the founder, 4 Nov 2026, phase 02). gstack's `design-shotgun` wasn't installed, so two directions were built with `frontend-design` and compared as screenshots at 390 × 844 (A: photo cards; B: compact shelf rows, not chosen).

- **The tag is the one bold element.** The block label is a lime luggage tag: pointed left edge, a small ink "string hole", ink text in Bricolage 700. Everything around it stays quiet (white cards, `line` borders, teal status line).
- **Feed:** one card per row, full-width 4:3 thumbnail with the tag pinned top-left and tilted -3°, then category (Bricolage 22), time ago right-aligned in stone, and the status line in teal with an outline icon (hand = with the finder, shield = at a desk, pin = left where found).
- **Item page:** full photo runs edge to edge (no side padding) with the larger tag on its bottom-left edge; then the category as the page title, block + spot and "Found 2 hours ago" with icons, and a "Where it is now" section (desk card for items at a desk).
- **ID cards:** grey 4:3 panel with an icon and "Photo hidden to protect the owner", tag shown above the title instead of on a photo.
- **One lime action per screen:** the bottom bar's centre button. In-page actions (Post a found item, Share on WhatsApp) use the secondary white/teal button.

**Post form (F-1, F-2): follows Direction A** (phase 04, 6 Nov 2026; `design-shotgun` unavailable, built with `frontend-design`, no separate founder pick).

- **The live timer is the one bold idea.** A small white pill with a stopwatch icon and the real running time ("0:12") sits beside the title on both steps; F-2 repeats the same number large in teal Bricolage ("Posted in 41 seconds.").
- **Step 1:** a 4:5 ink viewfinder with rounded corners, a lime shutter in an ink ring (centre), "Use gallery" left, "Keep last" right on a retake, "It's an ID card" link below. Camera blocked: lime "Take a photo" and outline "Choose from gallery" inside the viewfinder.
- **Step 2:** photo thumbnail with the lime block tag, then chips (block, category with icons; selected = teal fill), "What did you do with it?" as three bordered rows with icon circles, the hidden detail in a white card with dashed suggestion chips. The lime Post pill sticks above the bottom bar, grey when disabled, with a "Still needed: …" line.
- **Valuable nudge:** solid teal box, white text, naming the desk and hours.

**Redesign, Dec 2026** (branch `redesign/ui-ux-overhaul`). Keeps Direction A and every brand rule; adds a desktop layout, tints and motion.

- **Desktop shell:** from 1024 px the bottom bar hides and the sticky header carries the nav (Found items, Lost something?, Desks, How it works), the bell, Me and the lime "I found something". Below 1024 px nothing moves. Pages stay in a 36 rem reading column unless their root has `data-wide` (home, item page, desks index).
- **Home (simplified Dec 13):** only what someone needs to find their thing: the title "Found on campus", one line "Lost something? Check here first.", the real return count, the two filter rows and the items (1, 2 or 3 columns). Posting and "Lost something?" stay in the bottom bar and header, so the home page doesn't repeat them. An empty feed is one small card with "See desks" and "Post a found item", not a list of every desk.
- **Test mode:** while `NEXT_PUBLIC_WAPAS_TEST_MODE` isn't `off`, a thin ink strip above the header says "Test mode: no sign-in needed. Items marked SAMPLE are made up." Demo photos carry a SAMPLE tag in the top-left corner.
- **Item page:** two columns on desktop (photo sticky on the left), facts as pills, "Where it is now" as its own card, the theft note on `alert-soft`.
- **Filters:** chips carry category icons; on phones the row fades at its edge so people see it scrolls.
- **Motion and speed:** a thin teal progress bar after 150 ms on any in-app link; tabs pulse while their page loads; photos fade in over a `paper-deep` placeholder; skeletons slide out and content slides in with React view transitions. All of it is off under reduced motion.

