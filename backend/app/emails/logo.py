"""Export the emails' mark: ``python -m app.emails.logo``.

The mark is the mascot in white on a green tile, a PNG at twice its shown size. The tile is
opaque, so the mascot reads on any background a mail client's dark mode puts behind it. Needs
``rsvg-convert`` (librsvg) on the PATH.
"""

from __future__ import annotations

import re
import subprocess
import tempfile
from pathlib import Path

from app.emails.tokens import LAYOUT, TOKENS

REPO = Path(__file__).resolve().parents[3]
SOURCE = REPO / "frontend" / "src" / "assets" / "grepthink-mark.svg"
TARGET = REPO / "frontend" / "public" / "email" / "mark@2x.png"

SCALE = 2
#: The mascot's height as a share of the tile's.
MASCOT_SHARE = 0.72


def tile_svg() -> str:
    """The tile as an SVG: the source's paths, recoloured and centred on a rounded square."""
    source = SOURCE.read_text(encoding="utf-8")
    box = re.search(r'viewBox="([\d.\s-]+)"', source)
    if box is None:
        raise ValueError("the mark has no viewBox")
    left, top, width, height = (float(part) for part in box.group(1).split())
    body = re.sub(
        r"<defs>.*?</defs>", "", source[source.index(">") + 1 : source.rindex("</svg>")], flags=re.S
    )
    side = int(LAYOUT["mark"]) * SCALE
    radius = int(TOKENS["gt-radius-sm"][:-2]) * SCALE
    green, white = TOKENS["gt-green-500"], TOKENS["gt-text-inverse"]
    scale = side * MASCOT_SHARE / height
    dx = (side - width * scale) / 2 - left * scale
    dy = (side - height * scale) / 2 - top * scale
    # In the source the body is green and its details white; on the tile they swap.
    style = f".cls-1{{fill:{green}}}.cls-2,.cls-3{{fill:{white}}}"
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{side}" height="{side}" viewBox="0 0 {side} {side}">'
        f"<style>{style}</style>"
        f'<rect width="{side}" height="{side}" rx="{radius}" fill="{green}"/>'
        f'<g transform="translate({dx:.3f} {dy:.3f}) scale({scale:.5f})">{body}</g></svg>'
    )


def main() -> None:
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".svg", encoding="utf-8") as handle:
        handle.write(tile_svg())
        handle.flush()
        subprocess.run(["rsvg-convert", handle.name, "-o", str(TARGET)], check=True)
    print(f"wrote {TARGET.relative_to(REPO)} ({TARGET.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
