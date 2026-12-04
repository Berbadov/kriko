# Design

The decisions behind the desk app and the extension. The code enforces the
rules; this page says why they exist.

## Colour

One palette of names; every screen paints through the theme. Raw colour lives
only in the theme module.

| Role | Value | Use |
|---|---|---|
| Ground (light) | `#F5F5F3` | Page behind cards |
| Sheet | white | Cards, inputs |
| Ink | `#101418` | Text on light |
| Brand | navy `#0B1020`, sky `#5AA9F7` on dark | Primary press, links, sources, chart, pixel ramp |
| Attention | amber | Recalled/Serious, Known issues outline, a price that rose, unread count, focus ring |
| Positive | green | A price that fell, or "No reports" — never a button or decoration |

Amber never fills a primary button, selected row, card, chip, or heading. A
selected row is a neutral grey tint. A status is a **word and an icon on a
pill**; colour never carries it alone. The word stays "No reports", never "Safe".
The reader chooses Light, Dark, or System.

**Two edges.** A hairline separates rows inside one surface. A surface boundary
(rail against page, panel against ground, header against body) needs `EDGE`, or
the window loses its shape. An active rule uses `EDGE_STRONG`; inputs use
`EDGE_CONTROL` for 3:1.

## Type

**Newsreader 600** sets page titles, product names, verdict titles, and section
headings. **Inter 500/600/700** sets body, labels, buttons, prices, and
navigation. Titles stay upright in the app and extension; italic belongs to the
website. Display tracking is −0.02em, body is zero, prices and counts are
tabular. System monospace is for code and logs only, never a label, source host,
or price. Three ink names (`--ink`, `--ink-2`, `--ink-3`) keep measured contrast
in both themes. No all-caps labels.

## Shape and space

One 4px scale: 4, 8, 12, 16, 24, 32. A screen names a step; it never invents a
pixel value. A button is 34px, a pill 30, a status badge 23. A card has one
inset. Radii are `8` small marks, `10` inputs, `12` cards, `16` sheets and
popovers, `999` pills, and `0` pixel art. A control group uses one shape: pills
**or** a segmented rectangle, never both.

## Motion

One setting: Calm, Standard, Vivid (distance and speed). **Reduce motion** is a
separate switch that stops animation and outranks the profile.

All motion is one-shot. Only five work indicators loop: progress bar, status
ripple, live meter, spinner, agent mark. A window not in front does not animate.
No click ripple: a control shows its own press and hover state. A page change
slides in the rail's direction; sections rise in order and settle. Cylinder
status shows one fixed line, old text leaving upward, and never replays. An
answer settles block by block in under a second; the sky parallaxes on scroll,
drifts once, then stops.

## Chat

Three parts: thread rail, conversation, composer. The empty state is the agent
mark, one greeting, and prompt buttons that fill the composer. A reader turn is
right, an agent turn is left with its mark and name.

| Element | Rule |
|---|---|
| Live phase | One line: Thinking, Searching, Reading, Writing, Citing |
| Answer | Markdown; a table is a table; an unclosed construct stays literal |
| Selection | One selection across the whole transcript |
| Measure | Answer has a maximum width; transcript scrolls between header and composer |
| Composer | Multi-line; Send lights on text; Stop replaces it while running |

**Product cards.** A turn that read the catalog may return products. The card
shows the catalog's own name, recorded identity, and risk count, with **Open**
(Browse), **Add to Compare**, and **Read again** (a saved reading of the catalog
at that moment). Cards come from the turn's `products` list, never the prose.

## Navigation

A labelled left rail, grouped by hairlines; New chat is the one filled button.
Check holds Ask, Compare, Queue, History; Procure holds Procurement, Prices;
Library holds Catalogs, Sites, For you; Settings sits at the foot with an update
dot. Active place: 2px brand marker plus neutral tint. A 40px strip holds the
agent pill, usage pill, queue state, and window buttons. Below 900px the rail
keeps icons and drops words. Shortcuts: `Ctrl+1..4`, `Ctrl+,`, `Ctrl+K`.
Working pages share a 104px sky band: breadcrumb, compact title, one line of
description. Counts and badges are pills.

## Sources and claims

A source row is a site mark, host, page title, and trust mark; the whole row
opens the page. The engine fetches the site's own icon, checks the address, and
caches it for 30 days; with no icon, the app draws a generated mark. A claim chip
is one mark and one site name: press, focus, or hover opens the exact quote, site
kind, and a page link. The card holds the quote the engine checked, never a
rewrite; no quote says so.

| Trust mark | Means |
|---|---|
| Check | The source backs the statement |
| Bang | The source disputes it |
| Queue | No record |

The mark is a three-bar tier meter (3 trusted, 2 neutral, 1 low), never a
colour ball. A source the engine cannot place draws no mark. A disputing source
gets a dashed chip.

## Progress

An agent run is four numbered pixel tiles — Find, Search, Read, Check — on a
dashed cell line. Done tiles light in their own sky tone; the current tile has a
pixel caret and fills the line behind it. Waiting: all unlit. Paused: current
tile neutral. Done: all main colour. Narrow places drop labels. The app takes the
step from the engine's progress in equal quarters; the extension reads the run's
own log and shows reached stages, never a share. Stepless work (a download) is a
pixel-cell bar with the percent on a pill.

## Compare

Slot cards carry ordinal, product, catalog, site marks, source count,
change/clear, reorder. Rows group into **Specs**, **Evidence**, **Availability**;
every cell shows value and trust mark, and **Differences only** hides agreement.
Sources are chips under the finding: quote from the chip, page from the quote.
The head stays over the rows, the attribute column left, wide columns wrap into
two bands — no sideways scroll.

## Local model store

One card: search, filters (Installed, Fits this machine, Small, All), sort (Name,
Size). A model is a full-width row: name, parameter count, disk size,
quantisation, at most two chips. One primary action at the right (Download, Use,
In use); **Open in library** and **Remove** stay quiet, and Remove takes two
presses. A size picker appears only when it changes Download.

## Extension

Panel and options share the palette and motion. The app stages the files and
shows the manual steps; it never claims to have installed anything, and status
turns Connected only after the extension reaches the engine.

## Enforced by code

- Raw colour only in the theme module.
- Loops only in the five work indicators.
- Links only for `http`, `https`, `mailto`: a markdown answer is model output.
- One motion decision per frame, from the reader setting and window state.
- Every card has a header glyph and reads the shared card header.
- Zero em dashes and zero informal phrases in extension text.
