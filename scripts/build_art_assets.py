#!/usr/bin/env python3
"""Deterministic 2.5D Stop-Motion Wool & Clay Diorama Sprite Renderer & MaxRects PixiJS v8 Atlas Packer
for Boss, One Wrap! / 《老板来一卷》 (GOD-OF-PPT/cooking).

Reads data/textures.json (603 unique textures / 1,046 frames) and generates:
  - assets/atlases/<atlas_name>.webp  (9 uniform 1024x2048 RGBA WebP atlases)
  - assets/atlases/<atlas_name>.json  (PixiJS v8 / TexturePacker JSON-Hash descriptors
                                       with frames, animations, anchor pivots & slice9 borders)
"""
import hashlib
import json
import math
import time
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ART_SRC_DIR = ROOT / "art_src"
ATLAS_DIR = ROOT / "assets" / "atlases"
ATLAS_DIR.mkdir(parents=True, exist_ok=True)

OUTLINE = (59, 36, 22, 255)      # #3B2416 warm espresso felt/clay contour (zero pure black)
OUTLINE_SOFT = (59, 36, 22, 165)
HILITE = (244, 236, 220, 48)     # Subtle matte warm cloth lift (zero plastic specular sheen!)
STITCH_RED = (168, 77, 58, 210)  # #A84D3A hand-stitched red linen thread
STITCH_CREAM = (243, 228, 207, 200)
SHADE = (59, 36, 22, 58)
WHITE = (248, 243, 232, 255)     # Warm wool cream (no harsh pure digital #FFFFFF)
GOLD = (224, 178, 72, 255)       # Matte antique brass/ochre gold
GOLD_DARK = (165, 118, 42, 255)
RED_ALERT = (186, 90, 60, 255)   # #BA5A3C unglazed terracotta red
GREEN_OK = (93, 122, 79, 255)    # #5D7A4F matte sage wool
BLUE_COOL = (76, 118, 148, 255)  # Matte slate indigo
WOOD_LIGHT = (234, 224, 204, 255)
WOOD_MID = (184, 139, 93, 255)
WOOD_DARK = (58, 37, 24, 255)
STEEL_LIGHT = (203, 213, 225, 255)
STEEL_MID = (148, 163, 184, 255)
STEEL_DARK = (71, 85, 105, 255)
MEAT_BASE = (148, 72, 34, 255)
MEAT_DARK = (96, 42, 18, 255)
MEAT_SEAR = (196, 112, 54, 255)
TORTILLA = (245, 226, 184, 255)
TORTILLA_SPECK = (196, 150, 92, 255)
FRIES_GOLD = (250, 204, 21, 255)
FRIES_CRISP = (217, 138, 16, 255)
PICKLE_GREEN = (74, 178, 72, 255)
PICKLE_DARK = (38, 114, 42, 255)
MAYO_CREAM = (255, 250, 232, 255)
POM_RUBY = (166, 22, 52, 255)
HARISSA_FIRE = (234, 62, 24, 255)
CHEESE_YEL = (251, 191, 36, 255)
TOMATO_RED = (232, 54, 46, 255)
ONION_PURP = (168, 85, 200, 255)
SKIN_WARM = (246, 200, 162, 255)


def rgba(hex_str, a=255):
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def mix(c1, c2, t):
    return tuple(int(c1[i] * (1 - t) + c2[i] * t) for i in range(4))


def seed_rng(tid, f):
    h = hashlib.md5(f"{tid}_{f}".encode("utf-8")).digest()
    return [b / 255.0 for b in h]


def new_canvas(w, h, ss=2):
    im = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im), w * ss, h * ss, ss


def apply_matte_craft_grain(im):
    """Applies subtle deterministic woven-linen / wool-felt matte micro-texture (zero plastic sheen)."""
    w, h = im.size
    if w * h > 160000:
        return im  # Skip full-bleed photos (already real photography)
    px = im.load()
    for y in range(h):
        row_mod = (y & 1) * 2 - 1
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 30:
                continue
            # Subtle cross-hatch linen/felt weave delta (-4..+4)
            delta = (((x * 7 + y * 13) & 7) - 3) + row_mod
            px[x, y] = (
                max(0, min(255, r + delta)),
                max(0, min(255, g + delta)),
                max(0, min(255, b + delta)),
                a,
            )
    return im


def finish(im, w, h, ss=2):
    out = im if ss == 1 else im.resize((w, h), Image.Resampling.LANCZOS)
    return apply_matte_craft_grain(out)


def rrect(d, box, r, fill, outline=OUTLINE, width=4):
    x0, y0, x1, y1 = box
    if x1 <= x0 or y1 <= y0:
        return
    rr = max(1, min(r, int((x1 - x0) / 2), int((y1 - y0) / 2)))
    d.rounded_rectangle([x0, y0, x1, y1], radius=rr, fill=fill, outline=outline, width=width)


def bevel_box(d, box, r, fill, outline=OUTLINE, width=4):
    """Zero-plastic stitched kraft/linen craft panel (replaces glossy gel bevels)."""
    x0, y0, x1, y1 = box
    rrect(d, box, r, fill, outline, width)
    if x1 - x0 > 26 and y1 - y0 > 26:
        # Subtle inner hand-stitched dashed thread border
        inset = max(6, width + 3)
        ix0, iy0, ix1, iy1 = x0 + inset, y0 + inset, x1 - inset, y1 - inset
        lum = (fill[0] + fill[1] + fill[2]) / 3
        stitch = STITCH_RED if lum > 155 else STITCH_CREAM
        step = 12
        for sx in range(int(ix0), int(ix1), step):
            d.line([(sx, iy0), (min(ix1, sx + 6), iy0)], fill=stitch, width=2)
            d.line([(sx, iy1), (min(ix1, sx + 6), iy1)], fill=stitch, width=2)
        for sy in range(int(iy0), int(iy1), step):
            d.line([(ix0, sy), (ix0, min(iy1, sy + 6))], fill=stitch, width=2)
            d.line([(ix1, sy), (ix1, min(iy1, sy + 6))], fill=stitch, width=2)
        # Subtle bottom matte shadow edge (no glossy top bar!)
        d.line([(x0 + r, y1 - width - 1), (x1 - r, y1 - width - 1)], fill=SHADE, width=max(2, width - 1))


def draw_star(d, cx, cy, r_out, r_in, fill, outline=OUTLINE, width=3, pts=5):
    verts = []
    for i in range(pts * 2):
        ang = -math.pi / 2 + i * math.pi / pts
        r = r_out if i % 2 == 0 else r_in
        verts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
    d.polygon(verts, fill=fill, outline=outline)
    if width > 1:
        d.line(verts + [verts[0]], fill=outline, width=width, joint="curve")


