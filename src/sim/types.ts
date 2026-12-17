import type { ControlMode } from '@data/types';

export const enum WrapBit {
  MEAT_1X = 0x0001,
  DOUBLE_MEAT = 0x0002,
  PICKLE = 0x0004,
  MAYO = 0x0008,
  FRIES = 0x0010,
  TOMATO_ONION = 0x0020,
  CHEESE = 0x0040,
  POMEGRANATE = 0x0080,
  HARISSA = 0x0100,
}

export type WrapModifierId =
  | 'MOD_NO_PICKLE'
  | 'MOD_NO_SAUCE'
  | 'MOD_DOUBLE_MEAT'
  | 'MOD_EXTRA_CRISPY';

export type OldManDuty = 'SPIT_POST' | 'FRY_PREP' | 'GRILL_DRINK' | 'HALL_GUARD' | 'SPIT_SOUP';

export interface BayHazardState {
  kind: 'TRUCK_SHUTTER' | 'WHARF_RAT' | 'VOLCANO_SPARK';
  bayIndex: 0 | 1 | 2 | 3;
  timer: number;
  maxTimer: number;
  tapsLeft: number;
}

export type ShiftThemeId = 'NORMAL' | 'FRIES_FEST' | 'GRILL_NIGHT' | 'VIP_INSPECTION';

export interface WrapState {
  id: number;
  tortillaLaid: boolean;
  bitmask: number;
  freshCount: number; // V5.1: count of golden fresh ingredients used in this wrap (+25%/+45%/+65% payout!)
  goldenCrisp?: boolean; // V6: pulled from cast-iron panini press during Brass Sear Dial golden sweet spot (+35% payout!)
  rolled: boolean;
  rollAnimTimer: number;
  grilled: boolean;
  burned: boolean;
  packaged: boolean;
}

export type CarryItemKind =
  | 'RAW_MEAT_CONE'
  | 'COOKED_MEAT_PORTION'
  | 'TORTILLA_PACK'
  | 'CONDIMENT_PACK'
  | 'RAW_POTATO'
  | 'CHOPPED_POTATO'
  | 'COOKED_FRIES'
  | 'RAW_TOMATO_ONION'
  | 'CHOPPED_TOMATO_ONION'
  | 'RAW_CHEESE'
  | 'SLICED_CHEESE'
  | 'ORANGE_JUICE_PACK'
  | 'COLA_FULL'
  | 'RAW_KIBBEH'
  | 'COOKED_KIBBEH'
  | 'BASBOUSA_TRAY'
  | 'LENTIL_PACK'
  | 'CLEAN_BOWL'
  | 'DIRTY_BOWL'
  | 'SOUP_BOWL_FULL'
  | 'BURNED_WASTE'
  | 'WRAP_ITEM'
  | 'EXTINGUISHER';

export interface CarryItem {
  kind: CarryItemKind;
  wrap?: WrapState;
}

export const RAW_THROWABLE_KINDS: ReadonlySet<CarryItemKind> = new Set<CarryItemKind>([
  'RAW_MEAT_CONE',
  'TORTILLA_PACK',
  'CONDIMENT_PACK',
  'RAW_POTATO',
  'CHOPPED_POTATO',
  'RAW_TOMATO_ONION',
  'CHOPPED_TOMATO_ONION',
  'RAW_CHEESE',
  'SLICED_CHEESE',
  'RAW_KIBBEH',
  'LENTIL_PACK',
  'DIRTY_BOWL',
]);

export type FacingDir = 'S' | 'N' | 'E' | 'W';

export interface QueuedTask {
  kind: 'TAP_STATION' | 'AUTO_EXTINGUISH' | 'AUTO_REFILL_TRAY' | 'WALK_TILE';
  x: number;
  y: number;
  tray?: keyof WorkbenchTrays;
  label: string;
  /** Internal sub-step for multi-hop tasks (e.g., grab extinguisher -> put out fire -> return rack) */
  phase?: 'FETCH_TOOL' | 'EXECUTE' | 'RETURN_TOOL';
  toolX?: number;
  toolY?: number;
}

