# Kriko extension architecture

A standalone browser extension that answers "what is known to go wrong with this
exact product" from real sources, without leaving the browser. Chrome hosts the
main app in its side panel and Firefox in its sidebar; all three targets have the
floating panel, and Edge falls back to a popup window. One WXT + React DOM +
TypeScript build per target.

The extension is a client, not a second server. It imports the shared engine in
`../src/engine` and the price reader in `../shared` unchanged, and adds
browser-native storage, routing, page reading, alerting and UI around them.

```text
sidepanel (React) ── runTurn() ── engine (src/engine)
       │                             ├── complete()  adapter per AI route
       │                             ├── search()    search adapter
       │                             └── fetch()     page reader adapter
       │
       ├── chrome.storage.local: settings, keys, session, quota snapshot
       └── IndexedDB "kriko": threads, price watches, vault, catalog cache,
                              AsyncStorage-compatible key/value shim

background (service worker)       content script (retailer pages)
├── seller nudge badge            ├── local Product/Offer detection
├── chrome.alarms hourly due checks  ├── Shadow DOM "Kriko ile kontrol et" pill
├── chrome.notifications          └── no network calls by detection
├── compare window growth
├── page read injection
└── optional-site registration
```

## Decisions

1. **WXT 0.21.x, separate package.** `extension/package.json`, own
   `tsconfig.json`, `vitest.config.ts`, `wxt.config.ts`. The engine and `shared/`
   sit one level up and are imported as source; there is no copied engine.
   `resolve.dedupe` in both Vite configs and the `react` paths in `tsconfig.json`
   keep the shared `src/i18n.ts` on the extension's own React, and
   `types/react-native.d.ts` supplies the two style types `src/theme/tokens.ts`
   uses.
2. **The turn runs in the side panel, not the service worker.** `runTurn` streams
   through callbacks and the engine's transport prefers `XMLHttpRequest`, which a
   MV3 service worker does not have. The background owns only alarms, windows,
   badges, notifications and tab injection.
3. **Five AI routes, no subscriptions.** "Kriko free" (hosted gateway), Chrome
   built-in AI (Prompt API, Chrome only, on-device), the user's own keys and
   local runtimes, an installed CLI agent through the native host, and an
   experimental web-chat page. Keys live in `chrome.storage.local`, are sent
   only to the chosen provider, and are never logged.
4. **Search is independent of the answer route.** Kriko search, or a Tavily,
   Brave, Linkup or Exa key. Chrome built-in AI can answer over evidence, but it
   still needs search access (Kriko or a search key).
5. **One storage vocabulary.** `chrome.storage.local` for small, synchronous-ish
   settings and session; IndexedDB for append-heavy or binary data. The
   AsyncStorage shim (`src/storage/async-storage.ts`) is aliased for
   `@react-native-async-storage/async-storage`, so an engine module that imports
   the package runs on IndexedDB unchanged.
6. **Compare grows from panel width.** The background creates a `popup` window at
   the panel's width and steps it to the target width over ~280 ms with
   `chrome.windows.update`; the page staggers its columns with CSS. The target is
   anchored to the right edge of the reported work area. The Playwright QA surface
   reports a 500 px work area, so the sampled growth there is 420 → 500 px; the
   pure plan test covers 420 → 980 px on a 1440 px work area. Stepped updates were
   kept: no content flash and no visible jank in the recorded frames.
7. **Free quota is cost-based.** The gateway free tier is $0.10 per user per day
   (~25 questions; Compare = 2, a screen read = 1) and $1 per day globally. The
   server returns the estimate in `X-Kriko-Quota-Remaining` /
   `X-Kriko-Quota-Limit` and in the account body; the panel shows it next to the
   composer.
8. **Nothing leaves the browser without a request.** Settings, history, watches,
   vault and catalog cache are local. Telemetry is off by default and reuses the
   engine's event shapes; page content/URLs are only included with a second,
   explicit content consent.
9. **No comments in code unless the file needs a module-level rationale.**
   Formatting and naming follow the rest of the repository.

## Neutrality

Internal rules; no user-facing pledge copy.

- Ad data lives in `src/ads/` with no import path into the engine bridge
  (`src/engine/*`), turn builder, prompt, history or source list. A structural
  test fails if `src/ads/**` imports engine/chat/history modules or if
  `src/engine/**` imports ads.
