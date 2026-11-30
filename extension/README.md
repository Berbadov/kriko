# Kriko extension

The browser extension: a WXT + React + TypeScript MV3 app, built for Chrome,
Edge and Firefox. It imports the shared engine from `../src/engine` and
`../shared`; nothing is copied. For what Kriko is and how to install it, see the
[root README](../README.md).

## Requirements

Bun 1.4.5 for the build and tests, Node 20+ only for `native-host/`.

## Set up

```bash
cd extension
bun install
bun run dev             # Chrome, hot reload
bun run dev:firefox
```

Load the unpacked build:

- **Chrome / Edge:** `chrome://extensions` → Developer mode → Load unpacked →
  `.output/chrome-mv3` or `.output/edge-mv3`.
- **Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on →
  `.output/firefox-mv3/manifest.json`.

## Gate

```bash
bunx tsc --noEmit
bunx eslint .
bun run test
bun run build:all
```

`bun run build:all` writes `.output/chrome-mv3`, `.output/edge-mv3` and
`.output/firefox-mv3`. `bun run zip:all` writes the store archives beside them.

## Where to read next

- [ARCHITECTURE.md](ARCHITECTURE.md) — routes, storage, permissions, the agent
  bridge and the panel surfaces.
- [CONTRIBUTING.md](../CONTRIBUTING.md) — where a new AI provider or local
  runtime goes.
- [SECURITY.md](../SECURITY.md) — reporting and what the native host may do.
