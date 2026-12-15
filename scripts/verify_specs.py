#!/usr/bin/env python3
"""Automated completeness and cross-referential integrity verifier for
Pocket Shawarma: Chaotic Diorama (GOD-OF-PPT/cooking).

Zero third-party dependencies (Python 3 stdlib only).
"""
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"

REQUIRED_DOCS = [
    ROOT / "README.md",
    ROOT / "docs/research/01-reference-games-analysis.md",
    ROOT / "docs/gameplay/01-core-gameplay-proposal.md",
    ROOT / "docs/gameplay/02-interaction-and-controls.md",
    ROOT / "docs/gameplay/03-systems-recipes-and-upgrades.md",
    ROOT / "docs/gameplay/04-complete-level-designs.md",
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


def main():
    # 1. Verify Markdown docs exist, non-empty, no forbidden placeholders
    for doc_path in REQUIRED_DOCS:
        if not doc_path.exists():
            fail(f"Missing required document: {doc_path.relative_to(ROOT)}")
            continue
        text = doc_path.read_text(encoding="utf-8")
        if len(text.strip()) < 500:
            fail(f"Document too short (< 500 chars): {doc_path.relative_to(ROOT)}")
        # Skip README's self-description of verify_specs.py placeholder list
        if doc_path.name != "README.md":
            for kw in FORBIDDEN_PLACEHOLDERS:
                if kw in text:
                    fail(f"Forbidden placeholder '{kw}' found in {doc_path.relative_to(ROOT)}")

    # 2. Verify data/textures.json
    tex_json_path = DATA_DIR / "textures.json"
    tex_csv_path = DATA_DIR / "textures.csv"
    if not tex_json_path.exists() or not tex_csv_path.exists():
        fail("Missing data/textures.json or data/textures.csv")
        report_and_exit()

    tex_doc = json.loads(tex_json_path.read_text(encoding="utf-8"))
    textures = tex_doc.get("textures", [])
    if len(textures) < 480:
        fail(f"Expected >= 480 textures, got {len(textures)}")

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

    # 3. Verify data/textures.csv parity with data/textures.json
    with tex_csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        csv_rows = list(csv.DictReader(f))
    csv_ids = {r["id"] for r in csv_rows}
    if len(csv_rows) != len(textures) or csv_ids != tex_ids:
        fail(f"textures.csv parity mismatch: csv={len(csv_rows)} vs json={len(textures)}")

    # 4. Verify docs/art/03-full-texture-enumeration.md parity with data/textures.json
    enum_md = (ROOT / "docs/art/03-full-texture-enumeration.md").read_text(encoding="utf-8")
    md_ids = set(re.findall(r"`(TEX_[A-Z0-9_]+)`", enum_md))
    missing_in_md = tex_ids - md_ids
    extra_in_md = md_ids - tex_ids
    if missing_in_md:
        fail(f"{len(missing_in_md)} textures missing in 03-full-texture-enumeration.md: {sorted(missing_in_md)[:5]}")
    if extra_in_md:
        fail(f"{len(extra_in_md)} unknown textures in 03-full-texture-enumeration.md: {sorted(extra_in_md)[:5]}")

    # 5. Load & cross-validate recipes.json, upgrades.json, npcs.json, levels.json
    recipes_doc = json.loads((DATA_DIR / "recipes.json").read_text(encoding="utf-8"))
    upgrades_doc = json.loads((DATA_DIR / "upgrades.json").read_text(encoding="utf-8"))
    npcs_doc = json.loads((DATA_DIR / "npcs.json").read_text(encoding="utf-8"))
    levels_doc = json.loads((DATA_DIR / "levels.json").read_text(encoding="utf-8"))

    recipe_ids = {r["id"] for r in recipes_doc.get("recipes", [])}
    if len(recipe_ids) != 15:
        fail(f"Expected 15 recipe/modifier entries in recipes.json, got {len(recipe_ids)}")

    upgrades_list = upgrades_doc.get("upgrades", [])
    branches = {u["branch"] for u in upgrades_list}
    if len(upgrades_list) != 28 or len(branches) != 7:
        fail(f"Expected 28 upgrades across 7 branches, got {len(upgrades_list)} across {len(branches)}")

    npc_ids = {n["id"] for n in npcs_doc.get("npcs", [])}
    if len(npc_ids) < 12:
        fail(f"Expected >= 12 NPC/character entries in npcs.json, got {len(npc_ids)}")

    # Check ALL texture_id references in all 4 gameplay JSON files exist in textures.json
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

    # Also verify exact TEX_ IDs referenced in gameplay systems doc exist in textures.json
    sys_md = (ROOT / "docs/gameplay/03-systems-recipes-and-upgrades.md").read_text(encoding="utf-8")
    sys_tex_refs = set(re.findall(r"`(TEX_[A-Z0-9_]+)`", sys_md))
    dangling_sys = sys_tex_refs - tex_ids
    if dangling_sys:
        fail(f"Dangling texture references in 03-systems-recipes-and-upgrades.md: {sorted(dangling_sys)}")

    # 6. Validate all 20 campaign levels + 2 special modes
    campaign = levels_doc.get("campaign_levels", [])
    special = levels_doc.get("special_modes", [])
    found_level_ids = [lv["id"] for lv in campaign]
    if found_level_ids != EXPECTED_LEVEL_IDS:
        fail(f"Campaign level IDs mismatch: expected {EXPECTED_LEVEL_IDS}, got {found_level_ids}")
    if len(special) < 2:
        fail(f"Expected >= 2 special modes in levels.json, got {len(special)}")

    levels_md = (ROOT / "docs/gameplay/04-complete-level-designs.md").read_text(encoding="utf-8")
    for lv in campaign:
        lid = lv["id"]
        if f"### 关卡 {lid}：" not in levels_md:
            fail(f"Missing dedicated section for level {lid} in 04-complete-level-designs.md")

        grid = lv["grid"]
        cols, rows = grid["cols"], grid["rows"]
        if cols < 8 or rows < 6:
            fail(f"Level {lid} grid too small: {cols}x{rows}")

        seen_coords = set()
        for bucket_name, items in [
            ("stations", grid["stations"]),
            ("gimmick_tiles", grid["gimmick_tiles"]),
        ]:
            for obj in items:
                x, y = obj["x"], obj["y"]
                if not (0 <= x < cols and 0 <= y < rows):
                    fail(f"Level {lid} {bucket_name} out of bounds: ({x},{y})")
                if (x, y) in seen_coords:
                    fail(f"Level {lid} overlapping coordinate: ({x},{y})")
                seen_coords.add((x, y))

        for sp_name, sp in grid["spawns"].items():
            x, y = sp["x"], sp["y"]
            if not (0 <= x < cols and 0 <= y < rows):
                fail(f"Level {lid} spawn {sp_name} out of bounds: ({x},{y})")
            if (x, y) in seen_coords:
                fail(f"Level {lid} spawn {sp_name} overlaps station/gimmick at ({x},{y})")
            seen_coords.add((x, y))

        for rid in lv["unlocked_recipes"]:
            if rid not in recipe_ids:
                fail(f"Level {lid} references unknown recipe: {rid}")
        for nid in lv["active_npcs"]:
            if nid not in npc_ids:
                fail(f"Level {lid} references unknown NPC: {nid}")

        st = lv["stars"]
        if not (0 < st["star1"] < st["star2"] < st["star3"]):
            fail(f"Level {lid} invalid star thresholds: {st}")

    report_and_exit(
        summary={
            "docs_checked": len(REQUIRED_DOCS),
            "unique_textures": len(tex_ids),
            "total_animation_frames": total_frames,
            "atlases": len(atlas_set),
            "referenced_textures_verified": len(referenced_textures),
            "ingredients": len(recipes_doc.get("ingredients", [])),
            "recipes_and_modules": len(recipe_ids),
            "upgrade_nodes": len(upgrades_list),
            "upgrade_total_gold": sum(u["cost"] for u in upgrades_list),
            "npcs": len(npc_ids),
            "campaign_levels": len(campaign),
            "special_modes": len(special),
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
