# Chrome Web Store review notes — Kriko 0.7.0

Source of truth: `extension/wxt.config.ts` (the built `.output/chrome-mv3/manifest.json` matches it). Version: 0.7.0.

## Single purpose

Kriko checks what is known to go wrong with the exact product the user is viewing on the current page — reported defects, recalls, bad batches and seller issues — and shows a cited source beside every finding; price tracking, Compare, and a local purchases-and-receipts vault serve that same purpose.

## Permissions (justification, one sentence each)

| Permission | Why it is needed |
| --- | --- |
| `storage` | Stores the user's settings, session, chat history, price watches, remembered products, vault entries and the bundled-catalog cache in `chrome.storage.local` and IndexedDB, so everything stays in the browser. |
| `activeTab` | Lets Kriko read the product on the page the user is looking at only after the user acts (toolbar button, Alt+K, the retailer pill, a K press, or the context menu); there is no `tabs` permission and no background page reading. |
| `scripting` | Injects the page reader into the tab the user acted on, and the floating panel's host script when the user opens Kriko on a page. |
| `alarms` | Runs the hourly due-check so each price watch is checked in the background on that product's own interval. |
| `contextMenus` | Adds the "Check with Kriko" item when the user right-clicks a selection or a product link. |
| `identity` | Used only for the optional Google sign-in (`launchWebAuthFlow`) that lets the extension share the Plus/Pro plan the user bought in the Kriko phone app; without signing in the extension works anonymously. |
| `nativeMessaging` | Talks to the Kriko agent host (`cc.kriko.agents`), which the user installs themselves with one terminal command (`npx`, from the open-source package in this repository), so the agent route can run the user's own Claude Code, Codex CLI or Mistral Vibe command-line agent in read-only mode; it runs nothing the user has not installed. |
| `sidePanel` (Chrome/Edge) | Hosts Kriko's main interface in the browser's side panel as the fallback surface when the floating panel is off or the page refuses injection. |
| `notifications` (optional) | Shows a desktop notification when a tracked price drops; requested only at the moment the user turns price alerts on. |

## Host permissions

| Host | Why it is needed |
| --- | --- |
| `https://api.kriko.cc/*` | The Kriko free route: session creation, chat completions, search and page-read calls to Kriko's own gateway, the optional Google sign-in, and the free plan's ad request. |
| Curated retail hosts (see list below) | The static content script that shows the "Check with Kriko" pill and the K beside product names runs on these shops without an extra prompt; detection is entirely local (JSON-LD, meta tags, page text in the tab), makes no network request, and stores no page text or URL. The user can dismiss a site or switch the feature off in settings. |
| `https://*/*` (optional) | Requested only when the user turns on "Allow on any site", so the K and the pill can also appear outside the curated shop list; refusing it leaves every other feature working. |
| `https://gemini.google.com/*`, `https://claude.ai/*`, `https://chatgpt.com/*` (optional) | The experimental web-chat route: requested only when the user clicks "Try in the tab", so Kriko can type the user's question into the chat page they are signed in to and read the reply. |
| `https://api.openai.com/*`, `https://openrouter.ai/*`, `https://api.deepseek.com/*`, `https://api.groq.com/*`, `https://integrate.api.nvidia.com/*`, `https://api.mistral.ai/*`, `https://generativelanguage.googleapis.com/*`, `https://api.anthropic.com/*` (optional) | Requested only when the user picks that provider for the own-key route, so the user's API key can call that provider's endpoint directly from the browser; the key goes nowhere else. |
| `https://api.tavily.com/*`, `https://api.search.brave.com/*`, `https://api.linkup.so/*`, `https://api.exa.ai/*` (optional) | Requested only when the user picks that search provider or enters its key, so search calls go straight to the provider the user chose. |
| `http://localhost/*`, `http://127.0.0.1/*` (optional) | Requested only when the user uses a local runtime (Ollama, LM Studio, llama.cpp) or the on-device Kriko Magnet search, so queries can stay on the user's machine. |

Curated retail hosts: trendyol.com, hepsiburada.com, n11.com, amazon.com.tr, akakce.com, cimri.com, teknosa.com, mediamarkt.com.tr, vatanbilgisayar.com, sahibinden.com, arabam.com, amazon.com, amazon.de, amazon.co.uk, amazon.fr, amazon.it, amazon.es, amazon.nl, amazon.se, ebay.com, ebay.co.uk, ebay.de, bestbuy.com, walmart.com, otto.de, fnac.com, cdiscount.com, boulanger.com, argos.co.uk, currys.co.uk, idealo.de, idealo.co.uk, mediamarkt.de, saturn.de (each also with its `www.`/subdomain wildcard pattern).

The free plan's ad impression is counted by loading a counting image from EthicalAds' server (`server.ethicalads.io`) once the ad has been half visible for a second; image loads need no host permission and no ad code runs in the extension.

## Data-usage disclosure answers

- **Data types collected/processed:** Website content — read from the page the user is acting on and, when the user asks a check, the question plus the product details and the fetched evidence pages are sent to the AI route and search provider the user chose (Kriko's gateway on the free route, the user's own provider otherwise). Authentication information — only if the user optionally signs in with Google, to share the phone plan. User activity — only if the user opts in to telemetry, which is off by default; page content and URLs are included only after a second, explicit consent. Not collected: browsing history (no `tabs` permission; `activeTab` only after a user action), personally identifiable information for anonymous use, health, financial, communications, location, or user-activity data beyond the opt-in above.
- **Local storage:** Settings, history, watches, remembered products and vault entries (including photos) live in `chrome.storage.local` and IndexedDB in the browser; nothing is synchronized, and clearing the extension's data removes everything.
- **Is this data sold?** No. Data is never sold to third parties.
- **Is this data used for creditworthiness, lending or other financial eligibility?** No.
- **Is this data used or transferred for advertising?** No personalized advertising, and no data sale for advertising. The free plan shows one small labelled ad inside the panel, served through Kriko's gateway from EthicalAds: the ad request carries only the session token and the category of the answer it appears beside — no personal data, no browsing history, no page content, and never the specific product being discussed. Ads never appear to Plus/Pro plans, on the own-key, local-agent and Chrome-AI routes, beside an answer about the advertised product's brand or category, or inside web pages. The ad's impression is counted once, by loading a counting image from EthicalAds' server. Some shop links the panel itself renders may carry an affiliate tag or deeplink, fixed at build time and containing no user data; the panel discloses this next to those links.
- **Is this data transferred to third parties?** Only as described above: the user's question, the product it is about, and fetched evidence go to the AI and search provider the user chose; the Google account token goes to Kriko's gateway only when the user signs in; opt-in telemetry events go to Kriko's gateway; on the free plan, the ad request goes through Kriko's gateway and the ad's impression is counted by an image load from EthicalAds' server.
- **Remote code:** No. All executable code — including the provider SDKs, the AI engine and the product catalog — is bundled in the package; the extension fetches and evaluates no code from the network at runtime. (`panel.html`, exposed via `web_accessible_resources`, is the extension's own bundled panel page, loaded as an iframe on the page.)
- **Single purpose compliance:** every permission above serves the single purpose stated above; the optional permissions are off until the user turns the matching feature on.

## Console fields also required (not part of this folder)

- Privacy policy URL: `https://kriko.cc/privacy/` (required because of the `identity` permission and host permissions).
- Single-purpose statement: the sentence at the top of this file.
- The 128×128 icon (`extension/public/icon-128.png`) and the store zip (`bun run zip` → `.output/kriko-extension-<version>-chrome.zip`).
