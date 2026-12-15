#!/usr/bin/env python3
"""Automated completeness, cross-referential integrity, graph reachability,
bijective recipe-station closure, upgrade DAG, and economy feasibility verifier
for Pocket Shawarma: Chaotic Diorama (GOD-OF-PPT/cooking).

Zero third-party dependencies (Python 3 stdlib only).
"""
import csv
import json
import re
import sys
from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ATLAS_DIR = ROOT / "assets" / "atlases"

REQUIRED_DOCS = [
    ROOT / "README.md",
    ROOT / "docs/research/01-reference-games-analysis.md",
    ROOT / "docs/gameplay/01-core-gameplay-proposal.md",
    ROOT / "docs/gameplay/02-interaction-and-controls.md",
    ROOT / "docs/gameplay/03-systems-recipes-and-upgrades.md",
    ROOT / "docs/gameplay/04-complete-level-designs.md",
    ROOT / "docs/gameplay/05-gameplay-completeness-and-logic-audit.md",
    ROOT / "docs/art/01-art-direction-and-mobile-h5-specs.md",
    ROOT / "docs/art/02-miniature-scene-stacking-spec.md",
    ROOT / "docs/art/03-full-texture-enumeration.md",
]

FORBIDDEN_PLACEHOLDERS = ["TODO", "TBD", "待补充", "其余同上", "略同"]

VALID_RENDER_LAYERS = {
    "L00_Backdrop",
    "L01_Diorama_Plinth",
    "L02_Floor_Grid_And_Decals",
    "L03_Floor_Shadows_AO",
    "L04_Diorama_Back_Walls",
    "L05_Street_Counter_And_Customers",
    "L06_Kitchen_YSorted_Entities",
    "L07_World_VFX_Lighting",
    "L08_Foreground_Workbench_Tray",
    "L09_Diegetic_UI_And_HUD",
}

EXPECTED_LEVEL_IDS = [f"{ch}-{st}" for ch in range(1, 5) for st in range(1, 6)]

WALKABLE_CHARS = {".", "1", "2", ">", "<", "^", "v", "R", "Z", "=", "I", "@", "A", "Q", "L", "N"}
FUNCTIONAL_CHARS = {"S", "J", "T", "K", "O", "V", "H", "%", "k", "C", "F", "G", "q", "D", "B", "U", "W", "P", "X", "E"}

RECIPE_REQUIRED_STATIONS = {
    "R01_CLASSIC_WRAP": {"S", "T", "P"},
    "R02_TRADITIONAL_WRAP": {"S", "T", "K", "P"},
    "R03_FRIES_STUFFED_WRAP": {"S", "T", "K", "O", "C", "F", "P"},
    "R04_POMEGRANATE_WRAP": {"S", "T", "K", "P"},
    "R05_GRILLED_PANINI_WRAP": {"S", "T", "K", "G", "P"},
    "R06_TOMATO_ONION_WRAP": {"S", "T", "K", "V", "C", "P"},
    "R07_CHEESE_DELUXE_WRAP": {"S", "T", "K", "V", "H", "C", "G", "P"},
    "R08_VOLCANO_SPICY_WRAP": {"S", "T", "K", "O", "C", "F", "G", "P"},
    "R09_CUSTOM_MODIFIER_SYSTEM": {"G"},
    "R10_FRENCH_FRIES": {"O", "C", "F", "P"},
    "R11_BOXED_ORANGE_JUICE": {"q", "P"},
    "R12_FOUNTAIN_COLA": {"D", "P"},
    "R13_CRISPY_KIBBEH": {"k", "F", "P"},
    "R14_SWEET_BASBOUSA": {"B", "P"},
    "R15_LENTIL_SOUP": {"%", "V", "C", "U", "W", "P"},
}

errors = []


def fail(msg):
    errors.append(msg)


def collect_tex_strings(obj, out):
    if isinstance(obj, str):
        if obj.startswith("TEX_"):
            out.add(obj)
    elif isinstance(obj, list):
        for item in obj:
            collect_tex_strings(item, out)
    elif isinstance(obj, dict):
        for v in obj.values():
            collect_tex_strings(v, out)


