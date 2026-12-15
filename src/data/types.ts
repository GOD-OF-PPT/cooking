// Strong TypeScript definitions 1:1 matching data/*.json schemas for 《老板来一卷》 (Boss, One Wrap!)

export type AtlasName =
  | 'atlas_ui_hud'
  | 'atlas_workbench_food'
  | 'atlas_kitchen_common'
  | 'atlas_characters_npcs'
  | 'atlas_vfx_props'
  | 'atlas_ch1_street'
  | 'atlas_ch2_truck'
  | 'atlas_ch3_pirate'
  | 'atlas_ch4_volcano';

export type RenderLayer =
  | 'L00_Backdrop'
  | 'L01_Diorama_Plinth'
  | 'L02_Floor_Grid_And_Decals'
  | 'L03_Floor_Shadows_AO'
  | 'L04_Diorama_Back_Walls'
  | 'L05_Street_Counter_And_Customers'
  | 'L06_Kitchen_YSorted_Entities'
  | 'L07_World_VFX_Lighting'
  | 'L08_Foreground_Workbench_Tray'
  | 'L09_Diegetic_UI_And_HUD';

export interface TextureAssetEntry {
  id: string;
  name_cn: string;
  category: string;
  subcategory: string;
  atlas: AtlasName;
  width: number;
  height: number;
  pivot: [number, number];
  render_layer: RenderLayer;
  stack_group: string;
  stack_role: string;
  stack_order: number;
  z_offset_px: number;
  frames: number;
  visual_spec: string;
  slice9?: [number, number, number, number];
  display_scale?: number;
}

export interface TexturesDataset {
  schema_version: string;
  project: string;
  design_resolution: {
    width: number;
    height: number;
    scale: string;
  };
  total_textures: number;
  atlases: AtlasName[];
  textures: TextureAssetEntry[];
}

export interface IngredientSpec {
  id: string;
  name_cn: string;
  station_source: string;
  refill_crate?: string | null;
  spit_cone_capacity?: number;
  onboarding_cone_capacity?: number;
  reload_time_sec?: number;
  throwable_raw: boolean;
  process_time_sec: number;
  pass_refill_amount: number;
  tray_capacity: number;
  states?: string[];
  textures?: Record<string, string>;
}

export interface CustomModifierSpec {
  id: string;
  name_cn: string;
  badge_texture: string;
}

export interface RecipeSpec {
  id: string;
  name_cn: string;
  type: 'wrap' | 'side' | 'drink' | 'dessert' | 'soup' | 'modifier_module';
  unlock_level: string;
  base_price: number;
  price_multiplier?: number;
  max_speed_tip: number;
  required_bitmask?: string;
  requires_grill?: boolean;
  ingredients?: string[];
  modifiers?: CustomModifierSpec[];
  order_icon: string;
  stack_textures: string[];
}

export interface RecipesDataset {
  schema_version: string;
  ingredients: IngredientSpec[];
  recipes: RecipeSpec[];
}

export type UpgradeBranchId =
  | 'UPG_MEAT'
  | 'UPG_WRAP'
  | 'UPG_TOPPING'
  | 'UPG_GRILL'
  | 'UPG_FRYER'
  | 'UPG_DRINK'
  | 'UPG_STAFF';

export interface UpgradeNodeSpec {
  id: string;
  branch: UpgradeBranchId;
  name_cn: string;
  cost: number;
  prereq: string;
  workload_rating: number;
  delta: string;
  texture_id: string;
  tab_icon: string;
  toggleable_in_prestage?: boolean;
}

export interface UpgradesDataset {
  schema_version: string;
  total_nodes: number;
  total_gold_cost: number;
  upgrades: UpgradeNodeSpec[];
}

export interface NpcSpec {
  id: string;
  name_cn: string;
  role: string;
  move_speed_tiles_sec?: number;
  dash_distance_tiles?: number;
  dash_cooldown_sec?: number;
  patience_sec?: number;
  tip_multiplier?: number;
  strict_accuracy?: boolean;
  paper_doll_textures: string[];
  [key: string]: unknown;
}

