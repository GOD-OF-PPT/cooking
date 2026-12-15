#!/usr/bin/env python3
"""Border flood-fill RGBA sprite extractor & PixiJS v8 WebP craft sheet packer
for 《老板来一卷》 (Boss, One Wrap!).

Extracts clean zero-halo transparent stop-motion wool, clay & balsa wood cutouts
from the generated studio sprite sheets using border BFS flood-fill (preserving
cream-white wool chef hats, aprons, ceramic sinks & garlic mayo intact!) and packs:
  - assets/craft/bg_upper_street.webp   (750x250 macro bazaar window)
  - assets/craft/bg_diorama_floor.webp  (750x520 macro clay-tile miniature box)
  - assets/craft/bg_workbench.webp      (750x394 macro balsa workbench + linen mat)
  - assets/craft/craft_sprites.webp + craft_sprites.json (PixiJS v8 spritesheet)
"""
import json
from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BRAIN_DIR = Path("/Users/gordon/.gemini/antigravity/brain/bebcb05b-5670-4b92-937e-2c44f86ce591")
OUT_DIR = ROOT / "assets" / "craft"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def find_latest(prefix: str) -> Path:
    matches = sorted(BRAIN_DIR.glob(f"{prefix}*.jpg"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not matches:
        raise FileNotFoundError(f"No file matching {prefix}*.jpg in {BRAIN_DIR}")
    return matches[0]


def remove_white_bg_floodfill(cell_im: Image.Image, white_thresh: int = 236, sat_thresh: int = 20) -> Image.Image:
    """Removes pure white studio background via 4-neighbor BFS from cell perimeter,
    plus 2-pass soft alpha anti-aliasing on boundary pixels to eliminate white halos."""
    rgba = cell_im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_bg_seed(x: int, y: int) -> bool:
        r, g, b, _ = px[x, y]
        return min(r, g, b) >= white_thresh and (max(r, g, b) - min(r, g, b)) <= sat_thresh

    visited = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    # Seed from all 4 outer edges of cell
    for x in range(w):
        for y in (0, h - 1):
            if is_bg_seed(x, y):
                visited[y * w + x] = 1
                q.append((x, y))
    for y in range(1, h - 1):
        for x in (0, w - 1):
            if is_bg_seed(x, y):
                visited[y * w + x] = 1
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (0, 0, 0, 0)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx] and is_bg_seed(nx, ny):
                    visited[idx] = 1
                    q.append((nx, ny))

    # Soft fringe feathering ONLY on pixels immediately bordering transparent background
    for _pass in range(2):
        to_soften: list[tuple[int, int, tuple[int, int, int, int]]] = []
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                if (
                    px[x - 1, y][3] == 0
                    or px[x + 1, y][3] == 0
                    or px[x, y - 1][3] == 0
                    or px[x, y + 1][3] == 0
                ):
                    lum = (r + g + b) / 3.0
                    sat = max(r, g, b) - min(r, g, b)
                    if lum >= 224 and sat <= 24:
                        new_a = int(max(0, min(255, (246 - lum) * 9)))
                        to_soften.append((x, y, (r, g, b, new_a)))
                    elif lum >= 210 and sat <= 26:
                        # Subtle anti-aliased edge
                        to_soften.append((x, y, (max(0, r - 12), max(0, g - 12), max(0, b - 12), int(a * 0.72))))
        for x, y, col in to_soften:
            px[x, y] = col

    # Tight crop to visible alpha bounding box
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    return rgba


def fit_box(im: Image.Image, max_w: int, max_h: int) -> Image.Image:
    w, h = im.size
    scale = min(max_w / max(1, w), max_h / max(1, h))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    return im.resize((nw, nh), Image.Resampling.LANCZOS)


def slice_grid(
    sheet_path: Path,
    cols: int,
    rows: int,
    names: list[str],
    max_dim: int,
    white_thresh: int = 236,
    sat_thresh: int = 20,
) -> dict[str, Image.Image]:
    im = Image.open(sheet_path).convert("RGB")
    sw, sh = im.size
    cw = sw / cols
    ch = sh / rows
    out: dict[str, Image.Image] = {}
    for idx, name in enumerate(names):
        r = idx // cols
        c = idx % cols
        # Slight 2% inset avoids accidental neighbor bleed
        pad_x = int(cw * 0.015)
        pad_y = int(ch * 0.015)
        cell = im.crop((int(c * cw) + pad_x, int(r * ch) + pad_y, int((c + 1) * cw) - pad_x, int((r + 1) * ch) - pad_y))
        cut = remove_white_bg_floodfill(cell, white_thresh=white_thresh, sat_thresh=sat_thresh)
        out[name] = fit_box(cut, max_dim, max_dim)
    return out


def crop_cover(im: Image.Image, target_w: int, target_h: int) -> Image.Image:
    w, h = im.size
    scale = max(target_w / w, target_h / h)
    nw = int(round(w * scale))
    nh = int(round(h * scale))
    resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
    x0 = (nw - target_w) // 2
    y0 = (nh - target_h) // 2
    return resized.crop((x0, y0, x0 + target_w, y0 + target_h))


def pack_spritesheet(sprites: dict[str, Image.Image], sheet_w: int = 1024) -> tuple[Image.Image, dict]:
    """Clean shelf packer producing a compact RGBA WebP + PixiJS v8 JSON spritesheet."""
    ordered = sorted(sprites.items(), key=lambda kv: (-kv[1].size[1], -kv[1].size[0]))
    pad = 4
    x = pad
    y = pad
    shelf_h = 0
    placements: dict[str, tuple[int, int, int, int]] = {}

    for name, im in ordered:
        w, h = im.size
        if x + w + pad > sheet_w:
            x = pad
            y += shelf_h + pad
            shelf_h = 0
        placements[name] = (x, y, w, h)
        x += w + pad
        shelf_h = max(shelf_h, h)

    total_h = y + shelf_h + pad
    # Round up to next multiple of 64 for tidy GPU allocation
    sheet_h = ((total_h + 63) // 64) * 64
    canvas = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))
    frames = {}

    top_left_anchor_keys = {
        "ui_parchment_mat",
        "ui_order_ticket",
        "ui_cork_clipboard",
        "ui_btn_linen",
        "ui_btn_terracotta",
        "ui_btn_cork",
        "ui_wood_tray_divided",
        "ui_sauce_caddy",
        "ui_walnut_plaque",
    }

    for name, (px, py, pw, ph) in placements.items():
        canvas.paste(sprites[name], (px, py))
        ax, ay = (0.0, 0.0) if name in top_left_anchor_keys else (0.5, 0.5)
        frames[name] = {
            "frame": {"x": px, "y": py, "w": pw, "h": ph},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": pw, "h": ph},
            "sourceSize": {"w": pw, "h": ph},
            "anchor": {"x": ax, "y": ay},
        }

    meta = {
        "frames": frames,
        "meta": {
            "app": "BossOneWrap Craft Extractor",
            "version": "1.0.0",
            "image": "craft_sprites.webp",
            "format": "RGBA8888",
            "size": {"w": sheet_w, "h": sheet_h},
            "scale": "1",
        },
    }
    return canvas, meta