- A sponsor is only eligible when the current answer has a known category or
  brand and no brand/category overlap with the ad's own text and domain. Unknown
  context shows nothing.
- Outbound links pass the engine's `cleanOutboundUrl()` (`src/engine/outboundUrl.ts`):
  `utm_*`, affiliate and partner identifiers are stripped, and known redirect
  wrappers are unwrapped before a link reaches the DOM. The extension's network
  names (`awc`, `ref`, `awinaffid`, `awinmid`, `awinid`, `cj_aid`, `cj_pid`,
  `pe_cid`, `sc_cid`, `zanpid`) live in the engine's tracking list rather than in
  an extension-local copy.
- Source ranking and selection take no advertiser input. The ad slot is rendered
  after the turn, from data the turn never sees.

## Ads and affiliate links

The free plan is ad-supported; every other route is not.

- **One source, one route.** Ads come from EthicalAds through the Kriko gateway:
  `POST {gateway}/v1/sponsor` with the session's bearer token and a
  `{ keywords, language }` body. MV3 forbids JSONP and remote scripts, and the
  EthicalAds server API needs a secret token, so the extension never talks to
  EthicalAds directly. `204` means no ad; a `200` body is accepted only when
  `link` and `viewUrl` are https on `ethicalads.io`, and any failure — timeout
  (3 s), bad status, bad shape — means no ad. The request carries the session
  token and the answer's category only: no personal data, no browsing history,
  never the page content or the product being discussed.
- **Who sees one.** Free-plan sessions on the Kriko route, under a finished
  answer — never while a turn streams, never beside the upgrade card, never on
  the first-run screen, at most one per answer. Plus/Pro, own-key, local-agent
  and Chrome-AI sessions never fetch one. `sponsorEligible` keeps the ad away
  from any answer about the advertised brand or category.
- **The impression.** Counted exactly once, after at least 50% of the card has
  stayed visible for one second (IntersectionObserver), by setting an `Image`
  source to the ad's `viewUrl`. An image load needs no host permission and passes
  the extension CSP; no `fetch`, no beacon, no identifier beyond the URL the ad
  itself carried.
