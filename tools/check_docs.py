"""Keep the docs short and their links real.

The rules live in `CLAUDE.md` (Writing docs): one page, one job; answer first;
point instead of copying; visual before prose; delete instead of dating. Two of
them are mechanical, so they are checked here:

- every relative link in a Markdown file resolves;
- `docs/*.md` stays under 150 lines, the root README under 100, and no doc file
  carries a date in its name (git is the archive).

Exit 1 with one line per violation. No test imports this: it is a docs tool, and
`tools/gate.sh docs` runs it.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
SKIP_DIRS = {".git", "node_modules", ".venv", "venv", "build", "dist", ".worktrees",
             "__pycache__", ".expo", "release", "artifacts", "logs",
             "pytest-of-beraat", ".claude", ".agents", ".local-evaluation"}
LIMITS = {"README.md": 100}
DOC_LIMIT = 150
LINK = re.compile(r"(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
DATED = re.compile(r"\d{4}-\d{2}-\d{2}")


def markdown_files() -> list[Path]:
    found = []
    for path in ROOT.rglob("*.md"):
        parts = path.relative_to(ROOT).parts
        if any(part in SKIP_DIRS or part.startswith(".") for part in parts):
            continue
        found.append(path)
    return sorted(found)


def relative_links(text: str):
    for match in LINK.finditer(text):
        target = match.group(1)
        if target.startswith(("#", "http://", "https://", "mailto:", "/", "data:")):
            continue
        yield match.start(), target.split("#", 1)[0]


def check_links(path: Path, problems: list[str]) -> None:
    for offset, target in relative_links(path.read_text(encoding="utf-8", errors="ignore")):
        if not target:
            continue
        resolved = (path.parent / unquote(target)).resolve()
        if resolved.exists():
            continue
        line = path.read_text(encoding="utf-8", errors="ignore").count("\n", 0, offset) + 1
        problems.append(f"{path.relative_to(ROOT)}:{line}: link does not resolve: {target}")


def check_limits(path: Path, problems: list[str]) -> None:
    rel = path.relative_to(ROOT).as_posix()
    lines = len(path.read_text(encoding="utf-8", errors="ignore").splitlines())
    if re.fullmatch(r"docs/[^/]+\.md", rel):
        if lines > DOC_LIMIT:
            problems.append(f"{rel}: {lines} lines, limit {DOC_LIMIT}")
        if DATED.search(path.stem):
            problems.append(f"{rel}: dated filename; git is the archive, not docs/")
    limit = LIMITS.get(rel)
    if limit and lines > limit:
        problems.append(f"{rel}: {lines} lines, limit {limit}")


def main() -> int:
    problems: list[str] = []
    for path in markdown_files():
        check_links(path, problems)
        check_limits(path, problems)
    if problems:
        print("\n".join(problems), file=sys.stderr)
        print(f"\n{len(problems)} docs problem(s). See CLAUDE.md, Writing docs.",
              file=sys.stderr)
        return 1
    print(f"docs: {len(markdown_files())} files, links and limits clean")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