def draw_soft_ellipse(im, box, color, blur=8):
    tmp = Image.new("RGBA", im.size, (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp)
    td.ellipse(box, fill=color)
    tmp = tmp.filter(ImageFilter.GaussianBlur(blur))
    im.alpha_composite(tmp)


# ==============================================================================
# SPECIALIZED RENDERERS BY ASSET DOMAIN
# ==============================================================================
def render_diorama_env(t, f):
    tid, w, h = t["id"], t["width"], t["height"]
    ss = 1 if w * h > 160000 else 2
    im, d, W, H, s = new_canvas(w, h, ss)
    ow = 2 * s

    if "TILT_SHIFT_VIGNETTE" in tid:
        for y in range(H):
            t_edge = max(0.0, 1.0 - min(y, H - 1 - y) / (H * 0.42))
            a = int(115 * (t_edge ** 1.6))
            d.line([(0, y), (W, y)], fill=(34, 20, 16, a))
        return finish(im, w, h, ss)

    if "BOX_DROP_SHADOW" in tid:
        draw_soft_ellipse(im, [W * 0.05, H * 0.12, W * 0.95, H * 0.88], (24, 14, 10, 145), blur=max(3, int(8 * s)))
        return finish(im, w, h, ss)

    # Chapter palette selection
    if "CH1" in tid or "LUXURY" in tid:
        bg_top, bg_bot, tile_a, tile_b, wall_c, plinth_c = (
            rgba("#4A3429"), rgba("#2E1F19"), rgba("#E8D5B7"), rgba("#D6BE99"), rgba("#C95B3B"), rgba("#6E4730")
        )
    elif "CH2" in tid:
        bg_top, bg_bot, tile_a, tile_b, wall_c, plinth_c = (
            rgba("#334155"), rgba("#1E293B"), rgba("#CBD5E1"), rgba("#B4C2D1"), rgba("#E67E22"), rgba("#485460")
        )
    elif "CH3" in tid:
        bg_top, bg_bot, tile_a, tile_b, wall_c, plinth_c = (
            rgba("#155E75"), rgba("#0C3747"), rgba("#A9744F"), rgba("#8F5F3E"), rgba("#7C2D12"), rgba("#5C3A21")
        )
    else:
        bg_top, bg_bot, tile_a, tile_b, wall_c, plinth_c = (
            rgba("#2E1626"), rgba("#160A12"), rgba("#4A3B47"), rgba("#3B2E38"), rgba("#5B21B6"), rgba("#3D2229")
        )

    if "BACKDROP" in tid or "SPLASH_BG" in tid:
        for y in range(0, H, max(1, 2 * s)):
            c = mix(bg_top, bg_bot, y / max(1, H - 1))
            d.rectangle([0, y, W, y + 2 * s], fill=c)
        # Subtle thematic pattern
        if "CH2" in tid:
            for x in [W * 0.2, W * 0.8]:
                d.line([(x, 0), (x, H)], fill=(255, 255, 255, 36), width=3 * s)
        elif "CH3" in tid:
            for y in range(20 * s, H, 44 * s):
                d.arc([10 * s, y, W - 10 * s, y + 28 * s], 10, 170, fill=(147, 197, 253, 55), width=2 * s)
        elif "CH4" in tid:
            draw_soft_ellipse(im, [W * 0.1, H * 0.72, W * 0.9, H * 1.05], (255, 87, 34, 90), blur=18 * s)
        else:
            for x in range(0, W, 38 * s):
                d.line([(x, 0), (x, H)], fill=(255, 240, 215, 18), width=2 * s)
        return finish(im, w, h, ss)

    if "STREET_" in tid:
        sky_top = rgba("#1E1B4B") if ("CH1" in tid or "CH4" in tid) else rgba("#312E81")
        sky_bot = rgba("#9A3412") if "CH1" in tid else (rgba("#C2410C") if "CH2" in tid else rgba("#164E63"))
        for y in range(0, H, 2 * s):
            d.rectangle([0, y, W, y + 2 * s], fill=mix(sky_top, sky_bot, y / max(1, H - 1)))
        # Bazaar silhouettes / domes / buildings
        for i in range(7):
            bx = int(i * W / 7)
            bw = int(W / 6.2)
            bh = int(H * (0.35 + 0.12 * ((i * 3) % 3)))
            d.rectangle([bx, H - bh, bx + bw, H], fill=(28, 20, 32, 165))
            if "CH4" in tid or "CH1" in tid:
                d.ellipse([bx + bw * 0.15, H - bh - bw * 0.35, bx + bw * 0.85, H - bh + bw * 0.2], fill=(42, 24, 48, 175))
            # Lit warm windows
            for wx in range(bx + 12 * s, bx + bw - 14 * s, 20 * s):
                d.rectangle([wx, H - bh + 18 * s, wx + 10 * s, H - bh + 32 * s], fill=(253, 224, 71, 140))
        return finish(im, w, h, ss)

    if "PLINTH" in tid or "CHASSIS" in tid:
        col = rgba("#E67E22") if "TRUCK_L" in tid else (rgba("#2980B9") if "TRUCK_R" in tid else plinth_c)
        bevel_box(d, [2 * s, 2 * s, W - 2 * s, H - 2 * s], 8 * s, col, OUTLINE, ow)
        # Cross-section strata detail (bricks, rivets, planks, magma veins)
        if "CH1" in tid:
            for row_i, y in enumerate(range(10 * s, H - 8 * s, 16 * s)):
                d.line([(6 * s, y), (W - 6 * s, y)], fill=OUTLINE_SOFT, width=2 * s)
                off = 14 * s if row_i % 2 else 0
                for x in range(off + 10 * s, W - 10 * s, 32 * s):
                    d.line([(x, y), (x, min(H - 6 * s, y + 16 * s))], fill=OUTLINE_SOFT, width=2 * s)
        elif "CH4" in tid:
            glow_a = 150 + int(95 * abs(math.sin((f + 1) * math.pi / 4)))
            for i in range(6):
                x0 = int(W * (0.08 + i * 0.16))
                d.line([(x0, 8 * s), (x0 + 22 * s, H * 0.55), (x0 - 10 * s, H - 8 * s)], fill=(255, 110, 28, glow_a), width=4 * s)
                d.line([(x0, 8 * s), (x0 + 22 * s, H * 0.55), (x0 - 10 * s, H - 8 * s)], fill=(254, 240, 138, glow_a), width=2 * s)
        else:
            for x in range(16 * s, W - 12 * s, 34 * s):
                d.ellipse([x - 4 * s, H * 0.45, x + 4 * s, H * 0.45 + 8 * s], fill=GOLD if "CH3" in tid else STEEL_LIGHT, outline=OUTLINE, width=s)
        return finish(im, w, h, ss)

    if "FLOOR" in tid:
        if "ABYSS" in tid or "LAVA_PIT" in tid:
            base = rgba("#0E7490") if "SEA" in tid else (rgba("#EA580C") if "LAVA" in tid else rgba("#1E293B"))
            d.rectangle([0, 0, W, H], fill=base)
            shift = int((f / 4.0) * W)
            accent = (224, 242, 254, 150) if "SEA" in tid else ((254, 240, 138, 190) if "LAVA" in tid else (255, 255, 255, 110))
            for i in range(3):
                yy = int((i * H / 3 + shift) % H)
                d.line([(8 * s, yy), (W - 8 * s, yy)], fill=accent, width=3 * s)
        elif "EDGE_HAZARD" in tid:
            d.rectangle([0, 0, W, H], fill=GOLD)
            for x in range(-H, W + H, 20 * s):
                d.polygon([(x, 0), (x + 10 * s, 0), (x - H + 10 * s, H), (x - H, H)], fill=OUTLINE)
        elif "CROSSWALK" in tid:
            d.rectangle([0, 0, W, H], fill=rgba("#334155"))
            for y in range(6 * s, H - 6 * s, 18 * s):
                d.rectangle([6 * s, y, W - 6 * s, y + 10 * s], fill=WHITE)
        elif "OIL" in tid or "PUDDLE" in tid:
            col = (180, 110, 30, 95) if "OIL" in tid else (147, 197, 253, 125)
            d.ellipse([8 * s, 8 * s, W - 8 * s, H - 8 * s], fill=col)
            d.arc([16 * s, 14 * s, W - 20 * s, H - 18 * s], 190, 320, fill=(255, 255, 255, 160), width=2 * s)
        else:
            col = tile_b if "_B" in tid else tile_a
            if "MAT" in tid or "CARPET" in tid:
                col = rgba("#B91C1C")
            d.rectangle([0, 0, W, H], fill=col, outline=mix(col, OUTLINE, 0.25), width=2 * s)
            d.line([(3 * s, 3 * s), (W - 3 * s, 3 * s)], fill=HILITE, width=s)
            if "MAT" in tid or "CARPET" in tid:
                rrect(d, [8 * s, 8 * s, W - 8 * s, H - 8 * s], 4 * s, None, GOLD, 2 * s)
        return finish(im, w, h, ss)

    if "AWNING" in tid:
        c1 = rgba("#DC2626") if "CH1" in tid else (rgba("#E67E22") if "CH2" in tid else (rgba("#E7D7B1") if "CH3" in tid else rgba("#5B21B6")))
        c2 = WHITE if "CH1" in tid else (rgba("#2980B9") if "CH2" in tid else (rgba("#C8B088") if "CH3" in tid else GOLD))
        stripes = 12
        sw = W / stripes
        for i in range(stripes):
            x0, x1 = int(i * sw), int((i + 1) * sw)
            sc = c1 if i % 2 == 0 else c2
            d.rectangle([x0, 0, x1, H - 14 * s], fill=sc, outline=OUTLINE, width=ow)
            d.pieslice([x0, H - 28 * s, x1, H], 0, 180, fill=sc, outline=OUTLINE, width=ow)
        return finish(im, w, h, ss)

    if "WALL" in tid or "COUNTER_" in tid or "TRIM" in tid or "SIGN" in tid or "LIGHTS" in tid:
        if "LIGHTS" in tid:
            d.arc([10 * s, -H * 0.4, W - 10 * s, H * 0.7], 0, 180, fill=OUTLINE, width=3 * s)
            for i in range(10):
                lx = int(W * (0.07 + i * 0.095))
                ly = int(H * (0.35 + 0.25 * math.sin(i * math.pi / 9)))
                bright = (i + f) % 2 == 0
                c = GOLD if bright else rgba("#F59E0B")
                if bright:
                    draw_soft_ellipse(im, [lx - 14 * s, ly - 14 * s, lx + 14 * s, ly + 14 * s], (253, 224, 71, 140), blur=4 * s)
                d.ellipse([lx - 6 * s, ly - 6 * s, lx + 6 * s, ly + 6 * s], fill=c, outline=OUTLINE, width=2 * s)
            return finish(im, w, h, ss)
        col = rgba("#F59E0B") if ("LUXURY" in tid or "SIGN" in tid) else (WOOD_MID if "COUNTER" in tid else wall_c)
        if "STEEL" in tid:
            col = STEEL_LIGHT
        elif "MARBLE" in tid:
            col = rgba("#292524")
        elif "PAINT" in tid:
            col = rgba("#FEF3C7")
        bevel_box(d, [2 * s, 2 * s, W - 2 * s, H - 2 * s], 6 * s, col, OUTLINE, ow)
        # Cutaway top thickness rim on walls
        if "WALL" in tid and W > H:
            d.rectangle([4 * s, 4 * s, W - 4 * s, 14 * s], fill=mix(col, WHITE, 0.55), outline=OUTLINE, width=s)
        if "LUXURY" in tid or "MARBLE" in tid or "SIGN" in tid:
            rrect(d, [10 * s, 10 * s, W - 10 * s, H - 10 * s], 4 * s, None, GOLD, 2 * s)
        return finish(im, w, h, ss)

    if "WHEEL" in tid:
        d.ellipse([4 * s, 4 * s, W - 4 * s, H - 4 * s], fill=rgba("#1F2937"), outline=OUTLINE, width=ow)
        d.ellipse([W * 0.24, H * 0.24, W * 0.76, H * 0.76], fill=STEEL_LIGHT, outline=OUTLINE, width=ow)
        ang = f * math.pi / 4
        cx, cy = W / 2, H / 2
        for k in range(4):
            a = ang + k * math.pi / 2
            d.line([(cx, cy), (cx + math.cos(a) * W * 0.22, cy + math.sin(a) * H * 0.22)], fill=OUTLINE, width=2 * s)
        return finish(im, w, h, ss)

    if "RAIN" in tid or "SPARKS" in tid or "WAVE" in tid or "LAVA_ABYSS" in tid or "LANE_MARK" in tid or "RIM_GLOW" in tid or "HEADLIGHT" in tid:
        if "LANE_MARK" in tid:
            off = int((f / 2.0) * 60 * s)
            for y in range(-60 * s + off, H, 60 * s):
                d.rectangle([W * 0.25, y, W * 0.75, y + 32 * s], fill=(255, 255, 255, 210))
        elif "HEADLIGHT" in tid or "RIM_GLOW" in tid:
            c = (255, 246, 200, 120) if "HEADLIGHT" in tid else (255, 87, 34, 110 + 35 * f)
            draw_soft_ellipse(im, [W * 0.08, H * 0.08, W * 0.92, H * 0.92], c, blur=10 * s)
        elif "RAIN" in tid:
            for i in range(28):
                rx = int(((i * 37 + f * 19) % max(1, w)) * s)
                ry = int(((i * 53 + f * 41) % max(1, h)) * s)
                d.line([(rx, ry), (rx - 10 * s, ry + 26 * s)], fill=(186, 230, 253, 145), width=2 * s)
        elif "SPARKS" in tid:
            for i in range(18):
                rx = int(((i * 41 + f * 13) % max(1, w)) * s)
                ry = int(((i * 61 - f * 25) % max(1, h)) * s)
                d.ellipse([rx - 3 * s, ry - 3 * s, rx + 3 * s, ry + 3 * s], fill=GOLD if i % 2 == 0 else rgba("#FB923C"))
        else:
            c = rgba("#EA580C") if "LAVA" in tid else (186, 230, 253, 180)
            for i in range(5):
                yy = int(((i * H / 5) + f * 14 * s) % H)
                d.arc([8 * s, yy, W - 8 * s, yy + 22 * s], 10, 170, fill=c, width=3 * s)
        return finish(im, w, h, ss)

    # Generic env prop (poster, lantern, barrel, incense lamp, exhaust, banner)
    bevel_box(d, [8 * s, 8 * s, W - 8 * s, H - 8 * s], 10 * s, wall_c, OUTLINE, ow)
    draw_star(d, W / 2, H / 2, min(W, H) * 0.25, min(W, H) * 0.12, GOLD, OUTLINE, 2 * s)
    return finish(im, w, h, ss)


def render_station(t, f):
    tid, w, h = t["id"], t["width"], t["height"]
    im, d, W, H, s = new_canvas(w, h, 2)
    ow = 4

    if tid.endswith("_AO"):
        draw_soft_ellipse(im, [W * 0.08, H * 0.14, W * 0.92, H * 0.88], (32, 18, 12, 130), blur=8)
        return finish(im, w, h, 2)

    # Shawarma Spit 12-Layer Volumetric Stack!
    if "SPIT" in tid:
        if "MEAT_BOT" in tid or "MEAT_L" in tid or "MEAT_TOP" in tid:
            # Conical roasted meat ring with 4-frame rotating char streaks!
            bevel_box(d, [6, 6, W - 6, H - 6], int(H * 0.38), MEAT_BASE, OUTLINE, ow)
            d.ellipse([10, 8, W - 10, H * 0.56], fill=MEAT_SEAR, outline=OUTLINE_SOFT, width=2)
            # Rotating sear stripes
            for k in range(5):
                px = int(((k * 0.22 + f * 0.06) % 0.86 + 0.07) * W)
                d.line([(px, int(H * 0.35)), (px + 10, int(H * 0.82))], fill=MEAT_DARK, width=5)
                d.ellipse([px + 4, int(H * 0.48), px + 11, int(H * 0.58)], fill=HILITE)
            if "MEAT_TOP" in tid:
                d.ellipse([W * 0.32, 4, W * 0.68, H * 0.42], fill=TOMATO_RED, outline=OUTLINE, width=3)
            return finish(im, w, h, 2)
        if "SKEWER_BARE" in tid:
            d.rectangle([W * 0.44, 12, W * 0.56, H - 10], fill=STEEL_LIGHT, outline=OUTLINE, width=3)
            d.line([(W * 0.48, 16), (W * 0.48, H - 14)], fill=WHITE, width=2)
            return finish(im, w, h, 2)
        if "SLICE_10_CAP" in tid:
            d.ellipse([8, H * 0.35, W - 8, H - 6], fill=STEEL_MID, outline=OUTLINE, width=ow)
            d.ellipse([W * 0.36, 4, W * 0.64, H * 0.52], fill=GOLD, outline=OUTLINE, width=3)
            return finish(im, w, h, 2)
        if "BURNER" in tid:
            c = rgba("#EA580C") if "GLOW" in tid else STEEL_DARK
            bevel_box(d, [8, 8, W - 8, H - 8], 10, STEEL_MID, OUTLINE, ow)
            for y in range(24, H - 24, 24):
                glow_c = (254, 240, 138, 255) if ("GLOW" in tid and (f % 2 == 0)) else c
                rrect(d, [18, y, W - 18, y + 14], 4, glow_c, OUTLINE, 2)
            return finish(im, w, h, 2)
        if "DRIP" in tid:
            bevel_box(d, [6, 10, W - 6, H - 6], 14, STEEL_LIGHT, OUTLINE, ow)
            if "HALF" in tid or "FULL" in tid:
                n = 6 if "HALF" in tid else 14
                for i in range(n):
                    mx = int(W * (0.18 + (i * 0.13) % 0.64))
                    my = int(H * (0.30 + ((i * 7) % 5) * 0.08))
                    rrect(d, [mx, my, mx + 26, my + 12], 5, MEAT_BASE if i % 2 == 0 else MEAT_SEAR, OUTLINE, 2)
            return finish(im, w, h, 2)
        if "KNIFE" in tid or "CUTTER" in tid:
            if "LV3" in tid or "LV2" in tid:
                col = GOLD if "LV3" in tid else STEEL_LIGHT
                d.rectangle([14, 14, 28, H - 14], fill=STEEL_DARK, outline=OUTLINE, width=3)
                d.rectangle([W - 28, 14, W - 14, H - 14], fill=STEEL_DARK, outline=OUTLINE, width=3)
                by = int(H * (0.25 + 0.14 * f))
                bevel_box(d, [12, by, W - 12, by + 26], 8, col, OUTLINE, ow)
                if "LV3" in tid:
                    d.line([(20, by + 13), (W - 20, by + 13)], fill=RED_ALERT, width=4)
            else:
                rrect(d, [6, H * 0.35, W * 0.32, H * 0.65], 6, WOOD_DARK, OUTLINE, 3)
                d.polygon([(W * 0.30, H * 0.30), (W - 8, H * 0.38), (W - 14, H * 0.66), (W * 0.30, H * 0.68)], fill=STEEL_LIGHT, outline=OUTLINE)
                if "DUAL" in tid:
                    d.line([(W * 0.34, H * 0.48), (W - 14, H * 0.48)], fill=GOLD, width=4)
            return finish(im, w, h, 2)
        if "SHAVE_FLY" in tid:
            for k in range(3):
                ox = (k * 16 + f * 6) % (W - 24)
                oy = (k * 14 + f * 8) % (H - 18)
                rrect(d, [ox, oy, ox + 22, oy + 12], 4, MEAT_SEAR, OUTLINE, 2)
            return finish(im, w, h, 2)
        if "RESTOCK_PROMPT" in tid:
            bevel_box(d, [6, 6, W - 6, H - 14], 16, WHITE, RED_ALERT, 4)
            rrect(d, [W * 0.32, H * 0.20, W * 0.68, H * 0.66], 10, MEAT_BASE, OUTLINE, 3)
            return finish(im, w, h, 2)
        # Base cabinet
        bevel_box(d, [10, 16, W - 10, H - 8], 12, STEEL_MID, OUTLINE, ow)
        rrect(d, [18, 22, W - 18, H * 0.44], 8, STEEL_LIGHT, OUTLINE, 3)
        for kx in [W * 0.32, W * 0.5, W * 0.68]:
            d.ellipse([kx - 9, H * 0.62, kx + 9, H * 0.62 + 18], fill=RED_ALERT if kx == W * 0.5 else OUTLINE, outline=OUTLINE, width=2)
        return finish(im, w, h, 2)

    # Crates & Distinct Top Ingredient Piles
    if "CRATE" in tid:
        if "TOP_" in tid:
            if "TORTILLA" in tid:
                for i in range(3):
                    d.ellipse([14, H * 0.28 - i * 8, W - 14, H * 0.88 - i * 8], fill=TORTILLA, outline=OUTLINE, width=3)
            elif "POTATO" in tid:
                for px, py in [(0.3, 0.45), (0.65, 0.42), (0.48, 0.65), (0.28, 0.7), (0.7, 0.68)]:
                    d.ellipse([W * px - 18, H * py - 14, W * px + 18, H * py + 14], fill=rgba("#CA8A04"), outline=OUTLINE, width=3)
            elif "PICKLE" in tid:
                rrect(d, [W * 0.22, 8, W * 0.78, H - 8], 14, (187, 247, 208, 220), OUTLINE, 3)
                for px in [0.36, 0.5, 0.64]:
                    rrect(d, [W * px - 8, 20, W * px + 8, H - 16], 6, PICKLE_GREEN, OUTLINE, 2)
            elif "TOMATO" in tid:
                d.ellipse([14, 14, W * 0.56, H - 14], fill=TOMATO_RED, outline=OUTLINE, width=3)
                d.ellipse([W * 0.42, 18, W - 12, H - 10], fill=ONION_PURP, outline=OUTLINE, width=3)
            elif "CHEESE" in tid:
                d.polygon([(14, H - 14), (W - 14, H - 14), (W * 0.72, 12)], fill=CHEESE_YEL, outline=OUTLINE)
                d.line([(14, H - 14), (W - 14, H - 14), (W * 0.72, 12), (14, H - 14)], fill=OUTLINE, width=3)
                d.ellipse([W * 0.44, H * 0.52, W * 0.58, H * 0.68], fill=GOLD_DARK)
            elif "MEAT_BLOCK" in tid:
                rrect(d, [W * 0.24, 10, W * 0.76, H - 10], 14, MEAT_BASE, OUTLINE, 3)
                d.line([(W * 0.5, 4), (W * 0.5, H - 4)], fill=STEEL_LIGHT, width=5)
            elif "LENTIL" in tid:
                rrect(d, [16, 12, W - 16, H - 10], 16, WOOD_LIGHT, OUTLINE, 3)
                d.ellipse([24, 18, W - 24, H * 0.58], fill=rgba("#EA580C"), outline=OUTLINE, width=2)
            elif "KIBBEH" in tid:
                for px, py in [(0.32, 0.42), (0.68, 0.42), (0.5, 0.68)]:
                    d.ellipse([W * px - 22, H * py - 12, W * px + 22, H * py + 12], fill=rgba("#B45309"), outline=OUTLINE, width=3)
            else:  # SAUCE
                for i, col in enumerate([MAYO_CREAM, POM_RUBY, HARISSA_FIRE]):
                    bx = int(W * (0.18 + i * 0.28))
                    rrect(d, [bx, 12, bx + 24, H - 10], 8, col, OUTLINE, 3)
            return finish(im, w, h, 2)
        if "GLOW" in tid:
            a = 120 + 30 * (f % 2)
            rrect(d, [6, 6, W - 6, H - 6], 18, None, (253, 224, 71, a), 8)
            return finish(im, w, h, 2)
        col = rgba("#DBEAFE") if "FROST" in tid else WOOD_MID
        bevel_box(d, [8, 12, W - 8, H - 8], 10, col, OUTLINE, ow)
        for y in range(32, H - 20, 26):
            d.line([(12, y), (W - 12, y)], fill=OUTLINE_SOFT, width=3)
        return finish(im, w, h, 2)

    # Fryer Sandwich Layers
    if "FRYER" in tid:
        if "OIL_BACK" in tid:
            rrect(d, [6, 6, W - 6, H - 6], 10, rgba("#D97706"), OUTLINE, 3)
        elif "OIL_BUBBLE" in tid:
            rrect(d, [6, 8, W - 6, H - 6], 10, (250, 204, 21, 130), None, 0)
            for k in range(7):
                bx = int(((k * 29 + f * 17) % (W - 28)) + 14)
                by = int(((k * 19 + f * 11) % (H - 28)) + 14)
                d.ellipse([bx - 7, by - 7, bx + 7, by + 7], fill=(254, 249, 195, 210), outline=GOLD_DARK, width=2)
        elif "BASKET" in tid:
            col = STEEL_DARK if "BACK" in tid else STEEL_LIGHT
            rrect(d, [10, 14, W - 10, H - 10], 8, (148, 163, 184, 70), col, 4)
            for gx in range(22, W - 16, 16):
                d.line([(gx, 16), (gx, H - 12)], fill=col, width=2)
            if "FRONT" in tid:
                rrect(d, [W * 0.35, 2, W * 0.65, 22], 6, RED_ALERT, OUTLINE, 3)
        elif "FILL_" in tid:
            c = TORTILLA if "RAW" in tid else (FRIES_GOLD if "GOLD" in tid else (rgba("#B45309") if "KIBBEH" in tid else rgba("#1F2937")))
            for k in range(8):
                fx = 14 + (k * 13) % (W - 34)
                fy = 12 + (k * 9) % (H - 26)
                rrect(d, [fx, fy, fx + 18, fy + 14], 4, c, OUTLINE, 2)
        elif "FRONT_LIP" in tid:
            bevel_box(d, [4, 4, W - 4, H - 4], 8, STEEL_LIGHT, OUTLINE, ow)
        elif "LED" in tid:
            c = GREEN_OK if f == 0 else RED_ALERT
            d.ellipse([6, 6, W - 6, H - 6], fill=c, outline=OUTLINE, width=3)
        else:
            c = GOLD if "LV3" in tid else (STEEL_LIGHT if "LV2" in tid else STEEL_MID)
            bevel_box(d, [8, 12, W - 8, H - 8], 12, c, OUTLINE, ow)
            rrect(d, [18, 22, W - 18, H * 0.5], 8, STEEL_DARK, OUTLINE, 3)
        return finish(im, w, h, 2)

    # Panini Grill Sandwich Layers
    if "GRILL" in tid:
        if "PLATE" in tid:
            c = rgba("#991B1B") if "HOT" in tid else rgba("#374151")
            bevel_box(d, [6, 6, W - 6, H - 6], 8, c, OUTLINE, 3)
            for y in range(16, H - 12, 14):
                d.line([(12, y), (W - 12, y)], fill=rgba("#F97316") if "HOT" in tid else OUTLINE, width=3)
        elif "WRAP_" in tid:
            c = TORTILLA if "RAW" in tid else (rgba("#E6B87A") if "SEARED" in tid else rgba("#1F2937"))
            bevel_box(d, [10, 8, W - 10, H - 8], 14, c, OUTLINE, 3)
            if "SEARED" in tid:
                for x in range(28, W - 24, 22):
                    d.line([(x, 12), (x + 10, H - 12)], fill=MEAT_DARK, width=5)
        elif "LID" in tid:
            bevel_box(d, [8, 8, W - 8, H - 14], 12, STEEL_DARK, OUTLINE, ow)
            rrect(d, [W * 0.25, H - 22, W * 0.75, H - 4], 6, RED_ALERT, OUTLINE, 3)
        elif "TIMER" in tid:
            cols = [STEEL_MID, GOLD, RED_ALERT]
            d.ellipse([6, 6, W - 6, H - 6], fill=cols[f % 3], outline=OUTLINE, width=3)
        else:
            c = GOLD if "LV3" in tid else (STEEL_LIGHT if "LV2" in tid else rgba("#4B5563"))
            bevel_box(d, [8, 14, W - 8, H - 8], 12, c, OUTLINE, ow)
        return finish(im, w, h, 2)

    # Drinks, Snack Warmer, Soup Pot, Sink, Cutting Board, Counters & Utilities
    if "EXTINGUISHER" in tid:
        if "RACK" in tid:
            bevel_box(d, [10, 14, W - 10, H - 8], 10, WHITE, RED_ALERT, ow)
            rrect(d, [W * 0.26, 28, W * 0.74, H - 20], 14, None, RED_ALERT, 3)
        else:
            bevel_box(d, [W * 0.22, H * 0.24, W * 0.78, H - 8], 14, RED_ALERT, OUTLINE, ow)
            rrect(d, [W * 0.34, 8, W * 0.66, H * 0.26], 6, STEEL_DARK, OUTLINE, 3)
            d.polygon([(W * 0.64, H * 0.16), (W - 6, H * 0.08), (W - 6, H * 0.30)], fill=OUTLINE)
        return finish(im, w, h, 2)

    if "SOUP" in tid:
        if "FLAME" in tid:
            for k in range(6):
                a = k * math.pi / 3 + f * 0.3
                fx = W / 2 + math.cos(a) * W * 0.28
                fy = H / 2 + math.sin(a) * H * 0.24
                d.ellipse([fx - 9, fy - 7, fx + 9, fy + 7], fill=(56, 189, 248, 220))
        elif "SURFACE" in tid:
            c = rgba("#1F2937") if "BURNED" in tid else rgba("#EAB308")
            d.ellipse([6, 6, W - 6, H - 6], fill=c, outline=OUTLINE, width=3)
            if "SIMMER" in tid:
                for k in range(4):
                    bx = int(W * (0.28 + ((k * 0.17 + f * 0.05) % 0.44)))
                    by = int(H * (0.32 + ((k * 0.19) % 0.36)))
                    d.ellipse([bx - 6, by - 4, bx + 6, by + 4], fill=GOLD, outline=GOLD_DARK, width=2)
        else:
            c = rgba("#D97706") if ("POT" in tid or "TURBO" in tid) else rgba("#374151")
            bevel_box(d, [10, 16, W - 10, H - 8], 16, c, OUTLINE, ow)
            if "TURBO" in tid:
                rrect(d, [W * 0.35, 6, W * 0.65, 22], 6, RED_ALERT, OUTLINE, 3)
        return finish(im, w, h, 2)

    if "SINK" in tid or "BOWL_" in tid:
        if "WATER" in tid or "SUDS" in tid or "STREAM" in tid:
            c = (248, 250, 252, 230) if "SUDS" in tid else (56, 189, 248, 195)
            rrect(d, [6, 6, W - 6, H - 6], 10, c, (186, 230, 253, 255), 3)
            if "SUDS" in tid:
                for k in range(6):
                    bx = int(W * (0.18 + ((k * 0.14 + f * 0.04) % 0.64)))
                    by = int(H * (0.26 + ((k * 0.17) % 0.48)))
                    d.ellipse([bx - 12, by - 12, bx + 12, by + 12], fill=WHITE, outline=(125, 211, 252, 255), width=2)
        elif "STACK" in tid:
            n = f + 1
            col = rgba("#92400E") if "DIRTY" in tid else WHITE
            for i in range(n):
                dy = i * 16
                d.ellipse([12, H - 46 - dy, W - 12, H - 10 - dy], fill=col, outline=OUTLINE, width=3)
        else:
            bevel_box(d, [8, 14, W - 8, H - 8], 12, STEEL_LIGHT, OUTLINE, ow)
            rrect(d, [20, 24, W - 20, H * 0.56], 8, (56, 189, 248, 180), OUTLINE, 3)
        return finish(im, w, h, 2)

    if "DRINK" in tid:
        if "STREAM" in tid:
            d.rectangle([W * 0.25, 0, W * 0.75, H], fill=rgba("#78350F"), outline=OUTLINE, width=2)
        elif "STOCK" in tid:
            n = 4 if "FULL" in tid else 1
            for i in range(n):
                bx = 12 + i * 32
                rrect(d, [bx, 16, bx + 26, H - 12], 5, rgba("#F97316"), OUTLINE, 3)
        else:
            c = rgba("#EA580C") if "ORANGE" in tid else (GOLD if "LV3" in tid else RED_ALERT)
            bevel_box(d, [10, 12, W - 10, H - 8], 12, c, OUTLINE, ow)
            rrect(d, [20, H * 0.42, W - 20, H - 18], 8, STEEL_DARK, OUTLINE, 3)
        return finish(im, w, h, 2)

    if "SNACK" in tid:
        if "GLASS" in tid:
            rrect(d, [6, 6, W - 6, H - 6], 10, (255, 255, 255, 72), OUTLINE, 3)
            d.line([(20, H - 20), (W * 0.45, 16)], fill=(255, 255, 255, 165), width=6)
        elif "TRAY" in tid:
            c = rgba("#B45309") if "KIBBEH" in tid else GOLD
            bevel_box(d, [6, 8, W - 6, H - 8], 8, STEEL_LIGHT, OUTLINE, 3)
            n = 4 if "FULL" in tid else 1
            for i in range(n):
                rrect(d, [14 + i * 26, 18, 36 + i * 26, H - 18], 6, c, OUTLINE, 2)
        else:
            bevel_box(d, [8, 12, W - 8, H - 8], 12, rgba("#F59E0B"), OUTLINE, ow)
            rrect(d, [16, 22, W - 16, H * 0.62], 8, rgba("#FEF3C7"), OUTLINE, 3)
        return finish(im, w, h, 2)

    if "CUT" in tid:
        if "KNIFE" in tid:
            rrect(d, [6, H * 0.4, W * 0.35, H * 0.7], 6, WOOD_DARK, OUTLINE, 3)
            d.rectangle([W * 0.35, H * 0.25, W - 8, H * 0.72], fill=STEEL_LIGHT, outline=OUTLINE, width=3)
        else:
            c = STEEL_LIGHT if "LV2" in tid or "AUTO" in tid else WOOD_LIGHT
            bevel_box(d, [8, 10, W - 8, H - 10], 10, c, OUTLINE, ow)
        return finish(im, w, h, 2)

    if "PASS" in tid:
        if "ARROW" in tid:
            cy = int(H * (0.28 + 0.14 * f))
            d.polygon([(W * 0.2, cy), (W * 0.8, cy), (W * 0.5, cy + 28)], fill=GOLD, outline=OUTLINE)
        else:
            bevel_box(d, [6, 8, W - 6, H - 8], 10, STEEL_LIGHT, OUTLINE, ow)
            d.line([(16, H * 0.5), (W - 16, H * 0.5)], fill=GOLD, width=5)
        return finish(im, w, h, 2)

    # Counters & misc wall props
    col = WOOD_LIGHT
    if "STEEL" in tid or "TRASH" in tid:
        col = STEEL_MID
    elif "PIRATE" in tid:
        col = rgba("#92400E")
    elif "VOLCANO" in tid:
        col = rgba("#3B2E38")
    elif "FIRE_RING" in tid:
        draw_soft_ellipse(im, [8, 8, W - 8, H - 8], (239, 68, 68, 110 + 35 * f), blur=10)
        return finish(im, w, h, 2)
    bevel_box(d, [6, 8, W - 6, H - 8], 10, col, OUTLINE, ow)
    return finish(im, w, h, 2)


def render_gimmick(t, f):
    tid, w, h = t["id"], t["width"], t["height"]
    im, d, W, H, s = new_canvas(w, h, 2)
    ow = 4

    if "CONVEYOR" in tid:
        bevel_box(d, [2, 2, W - 2, H - 2], 6, rgba("#334155"), OUTLINE, 3)
        off = int((f / 4.0) * 28)
        if "_V" in tid:
            for y in range(-28 + off, H, 28):
                d.line([(14, y), (W - 14, y)], fill=STEEL_LIGHT, width=4)
        else:
            for x in range(-28 + off, W, 28):
                d.line([(x, 14), (x, H - 14)], fill=STEEL_LIGHT, width=4)
        if "ARROW" in tid:
            c = GREEN_OK if "FWD" in tid else rgba("#F97316")
            d.polygon([(W * 0.2, H * 0.25), (W * 0.8, H * 0.5), (W * 0.2, H * 0.75)], fill=c, outline=OUTLINE)
        return finish(im, w, h, 2)

    if "SWITCH_FLOOR" in tid:
        bevel_box(d, [6, 6, W - 6, H - 6], 12, STEEL_MID, OUTLINE, ow)
        c = GREEN_OK if "DOWN" in tid else RED_ALERT
        d.ellipse([18, 14, W - 18, H - 14], fill=c, outline=OUTLINE, width=ow)
        return finish(im, w, h, 2)

    if "ICE" in tid:
        rrect(d, [2, 2, W - 2, H - 2], 8, (147, 197, 253, 185), (224, 242, 254, 230), 3)
        d.line([(18, H - 16), (W * 0.55, 14)], fill=(255, 255, 255, 200), width=6)
        d.line([(W * 0.45, H - 16), (W - 18, 18)], fill=(255, 255, 255, 150), width=4)
        return finish(im, w, h, 2)

    if "PORTAL" in tid:
        c = rgba("#06B6D4") if "_A_" in tid else (rgba("#EC4899") if "_B_" in tid else GOLD)
        draw_soft_ellipse(im, [6, 6, W - 6, H - 6], (*c[:3], 130), blur=8)
        d.ellipse([14, 14, W - 14, H - 14], fill=(*c[:3], 190), outline=GOLD, width=5)
        ang = f * math.pi / 4
        cx, cy = W / 2, H / 2
        for k in range(4):
            a = ang + k * math.pi / 2
            d.line([(cx, cy), (cx + math.cos(a) * W * 0.34, cy + math.sin(a) * H * 0.34)], fill=WHITE, width=4)
        return finish(im, w, h, 2)

    if "LAVA_GRATE" in tid:
        if "ERUPT" in tid:
            draw_soft_ellipse(im, [10, 14, W - 10, H - 6], (239, 68, 68, 190), blur=10)
            for k in range(3):
                ox = (k - 1) * 20
                d.polygon([(W / 2 + ox, 10 + f * 6), (W / 2 + ox - 32, H - 12), (W / 2 + ox + 32, H - 12)], fill=rgba("#F97316") if k != 1 else GOLD)
        else:
            bg = rgba("#991B1B") if "WARN" in tid else rgba("#1F2937")
            bevel_box(d, [4, 4, W - 4, H - 4], 8, bg, OUTLINE, ow)
            bar_c = rgba("#FB923C") if "WARN" in tid else STEEL_DARK
            for x in range(20, W - 14, 24):
                d.line([(x, 8), (x, H - 8)], fill=bar_c, width=6)
        return finish(im, w, h, 2)

    if "SINK_TILE" in tid:
        if "SUBMERGED" in tid:
            d.ellipse([14, 14, W - 14, H - 14], fill=(234, 88, 12, 160), outline=GOLD, width=3)
        else:
            bevel_box(d, [6, 6, W - 6, H - 6], 10, rgba("#4A3B47"), OUTLINE, ow)
            if "CRACK" in tid:
                d.line([(20, 18), (W * 0.5, H * 0.55), (W - 22, H - 16)], fill=rgba("#FF5722"), width=6)
        return finish(im, w, h, 2)

    if "TURNTABLE" in tid:
        d.ellipse([8, 8, W - 8, H - 8], fill=rgba("#78350F"), outline=GOLD, width=6)
        d.ellipse([26, 22, W - 26, H - 22], fill=rgba("#B45309"), outline=OUTLINE, width=3)
        ang = f * math.pi / 4
        cx, cy = W / 2, H / 2
        d.polygon([(cx + math.cos(ang) * W * 0.32, cy + math.sin(ang) * H * 0.32), (cx - 14, cy), (cx + 14, cy)], fill=RED_ALERT, outline=OUTLINE)
        return finish(im, w, h, 2)

    if "SLIDE_RAIL" in tid:
        d.rectangle([0, H * 0.25, W, H * 0.75], fill=rgba("#5C3A21"), outline=OUTLINE, width=2)
        d.line([(0, H * 0.36), (W, H * 0.36)], fill=GOLD, width=5)
        d.line([(0, H * 0.64), (W, H * 0.64)], fill=GOLD, width=5)
        return finish(im, w, h, 2)

    if "SHUTTER" in tid:
        bevel_box(d, [0, 0, W, H], 4, STEEL_MID, OUTLINE, ow)
        for y in range(24, H - 12, 28):
            d.line([(6, y), (W - 6, y)], fill=STEEL_DARK, width=4)
        return finish(im, w, h, 2)

    # Other gimmicks (pedestrians, rat hole, alarms, tentacle, carpet bridge)
    col = rgba("#7C3AED") if ("TENTACLE" in tid or "CARPET" in tid) else (RED_ALERT if "ALARM" in tid else (GOLD if "AUTOCASH" in tid else rgba("#1F2937")))
    if "EYES" in tid:
        d.ellipse([8, 6, W * 0.45, H - 6], fill=GOLD, outline=OUTLINE, width=2)
        d.ellipse([W * 0.55, 6, W - 8, H - 6], fill=GOLD, outline=OUTLINE, width=2)
        return finish(im, w, h, 2)
    bevel_box(d, [8, 8, W - 8, H - 8], 14, col, OUTLINE, ow)
    return finish(im, w, h, 2)


def render_food_workbench(t, f):
    tid, w, h = t["id"], t["width"], t["height"]
    im, d, W, H, s = new_canvas(w, h, 2)
    ow = 4

    # 14-LAYER SHAWARMA WRAP STACK (Real transparent stacking layers!)
    if tid.startswith("TEX_WRAP_"):
        if "L00_SHADOW" in tid:
            draw_soft_ellipse(im, [W * 0.08, H * 0.14, W * 0.92, H * 0.90], (43, 27, 23, 95), blur=12)
        elif "L01_TORTILLA_OPEN" in tid:
            d.ellipse([14, 14, W - 14, H - 14], fill=TORTILLA, outline=OUTLINE, width=5)
            d.ellipse([26, 26, W - 26, H - 26], fill=rgba("#FBF0D9"), outline=TORTILLA_SPECK, width=2)
            for sx, sy in [(0.3, 0.3), (0.65, 0.28), (0.72, 0.62), (0.28, 0.68), (0.5, 0.78)]:
                d.ellipse([W * sx - 10, H * sy - 7, W * sx + 10, H * sy + 7], fill=TORTILLA_SPECK)
        elif "L02_MAYO_SMEAR" in tid:
            pts = [(W * 0.25, H * 0.35), (W * 0.72, H * 0.30), (W * 0.30, H * 0.52), (W * 0.75, H * 0.58), (W * 0.32, H * 0.72)]
            d.line(pts, fill=MAYO_CREAM, width=26, joint="curve")
            d.line(pts, fill=WHITE, width=10, joint="curve")
        elif "L03_MEAT" in tid:
            cnt = 20 if "2X" in tid else 11
            spread = 0.74 if "2X" in tid else 0.58
            for i in range(cnt):
                px = int(W * (0.5 - spread / 2 + ((i * 0.19) % spread)))
                py = int(H * (0.26 + ((i * 0.13) % 0.46)))
                rrect(d, [px - 22, py - 10, px + 22, py + 10], 6, MEAT_BASE if i % 2 == 0 else MEAT_SEAR, OUTLINE, 3)
        elif "L04_FRIES_FILL" in tid:
            for i in range(6):
                x0 = int(W * (0.24 + i * 0.10))
                d.polygon([(x0, H * 0.22), (x0 + 16, H * 0.20), (x0 + 26, H * 0.76), (x0 + 10, H * 0.78)], fill=FRIES_GOLD, outline=OUTLINE)
        elif "L05_PICKLES" in tid:
            for px, py in [(0.30, 0.38), (0.52, 0.32), (0.70, 0.48), (0.42, 0.62), (0.62, 0.66)]:
                d.ellipse([W * px - 22, H * py - 18, W * px + 22, H * py + 18], fill=PICKLE_GREEN, outline=PICKLE_DARK, width=4)
                d.ellipse([W * px - 10, H * py - 8, W * px + 10, H * py + 8], fill=rgba("#BBF7D0"))
        elif "L06_TOMATO_ONION" in tid:
            for px, py in [(0.32, 0.36), (0.64, 0.40), (0.46, 0.64)]:
                rrect(d, [W * px - 16, H * py - 14, W * px + 16, H * py + 14], 6, TOMATO_RED, OUTLINE, 3)
            for px, py in [(0.52, 0.34), (0.34, 0.58), (0.66, 0.62)]:
                d.ellipse([W * px - 18, H * py - 14, W * px + 18, H * py + 14], fill=None, outline=ONION_PURP, width=6)
        elif "L07_CHEESE_SLICE" in tid:
            d.polygon([(W * 0.22, H * 0.34), (W * 0.78, H * 0.30), (W * 0.56, H * 0.74)], fill=CHEESE_YEL, outline=OUTLINE)
            d.polygon([(W * 0.28, H * 0.42), (W * 0.74, H * 0.56), (W * 0.30, H * 0.72)], fill=GOLD, outline=OUTLINE)
        elif "L08_POMEGRANATE" in tid:
            pts = [(W * 0.22, H * 0.30), (W * 0.78, H * 0.38), (W * 0.24, H * 0.52), (W * 0.76, H * 0.62), (W * 0.28, H * 0.72)]
            d.line(pts, fill=POM_RUBY, width=14, joint="curve")
            d.line(pts, fill=(255, 220, 230, 180), width=4, joint="curve")
        elif "L09_HARISSA_SPICY" in tid:
            pts = [(W * 0.76, H * 0.28), (W * 0.24, H * 0.40), (W * 0.76, H * 0.54), (W * 0.26, H * 0.68)]
            d.line(pts, fill=HARISSA_FIRE, width=14, joint="curve")
            d.line(pts, fill=GOLD, width=4, joint="curve")
        elif "L10_FOLD_ANIM" in tid:
            fold_h = int(H * (0.45 if f == 0 else 0.68))
            d.pieslice([14, 14, W - 14, H - 14], 0, 180, fill=TORTILLA, outline=OUTLINE, width=5)
            rrect(d, [24, H - fold_h, W - 24, H - 16], 24, TORTILLA, OUTLINE, 5)
        elif "L11_ROLLED" in tid or "MINI_ICON" in tid:
            col = rgba("#262626") if "BURNED" in tid else (rgba("#E6B87A") if "GRILLED" in tid else TORTILLA)
            bevel_box(d, [W * 0.18, H * 0.10, W * 0.82, H * 0.92], 28, col, OUTLINE, 5)
            # Top open mouth peeking fillings!
            d.ellipse([W * 0.22, H * 0.06, W * 0.78, H * 0.26], fill=MEAT_BASE if "BURNED" not in tid else rgba("#171717"), outline=OUTLINE, width=4)
            if "BURNED" not in tid:
                d.ellipse([W * 0.34, H * 0.10, W * 0.54, H * 0.22], fill=PICKLE_GREEN)
                d.ellipse([W * 0.52, H * 0.10, W * 0.68, H * 0.20], fill=MAYO_CREAM)
            if "GRILLED" in tid:
                for gy in range(int(H * 0.32), int(H * 0.82), 28):
                    d.line([(W * 0.24, gy), (W * 0.76, gy + 12)], fill=MEAT_DARK, width=7)
        elif "L12_SLEEVE_BACK" in tid:
            rrect(d, [W * 0.12, H * 0.28, W * 0.88, H * 0.94], 16, rgba("#E5E7EB"), OUTLINE, 4)
        elif "L13_SLEEVE_FRONT" in tid:
            # Red-white striped front paper pocket leaving top 32% completely transparent!
            y0, y1 = int(H * 0.34), int(H * 0.95)
            x0, x1 = int(W * 0.12), int(W * 0.88)
            rrect(d, [x0, y0, x1, y1], 16, WHITE, OUTLINE, 5)
            sw = (x1 - x0) // 6
            for i in range(0, 6, 2):
                d.rectangle([x0 + i * sw + 4, y0 + 6, x0 + (i + 1) * sw, y1 - 6], fill=RED_ALERT)
            rrect(d, [x0, y0, x1, y1], 16, None, OUTLINE, 5)
            d.ellipse([W * 0.32, H * 0.54, W * 0.68, H * 0.78], fill=GOLD, outline=OUTLINE, width=4)
        return finish(im, w, h, 2)

    # CONTAINER SANDWICHES (Fry Box, Cola Cup, Soup Bowl, Snack Plate)
    if tid.startswith("TEX_CONT_"):
        if "SHADOW" in tid:
            draw_soft_ellipse(im, [10, 12, W - 10, H - 8], (43, 27, 23, 100), blur=8)
        elif "FRYBOX_BACK" in tid:
            d.polygon([(14, 14), (W - 14, 14), (W - 22, H - 10), (22, H - 10)], fill=rgba("#991B1B"), outline=OUTLINE)
        elif "FRYBOX_FILL" in tid:
            c = TORTILLA if "RAW" in tid else (rgba("#1F2937") if "BURNED" in tid else FRIES_GOLD)
            for i in range(9):
                fx = int(W * (0.14 + i * 0.085))
                fh = int(H * (0.14 + (i % 3) * 0.08))
                rrect(d, [fx, fh, fx + 14, H * 0.78], 4, c, OUTLINE, 2)
        elif "FRYBOX_KETCHUP" in tid:
            pts = [(16, H * 0.5), (W * 0.35, H * 0.22), (W * 0.65, H * 0.72), (W - 16, H * 0.35)]
            d.line(pts, fill=TOMATO_RED, width=14, joint="curve")
        elif "FRYBOX_FRONT" in tid:
            d.polygon([(12, H * 0.28), (W * 0.5, H * 0.44), (W - 12, H * 0.28), (W - 20, H - 8), (20, H - 8)], fill=RED_ALERT, outline=OUTLINE)
            d.ellipse([W * 0.34, H * 0.52, W * 0.66, H * 0.80], fill=GOLD, outline=OUTLINE, width=3)
        elif "CUP_BACK" in tid:
            d.polygon([(14, 14), (W - 14, 14), (W - 24, H - 10), (24, H - 10)], fill=(224, 242, 254, 135), outline=OUTLINE)
        elif "CUP_LIQUID" in tid:
            c = rgba("#F97316") if "ORANGE" in tid else rgba("#451A03")
            d.polygon([(8, 6), (W - 8, 6), (W - 16, H - 6), (16, H - 6)], fill=c)
        elif "CUP_ICE" in tid:
            for ix in [0.22, 0.48, 0.72]:
                rrect(d, [W * ix - 14, 6, W * ix + 14, H - 6], 5, (240, 249, 255, 220), (125, 211, 252, 255), 3)
        elif "CUP_FRONT_GLOSS" in tid:
            d.polygon([(14, 14), (W - 14, 14), (W - 24, H - 10), (24, H - 10)], fill=(255, 255, 255, 42), outline=OUTLINE)
            d.line([(26, 28), (34, H - 24)], fill=(255, 255, 255, 195), width=7)
        elif "CUP_LID_STRAW" in tid:
            d.line([(W * 0.54, H * 0.7), (W * 0.76, 6)], fill=RED_ALERT, width=10)
            d.pieslice([10, H * 0.34, W - 10, H * 1.15], 180, 360, fill=(240, 249, 255, 190), outline=OUTLINE, width=4)
        elif "SOUP_BOWL_BACK" in tid:
            d.ellipse([10, H * 0.2, W - 10, H * 0.78], fill=rgba("#FEF3C7"), outline=OUTLINE, width=4)
        elif "SOUP_FILL" in tid:
            d.ellipse([8, 8, W - 8, H - 8], fill=rgba("#EAB308"), outline=GOLD_DARK, width=3)
            d.ellipse([W * 0.38, H * 0.32, W * 0.56, H * 0.58], fill=PICKLE_GREEN)
        elif "SOUP_BOWL_FRONT" in tid:
            d.pieslice([10, -H * 0.35, W - 10, H - 6], 0, 180, fill=rgba("#1D4ED8"), outline=OUTLINE, width=4)
            d.arc([16, H * 0.16, W - 16, H * 0.72], 15, 165, fill=GOLD, width=5)
        elif "SOUP_STEAM" in tid:
            for i in range(3):
                sx = int(W * (0.28 + i * 0.22))
                d.line([(sx, H - 8), (sx + 10 * (1 if (i + f) % 2 == 0 else -1), H * 0.5), (sx, 10)], fill=(255, 255, 255, 165), width=6)
        else:  # Snack plates
            d.ellipse([8, 12, W - 8, H - 8], fill=WOOD_LIGHT, outline=GOLD_DARK, width=4)
            if "KIBBEH" in tid:
                for px in [0.3, 0.5, 0.7]:
                    d.ellipse([W * px - 18, H * 0.32, W * px + 18, H * 0.68], fill=rgba("#B45309"), outline=OUTLINE, width=3)
            elif "BASBOUSA" in tid:
                d.polygon([(W * 0.5, 14), (W * 0.8, H * 0.5), (W * 0.5, H - 14), (W * 0.2, H * 0.5)], fill=GOLD, outline=OUTLINE)
                d.ellipse([W * 0.44, H * 0.42, W * 0.56, H * 0.58], fill=WHITE, outline=OUTLINE, width=2)
        return finish(im, w, h, 2)

    # Workbench Base, Staging Slot, Bins, Sauces & Raw Ingredients
    if "SLAB_WOOD" in tid or "SAFE_SKIRT" in tid:
        bevel_box(d, [0, 0, W, H], 0, WOOD_MID if "SLAB" in tid else WOOD_DARK, OUTLINE, ow)
        for y in range(28, H, 48):
            d.line([(0, y), (W, y)], fill=OUTLINE_SOFT, width=2)
        return finish(im, w, h, 2)
    if "ROLLING_MAT" in tid or "SIDE_SLOT" in tid or "WRAP_STAGING_SLOT" in tid:
        c = rgba("#FEF3C7") if "ROLLING" in tid else (rgba("#E7D3B3") if "STAGING" in tid else rgba("#D6C0A2"))
        bevel_box(d, [6, 6, W - 6, H - 6], 16, c, OUTLINE, ow)
        if "STAGING" in tid:
            rrect(d, [18, 18, W - 18, H * 0.47], 10, None, WOOD_DARK, 3)
            rrect(d, [18, H * 0.53, W - 18, H - 18], 10, None, WOOD_DARK, 3)
        return finish(im, w, h, 2)
    if "SAUCE_" in tid:
        c = MAYO_CREAM if "MAYO" in tid else (POM_RUBY if "POM" in tid else (HARISSA_FIRE if "HARISSA" in tid else TOMATO_RED))
        bevel_box(d, [W * 0.18, H * 0.26, W * 0.82, H - 10], 16, c, OUTLINE, ow)
        d.polygon([(W * 0.34, H * 0.26), (W * 0.66, H * 0.26), (W * 0.5, 8)], fill=GOLD if "NOZZLE" in tid else c, outline=OUTLINE)
        return finish(im, w, h, 2)
    if "WB_FILL_" in tid:
        c = MEAT_BASE if "MEAT" in tid else (PICKLE_GREEN if "PICKLE" in tid else (TOMATO_RED if "TOMATO" in tid else (CHEESE_YEL if "CHEESE" in tid else (FRIES_GOLD if "FRIES" in tid else (rgba("#B45309") if "KIBBEH" in tid else GOLD)))))
        n = 10 if "FULL" in tid else 3
        for i in range(n):
            px = int(W * (0.2 + ((i * 0.17) % 0.6)))
            py = int(H * (0.2 + ((i * 0.23) % 0.6)))
            rrect(d, [px - 16, py - 12, px + 16, py + 12], 6, c, OUTLINE, 3)
        return finish(im, w, h, 2)
    if "RED_LOCK" in tid or "EMPTY_PULSE" in tid:
        rrect(d, [8, 8, W - 8, H - 8], 14, (239, 68, 68, 55), RED_ALERT, 6)
        if "RED_LOCK" in tid:
            d.line([(20, 20), (W - 20, H - 20)], fill=RED_ALERT, width=10)
            d.line([(W - 20, 20), (20, H - 20)], fill=RED_ALERT, width=10)
        return finish(im, w, h, 2)
    if "WB_BIN" in tid or "DISPENSER" in tid or "PACKER" in tid or "SLEEVE_STACK" in tid or "TORTILLA_STACK" in tid or "ROLLER_ARM" in tid or "SCANNER" in tid or "FEED_OLDMAN" in tid:
        c = GOLD if "LV2" in tid or "AUTO" in tid else (RED_ALERT if "SLEEVE" in tid else (TORTILLA if "TORTILLA" in tid else STEEL_LIGHT))
        bevel_box(d, [8, 8, W - 8, H - 8], 14, c, OUTLINE, ow)
        return finish(im, w, h, 2)

    # Carryable Ingredients (TEX_ING_*)
    col = MEAT_BASE if "MEAT" in tid else (TORTILLA if "TORTILLA" in tid else (FRIES_GOLD if ("FRIES" in tid or "POTATO" in tid) else (TOMATO_RED if "TOMATO" in tid else (CHEESE_YEL if "CHEESE" in tid else (PICKLE_GREEN if "PICKLE" in tid else (rgba("#F97316") if "ORANGE" in tid else (GOLD if "BASBOUSA" in tid else (rgba("#1F2937") if "BURNED" in tid else (rgba("#92400E") if "DIRTY" in tid else WHITE)))))))))
    bevel_box(d, [10, 10, W - 10, H - 10], 16, col, OUTLINE, ow)
    return finish(im, w, h, 2)


def render_character_npc(t, f):
    tid, w, h = t["id"], t["width"], t["height"]
    im, d, W, H, s = new_canvas(w, h, 2)
    ow = 4

    if "SHADOW" in tid:
        draw_soft_ellipse(im, [8, 8, W - 8, H - 8], (30, 18, 12, 125), blur=6)
        return finish(im, w, h, 2)

    if tid.startswith("TEX_CUST_EX_"):
        # Transparent modular facial expression overlays!
        cy = H * 0.5
        if "NEUTRAL" in tid:
            d.ellipse([W * 0.25, cy - 12, W * 0.39, cy + 4], fill=OUTLINE)
            d.ellipse([W * 0.61, cy - 12, W * 0.75, cy + 4], fill=OUTLINE)
            d.arc([W * 0.35, cy, W * 0.65, cy + 26], 15, 165, fill=OUTLINE, width=4)
        elif "SWEAT" in tid:
            d.line([(W * 0.22, cy - 14), (W * 0.42, cy - 6)], fill=OUTLINE, width=5)
            d.line([(W * 0.78, cy - 14), (W * 0.58, cy - 6)], fill=OUTLINE, width=5)
            d.ellipse([W * 0.78, cy - 22 + f * 6, W * 0.94, cy - 2 + f * 6], fill=(56, 189, 248, 255), outline=OUTLINE, width=2)
        elif "ANGRY" in tid:
            d.line([(W * 0.20, cy - 18), (W * 0.44, cy - 4)], fill=OUTLINE, width=6)
            d.line([(W * 0.80, cy - 18), (W * 0.56, cy - 4)], fill=OUTLINE, width=6)
            rrect(d, [W * 0.30, cy + 4, W * 0.70, cy + 28], 8, RED_ALERT, OUTLINE, 3)
            # Red anger vein cross!
            d.line([(W * 0.78, 8), (W * 0.92, 22)], fill=RED_ALERT, width=5)
            d.line([(W * 0.92, 8), (W * 0.78, 22)], fill=RED_ALERT, width=5)
        elif "HEART_EYES" in tid:
            for cx in [W * 0.32, W * 0.68]:
                d.ellipse([cx - 14, cy - 14, cx + 14, cy + 14], fill=rgba("#EC4899"), outline=OUTLINE, width=3)
            d.arc([W * 0.36, cy + 4, W * 0.64, cy + 28], 0, 180, fill=OUTLINE, width=4)
        elif "DELIGHTED" in tid:
            d.arc([W * 0.22, cy - 12, W * 0.42, cy + 10], 190, 350, fill=OUTLINE, width=5)
            d.arc([W * 0.58, cy - 12, W * 0.78, cy + 10], 190, 350, fill=OUTLINE, width=5)
            d.ellipse([W * 0.16, cy + 4, W * 0.32, cy + 20], fill=(244, 114, 182, 160))
            d.ellipse([W * 0.68, cy + 4, W * 0.84, cy + 20], fill=(244, 114, 182, 160))
        elif "BONK" in tid:
            for cx in [W * 0.32, W * 0.68]:
                d.line([(cx - 10, cy - 10), (cx + 10, cy + 10)], fill=OUTLINE, width=5)
                d.line([(cx + 10, cy - 10), (cx - 10, cy + 10)], fill=OUTLINE, width=5)
            d.ellipse([W * 0.42, cy + 8, W * 0.58, cy + 26], fill=OUTLINE)
        else:  # SNEAKY_GRIN
            d.line([(W * 0.24, cy - 4), (W * 0.42, cy - 4)], fill=OUTLINE, width=5)
            d.line([(W * 0.58, cy - 4), (W * 0.76, cy - 4)], fill=OUTLINE, width=5)
            rrect(d, [W * 0.28, cy + 6, W * 0.72, cy + 24], 6, WHITE, OUTLINE, 3)
        return finish(im, w, h, 2)

    # Character outfit color mapping
    if "CHEF_MAIN" in tid:
        coat, hat = RED_ALERT, WHITE
    elif "CHEF_COOP" in tid:
        coat, hat = BLUE_COOL, rgba("#2563EB")
    elif "OLDMAN" in tid:
        coat, hat = rgba("#92400E"), (GOLD if "GOLD" in tid else rgba("#B91C1C"))
    elif "RAT" in tid:
        coat, hat = rgba("#64748B"), rgba("#1E293B")
    elif "GUARDBOT" in tid:
        coat, hat = GOLD, rgba("#06B6D4")
    elif "VIP" in tid:
        coat, hat = WHITE, GOLD
    elif "SULTAN" in tid:
        coat, hat = rgba("#6D28D9"), rgba("#10B981")
    elif "CRITIC" in tid:
        coat, hat = rgba("#D97706"), rgba("#581C87")
    elif "THIEF" in tid:
        coat, hat = rgba("#1F2937"), rgba("#111827")
    elif "BEGGAR" in tid:
        coat, hat = rgba("#78716C"), rgba("#57534E")
    elif "OFFICE" in tid:
        coat, hat = rgba("#475569"), rgba("#1E293B")
    elif "REG2" in tid:
        coat, hat = GOLD, RED_ALERT
    elif "REG3" in tid:
        coat, hat = rgba("#BE185D"), BLUE_COOL
    else:
        coat, hat = rgba("#15803D"), rgba("#1F2937")

    bob = (f % 2) * 5
    if "BODY" in tid or "FLEE" in tid or "FLY" in tid or "RUN" in tid:
        bevel_box(d, [W * 0.14, H * 0.14 + bob, W * 0.86, H * 0.88], 22, coat, OUTLINE, ow)
        if "THIEF" in tid:
            for y in range(int(H * 0.24), int(H * 0.82), 20):
                d.line([(W * 0.18, y), (W * 0.82, y)], fill=WHITE, width=6)
        elif "CHEF_MAIN" in tid or "CHEF_COOP" in tid:
            rrect(d, [W * 0.28, H * 0.30 + bob, W * 0.72, H * 0.84], 10, WHITE if "MAIN" in tid else rgba("#DBEAFE"), OUTLINE, 3)
        return finish(im, w, h, 2)
    if "HEAD" in tid or "EAT_ANIM" in tid or "COUGH_ANIM" in tid:
        d.ellipse([W * 0.14, H * 0.26, W * 0.86, H * 0.92], fill=SKIN_WARM, outline=OUTLINE, width=ow)
        if "CHEF" in tid or "OLDMAN" in tid:
            bevel_box(d, [W * 0.20, 6, W * 0.80, H * 0.42], 16, hat, OUTLINE, ow)
        if "THIEF" in tid:
            rrect(d, [W * 0.16, H * 0.46, W * 0.84, H * 0.66], 8, rgba("#111827"), OUTLINE, 3)
        return finish(im, w, h, 2)
    if "HAIR" in tid or "CROWN" in tid or "HAT" in tid:
        bevel_box(d, [W * 0.12, 8, W * 0.88, H * 0.74], 20, hat, OUTLINE, ow)
        if "CROWN" in tid or "VIP" in tid or "GOLD" in tid:
            d.ellipse([W * 0.40, H * 0.24, W * 0.60, H * 0.54], fill=RED_ALERT if "VIP" in tid else rgba("#10B981"), outline=GOLD, width=4)
        return finish(im, w, h, 2)
    if "HAND" in tid:
        d.ellipse([W * 0.16, H * 0.20, W * 0.46, H * 0.78], fill=SKIN_WARM if "THIEF" not in tid else rgba("#1F2937"), outline=OUTLINE, width=ow)
        d.ellipse([W * 0.54, H * 0.20, W * 0.84, H * 0.78], fill=SKIN_WARM if "THIEF" not in tid else rgba("#1F2937"), outline=OUTLINE, width=ow)
        return finish(im, w, h, 2)
    if "FACE_" in tid:
        d.ellipse([W * 0.26, H * 0.26, W * 0.38, H * 0.58], fill=OUTLINE)
        d.ellipse([W * 0.62, H * 0.26, W * 0.74, H * 0.58], fill=OUTLINE)
        if "PANIC" in tid:
            d.ellipse([W * 0.40, H * 0.56, W * 0.60, H * 0.90], fill=RED_ALERT, outline=OUTLINE, width=3)
        else:
            d.arc([W * 0.32, H * 0.50, W * 0.68, H * 0.86], 10, 170, fill=OUTLINE, width=4)
        return finish(im, w, h, 2)

    # Emotes, buff aura, swap marker, tags
    c = GREEN_OK if "BUFF" in tid else (GOLD if ("STAR" in tid or "SWAP" in tid) else BLUE_COOL)
    if "AURA" in tid:
        d.ellipse([8, 8, W - 8, H - 8], fill=(34, 197, 94, 70), outline=GREEN_OK, width=6)
    else:
        draw_star(d, W / 2, H / 2, min(W, H) * 0.4, min(W, H) * 0.2, c, OUTLINE, 3)
    return finish(im, w, h, 2)


def render_coin_vfx(t, f):
    tid, w, h = t["id"], t["width"], t["height"]
    im, d, W, H, s = new_canvas(w, h, 2)
    ow = 4

    if "COIN_" in tid and "SPIN" in tid:
        c = rgba("#CD7F32") if "BRONZE" in tid else (STEEL_LIGHT if "SILVER" in tid else GOLD)
        scale_x = max(0.24, abs(math.cos(f * math.pi / 4)))
        rx = int((W * 0.42) * scale_x)
        d.ellipse([W / 2 - rx, 8, W / 2 + rx, H - 8], fill=c, outline=OUTLINE, width=ow)
        return finish(im, w, h, 2)

    if "COIN_PILE" in tid:
        tier = 4 if "T4" in tid else (3 if "T3" in tid else (2 if "T2" in tid else 1))
        for i in range(tier * 4):
            cx = int(W * (0.2 + ((i * 0.19) % 0.6)))
            cy = int(H * (0.82 - (i // 3) * 0.12))
            d.ellipse([cx - 18, cy - 10, cx + 18, cy + 10], fill=GOLD, outline=OUTLINE, width=3)
        return finish(im, w, h, 2)

    if "VFX_FIRE" in tid:
        # Layered roaring cartoon fire (6 animated frames)
        wob = int(10 * math.sin(f * math.pi / 3))
        draw_soft_ellipse(im, [10, H * 0.2, W - 10, H - 4], (239, 68, 68, 130), blur=10)
        d.polygon([(W / 2 + wob, 8), (W * 0.14, H - 14), (W * 0.86, H - 14)], fill=RED_ALERT, outline=OUTLINE)
        d.polygon([(W / 2 - wob // 2, H * 0.26), (W * 0.24, H - 16), (W * 0.76, H - 16)], fill=rgba("#FB923C"))
        d.polygon([(W / 2, H * 0.48), (W * 0.34, H - 18), (W * 0.66, H - 18)], fill=rgba("#FEF08A"))
        return finish(im, w, h, 2)

    if "SMOKE" in tid or "FOAM" in tid or "STEAM" in tid:
        c = (55, 65, 81, 215) if "BLACK" in tid else ((248, 250, 252, 235) if ("FOAM" in tid or "STEAM" in tid) else (156, 163, 175, 195))
        for k in range(5):
            cx = int(W * (0.24 + ((k * 0.16 + f * 0.04) % 0.52)))
            cy = int(H * (0.76 - k * 0.12 - f * 0.03))
            r = int(min(W, H) * (0.16 + (k % 2) * 0.06))
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=c, outline=(186, 230, 253, 210) if "FOAM" in tid else None, width=3)
        return finish(im, w, h, 2)

    if "RUSH_SUNSET_VIGNETTE" in tid:
        # 256x256 9-slice red-gold urgent screen border
        alpha_base = 145 if f == 0 else 195
        for bw in range(60):
            a = int(alpha_base * ((1 - bw / 60.0) ** 1.5))
            d.rectangle([bw * 2, bw * 2, W - bw * 2, H - bw * 2], outline=(239, 68, 68, a), width=2)
        return finish(im, w, h, 2)

    if "SPOTLIGHT" in tid:
        d.polygon([(W * 0.35, 0), (W * 0.65, 0), (W, H), (0, H)], fill=(255, 246, 224, 52))
        return finish(im, w, h, 2)

    if "THROW_TARGET" in tid:
        c = GREEN_OK if "VALID" in tid else RED_ALERT
        d.ellipse([10, 10, W - 10, H - 10], fill=(*c[:3], 45), outline=c, width=6)
        if "INVALID" in tid:
            d.line([(26, 24), (W - 26, H - 24)], fill=RED_ALERT, width=6)
            d.line([(W - 26, 24), (26, H - 24)], fill=RED_ALERT, width=6)
        return finish(im, w, h, 2)

    if "THROW_ARC_DOT" in tid:
        d.ellipse([4, 4, W - 4, H - 4], fill=GREEN_OK, outline=WHITE, width=3)
        return finish(im, w, h, 2)

    if "COMBO_BADGE" in tid:
        c = GOLD if "115" in tid else (rgba("#F97316") if "130" in tid else RED_ALERT)
        bevel_box(d, [6, 6, W - 6, H - 6], 18, c, OUTLINE, ow)
        draw_star(d, W * 0.24, H * 0.5, H * 0.28, H * 0.14, WHITE, OUTLINE, 2)
        return finish(im, w, h, 2)

    # Burst / splash / hearts / sparkles / coins misc
    col = rgba("#EC4899") if "HEART" in tid else (POM_RUBY if "POM" in tid else (HARISSA_FIRE if "SPICY" in tid else (BLUE_COOL if "WATER" in tid else GOLD)))
    draw_star(d, W / 2, H / 2, min(W, H) * 0.42, min(W, H) * 0.18, col, OUTLINE, 3, pts=6 if "BAM" in tid else 5)
    return finish(im, w, h, 2)


def render_ui(t, f):
    tid, w, h = t["id"], t["width"], t["height"]
    im, d, W, H, s = new_canvas(w, h, 2)
    ow = 4

    # 15 Distinct Iconic Recipe Order Thumbnails (64x64 @2x -> 128x128 supersampled)
    if tid.startswith("TEX_ICON_R"):
        d.ellipse([6, 6, W - 6, H - 6], fill=rgba("#FEF3C7"), outline=OUTLINE, width=4)
        if "R10_" in tid:  # Fries
            for i in range(5):
                rrect(d, [30 + i * 14, 18, 42 + i * 14, 76], 4, FRIES_GOLD, OUTLINE, 2)
            rrect(d, [24, 54, W - 24, H - 16], 10, RED_ALERT, OUTLINE, 4)
        elif "R11_" in tid:  # Orange juice box
            bevel_box(d, [32, 26, W - 32, H - 16], 10, rgba("#F97316"), OUTLINE, 4)
            d.line([(W * 0.58, 26), (W * 0.72, 10)], fill=WHITE, width=6)
        elif "R12_" in tid:  # Cola cup
            d.polygon([(30, 34), (W - 30, 34), (W - 38, H - 16), (38, H - 16)], fill=rgba("#451A03"), outline=OUTLINE)
            d.line([(W * 0.56, 34), (W * 0.72, 10)], fill=RED_ALERT, width=6)
        elif "R13_" in tid:  # Kibbeh
            for px, py in [(0.36, 0.45), (0.64, 0.45), (0.50, 0.68)]:
                d.ellipse([W * px - 20, H * py - 12, W * px + 20, H * py + 12], fill=rgba("#B45309"), outline=OUTLINE, width=3)
        elif "R14_" in tid:  # Basbousa
            d.polygon([(W / 2, 18), (W - 20, H / 2), (W / 2, H - 18), (20, H / 2)], fill=GOLD, outline=OUTLINE)
            d.ellipse([W * 0.43, H * 0.43, W * 0.57, H * 0.57], fill=WHITE, outline=OUTLINE, width=2)
        elif "R15_" in tid:  # Lentil soup
            d.ellipse([20, 34, W - 20, H - 22], fill=rgba("#EAB308"), outline=OUTLINE, width=4)
            d.pieslice([20, 26, W - 20, H - 14], 0, 180, fill=rgba("#1D4ED8"), outline=OUTLINE, width=4)
        else:  # R01..R09 Shawarma Wrap variants with distinct visual badges!
            wcol = rgba("#E6B87A") if ("R05" in tid or "R07" in tid or "R08" in tid) else TORTILLA
            bevel_box(d, [32, 18, W - 32, H - 16], 18, wcol, OUTLINE, 4)
            d.ellipse([36, 14, W - 36, 40], fill=MEAT_BASE, outline=OUTLINE, width=3)
            rrect(d, [30, 58, W - 30, H - 16], 10, RED_ALERT, OUTLINE, 4)
            if "R02" in tid or "R03" in tid or "R04" in tid:
                d.ellipse([42, 18, 62, 34], fill=PICKLE_GREEN)
            if "R03" in tid or "R08" in tid:
                d.rectangle([62, 14, 74, 42], fill=FRIES_GOLD, outline=OUTLINE, width=2)
            if "R04" in tid or "R08" in tid:
                d.line([(40, 24), (W - 40, 36)], fill=POM_RUBY, width=8)
            if "R06" in tid or "R07" in tid:
                d.ellipse([46, 18, 64, 34], fill=TOMATO_RED)
            if "R07" in tid:
                d.polygon([(40, 28), (W - 40, 28), (W * 0.5, 58)], fill=CHEESE_YEL, outline=OUTLINE)
            if "R08" in tid:
                d.ellipse([W - 36, 16, W - 12, 40], fill=HARISSA_FIRE, outline=OUTLINE, width=2)
            if "R09" in tid:
                draw_star(d, W / 2, H * 0.72, 18, 9, GOLD, OUTLINE, 2)
        return finish(im, w, h, 2)

    if "LOGO_TITLE_CN" in tid:
        hero_path = ROOT / "docs" / "art" / "main-ui-final-boss-one-wrap.jpg"
        if hero_path.exists():
            hero = Image.open(hero_path).convert("RGBA")
            hw, hh = hero.size
            # Crop the exact stitched 《老板来一卷》 signboard from the finalized hero comp
            crop = hero.crop((int(hw * 0.12), int(hh * 0.145), int(hw * 0.88), int(hh * 0.295)))
            return crop.resize((w, h), Image.Resampling.LANCZOS)

    if "SPLASH_BG" in tid:
        hero_path = ROOT / "docs" / "art" / "main-ui-final-boss-one-wrap.jpg"
        if hero_path.exists():
            hero = Image.open(hero_path).convert("RGBA")
            return hero.resize((w, h), Image.Resampling.LANCZOS)
        return render_diorama_env(t, f)

    if "HEART" in tid:
        c = GREEN_OK if "GREEN" in tid else (GOLD if "YELLOW" in tid else (RED_ALERT if ("RED" in tid or "LIFE" in tid) else (0, 0, 0, 0)))
        if "LIFE" in tid and f == 1:
            c = STEEL_MID
        # Stylized chunky heart
        d.ellipse([10, 12, W * 0.54, H * 0.60], fill=c if c[3] > 0 else None, outline=OUTLINE, width=ow)
        d.ellipse([W * 0.46, 12, W - 10, H * 0.60], fill=c if c[3] > 0 else None, outline=OUTLINE, width=ow)
        d.polygon([(12, H * 0.44), (W - 12, H * 0.44), (W * 0.5, H - 8)], fill=c if c[3] > 0 else None, outline=OUTLINE)
        return finish(im, w, h, 2)

    if "STAR" in tid and "BAR" not in tid:
        c = GOLD if ("FILLED" in tid or ("BIG" in tid and f == 1)) else STEEL_MID
        draw_star(d, W / 2, H / 2, min(W, H) * 0.44, min(W, H) * 0.20, c, OUTLINE, ow)
        return finish(im, w, h, 2)

    if "MOD_NO_SLASH" in tid:
        d.ellipse([8, 8, W - 8, H - 8], fill=None, outline=WHITE, width=12)
        d.ellipse([8, 8, W - 8, H - 8], fill=None, outline=RED_ALERT, width=7)
        d.line([(16, 16), (W - 16, H - 16)], fill=RED_ALERT, width=8)
        return finish(im, w, h, 2)

    if "PROG_RING" in tid:
        c = GREEN_OK if "FILL" in tid else (43, 27, 23, 140)
        d.ellipse([8, 8, W - 8, H - 8], fill=None, outline=c, width=12)
        return finish(im, w, h, 2)

    if "JOYSTICK" in tid:
        c = (255, 255, 255, 90) if "BASE" in tid else (255, 250, 235, 195)
        d.ellipse([8, 8, W - 8, H - 8], fill=c, outline=OUTLINE_SOFT, width=5)
        return finish(im, w, h, 2)

    if "ALERT_BURN" in tid:
        c = GOLD if f == 0 else RED_ALERT
        d.polygon([(W / 2, 8), (W - 8, H - 8), (8, H - 8)], fill=c, outline=OUTLINE)
        d.rectangle([W * 0.44, H * 0.32, W * 0.56, H * 0.68], fill=OUTLINE)
        d.ellipse([W * 0.43, H * 0.74, W * 0.57, H * 0.88], fill=OUTLINE)
        return finish(im, w, h, 2)

    # 9-Slice Panels, Buttons, Cards, Map Islands & Misc UI Icons
    col = rgba("#FEF3C7")
    if "GREEN" in tid or "CLEARED" in tid or "PRO_ACTION" in tid:
        col = GREEN_OK
    elif "AMBER" in tid or "GOLD" in tid or "FILL" in tid or "OPEN" in tid or "PRO_THROW" in tid or "RIBBON" in tid or "STAMP_VICTORY" in tid:
        col = rgba("#F59E0B") if "RIBBON" not in tid else RED_ALERT
    elif "RED" in tid or "BOSS" in tid or "URGENT" in tid:
        col = RED_ALERT
    elif "PRO_DASH" in tid or "COOP" in tid:
        col = BLUE_COOL
    elif "DISABLED" in tid or "LOCKED" in tid or "BAR_BG" in tid:
        col = STEEL_MID
    elif "HUD_TOP_BAR" in tid:
        col = WOOD_DARK
    elif "ENDLESS" in tid or "FEVER" in tid:
        col = rgba("#7C3AED")
    elif "BUBBLE" in tid:
        col = rgba("#FFFBEB")

    bevel_box(d, [6, 6, W - 6, H - 6], min(22, min(W, H) // 4), col, OUTLINE, ow)
    if "BMFONT" in tid:
        # 12 clean numeric/symbol glyph cells
        gc = GOLD if "GOLD" in tid else WHITE
        cell_w = W // 12
        for i in range(12):
            rrect(d, [i * cell_w + 10, 14, (i + 1) * cell_w - 10, H - 14], 8, gc, OUTLINE, 3)
    return finish(im, w, h, 2)


def try_load_art_src_override(t, f):
    """Priority hot-swap hook: drop handcrafted PNG overrides into art_src/<TEX_ID>[_f00].png."""
    tid, w, h = t["id"], t["width"], t["height"]
    candidates = [
        ART_SRC_DIR / f"{tid}_f{f:02d}.png",
        ART_SRC_DIR / f"{tid}.png" if t["frames"] == 1 else ART_SRC_DIR / f"{tid}_f{f:02d}.webp",
    ]
    for path in candidates:
        if path.exists():
            img = Image.open(path).convert("RGBA")
            if img.size != (w, h):
                img = img.resize((w, h), Image.Resampling.LANCZOS)
            return img
    return None


def render_frame(t, f):
    override = try_load_art_src_override(t, f)
    if override is not None:
        return override
    cat = t["category"]
    if cat == "01_DIORAMA_ENV":
        return render_diorama_env(t, f)
    if cat == "02_STATIONS_UPGRADES":
        return render_station(t, f)
    if cat == "03_GIMMICKS_HAZARDS":
        return render_gimmick(t, f)
    if cat == "04_FOOD_WORKBENCH_STACK":
        return render_food_workbench(t, f)
    if cat == "05_CHARACTERS_NPCS":
        return render_character_npc(t, f)
    if cat in ("06_ECONOMY_PROPS", "07_VFX_LIGHTING"):
        return render_coin_vfx(t, f)
    return render_ui(t, f)


# ==============================================================================
# MAXRECTS BEST-SHORT-SIDE-FIT ATLAS PACKER
# ==============================================================================
def maxrects_pack(rects, W=1024, H=2048, pad=2):
    free = [(0, 0, W, H)]
    placed = {}
    for name, rw, rh in sorted(rects, key=lambda r: max(r[1], r[2]), reverse=True):
        fw, fh = rw + pad * 2, rh + pad * 2
        best = None
        best_score = (10**9, 10**9)
        for fx, fy, fW, fH in free:
            if fw <= fW and fh <= fH:
                score = (min(fW - fw, fH - fh), max(fW - fw, fH - fh))
                if score < best_score:
                    best_score = score
                    best = (fx, fy, fw, fh)
        if best is None:
            raise RuntimeError(f"Atlas overflow ({W}x{H}) while packing {name} ({rw}x{rh})")
        bx, by, bw, bh = best
        placed[name] = (bx + pad, by + pad, rw, rh)
        new_free = []
        for fx, fy, fW, fH in free:
            if bx >= fx + fW or bx + bw <= fx or by >= fy + fH or by + bh <= fy:
                new_free.append((fx, fy, fW, fH))
            else:
                if bx > fx:
                    new_free.append((fx, fy, bx - fx, fH))
                if bx + bw < fx + fW:
                    new_free.append((bx + bw, fy, (fx + fW) - (bx + bw), fH))
                if by > fy:
                    new_free.append((fx, fy, fW, by - fy))
                if by + bh < fy + fH:
                    new_free.append((fx, by + bh, fW, (fy + fH) - (by + bh)))
        pruned = []
        for i, r1 in enumerate(new_free):
            x1, y1, w1, h1 = r1
            if not any(
                i != j and x1 >= r2[0] and y1 >= r2[1] and x1 + w1 <= r2[0] + r2[2] and y1 + h1 <= r2[1] + r2[3]
                for j, r2 in enumerate(new_free)
            ):
                pruned.append(r1)
        free = pruned
    return placed


def main():
    t0 = time.time()
    manifest = json.loads((DATA_DIR / "textures.json").read_text(encoding="utf-8"))
    textures = manifest["textures"]
    by_atlas = {}
    for t in textures:
        by_atlas.setdefault(t["atlas"], []).append(t)

    total_kb = 0.0
    boot_kb = 0.0
    boot_atlases = {
        "atlas_ui_hud",
        "atlas_workbench_food",
        "atlas_kitchen_common",
        "atlas_characters_npcs",
        "atlas_vfx_props",
        "atlas_ch1_street",
    }

    for aname in sorted(by_atlas.keys()):
        items = by_atlas[aname]
        rects = []
        frame_meta = {}
        for t in items:
            for fi in range(t["frames"]):
                fkey = f"{t['id']}_{fi}"
                rects.append((fkey, t["width"], t["height"]))
                frame_meta[fkey] = (t, fi)

        W, H = 1024, 2048
        placed = maxrects_pack(rects, W, H, pad=2)
        sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))

        pixi_frames = {}
        pixi_anims = {}
        for t in items:
            fkeys = []
            for fi in range(t["frames"]):
                fkey = f"{t['id']}_{fi}"
                fkeys.append(fkey)
                x, y, rw, rh = placed[fkey]
                spr = render_frame(t, fi)
                sheet.paste(spr, (x, y))
                # 1px edge extrude for crisp WebGL UV clamping
                entry = {
                    "frame": {"x": x, "y": y, "w": rw, "h": rh},
                    "rotated": False,
                    "trimmed": False,
                    "spriteSourceSize": {"x": 0, "y": 0, "w": rw, "h": rh},
                    "sourceSize": {"w": rw, "h": rh},
                    "anchor": {"x": t["pivot"][0], "y": t["pivot"][1]},
                }
                if "slice9" in t:
                    top, right, bottom, left = t["slice9"]
                    entry["borders"] = {"top": top, "right": right, "bottom": bottom, "left": left}
                pixi_frames[fkey] = entry
                if t["frames"] == 1:
                    # Also expose canonical un-suffixed alias for 1-frame sprites
                    pixi_frames[t["id"]] = entry
            if t["frames"] > 1:
                pixi_anims[t["id"]] = fkeys

        webp_path = ATLAS_DIR / f"{aname}.webp"
        json_path = ATLAS_DIR / f"{aname}.json"
        sheet.save(webp_path, format="WEBP", quality=82, method=5)

        pixi_doc = {
            "frames": pixi_frames,
            "animations": pixi_anims,
            "meta": {
                "app": "BossOneWrap MaxRects Packer",
                "version": "1.0.0",
                "image": f"{aname}.webp",
                "format": "RGBA8888",
                "size": {"w": W, "h": H},
                "scale": "1",
                "texture_count": len(items),
                "frame_count": len(rects),
            },
        }
        json_path.write_text(json.dumps(pixi_doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

        sz_kb = webp_path.stat().st_size / 1024.0
        total_kb += sz_kb
        if aname in boot_atlases:
            boot_kb += sz_kb
        fill_pct = sum((rw + 4) * (rh + 4) for _, rw, rh in rects) / (W * H) * 100
        print(f"  [BUILT] {aname}.webp ({W}x{H}, {len(items):3d} textures, {len(rects):3d} frames, fill={fill_pct:4.1f}%, size={sz_kb:6.1f} KB)")

    # Also emit mobile-optimized WebP hero artwork (~140 KB vs 870 KB archival JPEG)
    hero_jpg = ROOT / "docs" / "art" / "main-ui-final-boss-one-wrap.jpg"
    hero_out_dir = ROOT / "assets" / "hero"
    hero_out_dir.mkdir(parents=True, exist_ok=True)
    if hero_jpg.exists():
        hero_webp = hero_out_dir / "main-ui-final-boss-one-wrap.webp"
        Image.open(hero_jpg).convert("RGB").save(hero_webp, format="WEBP", quality=85, method=5)
        print(f"  [BUILT] hero/main-ui-final-boss-one-wrap.webp ({hero_webp.stat().st_size / 1024:.1f} KB)")

    print(f"Done in {time.time() - t0:.1f}s | Boot 6 atlases = {boot_kb/1024:.2f} MB | All 9 atlases = {total_kb/1024:.2f} MB")


if __name__ == "__main__":
    main()