- **Affiliate links.** Build-time only, no user setting: `WXT_AFFILIATE_AMAZON`
  maps an Amazon host to an Associates `tag`, `WXT_AFFILIATE_DEEPLINK` maps a
  retailer host to a deeplink prefix, both read through `import.meta.env` and
  both absent by default, which leaves every link unchanged. `affiliateUrl()`
  (`src/ads/affiliate.ts`) matches the host and its subdomains, keeps every
  existing parameter, and refuses a URL that already carries someone else's
  affiliate parameters (`tag`, `ascsubtag`, `aff_id`, `admitad`, an affiliate
  `utm_source`, or a known network deeplink). The panel applies it — after the
  engine's `cleanOutboundUrl()` — only to shop links it renders itself: inline
  answer links, answer product cards, the source sheet, Compare results and
  Tracking rows. Never inside web pages, never in a content script, never as a
  redirect. A rewritten link gets `rel="noopener noreferrer sponsored"`, and the
  answer or view shows one disclosure line ("Kriko may earn a commission from
  shop links.") when at least one link was rewritten.
- **Store declaration.** Because the free plan shows a labelled ad, the Chrome
  Web Store dashboard must declare "contains ads" for this extension; the
  permission set does not change because of it.

## AI routes

```text
Kriko free
  panel ── POST /v1/session {device, client:"extension"} ── gateway
        ── POST /v1/auth/google {idToken} ── gateway (optional, shares phone quota)
  turn  ── runTurn(keys.gateway, session bearer, deps.complete = engine callModel)
        ── /v1/chat/completions, /v1/search, /v1/fetch (metered per turn)
        ── response headers: X-Kriko-Quota-Remaining / -Limit / -Reset

Chrome built-in AI
  turn  ── runTurn(keys without gateway, deps.complete = LanguageModel adapter)
        ── search: Kriko session or the user's search key
        ── model output is evidence-grounded; no hidden tools beyond search/fetch

Own keys
  turn  ── runTurn(keys.keyForEngineTruthiness, deps.complete = SDK adapter)
        ── search: Tavily | Brave | Linkup | Exa | Kriko | Magnet
        ── fetch: provider extract endpoint, gateway, or direct permitted fetch

Local agent (native-host/)
  panel ── connectNative("cc.kriko.agents") ── host (Node, stdio) ── claude | codex | vibe
        └── (advanced fallback) POST http://127.0.0.1:8787/v1/run with a token
  turn  ── runTurn(route:"agent", deps.complete = agent adapter)
        ── tools disabled, empty temp cwd, the agent answers over fetched evidence

Web AI page (experimental)
  turn  ── runTurn(route:"webai", deps.complete = page adapter)
        ── drives gemini.google.com | claude.ai | chatgpt.com in an open tab
        ── only after a click and the optional host permission; DOM selectors in
           src/webai/selectors.ts
```

Adapters implement the engine's injectable `complete(ModelRequest)` contract and
return the engine's `Completion` (`text`, `toolCalls`, `finish`, `usage`). The
OpenAI-shaped mapping is shared; Mistral and OpenAI-compatible providers
(OpenRouter, DeepSeek, Groq) use one implementation, Anthropic and Google map
the same messages/tools into their own SDK shapes. Chrome AI has no tool calling:
the engine's search tools cannot be invoked, so its adapter accepts the
already-fetched evidence it is given and answers in one pass.

Provider packages: `openai`, `@mistralai/mistralai`, `@anthropic-ai/sdk`,
`@google/genai`. Consumer chat subscriptions are not supported.

Local agents
  native-host/cli.mjs native ── installed by the browser, one JSON line per message
  native-host/cli.mjs serve  ── 127.0.0.1:8787, /v1/{ping,pair,run}, bearer token
  claude  ── claude -p --output-format stream-json, no tools, dontAsk, --max-budget-usd 0.50
  codex   ── codex exec --json, read-only, ephemeral
  vibe    ── vibe -p --output streaming, bash/write/edit/web tools disabled, one turn
```

Every agent runs with its tools removed or read-only and its own output budget,
and the prompt it gets is the evidence Kriko already fetched. The host is Node
and is started by the browser through native messaging, so nothing listens on a
port unless the reader runs `serve` themselves. The web AI route needs no host:
the extension opens the chat page in a tab it controls and sends the prompt
there.

## Agent bridge and Magnet sign-in

**Local agents.** `native-host/` is a Node bridge the browser starts as a native
messaging host named `cc.kriko.agents`, described by a manifest `cli.mjs install`
writes. `protocol.mjs` is the whole contract: one JSON object per message, `ping`,
`list`, `run`, `cancel`; the agent id is one of `claude`, `codex`, `vibe`; a
prompt is at most 60,000 characters and a message at most 1 MiB. `runner.mjs`
spawns only those three binaries, with the flags that remove their tools,
nothing else on the PATH is runnable, and the output is capped at 4 MiB and a
default 180 s. `server.mjs` serves the same handler over
`http://127.0.0.1:8787/v1/{ping,pair,run}` for a browser that cannot load the
host, gated by a token in `~/.kriko/agents.token` and the paired origins.
`cli.mjs` is the only interface: `install`, `uninstall`, `status`, `pair <id>`,
`serve`, `native`, `ping`.

In the extension, `src/providers/agent.ts` holds the ids, labels, the host name
and the web sites; `src/providers/agents.ts` is the adapter. It tries
`connectNative` first, then the HTTP bridge with the paired token, and reports
`not-installed`, `no-origin`, `no-token`, `unreachable` or `failed` as a
sentence the settings screen can show. The route is `agent` in
`src/providers/ai-route.ts`, so the engine sees one more `complete()` and the
turn, the sources and the follow-ups are unchanged.

**Magnet and sign-in.** Kriko Magnet is an on-device search: an HTTP service on
this machine (`http://127.0.0.1:8000` by default) that answers with its own
index and cleaned page text. `src/magnet/client.ts` probes `/health` (cached for
15 s), posts `/search` with a 30 s cap, and ranks what comes back with the
engine's own `rankHits`. It tries the on-device address first and a hosted one
second, and returns `null` when there is neither, so the caller falls back to the
other search providers. A hosted address must be `https://`; plain `http://` is
accepted only for loopback. The optional query log (`X-Kriko-Log: on`) is off
unless the reader turns it on.

`src/account/magnet.ts` is the optional token sign-in. The token and the hosted
address live in `chrome.storage.local` under `kriko.magnet.account.v1`; signingout clears the account and sets `kriko.magnet.signed-out.v1`, so a background
round does not mint a new session right after the reader signed out. The panel
shows the connection state and the sign-in in `src/ui/MagnetSettings.tsx`, inside
the AI source screen.

### The K and remembered products

`src/page/kbutton.ts` is the whole K. It reads every product shape on the page
in document order, `Product`/`ProductGroup` JSON-LD, an `ItemList` of products,
and product-shaped links, and matches each name against the text the page shows
(`a`, `h1`–`h4`, `[itemprop="name"]`) by folded words, so a Turkish title and
its ASCII spelling are one name. `mountKButtons` places one shadow host after
the card around each match, never inside it: the page's layout is not touched,
and the list stops at 60. A MutationObserver plus a slow interval pick up the
cards that infinite scroll adds, and an element that is gone is forgotten so its
key can be placed again. A press marks the button busy, hands the product to the
background, asks it to remember, and fills the button; a second press does
nothing.

Whether the K may appear is `kGate`: the nudge switch, then the per-site
dismiss, then the any-site switch or a curated retailer host. The content script
asks for it again on every pass, so turning the nudge off or dismissing the site
stops the next button.

The panel opens on the product instead of on whatever page is in front: the
background stores `{ question, product }` under `kriko.pending.v1`, and the
panel's composer carries that question and its card. `src/storage/remembered.ts`
keeps the list in the existing IndexedDB `kv` store under `kriko.remember.v1`,
one row per product, newest first, capped at 200; a second press moves the row up
instead of adding one.

## Module map

```text
extension/
  entrypoints/
    background.ts            alarms, badge, compare window, injection, session
    sidepanel/               main app: chat, settings, history, catalog, prices, vault
    panel/                   the same app as the floating panel's iframe
    compare/                 popup page with staged columns
    retailer.content.ts      detection + Shadow DOM pill
    webai.content.ts         types the prompt into a chat page
    hover-panel.ts           the floating panel host: drag, resize, bubble
  src/
    ads/                     sponsor adapter + slot, affiliate links; isolated from the engine
    agents/
      background.ts          native messaging port: detect, run
      install.ts             the npx setup command for the released host package
    catalog/                 lazy category loader + search over the bundled index
    compare/                 pure window plan + payload
    engine-bridge/
      deps.ts                complete/search/fetch injection per route
      retrieval.ts           search/fetch only, so the background loads no model SDK
      turn.ts                runTurn wrapper, streaming events -> UI state
      chrome-turn.ts         one-pass Prompt API turn over fetched evidence
      context.ts             answer -> category/brand context (ads, compare)
      session.ts             gateway session, sign-in, quota headers
    i18n/                    answer language, browser language and currency resolution
    lib/
      messaging.ts           typed runtime messages
      agents-protocol.ts     native-host port messages
    magnet/
      client.ts              on-device and hosted Magnet: health, search, ranking
    account/
      magnet.ts              optional Magnet token sign-in, stored in chrome.storage
    page/
      product.ts             pure JSON-LD/OpenGraph product detection
      kbutton.ts             the K: product names on a page, the capped placement, the button
      read.ts                injected active-tab extraction, screenshot
      retailer-hosts.ts      curated hosts and optional-site matcher
      restricted.ts          pages the extension cannot inject into
    prices/
      store.ts               watches (IDB via the shim)
      check.ts               priceTrackingCore checker with retrieval deps
    priorities/              the five ranking priorities (UI stub, engine later)
    sources/                 the reader's source rules (UI stub, engine later)
    providers/
      types.ts               route + provider settings
      ai-route.ts            the answer route union (kriko, chrome, own, agent, webai)
      permissions.ts         the origin each route needs, requested on use
      local.ts               model discovery for Ollama, LM Studio, llama.cpp
      openai.ts              OpenAI-compatible adapter (OpenAI, OpenRouter, DeepSeek, Groq, NVIDIA, local)
      mistral.ts             Mistral official SDK adapter
      anthropic.ts           Anthropic official SDK adapter
      google.ts              Google Gen AI SDK adapter
      chrome-ai.ts           Prompt API adapter
      agents.ts              installed-agent adapter (native host, then HTTP bridge)
      agent.ts               agent ids, labels, bridge URL, web chat sites
      index.ts               factory
    search/
      adapters.ts            Tavily, Brave, Linkup, Exa, Kriko
    storage/
      settings.ts            typed chrome.storage.local settings
      idb.ts                 tiny IndexedDB wrapper
      async-storage.ts       AsyncStorage-compatible shim
      threads.ts             history
      remembered.ts          the products pressed with K, newest first
      vault.ts               vault records + photo blobs
    telemetry/               opt-in consent + event queue
    growth/                  review prompt state
    webai/                   selectors for the experimental chat-page route
    dev/                     the optional personal seed build guard
    ui/                      spec-board surfaces, Figtree/Newsreader, palette tokens
  native-host/
    package.json             the kriko-agent-host package (bin: cli.mjs)
    cli.mjs                  install | uninstall | status | pair <id> | serve | native | ping
    protocol.mjs             the message contract, agent ids, size limits
    runner.mjs               the three allowlisted binaries, read-only flags, output caps
    server.mjs               127.0.0.1 HTTP bridge with a bearer token
    native.mjs               one native message in, one line out
    installers.mjs           install/uninstall plan: files, manifests, registry keys per OS
```

## Storage schema

`chrome.storage.local`

```ts
kriko.settings.v1: {
  firstRun: boolean;
  language: 'en' | 'tr';
  currency: CurrencyChoice;
  route: 'kriko' | 'chrome' | 'own' | 'agent' | 'webai';
  own: { provider: 'openai'|'openrouter'|'deepseek'|'groq'|'nvidia'|'mistral'|'google'|'anthropic'|
                     'ollama'|'lmstudio'|'llamacpp';
         apiKey: string; model: string; baseUrl?: string };
  search: { provider: 'kriko'|'magnet'|'tavily'|'brave'|'linkup'|'exa'; apiKey: string;
            backup: SearchProvider; backupApiKey: string; magnetUrl?: string; magnetLog?: boolean };
  agent: { id: 'claude'|'codex'|'vibe'; model: string; webSite: 'gemini'|'claude'|'chatgpt' };
  nudge: { global: boolean; sitesOff: string[]; anySite: boolean };
  notifications: boolean;
  telemetry: { usage: boolean; content: boolean };
}
kriko.session.v1: { token; userId; plan; quota; savedAt }
kriko.compare.v1: { products; brands; category; at }
```

IndexedDB `kriko` (v1)

```text
kv       key -> value                     AsyncStorage shim (saved products, watches)
threads  id -> { id, title, createdAt, updatedAt, messages }
vault    id -> { id, name, note, price, currency, photoId?, updatedAt }
photos   id -> Blob
catalog  category -> parsed CatalogCategory
```

No IndexedDB data is synchronized. Clearing extension data removes everything.

## Retailer nudge

- Static content script on the curated host list. A second registration on
  `https://*/*` is added only after the optional host permission is granted.
- Detection is local: JSON-LD `Product`/`Offer`, `og:type=product`, or a
  product-looking price + title. No network request, no URL sent, no page text
  stored.
- When detected, the content script asks the background to set a badge dot and
  mounts a dismissible, keyboard-focusable pill in a Shadow DOM host. Clicking
  opens the side panel. Per-site dismiss and a global off switch are stored in
  settings.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | settings, session and the AsyncStorage shim |
| `sidePanel` (Chrome/Edge) | the main UI |
| `activeTab` | read the page the user is looking at only after an action |
| `scripting` | inject the page reader and the optional-site content script |
| `alarms` | hourly price checks (each product on its own interval) |
| `contextMenus` | "Kriko ile kontrol et" on a selection/link |
| `identity` | Google sign-in through `launchWebAuthFlow` |
| `notifications` (optional) | price-drop alerts, requested only when enabled |
| `nativeMessaging` | the agent route asks the Kriko agent host to run a CLI agent |
| host: curated retailers + `https://api.kriko.cc/*` | the nudge runs without a prompt; the free route works |
| optional `https://*/*` | own-key provider endpoints and the opt-in any-site nudge, requested only when used |
| optional `http://localhost/*`, `http://127.0.0.1/*` | local runtimes (Ollama, LM Studio, llama.cpp) and Kriko Magnet, requested only when picked |
| optional `https://gemini.google.com/*`, `https://claude.ai/*`, `https://chatgpt.com/*` | the experimental web chat route, requested only on a click |

No `tabs` permission: tab URLs come from `activeTab` after a user action. No
`webRequest`, no `<all_urls>` at install, no remote code.

## Agent host: security and install

`native-host/` is a plain Node script (no dependencies) with one runner over two
transports: native messaging (`connectNative("cc.kriko.agents")`, 4-byte
little-endian length + JSON) and `POST http://127.0.0.1:8787/v1/run` (SSE, token
`Bearer` checked with a constant-time compare, strict `Origin` against the paired
extension origins, `Host` pinned to loopback). The token lives in
`~/.kriko/agents.token` (0600). Runs spawn a fixed binary (`claude`, `codex`,
`vibe`) with a fixed flag list, no shell, cwd = fresh temp dir, tools and
file writes disabled per agent (`claude --tools ""`, `codex -s read-only`,
`vibe --agent ask --disabled-tools ...`), a timeout, and a 4 MB output cap. The
prompt is the only variable and goes on stdin or as a single `-` marker.

Install: Settings shows one command (`src/agents/install.ts`):
`npx <release tgz> install`, with `--extension-id <id>` added only for a build
whose id is not the store id. The tarball is packed by
`.github/workflows/agent-host.yml` on an `agent-host-v*` tag, so what runs is the
tagged source; bump `native-host/package.json` and `HOST_VERSION` together (a
test checks it). `cli.mjs install` copies the host to `~/.kriko/agent-host`,
writes a launcher pinned to the running Node, and registers the manifest per
user: HKCU keys for Chrome, Edge, Brave, Chromium, Vivaldi and Firefox on
Windows, `NativeMessagingHosts` folders on macOS and Linux. `allowed_origins`
holds the store id, ids from earlier installs and any `--extension-id`; no
wildcard. Nothing is downloaded by the extension and no script is generated in
the browser. The background service worker (`src/agents/background.ts`)
owns `connectNative`, answers `agents:detect` and
accepts the `kriko-agent-host` port only from the extension's own pages. The
HTTP bridge (`cli.mjs pair`/`serve`, token) is an optional advanced fallback, not
part of the normal flow.

## Store review notes

- **Chrome Web Store:** single purpose (product reliability checks), minimal
  permissions, no remote code (provider SDKs are bundled), privacy policy URL
  required for the identity and host permissions, data-use disclosure: no sale,
  no ads personalization, no browsing history collection. The free plan's
  labelled ad means the dashboard must also declare "contains ads". The retailer
  content script and optional any-site host permission need a clear
  justification and an in-product off switch.
- **Edge Add-ons:** same package family; declare the same single purpose and
  data handling. Edge accepts the Chrome MV3 build with an Edge-specific zip.
- **Firefox AMO:** MV3 sidebar (`sidebar_action`), `browser_specific_settings.
  gecko.id = kriko@kriko.cc`, and `data_collection_permissions` matching the
  free route (authentication info and website content only when the user asks a
  question; telemetry only after opt-in). AMO reviews remote host permissions
  and the use of `identity.launchWebAuthFlow`.
- No ads on web pages, and no ad for the product being discussed. The free
  plan's small labelled ad (EthicalAds, through the Kriko gateway) is declared
  as "contains ads" in the store dashboard.

## Growth

Four quiet growth surfaces. Every count stays in `chrome.storage.local` under
`kriko.review.v1`; nothing is sent anywhere.

- **Review prompt** (`src/growth/review.ts`, `src/ui/ReviewPrompt.tsx`): after
  the 5th successful check — a finished answer with no error and no stop, each
  answer counted once by its message id — a small dismissible card under the
  latest finished answer asks "Is Kriko useful?". "Yes, rate it" opens the
  Chrome Web Store reviews page; "Not really" opens `kriko.cc/feedback/`.
  Showing the card starts a 30-day quiet period, so ignoring or closing it
  means it asks again at most once a month; either answer silences it for
  good. Chrome only (`import.meta.env.BROWSER`).
- **Uninstall feedback**: the background calls `runtime.setUninstallURL` with
  `kriko.cc/feedback/?from=extension-uninstall&v=<version>` on every start.
- **Welcome on install**: `runtime.onInstalled` with reason `install` only
  opens `sidepanel.html` in a normal tab, where the first-run flow lives —
  `sidePanel.open` needs a user gesture an install never has. `update` opens
  nothing.
- **Share Kriko**: a "Share Kriko" item in the answer's "more" menu copies the
  store link on Chrome, `kriko.cc` on Firefox and Edge, with a "Link copied"
  confirmation.

## Hover panel

The primary Chrome/Edge/Firefox surface is a floating panel over the page. A
tiny injected script gets a Shadow DOM host, the host contains an iframe of
`panel.html` (extension origin, `web_accessible_resources`), so the panel keeps
full extension permissions and never inherits page CSS or CSP. The host script
handles drag, resize, minimise-to-K-bubble, per-viewport remembered bounds,
clamping, a bottom consent-bar offset, focus restore and close. The panel posts
`close`, `minimise` and drag deltas to the host. Open paths: toolbar, `Alt+K`,
retailer pill and context menu. `Esc`, the close button and the toolbar again
close it. Pages that refuse injection (`chrome://`, Web Store, PDF viewer) fall
back to the side panel/sidebar; “Open in the side panel” in settings forces that
fallback. Compare stays a growing popup.

The panel keeps the mobile design language without importing React Native: 400
px panel, Figtree + Newsreader, the shared palette and type tokens, clay send,
dashed disabled ring, pixel-bag loader, suggestions, source chips and the
dark/light palettes. The shared tokens are in `../src/theme`; the extension maps
them to CSS in `src/ui/tokens.ts`.

The chrome follows the extension language (first-run choice or the browser
preference). Answer-side labels — the section title and the source count — follow
the language the answer itself was written in, so a Turkish answer reads
“Bilinen sorunlar” inside an English interface. The raw `Options: a | b` line is
stripped by the engine's `extractFollowups` and drawn as tappable chips under the
answer. The composer's mode trigger is plain text plus an inline chevron inside
the card, opening Auto / Find / Alternative / Research with one-line hints. The
header and toolbar icons use the brand lockup: navy `#0B1020` tile, white K and
the sky `#6E96C8` pixel bag, then KRIKO in Figtree 800.

## NVIDIA

`nvidia` is an OpenAI-compatible own-key preset
(`https://integrate.api.nvidia.com/v1`), defaulting to
`nvidia/nemotron-3.5-bolt-e4b` with the Lightning model beside it. The adapter
forces the first research call to the tool channel (`tool_choice: required`) for
NVIDIA models because Bolt otherwise writes the intended call as prose.

Search has an optional backup; a primary error, a 429 or zero results sends the
same query to the backup once.

## Panel surfaces

The visual source is the Kriko design system: 400 px panel, Figtree + Newsreader,
palette tokens with the two contrast fixes (`ink3 #68665F` on light,
`edgeControl #7D7B76` on dark), a hollow dashed ring for the disabled send, a
1120 × 640 compare window, and list-based priorities and source rules. The
composer suggestions come from `src/engine/suggest.ts`, the mode row is the
engine's `ASK_MODES` (including `auto`), and the first-run currency falls back to
`GET /v1/region` when the browser locale names none. Priorities and source rules
are local UI stubs with their own models (`src/priorities/model.ts`,
`src/sources/model.ts`).

## Reused from `src/engine`

`runTurn`, prompt/modes (including `auto`), cheap routing, search planning, source
ranking and credibility, citations, listings, product metadata, price reading
and `priceTrackingCore`, catalog matching/browsing, `suggest.ts` for composer
completions, `outboundUrl.ts`, telemetry shapes, currency and research
language. The engine files are consumed as-is.

Reimplemented in the extension: browser storage, AsyncStorage shim, provider
transport adapters (SDK clients instead of XHR), search/fetch adapters, active-tab
reading, retailer detection/UI, compare window orchestration, notifications and
alarms, vault UI/storage, settings/priorities/sources UI, sponsor slot.
