# Kriko for the browser

[![version](https://img.shields.io/badge/version-0.6.0-1F3A63?style=flat-square&labelColor=0B1020)](../CHANGELOG.md)
[![browsers](https://img.shields.io/badge/Chrome%20%C2%B7%20Edge%20%C2%B7%20Firefox-MV3-1F3A63?style=flat-square&labelColor=0B1020)](#install)
[![license](https://img.shields.io/badge/license-MIT-1F3A63?style=flat-square&labelColor=0B1020)](../LICENSE)

Kriko answers one question about the product in the tab you are looking at:
**what is known to go wrong with this exact one**. It reads the listing, searches
the open web for reports, and puts the source under every finding. The panel is
one click away on any product page, and the answer never leaves the browser to
be stored: it is written for you, once, and then it is yours.

The extension is the same engine as the phone app (`../src/engine`), with
browser storage, page reading, routing and UI around it. Nothing is copied from
the phone app's source; it is imported.

<p align="center">
  <img src=".qa/22-hover-answer.png" width="560" alt="The floating panel over a product page, with an answer and its sources.">
  <br>
  <sub>The floating panel after a check. Drag it, resize it, snap it to an edge, or minimise it to a K bubble.</sub>
</p>

## Install

Requires **Bun 1.4.5** and **Node 24**. The extension is its own package; run each
command inside `extension/`.

```bash
cd extension
bun install

bun run dev               # Chrome, with hot reload
bun run dev:firefox       # Firefox, with hot reload
```

Then load the build:

- **Chrome and Edge:** open `chrome://extensions` (or `edge://extensions`), turn
  on **Developer mode**, click **Load unpacked**, and choose
  `extension/.output/chrome-mv3`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, click **Load
  Temporary Add-on**, and pick `extension/.output/firefox-mv3/manifest.json`.
  A temporary add-on is removed when Firefox closes; a permanent install needs a
  signed build (`bun run zip:firefox`).

Press the toolbar button or **Alt+K** on any product page. The first run asks
for a language, a currency and an AI route, then you are in.

## What it does

Open a product page in a supported shop and Kriko reads it locally: JSON-LD
`Product`/`Offer`, OpenGraph, or a product-looking price and title. A card
offers three actions on that exact product: **Check**, watch the **price**, and
add it to **Compare**. The same page, and any page you ask it to, can be read
into the composer. You can also type a product name, a model number or a link
at any time.

| Feature | What it does |
|---|---|
| **Check** | One question to the route you chose, streamed into the panel with every search and page read shown while it happens. Every finding carries a numbered source, and the list opens a sheet with the page behind it. |
| **K beside a product name** | On the curated retailer pages, and on any site once the any-site switch is on, a small K appears beside each product name: the title on a product page, or the name on every card of a listing. One press opens the panel with a check of that exact product already in the composer, and saves it to **Remembered products**. A product you already saved starts filled in, and a repeat press never saves it twice. |
| **A cap and a mutation budget** | The K caps itself at 60 buttons per page and follows the cards that arrive later, during infinite scroll. Each button is a shadow host inserted after the card, so the page's own layout is untouched. |
| **Catalog** | 328 products in 33 categories, bundled with the extension. Search by name, brand or model, open a product's sourced findings, and ask Kriko about it. A category's file is parsed only when it is opened. |
| **Compare** | A shortlist of up to three products. The compare window opens at the panel's width and grows to a three-column layout, with a verdict. |
| **Price watches** | One watch per product, checked in the background on that product's own interval (an hourly alarm runs the checks that are due). A **notification** is optional and only asked for when you turn it on. |
| **Vault** | Purchases and receipts with a name, a note, a price and an optional photo. Everything stays on this device. |
| **History** | Every check is a thread you can reopen, rename by its first question, or delete. |
| **Priorities and source rules** | Two screens that hold how you want answers ranked and which sources to boost or block. On this branch they are local settings; the engine does not read them yet. |
| **Hover panel** | A floating panel over the page: drag it by the header, resize it from any edge, snap it to a corner, minimise it to a K bubble, and it remembers its place per viewport. **Esc** minimises it. Pages that refuse injection fall back to the side panel. |
| **Side panel** | Chrome and Edge open the side panel when the floating panel is off or the page refuses injection. Firefox uses its sidebar. |
| **Turkish or English** | The chrome, the context menu, the pill and the K follow the extension language. The answer-side labels follow the language the answer was written in. |
| **Three palettes** | Light, dark or system, with solid, subtle or glass transparency for the floating panel. |

## The AI routes

The **answer route** chooses the model. The **search** chooses the evidence.
They are set separately, under **Settings → AI source**.

| Route | Model runs on | Search beside it | Notes |
|---|---|---|---|
| **Kriko free** | Kriko's gateway | Kriko search, or your own search key | No account. A device session is created on first run, and the panel shows the free budget left beside the composer (the free tier is cost-based: $0.10 per reader per day, roughly 25 questions, with Compare counting as two). Signing in with Google shares quota with the phone. |
| **Chrome built-in AI** | Chrome's Prompt API, on this device | Kriko, or a search key | Chrome only. The model has no tool calling, so Kriko searches and reads the pages first and the model answers in one pass over that evidence. |
| **Your own key** | The provider you choose | Tavily, Brave, Linkup, Exa, or Kriko | OpenAI, OpenRouter, DeepSeek, Groq, NVIDIA, Mistral, Google AI Studio and Anthropic, plus local servers: Ollama, LM Studio and llama.cpp on this machine. The key goes only to that provider's endpoint, and the host permission for an optional endpoint is requested when you use it, not at install. |
| **Local agent** | An AI agent already installed on your computer | As configured | See [Local agents](#local-agents). |
| **Web AI page** | The chat page you are signed in to | As configured | See [Local agents](#local-agents). |

Consumer chat subscriptions are not used as a route.

## Search

Kriko search is the default. A **Tavily, Brave, Linkup or Exa** key replaces it,
whatever the answer route is. A **backup** provider is tried once, with the same
query, when the primary errors or returns nothing.

**Kriko Magnet** is an on-device search. A local service on this machine
answers the query from its own index, and the extension looks for it on
`http://127.0.0.1:8000` by default. With Magnet on, a query can stay on the
machine: no key, no hosted search. The optional **query log** is off unless you
turn it on. A hosted Magnet address must use `https://`; a plain `http://`
address is accepted only for this machine.

## Local agents

If you already have a coding agent installed, Kriko can hand the turn to it
instead of an API. Three are supported, and each runs in a read-only mode:

| Agent | Command |
|---|---|
| **Claude Code** | `claude` |
| **Codex CLI** | `codex` |
| **Mistral Vibe** | `vibe` |

The bridge is a small **native messaging host** in `native-host/`. It is a Node
program that the browser starts, and that starts the agent you picked. It is
not a server in the cloud and it needs no key: the agent you already pay for is
the model.

Connecting is one click and one double-click. Open **Settings → AI source**, pick
the agent route and press **Connect agents**. The extension downloads a single
installer (`kriko-connect.cmd`, `.command` or `.sh`) that already contains its
own extension id and the host files. Run it once: it needs Node.js 20 or newer,
asks for no admin rights, installs the host under `~/.kriko/agent-host` and
registers it for every Chromium browser and Firefox it finds. The panel notices
the host by itself and lists the agents it found. **Remove the helper** downloads
the matching uninstaller.

The background service worker owns the native connection, so the side panel and
the floating panel both use it, and only the extension's own pages can ask.

```bash
# from extension/
node native-host/cli.mjs detect        # which agents this machine has
```

An advanced fallback remains for a browser that cannot load the host:
`node native-host/cli.mjs pair <id>` and `serve` expose the same bridge over
`http://127.0.0.1:8787` with a token (`serverUrl` in the agent settings).

The **web AI page** route does not need any of this. It opens the chat page you
choose (Gemini, claude.ai, chatgpt.com) in a tab and drives it in the page, so
the answer comes from the subscription you are signed in to.

## What leaves the browser, and when

The extension is a client, not a second server. It keeps settings, history,
watches, the vault and the catalog cache in the browser
(`chrome.storage.local` and IndexedDB), and sends a request only when you act.

- A **check** sends your question and the product it is about to the route you
  chose, and the search to the search provider you chose. A page read sends the
  page you asked it to read to that provider to be read. Nothing else goes.
- **Kriko free** talks only to Kriko's gateway (`https://api.kriko.cc/*`); your
  own key talks only to the provider whose key it is.
- The **retailer nudge** and the **K** run locally. They read JSON-LD, meta tags
  and the page's text in the tab, make no network request, and store no page
  text or URL. The press on a K saves the product's name, address, host and
  price in this browser's IndexedDB, beside your other remembered products.- **Telemetry** is off by default. When you turn it on, it reuses the phone's
  event shapes. Page content and URLs are included only after a second,
  explicit content consent.
- No plan, no subscription, and no ads on web pages. A sponsor slot renders only
  when a publisher id is set, never for the product being discussed, and never
  feeds the ranking.

The decisions behind all of this, in order, are in
[ARCHITECTURE.md § Decisions](ARCHITECTURE.md#decisions). The permissions, and
why each one exists, are in
[ARCHITECTURE.md § Permissions](ARCHITECTURE.md#permissions).

## Build, test and ship

| Command | What it does |
|---|---|
| `bun run build` | Chrome build to `.output/chrome-mv3`. A store-build guard runs first. |
| `bun run build:edge` | Edge build. Edge has no side panel here, so the floating panel is the surface and a popup window is the fallback. |
| `bun run build:firefox` | Firefox build (MV3, sidebar). |
| `bun run build:all` | All three. |
| `bun run zip` / `zip:edge` / `zip:firefox` / `zip:all` | Store zips beside each build. |
| `bun run typecheck` | `tsc --noEmit`. |
| `bun run lint` | `eslint .`. |
| `bun run test` | `vitest run`: the offline suite on jsdom and fake IndexedDB. No keys, no browser. |
| `bun run test:watch` | The same suite in watch mode. |
| `bun run qa` | The Playwright QA surface against a real Chromium profile and a built extension. |
| `bun run build:dev-seed` | A local test build from generated secrets. Every store build and zip refuses while the generated source or its marker exists. |

The version in `wxt.config.ts` and `package.json` is `0.6.0`. The store builds
set a source in the manifest, and the QA scripts record what they saw in
`.qa/`.

## Where the code is

```text
extension/
  entrypoints/
    background.ts            alarms, badge, compare window, injection, the K's hand-off
    sidepanel/               the main app, App.tsx and the views
    panel/                   the same app as the floating panel's iframe (panel.html)
    compare/                 the growing compare popup
    retailer.content.ts      product detection, the pill, the K buttons
    hover-panel.ts           the floating panel host: drag, resize, bubble, bounds
  src/
    engine-bridge/           runTurn wiring, per-route adapters, gateway session
    providers/               route + provider types, the adapters, the agent client
    search/                  Tavily, Brave, Linkup, Exa, Kriko, Magnet
    magnet/                  the on-device Magnet client (health, search, hosted)
    account/                 the optional Magnet token sign-in
    page/                    product detection, the K, the page reader, retailer hosts
    compare/ prices/ catalog/ local data the panel reads
    storage/                 settings, IndexedDB, threads, vault, remembered products
    ui/                      the panel's views, in the phone's type and palette
  native-host/               the local agent bridge: host, runner, server, installers
  tests/                     vitest suite and its fixtures
  tools/                     build guard, QA scripts, the contrast audit
```

## Docs

| Document | For |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Every decision: routes, storage, permissions, the hover panel, the K, the agent bridge, Magnet. |
| [../README.md](../README.md) | The whole product: the extension and the phone app side by side. |
| [../CHANGELOG.md](../CHANGELOG.md) | Released changes. |

## License

[MIT](../LICENSE).