export interface ActorState {
  id: 'P1' | 'AI_OR_P2';
  isControlledByPlayer: boolean;
  x: number; // grid float coords (0..cols-1)
  y: number; // grid float coords (0..rows-1)
  vx: number;
  vy: number;
  facing: FacingDir;
  path: Array<{ x: number; y: number }>;
  pendingInteractTarget: { x: number; y: number } | null;
  workingStationKey: string | null;
  taskQueue: QueuedTask[];
  holding: CarryItem | null;
  dashCooldown: number;
  dashTimer: number;
  dashDirX: number;
  dashDirY: number;
  respawnTimer: number;
  speedBuffTimer: number; // Old Man 10s whirlwind buff after eating rejected wrap
  manualControlTimer: number; // >0 while executing explicit manual/2P kitchen dispatch
  walkCycle: number;
  interactProgress: number;
}

export type CookLifecycleState =
  | 'IDLE'
  | 'PROCESSING'
  | 'READY'
  | 'OVERCOOK_WARN'
  | 'BURNED_ON_FIRE'
  | 'EXTINGUISHED_CHAR';

export interface StationRuntime {
  key: string; // `${x},${y}`
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  symbol: string;
  type: string;
  textureId: string | null;
  // Dynamic runtime state
  state: CookLifecycleState;
  progress: number; // 0..1
  cookDuration: number;
  overcookTimer: number; // counts up to 4.0s
  fireSpreadTimer: number; // counts up to 6.0s
  extinguishProgress: number; // 0..1.8s
  charClearProgress: number; // 0..0.6s
  // Spit specific
  spitPortions: number;
  spitMaxPortions: number;
  spitShaveTaps: number;
  spitReloadTimer: number;
  spitSearProgress?: number; // V8 Golden Sear cycle: 0..0.45 tender -> 0.45..1.15 golden -> 1.15..1.55 smoke warn
  // Contents / generic item resting on counter/conveyor/fryer/grill/pot
  item: CarryItem | null;
  secondSlotItem: CarryItem | null; // Lv2 dual fryer/grill
  secondSlotProgress: number;
  secondSlotState: CookLifecycleState;
  secondSlotOvercook: number;
  // Soup pot multi-ingredient inputs
  soupHasLentil: boolean;
  soupHasVeg: boolean;
  soupServingsLeft: number;
  // Sink & Bowl pool
  dirtyBowlsWaiting: number;
  cleanBowlsReady: number;
  washProgress: number;
  // Basbousa warmer
  basbousaWarmTimer: number;
  basbousaReadyCount: number;
  // Extinguisher rack
  hasExtinguisher: boolean;
  // Fire flag (can also burn plain counters!)
  onFire: boolean;
  // V5.1 autonomous brigade & aerial relay golden flags
  startedByBrigade?: boolean;
  goldenBoosted?: boolean;
}

export interface FlyingProjectile {
  id: number;
  item: CarryItem;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  elapsed: number;
  duration: number;
  throwerId: 'P1' | 'AI_OR_P2';
}

export interface OrderItemSpec {
  id: string;
  recipeId: string;
  kind: 'wrap' | 'fries' | 'orange_juice' | 'cola' | 'kibbeh' | 'basbousa' | 'soup';
  requiredBitmask: number;
  requiresGrill: boolean;
  modifiers: WrapModifierId[];
  basePrice: number;
  maxSpeedTip: number;
  fulfilled: boolean;
}

export type CustomerExpression =
  | 'CALM'
  | 'SWEAT'
  | 'ANGRY'
  | 'CHEW'
  | 'HEART_EYES'
  | 'DIZZY';

export type CustomerPhase =
  | 'SPAWNING'
  | 'WAITING'
  | 'EATING'
  | 'BEGGAR_FLEEING'
  | 'LEAVING_HAPPY'
  | 'LEAVING_ANGRY';

export interface CustomerSlotState {
  slotIndex: number;
  customerId: number;
  npcId: string;
  nameCn: string;
  role: string;
  strictAccuracy: boolean;
  tipMultiplier: number;
  phase: CustomerPhase;
  phaseTimer: number;
  patience: number;
  maxPatience: number;
  expression: CustomerExpression;
  items: OrderItemSpec[];
  pendingGold: number;
  bonksNeeded: number;
  bonksDone: number;
  isSultan: boolean;
  lateralX: number; // 0..1 normalized position along upper wooden sill
  exitX: number; // 0.05 or 0.95 street exit edge for fleeing beggar
  basbousaFed: boolean; // max 1 basbousa rescue per customer
  patienceFreezeTimer: number; // 6.0s freeze after basbousa heal
}

