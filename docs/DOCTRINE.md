# From request to done

How work gets from "the reader asked" to "the reader has it". Process is about a
fifth of the effort; the rest is the product. A rule stays only while it catches
a real defect.

| # | Rule | In one line |
|---|---|---|
| 1 | Know what was asked | Quote the reader, write **Done when** before code |
| 2 | Done is observed | Seen where the reader sees it, on Windows where it differs |
| 3 | Reproduce first | A bug fails on purpose before it is fixed |
| 4 | Test behaviour, not prose | A behaviour change brings its test in the same commit |
| 5 | Proof in the PR, sized to the change | What changed, what was seen, what is not done |
| 6 | Say when it fails | Partial is partial |

## 1. Know what was asked

Quote the reader, never paraphrase. Write **Done when** as a reader-visible
outcome. No "Done when" means not understood: ask. Up to a day of work lives in
the PR description; bigger work gets a GitHub issue from the **Request**
template, closed by `Closes #n`.

## 2. Done is observed

A changed screen gets a screenshot in the PR; a change with no screen is shown by
its output. Where Windows can differ (shell, installer, tray), say whether it was
checked there. Shipped is a double-clicked installer.

## 3. Reproduce first

A bug fails on purpose first: a test, a symptom script, or a reproduced screen.
Three failed fixes in one place mean the model of the problem is wrong.

## 4. Test behaviour, not prose

- A behaviour change brings its test in the same commit; a retired behaviour
  takes its test with it.
- Break a new guard once and watch it fail.
- Stub the edge (network, CLIs), not the middle.
- No test whose only job is to keep a document in step with code. What an agent
  *executes* from text is different: the generated skill and the tools a brief
  names stay tested.
- Run `tools/gate.sh` before every push. It has repeatedly caught real defects.

## 5. Proof in the PR

Every PR says what changed, what was observed (output or screenshot), and what it
does not do yet. A second, uninvolved agent reviews only PRs over about 500
changed lines or touching lookup and claim selection. The reader merges.

## 6. Say when it fails

Partial is partial: what is missing and why. "It should work" is not a status. A
button that cannot work on this machine says so, with the alternative beside it.

## Working tree

```bash
tools/setup.sh                 # idempotent; never touches ~/.kriko
tools/gate.sh                  # py, node, wheel
python tools/bump.py X.Y.Z     # version in every committed place
```

`bump.py --show --strict` checks the version strings and the installed
distribution metadata. It never commits or tags. Versions and README notes move
**at release**, together with the changelog entry — not per change.

## Branches and commits

Branch off `main`; nothing reaches `main` without the author asking.

| Prefix | For |
|---|---|
| `feat(<area>):` | New behaviour |
| `fix(<area>):` | A bug; name the cause |
| `refactor(<area>):` | Same behaviour, different structure |
| `docs:` | Documents only |
| `perf(<area>):` | Measured, with numbers |
| `chore(<area>):` | Housekeeping |

The body is for `git log` in six months: the cause, not the symptom, and what was
deliberately not done.

## Tests

```bash
python -m pytest      # bare: pytest.ini pins testpaths
bun run test          # extension scraper and panel
```

The suite must pass with no API keys and no `.env`; a keyed test belongs behind a
marker. Naming a directory on the pytest command line skips whole suites silently
— don't.

After moving a serving-path module:

```bash
python -c "import app.web.app, kriko.lookup, kriko.store"
python -m pytest src/app/pipeline/tests/test_repo_invariants.py
```

## Dead code

`grep` for a dotted path misses `from x import y` and reports live modules as
dead. Before deleting on "nothing imports this", check every import style, entry
point, and doc mention.

## The gate

| Stage | Catches |
|---|---|
| `bump.py --show --strict` | Version strings that disagree |
| `ruff`, `mypy` | Lint; types in `src/kriko`, `src/app`, `packs` |
| `pytest` | Full suite, layering and testpaths invariants |
| `smoke_wheel.sh` | A wheel that imports differently from the checkout |
| `bun run test` | Scraper and panel; a run of zero tests fails |
| `cargo check` / `test` | Desktop shell where a Rust toolchain exists |

The gate runs locally, by design, with no secrets. Do not block on CI: run the
gate, push, keep working. See [Architecture](ARCHITECTURE.md) for the layering
rules and the exact grep checks.
