# Kriko

![Kriko: know what goes wrong with a product before you buy it](extension/store/marquee-1400x560.png)

Kriko is a browser extension that answers one question about the product in the
tab you are looking at: **what is known to go wrong with this exact one**. It
reads the listing, searches the open web for reports, and puts a numbered source
beside every finding. It also tracks prices, compares a shortlist, and keeps a
private vault of what you bought. The panel floats over the page or lives in the
side panel, in English and Turkish.

[Install for Chrome](https://chromewebstore.google.com/detail/bdifnaggafjokndlpjgmlfappcoehdjb) ·
[kriko.cc](https://kriko.cc) · [Privacy policy](https://kriko.cc/privacy/)

<p>
  <img src="extension/store/screenshot-1.png" width="49%" alt="A finished check with numbered sources beside each finding, in the floating panel over a product page">
  <img src="extension/store/screenshot-4.png" width="49%" alt="Compare: three products side by side with a verdict">
  <img src="extension/store/screenshot-2.png" width="49%" alt="Price tracking with change percentages and the 90-day low">
  <img src="extension/store/screenshot-3.png" width="49%" alt="The K button beside product names on a listing page">
</p>

## Install

Chrome installs from the
[Chrome Web Store](https://chromewebstore.google.com/detail/bdifnaggafjokndlpjgmlfappcoehdjb);
Firefox and Edge are built from source for now, and the same source builds all
three. Press the toolbar button or **Alt+K** on a product page; the first run
asks for a language, a currency and an AI route.

## Use your own AI

Kriko does not need an account. It can answer with a model on your machine,
Chrome's built-in AI, a coding agent you already have, or a provider key you
already pay for. The hosted Kriko route remains the zero-setup default. Set the
answer route under **Settings → AI source**.

| Route | What you need | Where the question and evidence go |
|---|---|---|
| **Local model** | Ollama, LM Studio or llama.cpp on this machine | `127.0.0.1` only. Search is separate: use Kriko Magnet to keep queries local too. |
| **Chrome's built-in AI** | Chrome with the Prompt API; no key | The model runs on your device. Search still goes to Kriko or your search key. |
| **Installed agent** | Claude Code, Codex CLI or Mistral Vibe, plus Node 20+ | A local helper runs the agent on your machine with its tools disabled. |
| **Your own key** | A key from a supported provider | The key stays in the browser and goes only to that provider's endpoint. |
| **Kriko hosted** | Nothing | The question, the product and fetched evidence go to `api.kriko.cc`, against a free monthly allowance. |

### Local model

Pick **Own key**, then **Ollama (Local)**, **LM Studio (Local)** or
**llama.cpp / OpenAI Local**. No key is needed; the endpoint is filled in.

| Runtime | Default endpoint | Start it with |
|---|---|---|
| Ollama | `http://127.0.0.1:11434/v1` | `OLLAMA_ORIGINS=* ollama serve`, then `ollama pull qwen2.5:14b` |
| LM Studio | `http://127.0.0.1:1234/v1` | Developer → Local Server, port 1234, CORS on |
| llama.cpp | `http://127.0.0.1:8080/v1` | `llama-server --port 8080` |

`OLLAMA_ORIGINS=*` lets the extension call Ollama across origins; without it
Ollama refuses browser requests. Choose or type the model, then **Detect models**
to list what the server has loaded. The `http://127.0.0.1/*` permission is asked
for when you choose the local route, not at install.

### Installed coding agents

<img src="extension/store/screenshot-5.png" width="640" alt="AI source settings: Claude Code, Codex CLI and Mistral Vibe detected on this computer">

**Settings → AI source → Answer route → Agent on this computer** shows one
command. Run it once in a terminal; it needs Node.js 20 or newer and no admin
rights:

```bash
npx https://github.com/Berbadov/kriko/releases/download/agent-host-v1.0.0/kriko-agent-host-1.0.0.tgz install
```

The package is [`extension/native-host`](extension/native-host), packed by
[CI](.github/workflows/agent-host.yml) from the tagged source. It copies the
helper to `~/.kriko/agent-host` and registers it for Chrome, Edge, Brave,
Chromium, Vivaldi and Firefox, allowing only Kriko's store id (a development
build adds `--extension-id <id>`; Settings shows the exact command). Kriko then
lists the agents it found.

The helper runs only `claude`, `codex` or `vibe`, with fixed read-only flags, no
shell, an empty temporary working directory, a timeout and an output cap. The
same command with `uninstall` removes it.

### Your own key

OpenAI, Anthropic, Google AI Studio, Mistral, OpenRouter, DeepSeek, Groq and
NVIDIA are supported. Paste the key under **Own key**; the host permission for
that endpoint is asked for when you choose the provider, not at install. Search
keys are separate: Tavily, Brave, Linkup or Exa.

## Search

Answer and search are chosen separately. **Kriko search** is the default; a
Tavily, Brave, Linkup or Exa key replaces it, with an optional backup for a
failed or empty query. **Kriko Magnet** is an optional on-device search service
on `http://127.0.0.1:8000` (its server is not in this repository); with it on, a
query can stay on the machine.

## Build from source

Requires **Bun 1.4.5** and **Node 20+** (Node 24 recommended).

```bash
git clone https://github.com/Berbadov/kriko
cd kriko/extension
bun install
bun run dev             # Chrome, with hot reload
bun run build:all       # chrome-mv3, edge-mv3, firefox-mv3
```

Open `chrome://extensions` (or `edge://extensions`), turn on Developer mode, and
load `extension/.output/chrome-mv3` or `edge-mv3`. For Firefox, load
`extension/.output/firefox-mv3/manifest.json` under
`about:debugging#/runtime/this-firefox`, or run `bun run zip:firefox` for a signed
build.

## Repository layout

```text
extension/          the MV3 extension: WXT + React + TypeScript
  entrypoints/      background worker, side panel, floating panel, content scripts
  src/              AI routes, search, agents, storage and UI
  native-host/      the Node helper behind the installed-agent route
  tests/  store/    Vitest suite; Chrome Web Store listing copy and screenshots
src/engine/         the model-independent engine the extension builds on
src/catalog/        the bundled product catalog and category names
src/theme/          palette and type tokens
shared/             page price reader and hosted model ids
```

## Privacy

Settings, history, price watches, remembered products and the vault live in the
browser (`chrome.storage.local` and IndexedDB) and are never synchronized. A
check sends your question, the product it is about and the fetched evidence to
the AI route and search provider you chose, and nothing else. Product detection
is local, telemetry is off by default, and the extension shows no ads. Shop
links the panel renders may be affiliate links, disclosed in the panel. The full
policy is at [kriko.cc/privacy](https://kriko.cc/privacy/).

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the gate commands and where a
new provider goes, [SECURITY.md](SECURITY.md) to report a problem, and
[extension/ARCHITECTURE.md](extension/ARCHITECTURE.md) for the design.

## License

[MIT](LICENSE). Kriko is not affiliated with any shop.