export interface CounterCoinPile {
  id: number;
  slotIndex: number;
  amount: number;
  xRatio: number; // 0..1 across upper counter
  age: number;
}

export interface ThiefState {
  active: boolean;
  hp: number;
  maxHp: number;
  stealTimer: number;
  targetCoinId: number | null;
  stunTimer: number;
}

export interface RatEntity {
  id: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  stolenItem: CarryItem | null;
  fleeing: boolean;
  homeX: number;
  homeY: number;
}

export interface WorkbenchTrays {
  tortilla: number;
  meat: number;
  pickle: number;
  mayo: number;
  fries: number;
  tomatoOnion: number;
  cheese: number;
  pomegranate: number;
  harissa: number;
  orangeJuice: number;
  cola: number;
  kibbeh: number;
  basbousa: number;
  soup: number;
}

export interface WorkbenchState {
  trays: WorkbenchTrays;
  freshTrays: WorkbenchTrays; // V5.1 Two-Tier Bowls: golden fresh stock (0 => matte 常备∞ base stock!)
  activeWrap: WrapState | null;
  stagingSlots: [WrapState | null, WrapState | null];
}

export interface NearThumbBoostPrompt {
  kind: 'EXTINGUISH' | 'WHACK_THIEF' | 'GOLDEN_SIZZLE' | 'AERIAL_RELAY';
  label: string;
  sublabel: string;
  stationKey?: string;
  actorId?: 'P1' | 'AI_OR_P2';
  targetX?: number;
  targetY?: number;
}

export interface GimmickRuntimeState {
  // Ch2 truck split
  truckSplitActive: boolean;
  truckSplitTelegraph: boolean;
  truckSplitOffset: number; // 0..1 visual slide separation
  truckTimer: number;
  // Ch2 conveyors
  conveyorReversed: boolean;
  conveyorTimer: number;
  conveyorStepTimer: number;
  // Ch2 crosswalk pedestrians
  crosswalkBlocked: boolean;
  crosswalkTimer: number;
  // Ch3 pirate ship tilt
  pirateTiltDir: -1 | 0 | 1; // -1 left, +1 right
  pirateTiltTelegraph: boolean;
  pirateTimer: number;
  // Ch3 compass wheel
  compassAngleIndex: 0 | 1 | 2 | 3;
  compassTimer: number;
  // Ch3 rat spawn
  ratTimer: number;
  rats: RatEntity[];
  // Ch4 lava grate
  lavaActive: boolean;
  lavaTelegraph: boolean;
  lavaTimer: number;
  // Ch4 sinking bridge
  bridgeSunk: boolean;
  bridgeTelegraph: boolean;
  bridgeTimer: number;
}

export interface UpgradeModifiers {
  spitShaveTaps: number;
  spitPortionsPerShave: number;
  spitAutoLv2: boolean;
  spitAutoLv3: boolean;
  autoTortilla: boolean;
  wrapAutoRoll: boolean;
  wrapSemiPackage: boolean;
  wrapAutoPackage: boolean;
  toppingTapsNeeded: number;
  pomegranateUnlocked: boolean;
  pomegranateInfinite: boolean;
  customModifiersUnlocked: boolean;
  grillSlots: number;
  grillDuration: number;
  grillAntiBurn: boolean;
  kibbehUnlocked: boolean;
  basbousaUnlocked: boolean;
  chopDuration: number;
  fryDuration: number;
  frySlots: number;
  fryAntiBurn: boolean;
  orangeJuiceUnlocked: boolean;
  colaDuration: number;
  colaAutoCup: boolean;
  soupCookDuration: number;
  washDuration: number;
  oldManTrained: boolean;
  oldManSpeedMult: number;
  securityKnockLv1: boolean;
  securityAutoSweepLv2: boolean;
  shopPatienceMult: number;
}

export interface TutorialPrompt {
  id: string;
  text: string;
  targetZone: 'upper' | 'middle' | 'lower';
  gesture: 'tap' | 'swipe_up' | 'swipe_horiz' | 'drag';
  targetKey?: string;
}

export type StageMode = 'campaign' | 'endless' | 'coop_2p';

export interface StageOutcome {
  finished: boolean;
  reason: 'TIME_UP' | 'HEARTS_DEPLETED';
  score: number;
  collectedGold: number;
  forfeitedGold: number;
  stars: 0 | 1 | 2 | 3;
  servedOrders: number;
  perfectOrders: number;
  maxCombo: number;
  endlessWaveReached: number;
  grossRevenue?: number;
  goldenTipBonus?: number;
  bountyGold?: number;
  wastePenaltyGold?: number;
  wasteCount?: number;
}