def bfs_visited(rows, starts, walkable, portal_override=None):
    h, w = len(rows), len(rows[0])
    portals = {"A": [], "Q": []}
    if portal_override is not None:
        portals = {k: [tuple(p) for p in v] for k, v in portal_override.items()}
    else:
        for y in range(h):
            for x in range(w):
                if rows[y][x] in portals:
                    portals[rows[y][x]].append((x, y))

    pos_to_portal_group = {}
    for gname, pts in portals.items():
        for pt in pts:
            pos_to_portal_group[pt] = gname

    vis = set(starts)
    q = deque(starts)
    while q:
        cx, cy = q.popleft()
        if (cx, cy) in pos_to_portal_group:
            gname = pos_to_portal_group[(cx, cy)]
            for px, py in portals[gname]:
                if (px, py) not in vis:
                    vis.add((px, py))
                    q.append((px, py))
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in vis and rows[ny][nx] in walkable:
                vis.add((nx, ny))
                q.append((nx, ny))
    return vis


def verify_map_topology(label, rows, unlocked_recipes, require_meat_crate, dynamic_states=None):
    h, w = len(rows), len(rows[0])
    if w < 8 or h < 6:
        fail(f"{label} grid too small: {w}x{h}")
    if any(len(r) != w for r in rows):
        fail(f"{label} inconsistent row widths")

    chars = {c for r in rows for c in r}
    # Check B: Bijective Recipe-Station Closure
    needed = {"X", "E"}
    if require_meat_crate:
        needed.add("J")
    for rid in unlocked_recipes:
        if rid in RECIPE_REQUIRED_STATIONS:
            needed |= RECIPE_REQUIRED_STATIONS[rid]

    present_func = chars & FUNCTIONAL_CHARS
    missing = needed - present_func
    orphan = present_func - needed
    if missing:
        fail(f"{label} missing required stations for recipes: {sorted(missing)}")
    if orphan:
        fail(f"{label} has orphan unused stations on grid: {sorted(orphan)}")

    starts = [(x, y) for y in range(h) for x in range(w) if rows[y][x] in ("1", "2")]
    if not starts:
        fail(f"{label} missing spawn points")
        return

    # Check C1: Normal-state BFS reachability of every functional station
    vis_normal = bfs_visited(rows, starts, WALKABLE_CHARS)
    for y in range(h):
        for x in range(w):
            c = rows[y][x]
            if c in FUNCTIONAL_CHARS:
                if not any((x + dx, y + dy) in vis_normal for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    fail(f"{label} station {c}@({x},{y}) is UNREACHABLE in normal state")

    # Check C2: Split/Submerged-Bridge per-island Pass (P) & Extinguisher (E) safety
    split_walk = WALKABLE_CHARS - {"N"}
    for sp in starts:
        cvis = bfs_visited(rows, [sp], split_walk)
        adj_stations = {
            rows[y][x]
            for y in range(h)
            for x in range(w)
            if rows[y][x] in FUNCTIONAL_CHARS
            and any((x + dx, y + dy) in cvis for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        }
        if "P" not in adj_stations:
            fail(f"{label} spawn {sp} component has NO PASS counter (P) during split/submerged phase")
        fire_stations = adj_stations & {"F", "G", "U"}
        if fire_stations and "E" not in adj_stations:
            fail(f"{label} spawn {sp} component has fire station(s) {sorted(fire_stations)} without EXTINGUISHER (E) during split/submerged phase")

    # Check C3: Dynamic States (Pirate Deck Tilt Left/Right, Volcano Portal Swap)
    if dynamic_states:
        dtype = dynamic_states.get("type")
        if dtype == "deck_tilt":
            ry = dynamic_states["rail_y"]
            rx0, rx1 = dynamic_states["rail_x_range"]
            for state_name in ("tilt_left", "tilt_right"):
                mut = [list(r) for r in rows]
                for rx in range(rx0, rx1 + 1):
                    mut[ry][rx] = "="
                for item in dynamic_states[state_name]:
                    sym = "F" if item["type"] == "FRYER" else "G"
                    mut[item["y"]][item["x"]] = sym
                mut_rows = ["".join(r) for r in mut]
                vis_t = bfs_visited(mut_rows, starts, WALKABLE_CHARS)
                for y in range(h):
                    for x in range(w):
                        c = mut_rows[y][x]
                        if c in FUNCTIONAL_CHARS:
                            if not any((x + dx, y + dy) in vis_t for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                                fail(f"{label} [{state_name}] station {c}@({x},{y}) becomes UNREACHABLE!")
        elif dtype == "portal_swap":
            swapped = dynamic_states["swapped_portals"]
            vis_s = bfs_visited(rows, starts, WALKABLE_CHARS, portal_override=swapped)
            for y in range(h):
                for x in range(w):
                    c = rows[y][x]
                    if c in FUNCTIONAL_CHARS:
                        if not any((x + dx, y + dy) in vis_s for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                            fail(f"{label} [portal_swap] station {c}@({x},{y}) becomes UNREACHABLE!")


def estimate_perfect_score(lv, rec_map):
    eff_dur = lv["duration_sec"] - 12.0
    n_orders = sum((eff_dur / 3.0) / w["interval_sec"] for w in lv["waves"])
    wrap_vals = [rec_map[r]["base_price"] + rec_map[r]["max_speed_tip"] for r in lv["unlocked_recipes"] if rec_map[r]["type"] == "wrap"]
    side_vals = [rec_map[r]["base_price"] + rec_map[r]["max_speed_tip"] for r in lv["unlocked_recipes"] if rec_map[r]["type"] != "wrap" and rec_map[r]["base_price"] > 0]
    avg_wrap = sum(wrap_vals) / len(wrap_vals)
    wrap_mod_mult = 1.135 if "R09_CUSTOM_MODIFIER_SYSTEM" in lv["unlocked_recipes"] else 1.0
    side_attach = {1: 0.55, 2: 0.65, 3: 0.78, 4: 0.90}[lv["chapter"]]
    avg_side = (sum(side_vals) / len(side_vals)) if side_vals else 0.0

    npc_bonus = 1.0
    if "NPC_CUST_VIP" in lv["active_npcs"]:
        npc_bonus += 0.06
    if "NPC_CUST_CRITIC" in lv["active_npcs"]:
        npc_bonus += 0.06
    if "NPC_CUST_SULTAN" in lv["active_npcs"]:
        npc_bonus += 0.10

    bounties = 0
    if "NPC_CUST_BEGGAR" in lv["active_npcs"]:
        bounties += 25
    if "NPC_HAZARD_THIEF" in lv["active_npcs"]:
        bounties += 35
    if "NPC_HAZARD_RAT" in lv["active_npcs"]:
        bounties += 24

    return int(round(n_orders * (avg_wrap * wrap_mod_mult + side_attach * avg_side) * 1.38 * npc_bonus + bounties))


def main():
    # Check A1: Markdown docs exist, non-empty, no forbidden placeholders
    for doc_path in REQUIRED_DOCS:
        if not doc_path.exists():
            fail(f"Missing required document: {doc_path.relative_to(ROOT)}")
            continue
        text = doc_path.read_text(encoding="utf-8")
        if len(text.strip()) < 500:
            fail(f"Document too short (< 500 chars): {doc_path.relative_to(ROOT)}")
        if doc_path.name != "README.md":
            for kw in FORBIDDEN_PLACEHOLDERS:
                if kw in text:
                    fail(f"Forbidden placeholder '{kw}' found in {doc_path.relative_to(ROOT)}")

    # Check A2: Texture manifests & 100% parity
    tex_json_path = DATA_DIR / "textures.json"
    tex_csv_path = DATA_DIR / "textures.csv"
    if not tex_json_path.exists() or not tex_csv_path.exists():
        fail("Missing data/textures.json or data/textures.csv")
        report_and_exit()

    tex_doc = json.loads(tex_json_path.read_text(encoding="utf-8"))
    textures = tex_doc.get("textures", [])
    if len(textures) < 600:
        fail(f"Expected >= 600 textures, got {len(textures)}")

    tex_ids = set()
    atlas_set = set()
    total_frames = 0
    for idx, t in enumerate(textures):
        tid = t.get("id", "")
        if not re.fullmatch(r"TEX_[A-Z0-9_]+", tid):
            fail(f"Invalid texture id format at index {idx}: {tid}")
        if tid in tex_ids:
            fail(f"Duplicate texture id: {tid}")
        tex_ids.add(tid)
        if not (isinstance(t.get("width"), int) and t["width"] > 0 and isinstance(t.get("height"), int) and t["height"] > 0):
            fail(f"Invalid dimensions for {tid}: {t.get('width')}x{t.get('height')}")
        pv = t.get("pivot", [])
        if not (isinstance(pv, list) and len(pv) == 2 and 0.0 <= pv[0] <= 1.0 and 0.0 <= pv[1] <= 1.0):
            fail(f"Invalid pivot for {tid}: {pv}")
        if t.get("render_layer") not in VALID_RENDER_LAYERS:
            fail(f"Invalid render_layer for {tid}: {t.get('render_layer')}")
        if not (isinstance(t.get("frames"), int) and t["frames"] >= 1):
            fail(f"Invalid frames for {tid}: {t.get('frames')}")
        if not t.get("visual_spec") or len(t["visual_spec"].strip()) < 6:
            fail(f"Missing or sparse visual_spec for {tid}")
        atlas_set.add(t.get("atlas", ""))
        total_frames += t["frames"]

    with tex_csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        csv_rows = list(csv.DictReader(f))
    if len(csv_rows) != len(textures) or {r["id"] for r in csv_rows} != tex_ids:
        fail(f"textures.csv parity mismatch: csv={len(csv_rows)} vs json={len(textures)}")

    enum_md = (ROOT / "docs/art/03-full-texture-enumeration.md").read_text(encoding="utf-8")
    md_ids = set(re.findall(r"`(TEX_[A-Z0-9_]+)`", enum_md))
    if tex_ids - md_ids:
        fail(f"{len(tex_ids - md_ids)} textures missing in 03-full-texture-enumeration.md")
    if md_ids - tex_ids:
        fail(f"{len(md_ids - tex_ids)} unknown textures in 03-full-texture-enumeration.md")

    # Load all gameplay JSONs
    recipes_doc = json.loads((DATA_DIR / "recipes.json").read_text(encoding="utf-8"))
    upgrades_doc = json.loads((DATA_DIR / "upgrades.json").read_text(encoding="utf-8"))
    npcs_doc = json.loads((DATA_DIR / "npcs.json").read_text(encoding="utf-8"))
    levels_doc = json.loads((DATA_DIR / "levels.json").read_text(encoding="utf-8"))

    rec_list = recipes_doc.get("recipes", [])
    rec_map = {r["id"]: r for r in rec_list}
    if len(rec_map) != 15:
        fail(f"Expected 15 recipe/modifier entries, got {len(rec_map)}")

    # Check D1: Wrap recipe bitmask signature uniqueness
    wrap_sigs = {}
    for r in rec_list:
        if r.get("type") == "wrap":
            sig = (r.get("required_bitmask"), bool(r.get("requires_grill")))
            if sig in wrap_sigs:
                fail(f"Duplicate wrap signature {sig} between {r['id']} and {wrap_sigs[sig]}")
            wrap_sigs[sig] = r["id"]

    # Check D2: Upgrade tree DAG acyclicity, valid prereqs & total gold
    upgrades_list = upgrades_doc.get("upgrades", [])
    upg_map = {u["id"]: u for u in upgrades_list}
    branches = {u["branch"] for u in upgrades_list}
    if len(upgrades_list) != 28 or len(branches) != 7:
        fail(f"Expected 28 upgrades across 7 branches, got {len(upgrades_list)} across {len(branches)}")
    total_upg_gold = sum(u["cost"] for u in upgrades_list)
    if total_upg_gold != 92000:
        fail(f"Expected total upgrade gold == 92000, got {total_upg_gold}")

    level_id_set = set(EXPECTED_LEVEL_IDS)
    for uid, u in upg_map.items():
        seen = {uid}
        cur = u["prereq"]
        while not cur.startswith("LEVEL_"):
            if cur not in upg_map:
                fail(f"Upgrade {uid} has unknown prereq: {cur}")
                break
            if cur in seen:
                fail(f"Upgrade DAG cycle detected at {uid} -> {cur}")
                break
            seen.add(cur)
            cur = upg_map[cur]["prereq"]
        else:
            lid = cur.replace("LEVEL_", "")
            if lid not in level_id_set:
                fail(f"Upgrade {uid} references invalid prerequisite level: {cur}")

    npc_ids = {n["id"] for n in npcs_doc.get("npcs", [])}
    if len(npc_ids) < 12:
        fail(f"Expected >= 12 NPCs, got {len(npc_ids)}")

    # Cross-check ALL texture_id references in JSONs & gameplay docs
    referenced_textures = set()
    for fname, doc in [
        ("recipes.json", recipes_doc),
        ("upgrades.json", upgrades_doc),
        ("npcs.json", npcs_doc),
        ("levels.json", levels_doc),
    ]:
        refs = set()
        collect_tex_strings(doc, refs)
        dangling = refs - tex_ids
        if dangling:
            fail(f"Dangling texture references in {fname}: {sorted(dangling)}")
        referenced_textures |= refs

    for md_path in REQUIRED_DOCS:
        txt = md_path.read_text(encoding="utf-8")
        for m in re.finditer(r"\bTEX_[A-Z0-9_/]+\b", txt):
            tok = m.group(0)
            if tok == "TEX_":
                continue
            if "/" in tok:
                fail(f"Shorthand slash TEX token '{tok}' in {md_path.relative_to(ROOT)}")
            elif tok not in tex_ids:
                fail(f"Unknown TEX token '{tok}' in {md_path.relative_to(ROOT)}")
        for pat, vset, lbl in [
            (r"\bR\d{2}_[A-Z0-9_]+\b", set(rec_map.keys()), "RECIPE"),
            (r"\bING_[A-Z0-9_]+\b", {i["id"] for i in recipes_doc.get("ingredients", [])}, "INGREDIENT"),
            (r"\bUPG_(?:MEAT|WRAP|TOP|GRILL|SNACK|FRY|DRK|SOUP|STF|SEC|DEC)_\d{2}\b", set(upg_map.keys()), "UPGRADE"),
            (r"\bNPC_[A-Z0-9_]+\b", npc_ids, "NPC"),
        ]:
            for m in re.finditer(pat, txt):
                if m.group(0) not in vset:
                    fail(f"Unknown {lbl} '{m.group(0)}' in {md_path.relative_to(ROOT)}")

    # Check F: Save schema, preview HTML, asset builder & ALL 9 binary WebP + PixiJS JSON atlases!
    save_schema_path = DATA_DIR / "save_schema.json"
    if not save_schema_path.exists():
        fail("Missing data/save_schema.json")
    else:
        ss_doc = json.loads(save_schema_path.read_text(encoding="utf-8"))
        req_keys = set(ss_doc.get("required", []))
        def_save = ss_doc.get("default_initial_save", {})
        if not req_keys.issubset(def_save.keys()):
            fail(f"save_schema.json default_initial_save missing keys: {sorted(req_keys - set(def_save.keys()))}")

    for extra_file in [ROOT / "assets/preview-stacking.html", ROOT / "scripts/build_art_assets.py"]:
        if not extra_file.exists():
            fail(f"Missing required asset/pipeline file: {extra_file.relative_to(ROOT)}")

    tex_by_id = {t["id"]: t for t in textures}
    boot_atlases = {
        "atlas_ui_hud", "atlas_workbench_food", "atlas_kitchen_common",
        "atlas_characters_npcs", "atlas_vfx_props", "atlas_ch1_street",
    }
    boot_bytes = 0
    total_atlas_bytes = 0
    verified_atlas_frames = 0

    for aname in sorted(atlas_set):
        webp_path = ATLAS_DIR / f"{aname}.webp"
        json_path = ATLAS_DIR / f"{aname}.json"
        if not webp_path.exists() or not json_path.exists():
            fail(f"Missing generated atlas files for {aname}")
            continue
        sz = webp_path.stat().st_size
        total_atlas_bytes += sz
        if aname in boot_atlases:
            boot_bytes += sz

        img = Image.open(webp_path).convert("RGBA")
        iw, ih = img.size
        pixi = json.loads(json_path.read_text(encoding="utf-8"))
        frames_dict = pixi.get("frames", {})
        anims_dict = pixi.get("animations", {})

        atlas_items = [t for t in textures if t["atlas"] == aname]
        packed_rects = []
        for t in atlas_items:
            tid = t["id"]
            if t["frames"] == 1 and tid not in frames_dict:
                fail(f"{aname}.json missing 1-frame alias key '{tid}'")
            if t["frames"] > 1 and len(anims_dict.get(tid, [])) != t["frames"]:
                fail(f"{aname}.json animation '{tid}' expected {t['frames']} frames")
            for fi in range(t["frames"]):
                fkey = f"{tid}_{fi}"
                if fkey not in frames_dict:
                    fail(f"{aname}.json missing frame '{fkey}'")
                    continue
                fe = frames_dict[fkey]
                fr = fe["frame"]
                fx, fy, fw, fh = fr["x"], fr["y"], fr["w"], fr["h"]
                if fw != t["width"] or fh != t["height"]:
                    fail(f"{aname}.json frame '{fkey}' size {fw}x{fh} != manifest {t['width']}x{t['height']}")
                if fx < 0 or fy < 0 or fx + fw > iw or fy + fh > ih:
                    fail(f"{aname}.json frame '{fkey}' out of image bounds ({iw}x{ih})")
                anc = fe.get("anchor", {})
                if abs(anc.get("x", -1) - t["pivot"][0]) > 1e-4 or abs(anc.get("y", -1) - t["pivot"][1]) > 1e-4:
                    fail(f"{aname}.json frame '{fkey}' anchor mismatch")
                # Check frame contains non-empty non-transparent pixel data
                crop_alpha = img.crop((fx, fy, fx + fw, fy + fh)).getchannel("A")
                if crop_alpha.getbbox() is None:
                    fail(f"{aname}.webp frame '{fkey}' is completely blank/transparent!")
                packed_rects.append((fkey, fx, fy, fx + fw, fy + fh))
                verified_atlas_frames += 1

        # Pairwise overlap check inside atlas
        packed_rects.sort(key=lambda r: r[1])
        for i in range(len(packed_rects)):
            n1, x1a, y1a, x1b, y1b = packed_rects[i]
            for j in range(i + 1, len(packed_rects)):
                n2, x2a, y2a, x2b, y2b = packed_rects[j]
                if x2a >= x1b:
                    break
                if not (y1b <= y2a or y2b <= y1a):
                    fail(f"{aname}.json overlapping frames: {n1} and {n2}")

    if boot_bytes > int(3.8 * 1024 * 1024):
        fail(f"Boot 6 atlases exceed 3.8 MB budget: {boot_bytes / (1024*1024):.2f} MB")

    # Check B, C, E across all 20 campaign levels + 2P Co-op showcase map
    campaign = levels_doc.get("campaign_levels", [])
    special = levels_doc.get("special_modes", [])
    if [lv["id"] for lv in campaign] != EXPECTED_LEVEL_IDS:
        fail(f"Campaign level IDs mismatch: got {[lv['id'] for lv in campaign]}")
    if len(special) < 2:
        fail(f"Expected >= 2 special modes, got {len(special)}")

    levels_md = (ROOT / "docs/gameplay/04-complete-level-designs.md").read_text(encoding="utf-8")
    min_ratio, max_ratio = 9.9, 0.0
    dynamic_states_checked = 0

    for lv in campaign:
        lid = lv["id"]
        if f"### 关卡 {lid}：" not in levels_md:
            fail(f"Missing dedicated section for level {lid} in 04-complete-level-designs.md")

        grid = lv["grid"]
        cols, rows = grid["cols"], grid["rows"]
        seen_coords = set()
        for bucket_name, items in [("stations", grid["stations"]), ("gimmick_tiles", grid["gimmick_tiles"])]:
            for obj in items:
                x, y = obj["x"], obj["y"]
                if not (0 <= x < cols and 0 <= y < rows):
                    fail(f"Level {lid} {bucket_name} out of bounds: ({x},{y})")
                if (x, y) in seen_coords:
                    fail(f"Level {lid} overlapping coordinate: ({x},{y})")
                seen_coords.add((x, y))
        for sp_name, sp in grid["spawns"].items():
            x, y = sp["x"], sp["y"]
            if not (0 <= x < cols and 0 <= y < rows) or (x, y) in seen_coords:
                fail(f"Level {lid} invalid/overlapping spawn {sp_name} at ({x},{y})")
            seen_coords.add((x, y))

        for rid in lv["unlocked_recipes"]:
            if rid not in rec_map:
                fail(f"Level {lid} references unknown recipe: {rid}")
        for nid in lv["active_npcs"]:
            if nid not in npc_ids:
                fail(f"Level {lid} references unknown NPC: {nid}")

        dyn = lv.get("dynamic_states")
        if dyn:
            dynamic_states_checked += 1
        verify_map_topology(
            f"Level {lid}",
            grid["ascii_map"],
            lv["unlocked_recipes"],
            require_meat_crate=(lid not in ("1-1", "1-2", "1-3")),
            dynamic_states=dyn,
        )

        # Check E: Star-3 economy feasibility
        st = lv["stars"]
        if not (0 < st["star1"] < st["star2"] < st["star3"]):
            fail(f"Level {lid} invalid star ordering: {st}")
        est = estimate_perfect_score(lv, rec_map)
        ratio = st["star3"] / max(1, est)
        min_ratio = min(min_ratio, ratio)
        max_ratio = max(max_ratio, ratio)
        if not (0.65 <= ratio <= 0.86):
            fail(f"Level {lid} star3={st['star3']} outside feasible [0.65, 0.86] of est_perfect={est} (ratio={ratio:.2f})")

    # Verify 2P Co-op showcase grid topology & closure
    coop_mode = next((m for m in special if m["id"] == "MODE_COOP_2P_ROOM"), None)
    if coop_mode and "coop_showcase_grid" in coop_mode:
        verify_map_topology(
            "2P Co-op Showcase",
            coop_mode["coop_showcase_grid"]["ascii_map"],
            coop_mode["unlocked_recipes"],
            require_meat_crate=True,
        )
    else:
        fail("Missing MODE_COOP_2P_ROOM showcase grid")

    report_and_exit(
        summary={
            "docs_checked": len(REQUIRED_DOCS),
            "unique_textures": len(tex_ids),
            "total_animation_frames": total_frames,
            "atlases": len(atlas_set),
            "referenced_textures_verified": len(referenced_textures),
            "ingredients": len(recipes_doc.get("ingredients", [])),
            "recipes_and_modules": len(rec_map),
            "unique_wrap_signatures": len(wrap_sigs),
            "upgrade_nodes_dag_valid": len(upgrades_list),
            "upgrade_total_gold": total_upg_gold,
            "npcs": len(npc_ids),
            "campaign_levels_verified": len(campaign),
            "maps_bfs_and_closure_passed": len(campaign) + 1,
            "dynamic_gimmick_states_tested": dynamic_states_checked,
            "star3_feasibility_ratio_range": f"{min_ratio:.2f} .. {max_ratio:.2f}",
            "binary_atlas_frames_verified": verified_atlas_frames,
            "boot_6_atlases_webp_mb": f"{boot_bytes / (1024 * 1024):.2f} MB (< 3.80 MB)",
            "all_9_atlases_webp_mb": f"{total_atlas_bytes / (1024 * 1024):.2f} MB",
        }
    )


def report_and_exit(summary=None):
    if errors:
        print(f"VERIFICATION FAILED with {len(errors)} error(s):")
        for e in errors:
            print(f"  - {e}")
        sys.exit(1)

    print("=== VERIFICATION PASSED (0 ERRORS) ===")
    for k, v in (summary or {}).items():
        print(f"  {k:<32}: {v}")
    sys.exit(0)


if __name__ == "__main__":
    main()
