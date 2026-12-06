# Kriko

![version](https://img.shields.io/badge/version-0.4.1-1F3A63)

Kriko is a browser extension. It shows what is known to go wrong with the product on the page you read.
The extension matches the listing against catalogs that are stored in the browser. Each problem names the page that it came from.
A Python engine builds the catalogs. It also offers a command line, a local HTTP API and an MCP server.

## Install

1. Open `chrome://extensions` in Chrome, Edge or Brave.
2. Turn on Developer mode.
3. Press Load unpacked. Select the `extension/` folder.
4. Open the extension settings. In Catalogs, press Update catalogs.
5. Optional, for the engine: run `tools/setup.sh`. It makes `.venv` and installs the locked dependencies. Activate `.venv` before you use the engine.
6. Optional, for Firefox: run `python packaging/build_extension.py --output kriko-firefox.xpi`. The file is unsigned.

## Run

1. Extension: open a product page. Press the toolbar button or Alt + K.
2. Command line: `kriko packs`, then `kriko lookup brand=makita model=DHP484`.
3. Local API: `python -m app.web`. It listens on `127.0.0.1:8787`. The API documents are at `/api/docs`.
4. MCP server: `python -m app.mcp_server`.
5. Operator console: `kriko tui`.

[docs/USAGE.md](docs/USAGE.md) describes each setting and each command.

## Test

1. Python: run `tools/setup.sh` once. Then run `python -m pytest` in the repo root with no path argument.
2. Extension: run `bun install --frozen-lockfile` once. Then run `bun run test`.

## Release build (manual)

1. Set the version: `python tools/bump.py <X.Y.Z>`. This changes `pyproject.toml` and the version badge in this file.
2. Set `version` in `extension/manifest.json` by hand.
3. Run the tests (see Test).
4. Build the Firefox add-on: `python packaging/build_extension.py --output release/kriko-firefox.xpi`.
5. Build each catalog: `kriko build packs/<name> --out release/<name>.kpack`.
6. Write the index: `python packaging/publish_index.py --base-url <release download URL> --out release/packs.json release/*.kpack`.
7. Upload the add-on, the `.kpack` files and `packs.json` to the release that the base URL names.
8. Check the index: `python packaging/verify_pack_index.py <URL of packs.json>`.

## Folder layout

| Folder | Content |
|---|---|
| `extension/` | The browser extension: panel, settings page, offline catalog reader. |
| `src/` | The Python engine (`kriko`) and its command line, local API and MCP server (`app`). |
| `packs/` | One folder per product category: data, vocabulary and research method. |
| `packaging/` | Scripts that build the Firefox add-on and the catalog index. |
| `server/` | The optional relay for sync and price watch. |
| `tools/` | Scripts for setup, version change, checks and benchmarks. |
| `benchmarks/` | Result files of benchmark runs. |
| `docs/` | User documents. |