export interface StageState {
  mode: StageMode;
  levelId: string;
  chapter: number;
  title: string;
  cols: number;
  rows: number;
  controlMode: ControlMode;
  // Clock & countdown
  countdownTimer: number; // 3..0 before active play
  elapsedSec: number;
  remainingSec: number;
  paused: boolean;
  buzzerSlowMoTimer: number;
  // Entities
  activeControlledId: 'P1' | 'AI_OR_P2';
  actors: Record<'P1' | 'AI_OR_P2', ActorState>;
  stations: Map<string, StationRuntime>;
  projectiles: FlyingProjectile[];
  workbench: WorkbenchState;
  customers: Array<CustomerSlotState | null>;
  spawnHoldTimer: number;
  coinPiles: CounterCoinPile[];
  thief: ThiefState;
  gimmicks: GimmickRuntimeState;
  // Economy & progression
  score: number;
  collectedGold: number;
  combo: number;
  maxCombo: number;
  servedOrders: number;
  perfectOrders: number;
  feverTimer: number; // Sultan 6s patience freeze + 2x gold
  // V5.1 Hearth Heat & Fever Flow Engine (0..100 -> 10s Fever) + Unified Near-Thumb Boost Prompt
  hearthHeat: number;
  hearthFeverTimer: number;
  nearThumbPrompt: NearThumbBoostPrompt | null;
  // V5.2 Priority Restock & Brigade Hustle Nudge (tapping Old Man or empty side card accelerates target pipeline!)
  priorityRestockTray: keyof WorkbenchTrays | null;
  priorityRestockTimer: number;
  brigadeHustleTimer: number;
  // V6/V7 Mature Management: Old Man single-bay post, first-person bay hazards, shift theme & P&L accounting
  oldManDuty: OldManDuty;
  oldManAwakeTimer: number; // V8: 14.0s default (26.0s trained) before Old Man nods off Zzz
  oldManSleeping: boolean; // V8: pauses Old Man auto-work until patted awake or fed a wrap
  prepChopCount: number; // V8: 0..3 tactile rapid chops for empty pickle/veg/cheese bowl
  prepTargetTray: 'pickle' | 'tomatoOnion' | 'cheese' | null;
  saucePumpCount: number; // V8: 0..2 squeeze-bottle pumps to refill empty sauce
  saucePumpTarget: 'mayo' | 'pomegranate' | 'harissa' | null;
  rushHourActive: boolean; // V8: Act III final 25% peak rush wave
  bayHazard: BayHazardState | null;
  shiftTheme: ShiftThemeId;
  grossRevenue: number;
  goldenTipBonus: number;
  bountyGold: number;
  wastePenaltyGold: number;
  wasteCount: number;
  // Endless mode
  endlessHearts: number;
  endlessMaxHearts: number;
  endlessWave: number;
  endlessWaveTimer: number;
  // Soup bowl pool (constant 3 bowls)
  pendingBowlRespawns: number[];
  // Active in-place Shawarma Spit knife-shaving interaction (Step 03 & V6 direct meat bowl refill)
  activeSpitShave: {
    actorId: 'P1' | 'AI_OR_P2';
    stationKey: string;
    strokesDone: number;
    strokesNeeded: number;
    directToBowl?: boolean;
  } | null;
  // Active tutorial hint
  activeTutorial: TutorialPrompt | null;
  completedTutorials: Set<string>;
  // Online 2P co-op disconnect fallback flag (enables autonomous AI on AI_OR_P2 when Guest drops mid-match)
  coopPartnerDisconnected?: boolean;
  // Final settlement
  outcome: StageOutcome | null;
}

