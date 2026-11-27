# The Kriko browser extension

The standalone panel that reads the page you are on and shows what installed
`.kpack` catalogs know about that product — rendered over Kriko's Bayer dithered
sunset sky backdrop. Chromium (Chrome, Edge, Brave) loads the folder directly;
`python packaging/build_extension.py --output kriko-firefox.xpi` stages the same
source as a Firefox add-on.

## Where the knowledge comes from

1. **Installed catalogs (standalone, offline-first).** When **Update catalogs**
   or **Import `.kpack` file** installs a catalog in Settings -> **Catalogs**,
   the worker reads it directly from IndexedDB via `offline/sqlite.js` (`subjects`,
   `subject_aliases`, `terms`, `term_aliases`, `attributes`, `relations`,
   `claims`, `claim_text`, `sources`, `evidence`), handles boundary-aware product
   matching, powers catalog search, opens subject dossiers in-panel, diagnoses
   identity matching, and persists local compare shortlists and doubt filters.
2. **Optional local API server** (`http://127.0.0.1:8787`, started via
   `python -m app.web`). When running, the worker delegates to the Python
   engine for adapters, agent research, and live price watches.
3. **Nothing else.** No provider key, no account, and no Kriko tracking server
   is contacted by the extension.

## Setting up catalogs

Settings → **Catalogs** (first screen in extension Settings):

- **Update catalogs** reads the release `packs.json`, verifies each `.kpack`'s
  `sha256`, and stores the catalog in IndexedDB. The browser asks once for
  permission to reach GitHub release hosts; nothing fetches on ordinary browsing;
- **Import `.kpack` file** loads any local `.kpack` or `.sqlite` catalog file
  directly off disk;
- **Sites** grants permission for extra listing sites or lets you enable
  **Read all product pages** so standalone matching works on any store.

The catalogs live in **IndexedDB**, one record per pack: a catalog is megabytes
of claim text and `storage.local` is a few. Only the small installed index
(version, digest, size) sits in `storage.local`. The service worker can be
stopped by the browser at any moment; the database is not, so there is no
startup timer and no "keep alive" trick.

## Limits worth stating

- The offline match is deliberately smaller than the engine's: it compares the
  catalog's identity values with the page and answers for the best subject. It
  does not re-rank, does not consult an agent, and a page it cannot place is
  "unknown", never an empty "no problems".
- A catalog is read with `offline/sqlite.js`, a read-only reader for SQLite's
  documented file format, because a `.kpack` is a SQLite database and a browser
  cannot open one. It refuses anything that is not SQLite and bounds every read
  to the file.
- The extension ships no catalog data. Like the desktop installer, it carries
  none: catalogs are installed from the release index, so a stale copy cannot
  be forgotten in the package.

## Tests

`bun run test` from the repository root runs every extension suite, including
`offline_catalog.test.js`, whose fixture is a real `.kpack` with an overflow
page, and the panel's own tests. The gate fails a run that reports zero tests.
