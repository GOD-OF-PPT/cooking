import levelsRaw from '@rawdata/levels.json';
import npcsRaw from '@rawdata/npcs.json';
import recipesRaw from '@rawdata/recipes.json';
import saveSchemaRaw from '@rawdata/save_schema.json';
import texturesRaw from '@rawdata/textures.json';
import upgradesRaw from '@rawdata/upgrades.json';
import type {
  AtlasName,
  CampaignLevelSpec,
  CoopModeSpec,
  EndlessModeSpec,
  IngredientSpec,
  LevelsDataset,
  NpcSpec,
  NpcsDataset,
  RecipeSpec,
  RecipesDataset,
  SaveSchemaDocument,
  TextureAssetEntry,
  TexturesDataset,
  UpgradeBranchId,
  UpgradeNodeSpec,
  UpgradesDataset,
} from './types';

export const BOOT_ATLASES: readonly AtlasName[] = [
  'atlas_ui_hud',
  'atlas_workbench_food',
  'atlas_kitchen_common',
  'atlas_characters_npcs',
  'atlas_vfx_props',
  'atlas_ch1_street',
] as const;

export const LAZY_CHAPTER_ATLASES: readonly AtlasName[] = [
  'atlas_ch2_truck',
  'atlas_ch3_pirate',
  'atlas_ch4_volcano',
] as const;

export const UPGRADE_BRANCH_META: ReadonlyArray<{ id: UpgradeBranchId; label: string; icon: string }> = [
  { id: 'UPG_MEAT', label: '烤肉线', icon: '🔪' },
  { id: 'UPG_WRAP', label: '饼皮包装', icon: '🌯' },
  { id: 'UPG_TOPPING', label: '配料酱汁', icon: '🥒' },
  { id: 'UPG_GRILL', label: '压烤副食', icon: '🔥' },
  { id: 'UPG_FRYER', label: '炸锅薯条', icon: '🍟' },
  { id: 'UPG_DRINK', label: '冰饮热汤', icon: '🥤' },
  { id: 'UPG_STAFF', label: '帮工安保', icon: '👴' },
];

export interface GameCatalog {
  readonly levels: LevelsDataset;
  readonly recipes: RecipesDataset;
  readonly upgrades: UpgradesDataset;
  readonly npcs: NpcsDataset;
  readonly textures: TexturesDataset;
  readonly saveSchema: SaveSchemaDocument;
  readonly levelById: ReadonlyMap<string, CampaignLevelSpec>;
  readonly recipeById: ReadonlyMap<string, RecipeSpec>;
  readonly ingredientById: ReadonlyMap<string, IngredientSpec>;
  readonly upgradeById: ReadonlyMap<string, UpgradeNodeSpec>;
  readonly upgradesByBranch: ReadonlyMap<UpgradeBranchId, readonly UpgradeNodeSpec[]>;
  readonly npcById: ReadonlyMap<string, NpcSpec>;
  readonly textureById: ReadonlyMap<string, TextureAssetEntry>;
  readonly endlessMode: EndlessModeSpec;
  readonly coopMode: CoopModeSpec;
}

let cachedCatalog: GameCatalog | null = null;

export function loadGameCatalog(): GameCatalog {
  if (cachedCatalog) return cachedCatalog;

  const levels = levelsRaw as unknown as LevelsDataset;
  const recipes = recipesRaw as unknown as RecipesDataset;
  const upgrades = upgradesRaw as unknown as UpgradesDataset;
  const npcs = npcsRaw as unknown as NpcsDataset;
  const textures = texturesRaw as unknown as TexturesDataset;
  const saveSchema = saveSchemaRaw as unknown as SaveSchemaDocument;

  // Runtime structural assertions matching verify_specs.py invariants
  if (levels.campaign_levels.length !== 20) {
    throw new Error(`Expected 20 campaign levels, got ${levels.campaign_levels.length}`);
  }
  if (recipes.recipes.length !== 15) {
    throw new Error(`Expected 15 recipes/modules, got ${recipes.recipes.length}`);
  }
  if (upgrades.upgrades.length !== 28) {
    throw new Error(`Expected 28 upgrades, got ${upgrades.upgrades.length}`);
  }
  if (textures.textures.length < 600) {
    throw new Error(`Expected >= 600 textures, got ${textures.textures.length}`);
  }

  const levelById = new Map<string, CampaignLevelSpec>(
    levels.campaign_levels.map((l) => [l.id, l]),
  );
  const recipeById = new Map<string, RecipeSpec>(recipes.recipes.map((r) => [r.id, r]));
  const ingredientById = new Map<string, IngredientSpec>(
    recipes.ingredients.map((i) => [i.id, i]),
  );
  const upgradeById = new Map<string, UpgradeNodeSpec>(upgrades.upgrades.map((u) => [u.id, u]));

  const branchGroups = new Map<UpgradeBranchId, UpgradeNodeSpec[]>();
  for (const meta of UPGRADE_BRANCH_META) {
    branchGroups.set(meta.id, []);
  }
  for (const u of upgrades.upgrades) {
    const arr = branchGroups.get(u.branch);
    if (arr) arr.push(u);
  }

  const npcById = new Map<string, NpcSpec>(npcs.npcs.map((n) => [n.id, n]));
  const textureById = new Map<string, TextureAssetEntry>(
    textures.textures.map((t) => [t.id, t]),
  );

  const endlessMode = levels.special_modes.find(
    (m): m is EndlessModeSpec => m.id === 'MODE_ENDLESS_RUSH',
  );
  const coopMode = levels.special_modes.find(
    (m): m is CoopModeSpec => m.id === 'MODE_COOP_2P_ROOM',
  );
  if (!endlessMode || !coopMode) {
    throw new Error('Missing required special modes in data/levels.json');
  }

  cachedCatalog = {
    levels,
    recipes,
    upgrades,
    npcs,
    textures,
    saveSchema,
    levelById,
    recipeById,
    ingredientById,
    upgradeById,
    upgradesByBranch: branchGroups,
    npcById,
    textureById,
    endlessMode,
    coopMode,
  };

  return cachedCatalog;
}
