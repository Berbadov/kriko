"""The extension's panel and options page use the app's face, shipped inside it.

Inter Tight is bundled as two variable files (Latin, and Latin Extended for the
Turkish letters), registered under Kriko's own family name, and named in the
manifest so a page can load them. Nothing is fetched: the files are the
extension's own, and the licence sits beside them.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

EXT = Path(__file__).resolve().parents[3] / "extension"
FONTS = EXT / "assets" / "fonts"


def test_the_face_and_its_licence_are_bundled():
    assert (FONTS / "InterTight-latin.woff2").is_file()
    assert (FONTS / "InterTight-latin-ext.woff2").is_file()
    assert "SIL Open Font License" in (FONTS / "OFL-InterTight.txt").read_text(encoding="utf-8")


def test_no_other_face_is_left_behind():
    # Two families, two files each: Latin and Latin Extended. A third family is
    # how a second face creeps back in, so the count is pinned.
    assert sorted(path.name for path in FONTS.iterdir() if path.suffix == ".woff2") == [
        "InterTight-latin-ext.woff2", "InterTight-latin.woff2",
        "Newsreader-latin-ext.woff2", "Newsreader-latin.woff2"]
    for licence in ("OFL-InterTight.txt", "OFL-Newsreader.txt"):
        assert "SIL Open Font License" in (FONTS / licence).read_text(encoding="utf-8"), licence


def test_the_panel_registers_what_is_shipped():
    source = (EXT / "hover_lite" / "hover_lite.js").read_text(encoding="utf-8")
    for name in re.findall(r'"(InterTight-[a-z-]+\.woff2)"', source):
        assert (FONTS / name).is_file(), name
    assert "InterTight-latin.woff2" in source and "InterTight-latin-ext.woff2" in source


def test_the_page_can_load_the_files():
    manifest = json.loads((EXT / "manifest.json").read_text(encoding="utf-8"))
    resources = [r for block in manifest["web_accessible_resources"] for r in block["resources"]]
    assert "assets/fonts/*.woff2" in resources


def test_both_sheets_use_the_same_family_name():
    for sheet in (EXT / "hover_lite" / "hover_lite.css", EXT / "options" / "options.css"):
        text = sheet.read_text(encoding="utf-8")
        assert "Kriko Display" not in text and "Kriko Mono" not in text, sheet.name
        assert "Kriko Sans" in text, sheet.name


def _palette(block: str) -> dict[str, str]:
    return {
        name: value.lower()
        for name, value in re.findall(r"--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})", block)
    }


def test_the_panel_and_the_page_keep_one_palette():
    panel = (EXT / "hover_lite" / "hover_lite.css").read_text(encoding="utf-8")
    options = (EXT / "options" / "options.css").read_text(encoding="utf-8")
    # Dark defaults and explicit light palette tokens must agree between panel
    # and options stylesheets.
    p_dark = _palette(panel[: panel.index("--light-bg-base:")])
    o_dark = _palette(options[: options.index("--light-bg-base:")])
    p_light = _palette(panel[panel.index("--light-bg-base:") : panel.index("/* END shared palette tokens */")])
    o_light = _palette(options[options.index("--light-bg-base:") : options.index("/* END shared palette tokens */")])
    for key in ("bg-base", "bg-panel", "fg", "brand", "ok-ink"):
        assert p_dark[key] == o_dark[key], f"dark {key} differs between panel and options"
    for key in ("light-bg-base", "light-bg-panel", "light-fg", "light-brand", "light-ok-ink"):
        assert p_light[key] == o_light[key], f"light {key} differs between panel and options"
