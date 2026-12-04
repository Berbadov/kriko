# Kriko

[![version](https://img.shields.io/badge/version-0.4.1-1F3A63?style=flat-square&labelColor=0B1020)](https://github.com/Berbadov/kriko/releases/latest)
[![license](https://img.shields.io/badge/license-MIT-1F3A63?style=flat-square&labelColor=0B1020)](LICENSE)
[![site](https://img.shields.io/badge/kriko.cc-known%20problems-1F3A63?style=flat-square&labelColor=0B1020)](https://kriko.cc/problems/)

**What is known to go wrong with this exact product.** Kriko runs in your
browser, matches the listing against an installed catalog, and shows the sourced
problems, the exact variant, and the gaps. Nothing leaves the machine.

<p align="center">
  <a href="https://kriko.cc/guide/"><img src="docs/images/hero.webp" alt="The Kriko panel beside a phone listing, showing two reported faults with the page each came from."></a>
  <br>
  <sub>Every finding names the page it came from. <a href="https://kriko.cc/#film">Watch the film</a> · <a href="https://kriko.cc/guide/">Use it, step by step</a></sub>
</p>

| | |
|---|---|
| **Ask** about any product | A research turn reads the web, cites every page, and says when it could not find enough. |
| **Browse offline** | 32+ categories in installed `.kpack` catalogs, searched and matched in the browser. |
| **Compare** | Up to four products side by side, with the same checks and the source under each. |
| **Buy with context** | Price history, seller check, "how it fits you", and a purchase ledger. |
| **Own the data** | `~/.kriko` on your machine. No account, no analytics, no Kriko server. |

## Install the extension

Kriko is extension-first: no installer, no desktop app required.

1. **Chromium** (Chrome, Edge, Brave): open `chrome://extensions`, enable
   Developer mode, and load the unpacked `extension/` folder.
   **Firefox**: `python packaging/build_extension.py --output kriko-firefox.xpi`.
2. Open extension **Settings → Catalogs** and press **Update catalogs**.
3. Open any product page and press the toolbar button (or **Alt + K**).

The optional desktop app adds the full research workspace, price watches, and
catalog authoring. See [Use Kriko](docs/USAGE.md).

## How it works, in one picture

```mermaid
flowchart LR
    page["a listing page"] --> adapter["site adapter"]
    adapter --> keys["identity keys<br/>make=Toyota, model=Corolla"]
    keys --> match{"match against<br/>the catalog"}
    match -->|exact| answer["sourced problems"]
    match -->|several| shared["what they share"]
    match -->|close| probable["nearest, marked as a question"]
    match -->|none| gap["nearest product<br/>and the disagreeing key"]
```

The engine knows no product category: a new category is a folder of data under
`packs/`, never a code change. The rules and the reason are in
[Architecture](docs/ARCHITECTURE.md) and [How it works](docs/HOW_IT_WORKS.md).

## The stack, measured

Routing and extraction are compared against the previous code, not described:
**42/42** product-failure questions reach the installed records, **8/8**
documents keep their expected claims, and one live turn costs **$0.0060**. The
method and caveats are in [the benchmark note](benchmarks/stack-2026-10-25.md).

## Build and verify

Python 3.13+, Node 22, Bun 1.4.5.

```bash
tools/setup.sh
bun install --frozen-lockfile
tools/gate.sh
```

## Docs

| Read | For |
|---|---|
| [docs/README.md](docs/README.md) | the map: which doc answers what |
| [Use Kriko](docs/USAGE.md) | every screen, setting, and privacy switch |
| [How it works](docs/HOW_IT_WORKS.md) | matching, catalogs, evidence, files |
| [Architecture](docs/ARCHITECTURE.md) | package boundaries and where to read code |
| [Pack contract](docs/PACK_CONTRACT.md) | what a catalog contains and must declare |
| [Kriko Agent](docs/KRIKO_AGENT.md) | the research stack, its bounds and costs |
| [Design](docs/DESIGN.md) | colour, type, motion, and the rules the code enforces |
| [Procurement](docs/PROCUREMENT.md) | quotes, currencies, depreciation, export |
| [Shared access](docs/security/shared-access.md) | the password-and-code protocol |
| [CLAUDE.md](CLAUDE.md) | how agents work here, including how to write docs |

## License

[MIT](LICENSE).
