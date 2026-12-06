# Kriko browser extension

The extension reads the product page that you open. It shows what the installed `.kpack` catalogs know about that product.
It works in Chrome, Edge and Brave (version 102 or later), and in Firefox through a build step.

## Install

1. Chrome, Edge or Brave: open `chrome://extensions`.
2. Turn on Developer mode.
3. Press Load unpacked. Select this `extension/` folder.
4. Firefox: run `python packaging/build_extension.py --output kriko-firefox.xpi` in the repo root. The add-on is unsigned. A permanent install needs Mozilla signing.

## Set up catalogs

Open the extension settings. The Catalogs section is first.

1. Press Update catalogs. The extension reads the release `packs.json`, checks the `sha256` of each `.kpack`, and stores the catalog in IndexedDB.
2. Or press Import .kpack file. This loads a local `.kpack` or `.sqlite` catalog file.
3. In Sites, press Allow the pending sites, or press Read all product pages. Matching then works on any store.

The browser asks once for permission to reach GitHub release hosts. The extension fetches nothing during ordinary browsing.

## Use

1. Open a product page.
2. Press the toolbar button or Alt + K.
3. Read the panel. [../docs/HOW_IT_WORKS.md](../docs/HOW_IT_WORKS.md) explains the four match results.

## Where the knowledge comes from

| Source | Use |
|---|---|
| Installed catalogs | Lookup, search, product dossiers, identity diagnosis, compare lists and doubt filters. They run in the browser with no server. |
| Local engine at `http://127.0.0.1:8787` (optional) | Site adapters, agent research and live price watches. Start it with `python -m app.web`. |

The extension needs no provider key and no account. It contacts no Kriko tracking server.

## Limits

- The offline match is smaller than the match of the engine. It compares the identity values of the catalog with the page and answers for the best product. It does not re-rank and does not consult an agent.
- A page that the extension cannot place is "unknown". It is never an empty "no problems".
- A catalog is a SQLite file. `offline/sqlite.js` reads it. The reader refuses any file that is not SQLite, and it bounds every read to the file.
- The extension ships no catalog data. Install catalogs from the release index.

## Test

1. Run `bun install --frozen-lockfile` once in the repo root.
2. Run `bun run test` in the repo root. It runs every extension test.
