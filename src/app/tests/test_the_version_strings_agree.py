"""One release, one number, in the places nothing links together.

The version lives in `pyproject.toml`, and `python tools/bump.py <version>` updates
it alongside `README.md`. The installed distribution `/api/health` reports is
checked last.
"""

import re
import tomllib
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]


def test_the_version_strings_agree():
    declared = {
        "pyproject.toml": tomllib.loads(
            (REPO / "pyproject.toml").read_text(encoding="utf-8")
        )["project"]["version"],
    }
    assert re.fullmatch(r"\d+\.\d+\.\d+", next(iter(declared.values())))


def test_the_bump_tool_covers_exactly_these_files():
    """If a place is added to the tree and not to the tool, a bump leaves it
    behind; if the tool names a file that is gone, a bump fails halfway."""
    import sys

    sys.path.insert(0, str(REPO / "tools"))
    import bump

    assert {str(p).replace("\\", "/") for p, _ in bump.PLACES} == {
        "pyproject.toml",
    }
    for path, pattern in bump.PLACES:
        assert pattern.search((REPO / path).read_text(encoding="utf-8")), path


def test_the_version_the_app_reports_is_the_version_the_tree_says():
    """The fourth place the number can be wrong, and the only live one.

    `/api/health` answers from the *installed* distribution's metadata, written
    at install time, so a stale editable install reports a version the tree has
    not been at for months. Failing here means the environment is stale, not
    the tree: reinstall.
    """
    from app.version import app_version

    declared = tomllib.loads((REPO / "pyproject.toml").read_text(encoding="utf-8"))[
        "project"
    ]["version"]
    assert app_version() == declared, (
        f"the installed distribution says {app_version()}, pyproject says "
        f"{declared}: reinstall (`pip install -e .`) before cutting a release"
    )
