# Use Kriko

Installed catalogs answer locally. New research uses the agent you selected and
its account. Nothing needs a Kriko server or an account.

## First run

1. Install the extension (see the [README](../README.md#install-the-extension)).
2. **Settings → Catalogs → Update catalogs.**
3. Allow listing sites under **Sites**, or enable **Read all product pages**.
4. Press the toolbar button or **Alt + K** on a product page.

For the desktop app, install the latest release. **Settings → Connections → Set
up Kriko** walks through agent, catalog, and extension. Then ask one product
question and check that a source comes back.

## Ask

Describe the product, exact variant, market, and constraints. Continue in the
same conversation when correcting a year, budget, or preference; the latest
correction wins.

| You give | Kriko does |
|---|---|
| A product and question | Researches, reads pages, answers with numbered sources |
| Up to five public URLs | Compares those pages (HTML or text-bearing PDF) |
| A file (≤ 12 KB) | Reads text, Markdown, CSV, JSON, logs into the request |
| A later correction | Keeps the conversation and the saved memory in step |

The activity trail shows every search and page-read outcome. Search snippets are
leads; fetched excerpts are evidence. A citation check verifies provenance, and a
review checks claims against the excerpts. An unverified answer says so — the
review is fallible, so open quotations for important decisions.

## Read a result

A saved product shows problems, every supporting quotation, conditional
applicability, assumptions, coverage, and specifications. The saved date is when
the check ran; prices and stock may need a fresh pass. **No sourced problems is
not proof of no risks.**

**Stop** cancels a job and keeps useful partial text. A provider failure is shown
with the question instead of disappearing.

## Compare

Add up to four saved checks from product cards, product pages, or History.
Inspect each column's coverage and variant before reading a gap as a difference.
**Differences only** hides agreements. Spec values keep their source and quote;
`2 kg` and `2000 g` compare equally.

## Browser and Queue

The extension panel shows installed knowledge or offers research for a new
product. **Queue** manages several checks; concurrency is set in Settings. Long
work is a job, not a request: it survives the window closing, and an interrupted
job is marked as such.

## Catalogs

**Library → Catalogs:**

- **Find release catalogs** — available knowledge and updates.
- **Import .kpack** — install from disk.
- **Update catalogs** — follow the release index.
- **File saved Quick Looks** — add supported research to drafts.
- **Research draft** — ask the selected agent for a category.

A draft is data only. Review it before **Install**. Installed catalogs can be
disabled or rolled back where a revision exists.

## Buying help

Open **For you** and say how you use what you buy, your budget, must-haves,
avoidances, and priorities. Every question carries it. Any field can stay empty.

On a product page the panel adds:

| Feature | What it shows |
|---|---|
| Price | Today's price against what Kriko has seen, and unsupported discounts |
| Watch this price | A target, a toolbar mark and a panel card when it drops |
| How it fits you | Fit from your own words |
| Listing check | Seller, discounted-rating caveat, and claims the page does not back |
| I bought this | Starts the ledger; a later card asks whether it held up |

**Compare → Decide for me** ranks the products, names one, and says what would
change the pick. On a cart or payment page Kriko flags a different item, a
cheaper seen shop, a scam-style payment request, or missing return terms.

The optional relay in `server/` watches prices while the computer is off. It
holds sealed copies of profile, purchases, and watches and cannot read them; it
is told a page only for a watch you turn on in the cloud.

## Privacy switches

| Switch | Default | Sends |
|---|---|---|
| **Share my product queries** (About) | off | The resolved brand+model, `hit`/`miss`, report id and kind. No link, title, time, or device id |
| **Count me as using Kriko** (Usage) | off | A random install id and the app version, once a day |
| **Logs** (Data and updates) | local | Never leaves the machine; keys and personal words stripped |

Backup exports saved work, settings, revisions and drafts; keys are excluded.
Restoring replaces saved state after a restart and keeps the previous database.

## Use Kriko in another chat

**Settings → Connections → Use Kriko in another chat** shows the exact MCP config
for a chat app or editor, and writes it where the file is known. `lookup`,
`get_subject`, and `list_subjects` read installed catalogs for free with each
claim's page and quote. `chat_turn` runs a buying turn and writes nothing.

For a URL-only client: `kriko-sidecar --mcp --mcp-http` serves the same tools at
`http://127.0.0.1:8788/mcp`, on this computer only.

## Development

`tools/gate.sh` before every push. A skipped native check is incomplete.
Benchmarks and the release record live in `benchmarks/` and `CHANGELOG.md`.
