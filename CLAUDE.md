Read and obey C:\Users\beraat\prj\AGENTS.md. Start your session in prj/.

## Technical facts

| Task | Command (run in the repo root) |
|---|---|
| Install the Python dependencies | `tools/setup.sh` |
| Run the Python tests | `python -m pytest` |
| Run the extension tests | `bun run test` |

- Run `python -m pytest` with no path argument. `pytest.ini` lists the test paths.
- `bun run test` runs `node --test "extension/tests/**/*.test.js"` (see `package.json`).
- The Python version is 3.13 or later (`requires-python` in `pyproject.toml`).
- `src/kriko/` is the engine. It imports nothing from `src/app/` or `packs/`.
- A product category is data in `packs/<name>/`. Do not add category data to `src/kriko/`.
- Code and tests read the `.md` files under `packs/`. Do not delete, move or rewrite them.
