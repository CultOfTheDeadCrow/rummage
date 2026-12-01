#!/usr/bin/env python3
"""Draw the final PWA icons for the installed app (OFFL-01).

An original mark: a thick amber ring arc of 270 degrees, starting at the top and
running clockwise, on the dark background. No text and no trademark.

Run it from the repository root:
    python3 app/scripts/make-icons.py

(Not `python3 -I`: isolated mode hides a PIL installed in the user site-packages.)

It writes only into app/public/: apple-touch-icon.png (180), icon-192.png (192)
and icon-512.png (512). Uses PIL only. The amber ring is the final mark: the user chose
to keep it at the plan 05-07 checkpoint (OFFL-01, 2026-12-01).
"""
import os
import sys

from PIL import Image, ImageDraw

BG = (0x11, 0x12, 0x14)
AMBER = (0xF5, 0xB1, 0x3D)
SCALE = 4  # draw large, then downsample for smooth edges

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")
TARGETS = {"apple-touch-icon.png": 180, "icon-192.png": 192, "icon-512.png": 512}


def draw_icon(size: int) -> Image.Image:
    big = size * SCALE
    img = Image.new("RGB", (big, big), BG)
    d = ImageDraw.Draw(img)
    margin = big * 0.2
    width = round(big * 0.12)
    box = [margin, margin, big - margin, big - margin]
    # PIL angles run clockwise from 3 o'clock; start at the top (-90) for 270 degrees.
    d.arc(box, start=-90, end=180, fill=AMBER, width=width)
    return img.resize((size, size), Image.LANCZOS)


def main() -> int:
    out_dir = os.path.abspath(OUT_DIR)
    if not os.path.isdir(out_dir):
        print(f"output directory {out_dir} does not exist", file=sys.stderr)
        return 1
    for name, size in TARGETS.items():
        draw_icon(size).save(os.path.join(out_dir, name), "PNG")
        print(f"wrote {name} ({size}x{size})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
