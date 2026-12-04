# Architecture

Kriko is a local-first knowledge engine for manufactured products. One rule
explains the whole layout: **the engine knows no product category.** A new
category is data under `packs/`, never a change to the engine. The rule is a
test (`src/kriko/tests/test_core_is_domain_free.py`), not a habit.

```mermaid
flowchart TD
    ui["kriko-ui/<br/>desktop shell, over HTTP"] --> app
    ext["extension/<br/>browser client, offline catalogs"] --> app
    app["src/app/<br/>CLI, local HTTP API, MCP, TUI"] --> eng
    pipe["src/app/pipeline/<br/>ledger and remediation"] --> eng
    pipe --> packs
    eng["src/kriko/<br/>store, ledger, lookup, ranking, research"]
    packs["packs/<br/>category data + per-category pipeline"]

    classDef brand fill:#1F4FFF,stroke:#86A3FF,color:#F2F5FF
    classDef plain fill:#090E1B,stroke:#3A4156,color:#C9D1EA
    class eng brand
    class ui,ext,app,pipe,packs plain
```

| Package | Owns |
|---|---|
| `extension/` | The primary surface. Reads listing pages, renders the panel, and runs `.kpack` lookup/search/compare offline in the browser. |
| `src/app/` | Optional interfaces: `kriko` CLI, local HTTP API, MCP server, operator TUI. |
| `src/app/pipeline/` | Runs a category's evidence ledger and repairs gaps. |
| `src/kriko/` | The engine. Imports nothing above it and knows no category. |
| `packs/` | One folder per category: data, vocabulary, trust tiers, builder. |
| `packs/<name>/pipeline/` | That category's ledger and grounded extraction. |

## Three invariants

1. `src/kriko/` never imports a package above it. An engine that knows one
   category ends data-only categories.
2. A catalog is read through the store, never imported as a Python package.
3. A deferred import inside a function body is the same violation, hidden.
   `src/app/pipeline/tests/test_repo_invariants.py` enforces all three.

A need from the wrong layer means the module moves — drivers to
`src/app/pipeline/`, interfaces to `src/app/`, category-specific to
`packs/<name>/`.

## Where to read

| Question | Start at |
|---|---|
| A listing becomes a panel | `extension/content.js` → `src/app/web/routers/analyze.py` → `src/kriko/lookup/match.py` |
| A problem did or did not appear | `src/kriko/lookup/rank.py`, `conditions.py`, `src/kriko/gates.py` |
| What a catalog contains | `packs/drill/` (smallest example) → `src/kriko/pack/manifest.py` |
| Build and install a catalog | `src/kriko/pack/build.py` → `src/kriko/store/packstore.py` |
| Evidence and quotations | `packs/<name>/pipeline/ledger/` → `src/kriko/ledger/` → `src/app/pipeline/ledger_run.py` |
| A refusal | `src/app/mcp_server.py`, `src/kriko/gates.py`, the catalog's vocabulary |
| Offline browser lookup | `extension/offline/sqlite.js` → `extension/offline/catalog.js` |
| Entry points | `extension/background.js`, `src/app/cli.py`, `src/app/web/app.py` |

## Commands

| Command | Does |
|---|---|
| `kriko` | Install, build, list, look up a catalog |
| `kriko tui` | Operator console |
| `python -m app.web` | Local API on `127.0.0.1:8787` (`/api/docs`) |
| `python -m app.mcp_server` | MCP server for an external agent |
| `python -m app.pipeline.ledger_run` | Ledger stages |
| `python -m app.pipeline.panel` | Spend, coverage, recent runs |
| `python -m app.pipeline.process` | One product, end to end |
| `kriko build packs/<name>` | Folder → `.kpack` |

The desktop shell is a supervisor, not a second engine: it starts the sidecar,
which binds a free port and prints `KRIKO_PORT <n>`, then polls `/api/health`.
Closing the window hides it; the tray quits.

## Two databases, on purpose

| File | Holds | Survives a catalog removal |
|---|---|---|
| `~/.kriko/knowledge.sqlite` | Catalogs: products, claims, sources | Only that catalog's rows go |
| `~/.kriko/app.sqlite` | History, settings, saved pages | Yes |

Interface state never enters the engine schema, and history never changes a
`content_digest`. `/api/health` reports both.

## Run the tests

```bash
tools/setup.sh        # once; never touches ~/.kriko
tools/gate.sh         # everything
tools/gate.sh py      # version, ruff, mypy, pytest
tools/gate.sh node    # extension suites
```

`pytest.ini` fixes the test paths: run `python -m pytest` bare, never with a
directory, or whole suites are skipped silently.
