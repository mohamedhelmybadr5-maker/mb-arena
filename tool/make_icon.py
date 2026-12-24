#!/usr/bin/env python3
"""Builds the launcher icon set from the source art.

The source art carries another product's wordmark in its lower third, so that
band is covered by a dark gradient panel and the app's own name (البدر) is set
into it. Nothing from the original wordmark is visible in the result.

    python3 tool/make_icon.py [path/to/source.jpg]
"""
import sys
from collections import deque

from PIL import Image, ImageDraw, ImageFilter, ImageFont

S = 1024
SRC = sys.argv[1] if len(sys.argv) > 1 else 'flutter_app/assets/icon/source-launcher.jpg'
OUT = 'flutter_app/assets/icon'
NAME = 'البدر'
FONT_PATH = '/usr/share/fonts/truetype/noto/NotoKufiArabic-Black.ttf'
INK = (10, 12, 16)


def strip_white_corners(im):
    """The source has white outside its own rounded frame; flood fill it away."""
    px = im.load()
    w, h = im.size
    seen = [[False] * w for _ in range(h)]
    q = deque()
    for x, y in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if min(px[x, y][:3]) > 190:
            seen[y][x] = True
            q.append((x, y))
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not seen[ny][nx] and min(px[nx, ny][:3]) > 190:
                seen[ny][nx] = True
                q.append((nx, ny))
    out = im.convert('RGBA')
    a = out.load()
    for y in range(h):
        row = seen[y]
        for x in range(w):
            if row[x]:
                a[x, y] = (0, 0, 0, 0)
    return out


def fit_font(text, target_w, path=FONT_PATH, hi=420):
    lo = 20
    best = None
    while lo <= hi:
        mid = (lo + hi) // 2
        f = ImageFont.truetype(path, mid)
        box = f.getbbox(text, direction='rtl', language='ar')
        w = box[2] - box[0]
        if w <= target_w:
            best = mid
            lo = mid + 1
        else:
            hi = mid - 1
    return ImageFont.truetype(path, best or 40)


def build():
    src = strip_white_corners(Image.open(SRC).convert('RGB'))
    base = Image.new('RGBA', (S, S), INK + (255,))
    base.alpha_composite(src)

    # ---- dark panel over the lower third: hides the foreign wordmark, holds our name
    panel = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    pp = panel.load()
    y0, y1 = int(S * 0.505), int(S * 0.60)
    for y in range(S):
        if y < y0:
            a = 0
        elif y < y1:
            t = (y - y0) / (y1 - y0)
            a = int(255 * (t ** 0.75) * 0.99)
        else:
            a = 252
        for x in range(S):
            pp[x, y] = (INK[0], INK[1], INK[2], a)
    base.alpha_composite(panel)

    # ---- the name, set in Arabic (raqm does the joining and the RTL run)
    font = fit_font(NAME, int(S * 0.64))
    mask = Image.new('L', (S, S), 0)
    cy = int(S * 0.775)
    ImageDraw.Draw(mask).text((S // 2, cy), NAME, font=font, fill=255,
                              anchor='mm', direction='rtl', language='ar')

    # dark outline + shadow so the letters hold up against the fire
    outline = mask.filter(ImageFilter.MaxFilter(11))
    base.alpha_composite(Image.composite(Image.new('RGBA', (S, S), (30, 12, 2, 240)),
                                        Image.new('RGBA', (S, S), (0, 0, 0, 0)), outline))
    shadow = mask.filter(ImageFilter.GaussianBlur(10))
    base.alpha_composite(Image.composite(Image.new('RGBA', (S, S), (0, 0, 0, 200)),
                                        Image.new('RGBA', (S, S), (0, 0, 0, 0)), shadow), (0, 7))

    # warm white to gold fill: keeps contrast at launcher size
    grad = Image.new('RGBA', (S, S))
    gp = grad.load()
    top, bot = (255, 253, 245), (255, 206, 110)
    for y in range(S):
        t = max(0.0, min(1.0, (y - (cy - 160)) / 330))
        c = tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3))
        for x in range(S):
            gp[x, y] = c + (255,)
    base.alpha_composite(Image.composite(grad, Image.new('RGBA', (S, S), (0, 0, 0, 0)), mask))

    base.convert('RGB').save(f'{OUT}/icon.png')

    # ---- adaptive layers
    bg = base.convert('RGB').filter(ImageFilter.GaussianBlur(30))
    bg = Image.eval(bg, lambda v: int(v * 0.55))
    bg.save(f'{OUT}/background.png')

    scale = 0.72
    inner = base.resize((int(S * scale), int(S * scale)), Image.LANCZOS)
    fg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    off = (S - inner.width) // 2
    fg.paste(inner, (off, off), inner)
    m = Image.new('L', (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle(
        [off - 1, off - 1, off + inner.width + 1, off + inner.height + 1],
        radius=int(inner.width * 0.155), fill=255)
    m = m.filter(ImageFilter.GaussianBlur(3))
    fg.putalpha(Image.composite(fg.getchannel('A'), Image.new('L', (S, S), 0), m))
    fg.save(f'{OUT}/foreground.png')
    print('icon set written from', SRC)


if __name__ == '__main__':
    build()