export interface NpcsDataset {
  schema_version: string;
  npcs: NpcSpec[];
}

export interface GridPoint {
  x: number;
  y: number;
}

export interface LevelStationPlacement {
  x: number;
  y: number;
  type: string;
  texture_id: string | null;
}

export interface LevelGimmickSpec {
  id: string;
  name: string;
  period_sec: number;
  telegraph_sec: number;
  desc: string;
}

export interface LevelWaveSpec {
  phase: string;
  interval_sec: number;
  max_concurrent: number;
  special_events: string;
}

export interface LevelThemeTextures {
  chapter_name: string;
  atlas: AtlasName;
  backdrop: string;
  plinth: string;
  floor_a: string;
  floor_b: string;
  wall: string;
  counter_body: string;
}

export interface CampaignLevelSpec {
  id: string;
  chapter: number;
  chapter_name: string;
  title: string;
  is_boss: boolean;
  duration_sec: number;
  recommended_upgrade_tier: string;
  theme_textures: LevelThemeTextures;
  grid: {
    cols: number;
    rows: number;
    ascii_map: string[];
    spawns: Record<string, GridPoint>;
    stations: LevelStationPlacement[];
  };
  unlocked_recipes: string[];
  active_npcs: string[];
  gimmicks: LevelGimmickSpec[];
  waves: LevelWaveSpec[];
  stars: {
    star1: number;
    star2: number;
    star3: number;
  };
  estimated_perfect_score: number;
  first_clear_gold: number;
  strategy_note: string;
}

export interface EndlessModeSpec {
  id: 'MODE_ENDLESS_RUSH';
  name_cn: string;
  unlock_condition: string;
  reputation_hearts: number;
  wave_duration_sec: number;
  scaling_formula: string;
  boss_event_every_waves: number;
  rotating_themes: AtlasName[];
  ui_textures: string[];
}

export interface CoopModeSpec {
  id: 'MODE_COOP_2P_ROOM';
  name_cn: string;
  unlock_condition: string;
  room_code_digits: number;
  concurrent_customer_cap: number;
  star_score_multiplier: number;
  recommended_role_split: Record<string, string>;
  unlocked_recipes: string[];
  coop_showcase_grid: {
    cols: number;
    rows: number;
    ascii_map: string[];
    spawns?: Record<string, GridPoint>;
    stations?: LevelStationPlacement[];
  };
}

export type SpecialModeSpec = EndlessModeSpec | CoopModeSpec;

export interface LevelsDataset {
  schema_version: string;
  total_campaign_levels: number;
  symbol_legend: Record<string, { type: string; name_cn: string; texture_id: string | null }>;
  campaign_levels: CampaignLevelSpec[];
  special_modes: SpecialModeSpec[];
}

export type ControlMode = 'tap_to_move' | 'virtual_joystick';

export type BonusToggleId = 'UPG_TOP_03' | 'UPG_GRILL_01' | 'UPG_TOP_05';

export interface CampaignLevelRecord {
  stars: 0 | 1 | 2 | 3;
  best_score: number;
  first_clear_claimed: boolean;
  three_star_claimed: boolean;
}

export interface PlayerSaveData {
  schema_version: '1.0.0';
  wallet_gold: number;
  owned_upgrades: string[];
  bonus_menu_toggles: Record<BonusToggleId, boolean>;
  campaign_records: Record<string, CampaignLevelRecord>;
  endless_record: {
    unlocked: boolean;
    best_wave: number;
    best_score: number;
  };
  tutorial_completed_flags: string[];
  settings: {
    control_mode: ControlMode;
    sfx_volume: number;
    bgm_volume: number;
    voice_meme_enabled: boolean;
    haptics_enabled: boolean;
  };
  updated_at_ms: number;
}

export interface SaveSchemaDocument {
  title: string;
  description: string;
  schema_version: string;
  default_initial_save: PlayerSaveData;
}
