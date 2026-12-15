import { describe, expect, it } from 'vitest';
import { BOOT_ATLASES, LAZY_CHAPTER_ATLASES, loadGameCatalog } from '@data/loader';
import { SAVE_STORAGE_KEY, SaveStore } from '@data/saveStore';
import { rectsOverlap, WECHAT_CAPSULE_RECT_2X } from '@platform/PlatformAdapter';
import { MemoryPlatformAdapter } from '@platform/WebPlatformAdapter';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '@render/ViewportScaler';
import { HOME_HIT_RECTS } from '@ui/HomeScreen';

describe('M0 Foundation — Game Catalog & Schema Integrity', () => {
  it('loads all 6 datasets with exact spec counts and zero missing cross-references', () => {
    const catalog = loadGameCatalog();

    expect(catalog.levels.campaign_levels).toHaveLength(20);
    expect(catalog.recipes.ingredients).toHaveLength(14);
    expect(catalog.recipes.recipes).toHaveLength(15);
    expect(catalog.upgrades.upgrades).toHaveLength(28);
    expect(catalog.npcs.npcs).toHaveLength(12);
    expect(catalog.textures.textures).toHaveLength(603);
    expect(BOOT_ATLASES.length + LAZY_CHAPTER_ATLASES.length).toBe(9);

    const upgradeSum = catalog.upgrades.upgrades.reduce((acc, u) => acc + u.cost, 0);
    expect(upgradeSum).toBe(92000);

    // Every workshop branch must have >= 3 nodes and cover all 28 upgrades
    let branchSum = 0;
    for (const nodes of catalog.upgradesByBranch.values()) {
      expect(nodes.length).toBeGreaterThanOrEqual(3);
      branchSum += nodes.length;
    }
    expect(branchSum).toBe(28);

    for (const lvl of catalog.levels.campaign_levels) {
      expect(catalog.levelById.get(lvl.id)).toBeDefined();
      for (const rId of lvl.unlocked_recipes) {
        expect(catalog.recipeById.has(rId)).toBe(true);
      }
      for (const nId of lvl.active_npcs) {
        expect(catalog.npcById.has(nId)).toBe(true);
      }
    }
  });
});

describe('M0 Foundation — SaveStore Persistence, Progression & Sanitization', () => {
  it('initializes from default_initial_save and persists stage clears, unlocks and purchases', () => {
    const catalog = loadGameCatalog();
    const platform = new MemoryPlatformAdapter();
    const store = new SaveStore(catalog, platform);

    expect(store.getState().wallet_gold).toBe(0);
    expect(store.getTotalStars()).toBe(0);
    expect(store.getNextPlayableLevelId()).toBe('1-1');
    expect(store.isLevelUnlocked('1-1')).toBe(true);
    expect(store.isLevelUnlocked('1-2')).toBe(false);
    expect(store.isCoopUnlocked()).toBe(false);
    expect(store.isEndlessUnlocked()).toBe(false);

    // Clear 1-1 with 3 stars
    const r1 = store.recordStageResult('1-1', 600, 320);
    expect(r1.stars).toBe(3);
    expect(r1.bonusGold).toBeGreaterThan(0);
    expect(store.isLevelUnlocked('1-2')).toBe(true);
    expect(store.getNextPlayableLevelId()).toBe('1-2');

    // Clear 1-2 unlocks 2P Co-op
    store.recordStageResult('1-2', 520, 400);
    expect(store.isCoopUnlocked()).toBe(true);

    // Purchase UPG_MEAT_01 (cost 525, prereq LEVEL_1-1)
    expect(store.canPurchaseUpgrade('UPG_MEAT_01').ok).toBe(true);
    const goldBefore = store.getState().wallet_gold;
    expect(store.purchaseUpgrade('UPG_MEAT_01')).toBe(true);
    expect(store.getState().wallet_gold).toBe(goldBefore - 525);
    expect(store.getState().owned_upgrades).toContain('UPG_MEAT_01');
    // Cannot buy twice
    expect(store.canPurchaseUpgrade('UPG_MEAT_01').ok).toBe(false);

    // Re-hydrate from persisted storage
    const reloaded = new SaveStore(catalog, platform);
    expect(reloaded.getState().owned_upgrades).toEqual(['UPG_MEAT_01']);
    expect(reloaded.getTotalStars()).toBeGreaterThanOrEqual(4);
  });

  it('sanitizes corrupted or malicious localStorage payloads safely', () => {
    const catalog = loadGameCatalog();
    const platform = new MemoryPlatformAdapter();
    platform.setStorageItem(SAVE_STORAGE_KEY, '{not valid json!!!');
    const store1 = new SaveStore(catalog, platform);
    expect(store1.getState().wallet_gold).toBe(0);

    platform.setStorageItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({
        wallet_gold: -999,
        owned_upgrades: ['UPG_MEAT_01', 'FAKE_HACK_99'],
        campaign_records: {
          '1-1': { stars: 99, best_score: -5, first_clear_claimed: true, three_star_claimed: false },
          '9-9': { stars: 3, best_score: 999 },
        },
        settings: { control_mode: 'invalid_mode', sfx_volume: 5.0 },
      }),
    );
    const store2 = new SaveStore(catalog, platform);
    expect(store2.getState().wallet_gold).toBe(0);
    expect(store2.getState().owned_upgrades).toEqual(['UPG_MEAT_01']);
    expect(store2.getState().campaign_records['1-1']?.stars).toBe(3);
    expect(store2.getState().campaign_records['9-9']).toBeUndefined();
    expect(store2.getState().settings.control_mode).toBe('tap_to_move');
    expect(store2.getState().settings.sfx_volume).toBe(1);
  });
});

describe('M0 Foundation — Mobile H5 & WeChat Mini-Game Safe Area Invariants', () => {
  it('ensures zero Home Screen interactive controls overlap WeChat capsule or bottom 34px guard', () => {
    const bottomGuard = { x: 0, y: DESIGN_HEIGHT - 34, w: DESIGN_WIDTH, h: 34 };

    for (const [name, rect] of Object.entries(HOME_HIT_RECTS)) {
      expect(rect.x, `${name} left bound`).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.w, `${name} right bound`).toBeLessThanOrEqual(DESIGN_WIDTH);
      expect(
        rectsOverlap(rect, WECHAT_CAPSULE_RECT_2X),
        `${name} must NOT overlap WeChat top-right capsule`,
      ).toBe(false);
      expect(
        rectsOverlap(rect, bottomGuard),
        `${name} must NOT overlap bottom 34px Home Indicator guard`,
      ).toBe(false);
    }
  });
});