export type SimCommand =
  | { type: 'TAP_TILE'; x: number; y: number; actorId?: 'P1' | 'AI_OR_P2' }
  | { type: 'KITCHEN_SMART_DISPATCH'; x: number; y: number; actorId?: 'P1' | 'AI_OR_P2' }
  | { type: 'DOUBLE_TAP_DASH'; dirX: number; dirY: number; actorId?: 'P1' | 'AI_OR_P2' }
  | { type: 'JOYSTICK_MOVE'; dx: number; dy: number; actorId?: 'P1' | 'AI_OR_P2' }
  | { type: 'ACTION_BUTTON'; actorId?: 'P1' | 'AI_OR_P2' }
  | { type: 'THROW_RAW'; targetX: number; targetY: number; actorId?: 'P1' | 'AI_OR_P2' }
  | { type: 'SWAP_CONTROLLED_ACTOR' }
  | { type: 'SPIT_SWIPE_STROKE' }
  | { type: 'WB_QUICK_SHAVE_SPIT' }
  | { type: 'WB_PULL_GRILL' }
  | { type: 'SET_OLDMAN_DUTY'; duty: OldManDuty }
  | { type: 'WAKE_OLDMAN' }
  | { type: 'BAY_CHOP_PREP'; tray?: 'pickle' | 'tomatoOnion' | 'cheese' }
  | { type: 'BAY_CARVE_SPIT'; strokes?: number }
  | { type: 'BAY_TAP_FRYER'; preferKibbeh?: boolean }
  | { type: 'BAY_TAP_GRILL' }
  | { type: 'BAY_TAP_DRINK_SOUP'; targetSide?: 'orange_juice' | 'cola' | 'soup' | 'basbousa' }
  | { type: 'BAY_EXTINGUISH_ALL' }
  | { type: 'BAY_CLEAR_HAZARD' }
  | { type: 'TRIGGER_NEAR_THUMB_BOOST' }
  | { type: 'WB_TAP_MAT' }
  | { type: 'WB_TAP_TRAY'; tray: keyof WorkbenchTrays }
  | { type: 'WB_DRIZZLE_SAUCE'; tray: 'mayo' | 'pomegranate' | 'harissa' }
  | { type: 'WB_REFILL_EMPTY_TRAY'; tray: keyof WorkbenchTrays }
  | { type: 'WB_SWIPE_ROLL' }
  | { type: 'WB_PACKAGE_WRAP'; slotIndex?: -1 | 0 | 1 }
  | { type: 'WB_SEND_WRAP_TO_GRILL'; slotIndex?: -1 | 0 | 1 }
  | { type: 'WB_FEED_WRAP_TO_OLDMAN'; slotIndex?: -1 | 0 | 1 }
  | { type: 'WB_SERVE_WRAP'; customerSlot: number; wrapSource: 'active' | 'staging0' | 'staging1' }
  | { type: 'WB_AUTO_SERVE_WRAP'; wrapSource?: 'active' | 'staging0' | 'staging1' }
  | { type: 'WB_SERVE_SIDE'; customerSlot: number; side: 'fries' | 'orange_juice' | 'cola' | 'kibbeh' | 'basbousa' | 'soup' }
  | { type: 'WB_AUTO_SERVE_SIDE'; side: 'fries' | 'orange_juice' | 'cola' | 'kibbeh' | 'basbousa' | 'soup' }
  | { type: 'UPPER_SWIPE_COINS'; coinId?: number }
  | { type: 'UPPER_BONK_BEGGAR'; customerSlot: number }
  | { type: 'UPPER_WHACK_THIEF' }
  | { type: 'UPPER_FEED_BASBOUSA'; customerSlot: number }
  | { type: 'KICK_RAT'; ratId: number }
  | { type: 'SET_PAUSED'; paused: boolean }
  | { type: 'SET_CONTROL_MODE'; mode: ControlMode };

export type SimEvent =
  | { type: 'SFX'; cue: string; combo?: number }
  | { type: 'HAPTIC'; kind: 'light' | 'medium' | 'heavy' }
  | { type: 'FLOATING_TEXT'; zone: 'upper' | 'middle' | 'lower'; x: number; y: number; text: string; color: number }
  | { type: 'EMPTY_TRAY_HINT'; tray: keyof WorkbenchTrays; sourceType: string }
  | { type: 'FLY_SERVE'; spriteKey: string; fromX: number; fromY: number; customerSlot: number }
  | {
      type: 'FLY_RESTOCK';
      spriteKey: string;
      fromGridX: number;
      fromGridY: number;
      fromScreenX?: number;
      fromScreenY?: number;
      tray: keyof WorkbenchTrays;
      isGolden?: boolean;
    }
  | { type: 'DELIVERY_REJECTED'; customerSlot: number; reason: string }
  | { type: 'ALERT_STATE'; anyOvercookOrFire: boolean }
  | { type: 'STAGE_FINISHED'; outcome: StageOutcome };