def main() -> None:
    # 1. Export the 3 real macro stop-motion backdrops as crisp WebP (preferring V4 cutaway stall scenes!)
    upper_src = (
        find_latest("bg_upper_street_v4")
        if list(BRAIN_DIR.glob("bg_upper_street_v4*.jpg"))
        else find_latest("bg_upper_street_craft")
    )
    upper_im = crop_cover(Image.open(upper_src).convert("RGB"), 750, 230)
    upper_im.save(OUT_DIR / "bg_upper_street.webp", format="WEBP", quality=82, method=5)

    floor_src = (
        find_latest("bg_diorama_floor_v4")
        if list(BRAIN_DIR.glob("bg_diorama_floor_v4*.jpg"))
        else find_latest("bg_diorama_floor_craft")
    )
    floor_im = crop_cover(Image.open(floor_src).convert("RGB"), 750, 544)
    floor_im.save(OUT_DIR / "bg_diorama_floor.webp", format="WEBP", quality=82, method=5)

    wb_src = (
        find_latest("bg_workbench_v4")
        if list(BRAIN_DIR.glob("bg_workbench_v4*.jpg"))
        else find_latest("bg_workbench_craft")
    )
    wb_im = crop_cover(Image.open(wb_src).convert("RGB"), 750, 482)
    wb_im.save(OUT_DIR / "bg_workbench.webp", format="WEBP", quality=82, method=5)

    # 2. Extract all bespoke needle-felted wool & clay cutout sprites
    sprites: dict[str, Image.Image] = {}

    sprites.update(
        slice_grid(
            find_latest("sheet_craft_characters"),
            cols=3,
            rows=2,
            names=[
                "char_chef_main",
                "char_oldman",
                "char_cust_regular",
                "char_cust_office",
                "char_cust_sultan",
                "char_thief",
            ],
            max_dim=170,
            white_thresh=238,
        )
    )

    sprites.update(
        slice_grid(
            find_latest("sheet_craft_stations"),
            cols=3,
            rows=3,
            names=[
                "st_spit",
                "st_fryer",
                "st_grill",
                "st_chop",
                "st_soup_pot",
                "st_sink",
                "st_extinguisher",
                "st_soda",
                "st_crate",
            ],
            max_dim=156,
            white_thresh=238,
        )
    )

    sprites.update(
        slice_grid(
            find_latest("sheet_craft_food_ingredients"),
            cols=4,
            rows=3,
            names=[
                "food_tortilla",
                "food_meat",
                "food_pickle",
                "food_mayo",
                "food_fries",
                "food_tomato_onion",
                "food_cheese",
                "food_pomegranate",
                "food_harissa",
                "food_orange_juice",
                "food_cola",
                "food_wrap_sleeved",
            ],
            max_dim=132,
            white_thresh=238,
        )
    )

    # Optional 2x2 bonus props sheet (counter block, kibbeh, basbousa, brass coins)
    extras_matches = list(BRAIN_DIR.glob("sheet_craft_extras*.jpg"))
    if extras_matches:
        sprites.update(
            slice_grid(
                find_latest("sheet_craft_extras"),
                cols=2,
                rows=2,
                names=[
                    "st_counter_wood",
                    "food_kibbeh",
                    "food_basbousa",
                    "prop_coins",
                ],
                max_dim=144,
                white_thresh=238,
            )
        )

    # Optional 3x2 stop-motion UI medals & ornaments sheet (stars, brass padlock, wax seal, awning, chest)
    ui_medals_matches = list(BRAIN_DIR.glob("sheet_craft_ui_medals*.jpg"))
    if ui_medals_matches:
        medals_path = find_latest("sheet_craft_ui_medals")
        base_medals = slice_grid(
            medals_path,
            cols=3,
            rows=2,
            names=[
                "ui_star_lit",
                "ui_star_empty",
                "ui_padlock",
                "ui_wax_seal",
                "ui_awning_trim",
                "ui_chest",
            ],
            max_dim=180,
            white_thresh=202,
            sat_thresh=12,
        )
        # Stronger neutral-gray shadow cleanup for heavy brass padlock, wooden chest & striped awning
        deep_shadow_medals = slice_grid(
            medals_path,
            cols=3,
            rows=2,
            names=[
                "ui_star_lit",
                "ui_star_empty",
                "ui_padlock",
                "ui_wax_seal",
                "ui_awning_trim",
                "ui_chest",
            ],
            max_dim=180,
            white_thresh=160,
            sat_thresh=10,
        )
        for k in ("ui_padlock", "ui_awning_trim", "ui_chest"):
            base_medals[k] = deep_shadow_medals[k]
        sprites.update(base_medals)

    # V4 3x3 tactile stop-motion craft props sheet (bare wrap, paper sleeves, spit knife, 3 sauce bottles, beggar, bowls)
    v4_props_matches = list(BRAIN_DIR.glob("sheet_craft_v4_props*.jpg"))
    if v4_props_matches:
        sprites.update(
            slice_grid(
                find_latest("sheet_craft_v4_props"),
                cols=3,
                rows=3,
                names=[
                    "food_wrap_bare",
                    "prop_paper_sleeves",
                    "prop_knife_spit",
                    "prop_bottle_mayo",
                    "prop_bottle_pomegranate",
                    "prop_bottle_harissa",
                    "char_beggar",
                    "prop_bowl_clean",
                    "food_soup_bowl",
                ],
                max_dim=144,
                white_thresh=236,
                sat_thresh=20,
            )
        )

    # V6 Sheet 1: 3x3 tactile UI surfaces & trays (strip neutral studio drop-shadow via tight sat_thresh=10!)
    v6_ui_matches = list(BRAIN_DIR.glob("sheet_v6_ui_surfaces_v2*.jpg"))
    if v6_ui_matches:
        ui_raw = slice_grid(
            find_latest("sheet_v6_ui_surfaces_v2"),
            cols=3,
            rows=3,
            names=[
                "ui_parchment_mat",
                "ui_order_ticket",
                "ui_cork_clipboard",
                "ui_btn_linen",
                "ui_btn_terracotta",
                "ui_btn_cork",
                "ui_wood_tray_divided",
                "ui_sauce_caddy",
                "ui_brass_dial",
            ],
            max_dim=212,
            white_thresh=184,
            sat_thresh=10,
        )
        ui_sizes = {
            "ui_parchment_mat": 220,
            "ui_order_ticket": 176,
            "ui_cork_clipboard": 212,
            "ui_btn_linen": 176,
            "ui_btn_terracotta": 176,
            "ui_btn_cork": 176,
            "ui_wood_tray_divided": 180,
            "ui_sauce_caddy": 180,
            "ui_brass_dial": 144,
        }
        for k, im in ui_raw.items():
            sprites[k] = fit_box(im, ui_sizes[k], ui_sizes[k])

    # V6 Sheet 2: 4x3 terracotta bowls (warm clay has high sat -> strip neutral gray studio shadow cleanly!)
    v6_bowls_matches = list(BRAIN_DIR.glob("sheet_v6_terracotta_bowls*.jpg"))
    if v6_bowls_matches:
        bowls_raw = slice_grid(
            find_latest("sheet_v6_terracotta_bowls"),
            cols=4,
            rows=3,
            names=[
                "bowl_meat_full",
                "bowl_pickle_full",
                "bowl_fries_full",
                "bowl_veg_full",
                "bowl_cheese_full",
                "bowl_meat_half",
                "bowl_pickle_half",
                "bowl_fries_half",
                "bowl_veg_half",
                "bowl_cheese_half",
                "bowl_empty_clay",
                "ui_tag_refill",
            ],
            max_dim=136,
            white_thresh=175,
            sat_thresh=11,
        )
        if "ui_tag_refill" in bowls_raw:
            bowls_raw["ui_tag_refill"] = fit_box(bowls_raw["ui_tag_refill"], 112, 112)
        sprites.update(bowls_raw)

    # V6 Sheet 3: 3x3 stations, cabinets & Lv2 upgrades (strip neutral gray shadows!)
    v6_stations_matches = list(BRAIN_DIR.glob("sheet_v6_stations_upgrades_fixed*.jpg"))
    if v6_stations_matches:
        st_raw = slice_grid(
            find_latest("sheet_v6_stations_upgrades_fixed"),
            cols=3,
            rows=3,
            names=[
                "st_cabinet_balsa",
                "st_pass_window",
                "st_spit_lv2",
                "st_fryer_lv2",
                "st_grill_searing",
                "st_soda_lv2",
                "st_trash_barrel",
                "prop_flatbread_board",
                "ui_walnut_plaque",
            ],
            max_dim=156,
            white_thresh=178,
            sat_thresh=11,
        )
        if "ui_walnut_plaque" in st_raw:
            st_raw["ui_walnut_plaque"] = fit_box(st_raw["ui_walnut_plaque"], 208, 208)
        sprites.update(st_raw)

    # V6 Sheet 4: 4x3 unified needle-felted wool characters & felt VFX
    v6_wool_matches = list(BRAIN_DIR.glob("sheet_v6_wool_characters_final*.jpg"))
    aliases: dict[str, str] = {}
    if v6_wool_matches:
        wool_raw = slice_grid(
            find_latest("sheet_v6_wool_characters_final"),
            cols=4,
            rows=3,
            names=[
                "char_chef_idle",
                "char_chef_work",
                "char_chef_carry",
                "char_oldman_idle",
                "char_oldman_work",
                "char_oldman_carry",
                "char_beggar",
                "char_cust_critic",
                "char_cust_vip_lady",
                "fx_wool_angry_puff",
                "fx_wool_sweat",
                "fx_felt_star_burst",
            ],
            max_dim=156,
            white_thresh=232,
            sat_thresh=16,
        )
        for fx_key in ("fx_wool_angry_puff", "fx_wool_sweat", "fx_felt_star_burst"):
            if fx_key in wool_raw:
                wool_raw[fx_key] = fit_box(wool_raw[fx_key], 96, 96)
        sprites.update(wool_raw)
        # Unify legacy chef/oldman keys with the new V6 wool poses without duplicating texture pixels!
        sprites.pop("char_chef_main", None)
        sprites.pop("char_oldman", None)
        aliases["char_chef_main"] = "char_chef_idle"
        aliases["char_oldman"] = "char_oldman_idle"
        aliases["char_beggar_wool"] = "char_beggar"

    # Also save an upper-body portrait crop of each wool character for crisp customer cards!
    portrait_keys = [
        "char_cust_regular",
        "char_cust_office",
        "char_cust_sultan",
        "char_thief",
        "char_oldman_idle" if "char_oldman_idle" in sprites else "char_oldman",
    ]
    for extra_key in ("char_beggar", "char_cust_critic", "char_cust_vip_lady"):
        if extra_key in sprites:
            portrait_keys.append(extra_key)
    for key in portrait_keys:
        full = sprites[key]
        fw, fh = full.size
        bust = full.crop((0, 0, fw, int(fh * 0.66)))
        short_name = key.replace("char_", "").replace("_idle", "")
        sprites[f"portrait_{short_name}"] = fit_box(bust, 108, 108)

    sheet_im, sheet_meta = pack_spritesheet(sprites, sheet_w=1280)
    for alias_name, target_name in aliases.items():
        if target_name in sheet_meta["frames"]:
            sheet_meta["frames"][alias_name] = sheet_meta["frames"][target_name]
    sheet_path = OUT_DIR / "craft_sprites.webp"
    json_path = OUT_DIR / "craft_sprites.json"
    sheet_im.save(sheet_path, format="WEBP", quality=82, method=6)
    json_path.write_text(json.dumps(sheet_meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Emit visual contact-sheet preview on dark walnut so we can inspect EVERY cutout for halos!
    preview = Image.new("RGB", sheet_im.size, (58, 37, 24))
    preview.paste(sheet_im, (0, 0), sheet_im)
    preview_path = BRAIN_DIR / "craft_sprites_cutout_audit.jpg"
    preview.save(preview_path, format="JPEG", quality=90)

    total_kb = sum(p.stat().st_size for p in OUT_DIR.glob("*")) / 1024
    print(f"Extracted {len(sprites)} craft sprites -> {sheet_im.size} ({sheet_path.stat().st_size/1024:.1f} KB)")
    print(f"Total assets/craft/ bundle = {total_kb:.1f} KB | Audit preview: {preview_path}")


if __name__ == "__main__":
    main()
