import type { GameCatalog } from '@data/loader';
import type { CampaignLevelSpec, PlayerSaveData } from '@data/types';
import {
  DeterministicRng,
  getComboMultiplier,
  spawnCoinPile,
  tickCustomersAndThief,
} from './CustomerDirector';
import { tickGimmicks, tryPortalWarp } from './GimmickEngine';
import {
  canStandOn,
  computeReachableIsland,
  findGridPath,
  findPathToAdjacent,
  getStationAt,
  tileKey,
} from './GridNav';
import { grantOldManSnackBuff, tickAutonomousBrigade } from './OldManAI';
import {
  depositCarryIntoPass,
  interactWithStation,
  returnGrilledWrapToWorkbench,
  stepActorContinuousWork,
  TRAY_MAX,
  TRAY_SOURCE_STATION,
  tickStations,
} from './StationFSM';
import { computeUpgradeModifiers } from './UpgradeEngine';
import {
  addIngredientToWrap,
  createFreshWrap,
  evaluateWrapDelivery,
  findMatchingCustomerSlots,
} from './WrapAssembly';
import { computeActiveWorkbenchScope } from './WorkbenchVisibility';
import type { CoopNetworkSession } from '@net/CoopClient';
import {
  RAW_THROWABLE_KINDS,
  WrapBit,
  type ActorState,
  type BayHazardState,
  type CookLifecycleState,
  type CounterCoinPile,
  type CustomerSlotState,
  type FlyingProjectile,
  type GimmickRuntimeState,
  type NearThumbBoostPrompt,
  type OldManDuty,
  type OrderItemSpec,
  type QueuedTask,
  type ShiftThemeId,
  type SimCommand,
  type SimEvent,
  type StageMode,
  type StageOutcome,
  type StageState,
  type StationRuntime,
  type ThiefState,
  type TutorialPrompt,
  type UpgradeModifiers,
  type WorkbenchState,
  type WorkbenchTrays,
  type WrapState,
} from './types';

let nextProjectileId = 1;

export interface StageConfig {
  mode: StageMode;
  levelId?: string;
  seed?: number;
  coopSession?: CoopNetworkSession;
  skipPreShift?: boolean;
}

export interface CoopStationSnapshot {
  key: string;
  x: number;
  y: number;
  state: CookLifecycleState;
  progress: number;
  cookDuration: number;
  overcookTimer: number;
  fireSpreadTimer: number;
  extinguishProgress: number;
  charClearProgress: number;
  spitPortions: number;
  spitShaveTaps: number;
  spitReloadTimer: number;
  spitSearProgress?: number;
  item: StationRuntime['item'];
  secondSlotItem: StationRuntime['secondSlotItem'];
  secondSlotProgress: number;
  secondSlotState: CookLifecycleState;
  secondSlotOvercook: number;
  soupHasLentil: boolean;
  soupHasVeg: boolean;
  soupServingsLeft: number;
  dirtyBowlsWaiting: number;
  cleanBowlsReady: number;
  washProgress: number;
  basbousaWarmTimer: number;
  basbousaReadyCount: number;
  hasExtinguisher: boolean;
  onFire: boolean;
  startedByBrigade?: boolean;
  goldenBoosted?: boolean;
}

export interface CoopFullSnapshot {
  countdownTimer: number;
  elapsedSec: number;
  remainingSec: number;
  paused: boolean;
  buzzerSlowMoTimer: number;
  score: number;
  collectedGold: number;
  combo: number;
  maxCombo: number;
  servedOrders: number;
  perfectOrders: number;
  feverTimer: number;
  hearthHeat: number;
  hearthFeverTimer: number;
  priorityRestockTray: keyof WorkbenchTrays | null;
  priorityRestockTimer: number;
  brigadeHustleTimer: number;
  oldManDuty: OldManDuty;
  oldManAwakeTimer?: number;
  oldManSleeping?: boolean;
  prepChopCount?: number;
  prepTargetTray?: 'pickle' | 'tomatoOnion' | 'cheese' | null;
  saucePumpCount?: number;
  saucePumpTarget?: 'mayo' | 'pomegranate' | 'harissa' | null;
  rushHourActive?: boolean;
  bayHazard: BayHazardState | null;
  shiftTheme: ShiftThemeId;
  grossRevenue: number;
  goldenTipBonus: number;
  bountyGold: number;
  wastePenaltyGold: number;
  wasteCount: number;
  actors: {
    P1: ActorState;
    AI_OR_P2: ActorState;
  };
  stations: CoopStationSnapshot[];
  projectiles: FlyingProjectile[];
  workbench: WorkbenchState;
  customers: Array<CustomerSlotState | null>;
  coinPiles: CounterCoinPile[];
  thief: ThiefState;
  gimmicks: GimmickRuntimeState;
  activeSpitShave: StageState['activeSpitShave'];
  nearThumbPrompt: NearThumbBoostPrompt | null;
  activeTutorial: TutorialPrompt | null;
  coopPartnerDisconnected: boolean;
  outcome: StageOutcome | null;
}

const STATION_TYPE_FROM_SYMBOL: Record<string, string> = {
  '#': 'COUNTER',
  P: 'PASS',
  S: 'SPIT',
  J: 'CRATE_MEAT',
  T: 'CRATE_TORTILLA',
  K: 'CRATE_CONDIMENT',
  O: 'CRATE_POTATO',
  V: 'CRATE_VEG',
  H: 'CRATE_CHEESE',
  q: 'FRIDGE_JUICE',
  k: 'CRATE_KIBBEH',
  '%': 'CRATE_LENTIL',
  C: 'CHOP',
  F: 'FRYER',
  G: 'GRILL',
  D: 'SODA_MACHINE',
  B: 'WARMER_BASBOUSA',
  U: 'SOUP_POT',
  W: 'SINK',
  E: 'EXTINGUISHER',
  X: 'TRASH',
  '>': 'CONVEYOR_E',
  '<': 'CONVEYOR_W',
  '^': 'CONVEYOR_N',
  v: 'CONVEYOR_S',
  Z: 'RAT_HOLE',
};

function createActor(
  id: 'P1' | 'AI_OR_P2',
  x: number,
  y: number,
  isControlledByPlayer: boolean,
): ActorState {
  return {
    id,
    isControlledByPlayer,
    x,
    y,
    vx: 0,
    vy: 0,
    facing: 'S',
    path: [],
    pendingInteractTarget: null,
    workingStationKey: null,
    taskQueue: [],
    holding: null,
    dashCooldown: 0,
    dashTimer: 0,
    dashDirX: 0,
    dashDirY: 0,
    respawnTimer: 0,
    speedBuffTimer: 0,
    manualControlTimer: 0,
    walkCycle: 0,
    interactProgress: 0,
  };
}

export class StageSimulation {
  public readonly catalog: GameCatalog;
  public readonly levelSpec: CampaignLevelSpec | null;
  public readonly asciiMap: readonly string[];
  public readonly mods: UpgradeModifiers;
  public readonly state: StageState;

  public readonly unlockedRecipes: readonly string[];
  private readonly activeNpcIds: string[];
  private readonly hasTruckSplit: boolean;
  private readonly rng: DeterministicRng;
  private readonly spawnP1: { x: number; y: number };
  private readonly spawnP2: { x: number; y: number };
  private eventQueue: SimEvent[] = [];
  private lastAlertState = false;

  constructor(catalog: GameCatalog, save: Readonly<PlayerSaveData>, config: StageConfig) {
    this.catalog = catalog;
    this.rng = new DeterministicRng(config.seed ?? 20261215);

    const mode = config.mode;
    let levelId = config.levelId ?? '1-1';
    let levelSpec: CampaignLevelSpec | null = null;
    let asciiMap: string[] = [];
    let cols = 8;
    let rows = 6;
    let chapter = 1;
    let title = '老板来一卷';
    let durationSec = 150;
    let unlockedRecipes: string[] = ['R01_CLASSIC_WRAP', 'R02_TRADITIONAL_WRAP'];
    let activeNpcIds: string[] = ['NPC_CUST_REGULAR'];

    if (mode === 'campaign') {
      levelSpec = catalog.levelById.get(levelId) ?? catalog.levels.campaign_levels[0]!;
      levelId = levelSpec.id;
      asciiMap = levelSpec.grid.ascii_map;
      cols = levelSpec.grid.cols;
      rows = levelSpec.grid.rows;
      chapter = levelSpec.chapter;
      title = levelSpec.title;
      durationSec = levelSpec.duration_sec;
      unlockedRecipes = [...levelSpec.unlocked_recipes];
      activeNpcIds = [...levelSpec.active_npcs];
    } else if (mode === 'endless') {
      // Endless Rush uses 1-5 street showdown layout initially with escalating waves & 5 hearts
      levelSpec = catalog.levelById.get('1-5') ?? catalog.levels.campaign_levels[0]!;
      levelId = 'ENDLESS';
      asciiMap = levelSpec.grid.ascii_map;
      cols = levelSpec.grid.cols;
      rows = levelSpec.grid.rows;
      chapter = 1;
      title = catalog.endlessMode.name_cn;
      durationSec = 99999;
      unlockedRecipes = [
        'R01_CLASSIC_WRAP',
        'R02_TRADITIONAL_WRAP',
        'R03_FRIES_STUFFED_WRAP',
        'R05_GRILLED_PANINI_WRAP',
        'R10_FRENCH_FRIES',
        'R11_BOXED_ORANGE_JUICE',
      ];
      activeNpcIds = [
        'NPC_CUST_REGULAR',
        'NPC_CUST_OFFICE',
        'NPC_CUST_VIP',
        'NPC_CUST_BEGGAR',
        'NPC_HAZARD_THIEF',
      ];
    } else {
      // 2P Co-op 9×7 showcase arena from data/levels.json
      const coop = catalog.coopMode;
      levelId = 'COOP_2P';
      asciiMap = coop.coop_showcase_grid.ascii_map;
      cols = coop.coop_showcase_grid.cols;
      rows = coop.coop_showcase_grid.rows;
      chapter = 4;
      title = coop.name_cn;
      durationSec = 210;
      unlockedRecipes = [...coop.unlocked_recipes];
      activeNpcIds = [
        'NPC_CUST_REGULAR',
        'NPC_CUST_OFFICE',
        'NPC_CUST_VIP',
        'NPC_CUST_CRITIC',
        'NPC_CUST_BEGGAR',
        'NPC_HAZARD_THIEF',
      ];
    }

    this.levelSpec = levelSpec;
    this.asciiMap = asciiMap;
    this.mods = computeUpgradeModifiers(catalog, save, chapter);
    this.unlockedRecipes = unlockedRecipes;
    this.activeNpcIds = activeNpcIds;
    this.hasTruckSplit = Boolean(
      levelSpec?.gimmicks.some((g) => g.id === 'GIM_TRUCK_SPLIT'),
    );

    // Parse stations & spawns from ascii_map
    const stations = new Map<string, StationRuntime>();
    let sp1 = { x: 2, y: 2 };
    let sp2 = { x: -1, y: -1 };
    const isOnboardingSpit = levelId === '1-1' || levelId === '1-2' || levelId === '1-3';
    const spitMax = isOnboardingSpit ? 36 : 18;

    const stationTexLookup = new Map<string, string | null>();
    if (levelSpec) {
      for (const s of levelSpec.grid.stations) {
        stationTexLookup.set(tileKey(s.x, s.y), s.texture_id);
      }
    }

    for (let y = 0; y < rows; y++) {
      const row = asciiMap[y] ?? '';
      for (let x = 0; x < cols; x++) {
        const ch = row[x] ?? '.';
        if (ch === '1') {
          sp1 = { x, y };
          continue;
        }
        if (ch === '2') {
          sp2 = { x, y };
          continue;
        }
        const stType = STATION_TYPE_FROM_SYMBOL[ch];
        if (!stType) continue;
        const k = tileKey(x, y);
        stations.set(k, {
          key: k,
          x,
          y,
          baseX: x,
          baseY: y,
          symbol: ch,
          type: stType,
          textureId: stationTexLookup.get(k) ?? null,
          state: 'IDLE',
          progress: 0,
          cookDuration: 3.0,
          overcookTimer: 0,
          fireSpreadTimer: 0,
          extinguishProgress: 0,
          charClearProgress: 0,
          spitPortions: stType === 'SPIT' ? spitMax : 0,
          spitMaxPortions: spitMax,
          spitShaveTaps: 0,
          spitReloadTimer: 0,
          spitSearProgress: stType === 'SPIT' ? 0.55 : undefined,
          item: null,
          secondSlotItem: null,
          secondSlotProgress: 0,
          secondSlotState: 'IDLE',
          secondSlotOvercook: 0,
          soupHasLentil: false,
          soupHasVeg: false,
          soupServingsLeft: 0,
          dirtyBowlsWaiting: 0,
          cleanBowlsReady: stType === 'SINK' ? 3 : 0, // 3-bowl constant pool
          washProgress: 0,
          basbousaWarmTimer: 0,
          basbousaReadyCount: stType === 'WARMER_BASBOUSA' ? 3 : 0,
          hasExtinguisher: stType === 'EXTINGUISHER',
          onFire: false,
        });
      }
    }

    // V5.1: Ensure Red-Fez Old Man (AI_OR_P2) spawns on-grid from 1-1 onward so the dual-chef brigade runs immediately!
    if (mode !== 'coop_2p' && (sp2.x < 0 || sp2.y < 0)) {
      let bestSpot: { x: number; y: number } | null = null;
      let bestScore = Infinity;
      for (let y = 0; y < rows; y++) {
        const row = asciiMap[y] ?? '';
        for (let x = 0; x < cols; x++) {
          if (row[x] !== '.') continue;
          if (x === sp1.x && y === sp1.y) continue;
          const dist = Math.hypot(x - sp1.x, y - sp1.y);
          const score = Math.abs(dist - 2.6);
          if (score < bestScore) {
            bestScore = score;
            bestSpot = { x, y };
          }
        }
      }
      if (bestSpot) sp2 = bestSpot;
    }

    this.spawnP1 = sp1;
    this.spawnP2 = sp2;

    const slotCount = levelId === '1-1' ? 3 : 4;
    const wbScope = computeActiveWorkbenchScope(catalog, unlockedRecipes, this.mods);
    const hasWrapTray = (k: keyof WorkbenchTrays) => wbScope.wrapTrays.includes(k);
    const hasSide = (s: 'fries' | 'orange_juice' | 'cola' | 'kibbeh' | 'basbousa' | 'soup') =>
      wbScope.sideTrays.includes(s);

    const initialTrays: WorkbenchTrays = {
      tortilla: 8,
      meat: 4,
      pickle: hasWrapTray('pickle') ? 5 : 0,
      mayo: hasWrapTray('mayo') ? 12 : 0,
      fries: hasWrapTray('fries') || hasSide('fries') ? 3 : 0,
      tomatoOnion: hasWrapTray('tomatoOnion') ? 4 : 0,
      cheese: hasWrapTray('cheese') ? 4 : 0,
      pomegranate: hasWrapTray('pomegranate') ? 12 : 0,
      harissa: hasWrapTray('harissa') ? 12 : 0,
      orangeJuice: hasSide('orange_juice') ? 3 : 0,
      cola: hasSide('cola') ? 2 : 0,
      kibbeh: hasSide('kibbeh') ? 2 : 0,
      basbousa: hasSide('basbousa') ? 2 : 0,
      soup: hasSide('soup') ? 1 : 0,
    };

    const initialFreshTrays: WorkbenchTrays = {
      tortilla: 8,
      meat: 3,
      pickle: hasWrapTray('pickle') ? 3 : 0,
      mayo: hasWrapTray('mayo') ? 6 : 0,
      fries: hasWrapTray('fries') || hasSide('fries') ? 2 : 0,
      tomatoOnion: hasWrapTray('tomatoOnion') ? 2 : 0,
      cheese: hasWrapTray('cheese') ? 2 : 0,
      pomegranate: hasWrapTray('pomegranate') ? 6 : 0,
      harissa: hasWrapTray('harissa') ? 6 : 0,
      orangeJuice: 0,
      cola: 0,
      kibbeh: 0,
      basbousa: 0,
      soup: 0,
    };

    const hasFryerStation = Array.from(stations.values()).some((s) => s.type === 'FRYER');
    const hasGrillStation = Array.from(stations.values()).some((s) => s.type === 'GRILL');
    const defaultDuty: OldManDuty =
      levelId === '1-5' || levelId === '4-4'
        ? 'HALL_GUARD'
        : hasGrillStation
          ? 'GRILL_DRINK'
          : hasFryerStation
            ? 'FRY_PREP'
            : 'SPIT_POST';
    const shiftTheme: ShiftThemeId =
      levelId === '1-1' || levelId === '1-2'
        ? 'NORMAL'
        : activeNpcIds.includes('NPC_CUST_CRITIC') || levelId.endsWith('-5')
          ? 'VIP_INSPECTION'
          : unlockedRecipes.includes('R05_GRILLED_PANINI_WRAP')
            ? 'GRILL_NIGHT'
            : unlockedRecipes.includes('R10_FRENCH_FRIES')
              ? 'FRIES_FEST'
              : 'NORMAL';

    this.state = {
      mode,
      levelId,
      chapter,
      title,
      cols,
      rows,
      controlMode: save.settings.control_mode,
      countdownTimer: 2.0,
      elapsedSec: 0,
      remainingSec: durationSec,
      paused: false,
      buzzerSlowMoTimer: 0,
      activeControlledId: 'P1',
      actors: {
        P1: createActor('P1', sp1.x, sp1.y, true),
        AI_OR_P2: createActor('AI_OR_P2', sp2.x, sp2.y, mode === 'coop_2p'),
      },
      stations,
      projectiles: [],
      workbench: {
        trays: initialTrays,
        freshTrays: initialFreshTrays,
        activeWrap: this.mods.autoTortilla ? createFreshWrap() : null,
        stagingSlots: [null, null],
      },
      customers: Array.from({ length: slotCount }, () => null),
      spawnHoldTimer: 0.6, // first customer arrives promptly!
      coinPiles: [],
      thief: {
        active: false,
        hp: 3,
        maxHp: 3,
        stealTimer: 0,
        targetCoinId: null,
        stunTimer: 0,
      },
      gimmicks: {
        truckSplitActive: false,
        truckSplitTelegraph: false,
        truckSplitOffset: 0,
        truckTimer: 0,
        conveyorReversed: false,
        conveyorTimer: 0,
        conveyorStepTimer: 0,
        crosswalkBlocked: false,
        crosswalkTimer: 0,
        pirateTiltDir: 0,
        pirateTiltTelegraph: false,
        pirateTimer: 0,
        compassAngleIndex: 0,
        compassTimer: 0,
        ratTimer: 0,
        rats: [],
        lavaActive: false,
        lavaTelegraph: false,
        lavaTimer: 0,
        bridgeSunk: false,
        bridgeTelegraph: false,
        bridgeTimer: 0,
      },
      score: 0,
      collectedGold: 0,
      combo: 0,
      maxCombo: 0,
      servedOrders: 0,
      perfectOrders: 0,
      feverTimer: 0,
      hearthHeat: 0,
      hearthFeverTimer: 0,
      nearThumbPrompt: null,
      priorityRestockTray: null,
      priorityRestockTimer: 0,
      brigadeHustleTimer: 0,
      oldManDuty: defaultDuty,
      oldManAwakeTimer: this.mods.oldManTrained ? 26.0 : 14.0,
      oldManSleeping: false,
      prepChopCount: 0,
      prepTargetTray: null,
      saucePumpCount: 0,
      saucePumpTarget: null,
      rushHourActive: false,
      bayHazard: null,
      shiftTheme,
      grossRevenue: 0,
      goldenTipBonus: 0,
      bountyGold: 0,
      wastePenaltyGold: 0,
      wasteCount: 0,
      endlessHearts: catalog.endlessMode.reputation_hearts,
      endlessMaxHearts: catalog.endlessMode.reputation_hearts,
      endlessWave: 1,
      endlessWaveTimer: 0,
      pendingBowlRespawns: [],
      activeSpitShave: null,
      activeTutorial: null,
      completedTutorials: new Set(save.tutorial_completed_flags),
      outcome: null,
    };
  }

  public drainEvents(): SimEvent[] {
    const out = this.eventQueue;
    this.eventQueue = [];
    return out;
  }

  public dispatch(cmd: SimCommand): void {
    const st = this.state;
    if (cmd.type === 'SET_PAUSED') {
      st.paused = cmd.paused;
      return;
    }
    if (cmd.type === 'SET_CONTROL_MODE') {
      st.controlMode = cmd.mode;
      return;
    }
    if (st.paused || st.outcome) return;

    const actorId = cmd.type === 'TAP_TILE' ||
      cmd.type === 'KITCHEN_SMART_DISPATCH' ||
      cmd.type === 'DOUBLE_TAP_DASH' ||
      cmd.type === 'JOYSTICK_MOVE' ||
      cmd.type === 'ACTION_BUTTON' ||
      cmd.type === 'THROW_RAW'
      ? (cmd.actorId ?? st.activeControlledId)
      : st.activeControlledId;
    const actor = st.actors[actorId];

    switch (cmd.type) {
      case 'TAP_TILE':
        actor.manualControlTimer = 8.0;
        this.handleTapTile(actor, cmd.x, cmd.y);
        break;
      case 'KITCHEN_SMART_DISPATCH':
        this.handleSmartKitchenDispatch(cmd.x, cmd.y, cmd.actorId);
        break;
      case 'DOUBLE_TAP_DASH':
        actor.manualControlTimer = 4.0;
        this.handleDash(actor, cmd.dirX, cmd.dirY);
        break;
      case 'JOYSTICK_MOVE':
        actor.manualControlTimer = 6.0;
        this.handleJoystickMove(actor, cmd.dx, cmd.dy);
        break;
      case 'ACTION_BUTTON':
        actor.manualControlTimer = 8.0;
        this.handleActionButton(actor);
        break;
      case 'THROW_RAW':
        actor.manualControlTimer = 4.0;
        this.handleThrowRaw(actor, cmd.targetX, cmd.targetY);
        break;
      case 'SWAP_CONTROLLED_ACTOR':
        this.handleSwapActor();
        break;
      case 'SPIT_SWIPE_STROKE':
        this.handleSpitSwipeStroke();
        break;
      case 'WB_QUICK_SHAVE_SPIT':
        this.handleQuickShaveSpit();
        break;
      case 'WB_PULL_GRILL':
        this.handlePullGrill();
        break;
      case 'SET_OLDMAN_DUTY':
        this.handleSetOldManDuty(cmd.duty);
        break;
      case 'WAKE_OLDMAN':
        this.handleWakeOldMan();
        break;
      case 'BAY_CHOP_PREP':
        this.handleChopPrepTray(cmd.tray, true);
        break;
      case 'BAY_CARVE_SPIT':
        this.handleBayCarveSpit(cmd.strokes ?? 1);
        break;
      case 'BAY_TAP_FRYER':
        this.handleBayTapFryer(Boolean(cmd.preferKibbeh));
        break;
      case 'BAY_TAP_GRILL':
        this.handleBayTapGrill();
        break;
      case 'BAY_TAP_DRINK_SOUP':
        this.handleBayTapDrinkSoup(cmd.targetSide);
        break;
      case 'BAY_EXTINGUISH_ALL':
        this.handleBayExtinguishAll();
        break;
      case 'BAY_CLEAR_HAZARD':
        this.handleBayClearHazard();
        break;
      case 'TRIGGER_NEAR_THUMB_BOOST':
        this.handleTriggerNearThumbBoost();
        break;
      case 'WB_TAP_MAT':
        this.handleWorkbenchTapMat();
        break;
      case 'WB_TAP_TRAY':
        this.handleWorkbenchTapTray(cmd.tray);
        break;
      case 'WB_DRIZZLE_SAUCE':
        this.handleWorkbenchDrizzleSauce(cmd.tray);
        break;
      case 'WB_REFILL_EMPTY_TRAY':
        this.handleRefillEmptyTray(cmd.tray);
        break;
      case 'WB_SWIPE_ROLL':
        this.handleWorkbenchSwipeRoll();
        break;
      case 'WB_PACKAGE_WRAP':
        this.handleWorkbenchPackage(cmd.slotIndex ?? -1);
        break;
      case 'WB_SEND_WRAP_TO_GRILL':
        this.handleSendWrapToGrill(cmd.slotIndex ?? -1);
        break;
      case 'WB_FEED_WRAP_TO_OLDMAN':
        this.handleFeedWrapToOldMan(cmd.slotIndex ?? -1);
        break;
      case 'WB_SERVE_WRAP':
        this.handleServeWrap(cmd.customerSlot, cmd.wrapSource);
        break;
      case 'WB_AUTO_SERVE_WRAP':
        this.handleAutoServeWrap(cmd.wrapSource ?? 'active');
        break;
      case 'WB_SERVE_SIDE':
        this.handleServeSide(cmd.customerSlot, cmd.side);
        break;
      case 'WB_AUTO_SERVE_SIDE':
        this.handleAutoServeSide(cmd.side);
        break;
      case 'UPPER_SWIPE_COINS':
        this.handleSwipeCoins(cmd.coinId);
        break;
      case 'UPPER_BONK_BEGGAR':
        this.handleBonkBeggar(cmd.customerSlot);
        break;
      case 'UPPER_WHACK_THIEF':
        this.handleWhackThief();
        break;
      case 'UPPER_FEED_BASBOUSA':
        this.handleFeedBasbousa(cmd.customerSlot);
        break;
      case 'KICK_RAT':
        this.handleKickRat(cmd.ratId);
        break;
    }
  }

  public tick(rawDt: number): void {
    const dt = Math.min(0.1, Math.max(0, rawDt));
    const st = this.state;
    if (st.paused || st.outcome) return;

    // 1. Pre-start 3-2-1 countdown
    if (st.countdownTimer > 0) {
      st.countdownTimer = Math.max(0, st.countdownTimer - dt);
      return;
    }

    // 2. Buzzer-beater 0.5s slow-mo closing phase
    if (st.buzzerSlowMoTimer > 0) {
      st.buzzerSlowMoTimer -= dt;
      if (st.buzzerSlowMoTimer <= 0) {
        this.finalizeStage('TIME_UP');
      }
      return;
    }

    // 3. Advance stage timer
    st.elapsedSec += dt;
    if (st.mode !== 'endless') {
      st.remainingSec = Math.max(0, st.remainingSec - dt);
      if (st.remainingSec <= 0) {
        st.buzzerSlowMoTimer = 0.5;
        this.eventQueue.push({ type: 'SFX', cue: 'SFX_SHUTTER_CLOSE' });
        this.eventQueue.push({ type: 'HAPTIC', kind: 'heavy' });
        return;
      }
    }

    // 4. Advance wrap fold animation timers
    if (st.workbench.activeWrap && st.workbench.activeWrap.rollAnimTimer > 0) {
      st.workbench.activeWrap.rollAnimTimer = Math.max(
        0,
        st.workbench.activeWrap.rollAnimTimer - dt,
      );
    }

    // 5. Advance gimmicks (truck split, conveyors, pirate rails, portals, lava, bridges, rats)
    tickGimmicks(
      st,
      this.asciiMap,
      this.levelSpec?.gimmicks ?? [],
      this.mods,
      dt,
      this.eventQueue,
    );

    // 6. Step actors (movement, dash, pathfollowing, portal warp, respawn) & decay manual override
    if (st.brigadeHustleTimer > 0) {
      st.brigadeHustleTimer = Math.max(0, st.brigadeHustleTimer - dt);
    }
    if (st.priorityRestockTimer > 0) {
      st.priorityRestockTimer = Math.max(0, st.priorityRestockTimer - dt);
      const prKey = st.priorityRestockTray;
      if (prKey) {
        const satTarget = prKey === 'cola' || prKey === 'soup' ? 1 : 3;
        if (st.workbench.trays[prKey] >= satTarget) {
          st.priorityRestockTray = null;
          st.priorityRestockTimer = 0;
        }
      }
      if (st.priorityRestockTimer <= 0) {
        st.priorityRestockTray = null;
      }
    }
    if (st.actors.P1.manualControlTimer > 0) {
      st.actors.P1.manualControlTimer = Math.max(0, st.actors.P1.manualControlTimer - dt);
    }
    if (st.actors.AI_OR_P2.manualControlTimer > 0) {
      st.actors.AI_OR_P2.manualControlTimer = Math.max(0, st.actors.AI_OR_P2.manualControlTimer - dt);
    }
    this.stepActor(st.actors.P1, dt);
    this.stepActor(st.actors.AI_OR_P2, dt);

    // 7. V5.1 Order-Aware Autonomous Dual-Chef Brigade (drives both chefs seamlessly in solo play!)
    tickAutonomousBrigade(st, this.asciiMap, this.hasTruckSplit, this.mods, dt, this.eventQueue);

    // 7b. V5.1 Hearth Fever timer (10s auto-tortilla + x1.5 payout + auto coin magnet!)
    if (st.hearthFeverTimer > 0) {
      st.hearthFeverTimer = Math.max(0, st.hearthFeverTimer - dt);
      st.hearthHeat = Math.round((st.hearthFeverTimer / 10.0) * 100);
      if (st.coinPiles.length > 0) {
        let swept = 0;
        for (let i = st.coinPiles.length - 1; i >= 0; i--) {
          if (st.coinPiles[i]!.age >= 0.3) {
            swept += Math.round(st.coinPiles[i]!.amount * 1.25);
            st.coinPiles.splice(i, 1);
          }
        }
        if (swept > 0) {
          st.collectedGold += swept;
          st.score += swept;
          this.eventQueue.push({ type: 'SFX', cue: 'SFX_COIN_SWEEP' });
          this.eventQueue.push({
            type: 'FLOATING_TEXT',
            zone: 'upper',
            x: 375,
            y: 280,
            text: `狂热磁吸 +${swept}`,
            color: 0xfde047,
          });
        }
      }
    }

    // 8. Step flying raw-ingredient projectiles
    this.stepProjectiles(dt);

    // 9. Tick all stations (cooking, overcook warn, fire, spread, Lv3 automation, bowl respawns)
    const anyAlert = tickStations(st, this.mods, dt, this.eventQueue);
    if (anyAlert !== this.lastAlertState) {
      this.lastAlertState = anyAlert;
      this.eventQueue.push({ type: 'ALERT_STATE', anyOvercookOrFire: anyAlert });
    }

    // 9b. V7 First-Person Bay Auto-Deliver for SODA_MACHINE pours & Chapter Bay Hazards
    this.tickFirstPersonBayFlow(dt);

    // 10. Tick customers, queue hold, patience, beggar & corner thief
    tickCustomersAndThief(
      st,
      this.catalog,
      this.levelSpec,
      this.unlockedRecipes,
      this.activeNpcIds,
      this.mods,
      this.rng,
      dt,
      this.eventQueue,
    );

    // 11. Check endless 5-heart depletion
    if (st.mode === 'endless' && st.endlessHearts <= 0) {
      this.finalizeStage('HEARTS_DEPLETED');
      return;
    }

    // 12. Evaluate V5.1 Unified Near-Thumb Boost Prompt & non-blocking tutorial hint
    this.updateNearThumbPrompt();
    this.updateTutorialHint();
  }

  private stepActor(actor: ActorState, dt: number): void {
    if (actor.x < 0 || actor.y < 0) return;

    if (actor.respawnTimer > 0) {
      actor.respawnTimer -= dt;
      if (actor.respawnTimer <= 0) {
        const sp = actor.id === 'P1' ? this.spawnP1 : this.spawnP2;
        actor.x = sp.x;
        actor.y = sp.y;
        actor.path = [];
        actor.pendingInteractTarget = null;
        actor.taskQueue = [];
      }
      return;
    }

    if (actor.dashCooldown > 0) actor.dashCooldown = Math.max(0, actor.dashCooldown - dt);

    // If actor moves away from active spit shave, close the knife-shaving track cleanly
    if (
      this.state.activeSpitShave &&
      this.state.activeSpitShave.actorId === actor.id &&
      (actor.path.length > 0 || actor.dashTimer > 0 || Math.hypot(actor.vx, actor.vy) > 0.1)
    ) {
      this.state.activeSpitShave = null;
    }

    const hearthSpeed =
      this.state.hearthFeverTimer > 0 ? 1.45 : this.state.hearthHeat >= 50 ? 1.25 : 1.0;
    const hustleMult =
      this.state.brigadeHustleTimer > 0 && actor.manualControlTimer <= 0 ? 1.38 : 1.0;
    const baseSpeed =
      actor.id === 'P1'
        ? 4.6 * hearthSpeed * hustleMult
        : 3.9 *
          this.mods.oldManSpeedMult *
          hearthSpeed *
          hustleMult *
          (actor.speedBuffTimer > 0 ? 2.2 : 1.0);

    // Dash impulse
    if (actor.dashTimer > 0) {
      actor.workingStationKey = null;
      actor.dashTimer = Math.max(0, actor.dashTimer - dt);
      const speed = baseSpeed * 2.4;
      this.tryMoveContinuous(actor, actor.dashDirX * speed * dt, actor.dashDirY * speed * dt);
      actor.walkCycle += dt * 16;
      return;
    }

    // Path-following (Single-step physical routing & AI)
    if (actor.path.length > 0) {
      actor.workingStationKey = null;
      const next = actor.path[0]!;
      const dx = next.x - actor.x;
      const dy = next.y - actor.y;
      const dist = Math.hypot(dx, dy);
      const step = baseSpeed * dt;

      if (Math.abs(dx) > Math.abs(dy)) actor.facing = dx > 0 ? 'E' : 'W';
      else if (Math.abs(dy) > 0.001) actor.facing = dy > 0 ? 'S' : 'N';

      if (dist <= step) {
        actor.x = next.x;
        actor.y = next.y;
        actor.path.shift();
        tryPortalWarp(actor, this.asciiMap, this.eventQueue);
      } else {
        actor.x += (dx / dist) * step;
        actor.y += (dy / dist) * step;
      }
      actor.walkCycle += dt * 10;

      // Arrived at path end -> execute active queued task OR pending station interaction!
      if (actor.path.length === 0) {
        if (actor.taskQueue.length > 0) {
          this.completeActiveQueuedTask(actor);
        } else if (actor.pendingInteractTarget) {
          const tgt = actor.pendingInteractTarget;
          actor.pendingInteractTarget = null;
          const st = getStationAt(this.state, tgt.x, tgt.y);
          if (st) {
            this.faceToward(actor, st.x, st.y);
            interactWithStation(this.state, actor, st, this.mods, this.eventQueue);
          }
        }
      }
      return;
    }

    // Continuous locked physical work (CHOP 1.8s -> auto-pickup, SINK 1.8s wash, EXTINGUISHER 1.8s foam spray!)
    if (actor.workingStationKey) {
      stepActorContinuousWork(this.state, actor, this.mods, dt, this.eventQueue);
      // If still working, stay locked in place until done (or player taps elsewhere to interrupt)
      if (actor.workingStationKey) return;
      // If an AUTO_EXTINGUISH task just finished its 1.8s spray, advance to clear char & return rack!
      if (actor.taskQueue[0]?.kind === 'AUTO_EXTINGUISH' && actor.taskQueue[0].phase === 'EXECUTE') {
        this.completeActiveQueuedTask(actor);
        return;
      }
    }

    // If idle with queued tasks remaining, start the next queued task automatically!
    if (actor.taskQueue.length > 0) {
      this.startHeadQueuedTask(actor);
      return;
    }

    // Joystick velocity (Mode B) + Ice inertia on 'I' tiles
    const onIce = this.asciiMap[Math.round(actor.y)]?.[Math.round(actor.x)] === 'I';
    if (Math.hypot(actor.vx, actor.vy) > 0.05) {
      this.tryMoveContinuous(actor, actor.vx * baseSpeed * dt, actor.vy * baseSpeed * dt);
      actor.walkCycle += dt * 10;
      tryPortalWarp(actor, this.asciiMap, this.eventQueue);
    }
    const damping = onIce ? 0.92 : 0.6;
    actor.vx *= damping;
    actor.vy *= damping;
    if (Math.abs(actor.vx) < 0.02) actor.vx = 0;
    if (Math.abs(actor.vy) < 0.02) actor.vy = 0;
  }

  private tryMoveContinuous(actor: ActorState, dx: number, dy: number): void {
    const nx = actor.x + dx;
    const ny = actor.y + dy;
    const gx = Math.round(nx);
    const gy = Math.round(ny);
    if (canStandOn(this.state, this.asciiMap, this.hasTruckSplit, gx, gy)) {
      actor.x = Math.max(0, Math.min(this.state.cols - 1, nx));
      actor.y = Math.max(0, Math.min(this.state.rows - 1, ny));
    } else if (canStandOn(this.state, this.asciiMap, this.hasTruckSplit, gx, Math.round(actor.y))) {
      actor.x = Math.max(0, Math.min(this.state.cols - 1, nx));
    } else if (canStandOn(this.state, this.asciiMap, this.hasTruckSplit, Math.round(actor.x), gy)) {
      actor.y = Math.max(0, Math.min(this.state.rows - 1, ny));
    }
  }

  private faceToward(actor: ActorState, tx: number, ty: number): void {
    const dx = tx - actor.x;
    const dy = ty - actor.y;
    if (Math.abs(dx) >= Math.abs(dy)) actor.facing = dx >= 0 ? 'E' : 'W';
    else actor.facing = dy >= 0 ? 'S' : 'N';
  }

  private handleTapTile(actor: ActorState, tx: number, ty: number): void {
    if (actor.respawnTimer > 0) return;

    // Check if tapping a rat to kick it!
    for (const rat of this.state.gimmicks.rats) {
      if (Math.hypot(rat.x - tx, rat.y - ty) < 0.9) {
        this.handleKickRat(rat.id);
        return;
      }
    }

    const st = getStationAt(this.state, tx, ty);
    if (st) {
      // Check if already orthogonally adjacent -> interact immediately!
      const manhattan = Math.abs(Math.round(actor.x) - st.x) + Math.abs(Math.round(actor.y) - st.y);
      if (manhattan <= 1) {
        actor.path = [];
        actor.taskQueue = [];
        actor.pendingInteractTarget = null;
        this.faceToward(actor, st.x, st.y);
        interactWithStation(this.state, actor, st, this.mods, this.eventQueue);
        return;
      }
      const path = findPathToAdjacent(
        this.state,
        this.asciiMap,
        this.hasTruckSplit,
        actor.x,
        actor.y,
        st.x,
        st.y,
      );
      if (path) {
        actor.path = path;
        actor.taskQueue = [];
        actor.pendingInteractTarget = { x: st.x, y: st.y };
      }
      return;
    }

    // Walk to floor tile
    const path = findGridPath(
      this.state,
      this.asciiMap,
      this.hasTruckSplit,
      actor.x,
      actor.y,
      tx,
      ty,
    );
    if (path) {
      actor.path = path;
      actor.taskQueue = [];
      actor.pendingInteractTarget = null;
    }
  }

  private getStationShortLabel(st: StationRuntime): string {
    switch (st.type) {
      case 'SPIT':
        return '切肉';
      case 'FRYER':
        return '炸锅';
      case 'CHOP':
        return '切菜';
      case 'SINK':
        return '洗碗';
      case 'SOUP_POT':
        return '煮汤';
      case 'SODA_MACHINE':
        return '可乐';
      case 'GRILL':
        return '压烤';
      case 'EXTINGUISHER':
        return '灭火';
      case 'PASS':
        return '传菜';
      case 'CRATE_TORTILLA':
        return '面饼';
      case 'CRATE_CONDIMENT':
        return '配料';
      case 'FRIDGE_JUICE':
        return '橙汁';
      case 'WARMER_BASBOUSA':
        return '甜点';
      default:
        return '备料';
    }
  }

  /**
   * Picks the reachable actor for a kitchen target tile:
   * prefers P1 (or requested actorId); if isolated on another island in split-truck / pirate / volcano maps,
   * automatically dispatches Red-Fez Old Man (AI_OR_P2) on that island!
   */
  private chooseActorForTarget(
    tx: number,
    ty: number,
    isStation: boolean,
    preferredId?: 'P1' | 'AI_OR_P2',
  ): ActorState | null {
    const order: Array<'P1' | 'AI_OR_P2'> =
      preferredId === 'AI_OR_P2' ? ['AI_OR_P2', 'P1'] : ['P1', 'AI_OR_P2'];

    for (const id of order) {
      const a = this.state.actors[id];
      if (a.x < 0 || a.y < 0 || a.respawnTimer > 0) continue;
      if (this.state.mode === 'coop_2p' && preferredId && id !== preferredId) continue;
      const p = isStation
        ? findPathToAdjacent(this.state, this.asciiMap, this.hasTruckSplit, a.x, a.y, tx, ty)
        : findGridPath(this.state, this.asciiMap, this.hasTruckSplit, a.x, a.y, tx, ty);
      if (p) return a;
    }
    return null;
  }

  private findReachableStation(
    actor: ActorState,
    pred: (s: StationRuntime) => boolean,
  ): StationRuntime | null {
    const island = computeReachableIsland(
      this.state,
      this.asciiMap,
      this.hasTruckSplit,
      actor.x,
      actor.y,
    );
    let best: StationRuntime | null = null;
    let bestDist = Infinity;
    for (const st of this.state.stations.values()) {
      if (!pred(st)) continue;
      const adj =
        island.has(tileKey(st.x + 1, st.y)) ||
        island.has(tileKey(st.x - 1, st.y)) ||
        island.has(tileKey(st.x, st.y + 1)) ||
        island.has(tileKey(st.x, st.y - 1));
      if (!adj) continue;
      const d = Math.hypot(st.x - actor.x, st.y - actor.y);
      if (d < bestDist) {
        bestDist = d;
        best = st;
      }
    }
    return best;
  }

  private getTrayDisplayName(tray: keyof WorkbenchTrays): string {
    const names: Record<keyof WorkbenchTrays, string> = {
      tortilla: '面饼',
      meat: '烤肉',
      pickle: '酸黄瓜',
      mayo: '白酱',
      fries: '脆薯条',
      tomatoOnion: '鲜蔬',
      cheese: '芝士',
      pomegranate: '石榴酱',
      harissa: '火山辣酱',
      orangeJuice: '冰橙汁',
      cola: '冰可乐',
      kibbeh: '炸克比',
      basbousa: '甜点',
      soup: '热汤',
    };
    return names[tray];
  }

  private pickUrgentRestockTarget(): keyof WorkbenchTrays {
    const scope = computeActiveWorkbenchScope(this.catalog, this.unlockedRecipes, this.mods);
    const trays = this.state.workbench.trays;
    const fresh = this.state.workbench.freshTrays;

    const sideToTray: Record<'fries' | 'orange_juice' | 'cola' | 'kibbeh' | 'basbousa' | 'soup', keyof WorkbenchTrays> = {
      fries: 'fries',
      orange_juice: 'orangeJuice',
      cola: 'cola',
      kibbeh: 'kibbeh',
      basbousa: 'basbousa',
      soup: 'soup',
    };

    // 1. Any unlocked side dish that is completely out of stock (0)
    for (const s of scope.sideTrays) {
      const k = sideToTray[s];
      if (trays[k] <= 0) return k;
    }
    // 2. Any customer-ordered side dish running low (<= 2)
    for (const c of this.state.customers) {
      if (!c || c.phase !== 'WAITING') continue;
      for (const it of c.items) {
        if (it.fulfilled || it.kind === 'wrap') continue;
        const k = sideToTray[it.kind];
        if (trays[k] <= 2) return k;
      }
    }
    // 3. Any unlocked side dish running low (<= 1)
    for (const s of scope.sideTrays) {
      const k = sideToTray[s];
      if (trays[k] <= 1) return k;
    }
    // 4. Lowest fresh wrap bowl (prefer fries if unlocked and low, else meat)
    if (scope.wrapTrays.includes('fries') && (trays.fries <= 2 || fresh.fries <= 1)) {
      return 'fries';
    }
    if (fresh.meat <= 2) return 'meat';
    if (scope.sideTrays.includes('fries') && trays.fries < 4) return 'fries';
    if (scope.sideTrays.includes('orange_juice') && trays.orangeJuice < 4) return 'orangeJuice';
    return 'meat';
  }

  private triggerBrigadeHustle(tray: keyof WorkbenchTrays, fromOldManTap: boolean): void {
    this.state.priorityRestockTray = tray;
    this.state.priorityRestockTimer = 14.0;
    this.state.brigadeHustleTimer = Math.max(this.state.brigadeHustleTimer, 4.5);
    this.handleRefillEmptyTray(tray);
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_CLICK' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
    const label = this.getTrayDisplayName(tray);
    if (fromOldManTap) {
      const om = this.state.actors.AI_OR_P2.x >= 0 ? this.state.actors.AI_OR_P2 : this.state.actors.P1;
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: Math.max(1, om.x),
        y: Math.max(1, om.y),
        text: `老头收到：优先赶制【${label}】!`,
        color: 0xfde047,
      });
    } else {
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'lower',
        x: 565,
        y: 1110,
        text: `⚡已催单：双厨优先赶制${label}！`,
        color: 0xfde047,
      });
    }
  }

  /**
   * Native Touch Point-to-Task Conductor:
   * - Tap burning station -> 1-tap automatic extinguisher fetch + putout + char clear!
   * - In solo mode, tapping Old Man or empty floor NEVER hijacks/freezes P1 — instead it triggers a crisp Priority Hustle Nudge!
   * - Tap any kitchen station -> queues up to 3 stitched tasks (`① → ② → ③`) & aligns priorityRestockTray so Old Man assists!
   */
  private handleSmartKitchenDispatch(
    tx: number,
    ty: number,
    preferredId?: 'P1' | 'AI_OR_P2',
  ): void {
    // 1. Kick any rat near tap immediately
    for (const rat of this.state.gimmicks.rats) {
      if (Math.hypot(rat.x - tx, rat.y - ty) < 1.1) {
        this.handleKickRat(rat.id);
        return;
      }
    }

    const st = getStationAt(this.state, tx, ty);
    if (!st) {
      if (this.state.mode !== 'coop_2p') {
        // Solo mode: tapping Old Man or kitchen floor gently nudges the autonomous brigade instead of cancelling P1's prep!
        this.triggerBrigadeHustle(this.pickUrgentRestockTarget(), true);
        return;
      }
      const actor = this.chooseActorForTarget(tx, ty, false, preferredId);
      if (!actor) return;
      const path = findGridPath(
        this.state,
        this.asciiMap,
        this.hasTruckSplit,
        actor.x,
        actor.y,
        tx,
        ty,
      );
      if (path) {
        actor.taskQueue = [];
        actor.pendingInteractTarget = null;
        actor.path = path;
      }
      return;
    }

    // Align priority restock target when player explicitly taps a prep station so autonomous partner cooperates!
    if (this.state.mode !== 'coop_2p') {
      const stationPriorityMap: Partial<Record<StationRuntime['type'], keyof WorkbenchTrays>> = {
        CRATE_POTATO: 'fries',
        FRYER: 'fries',
        FRIDGE_JUICE: 'orangeJuice',
        SODA_MACHINE: 'cola',
        CRATE_KIBBEH: 'kibbeh',
        WARMER_BASBOUSA: 'basbousa',
        CRATE_LENTIL: 'soup',
        SOUP_POT: 'soup',
        CRATE_VEG: 'tomatoOnion',
        CRATE_CHEESE: 'cheese',
        SPIT: 'meat',
      };
      const pr = stationPriorityMap[st.type];
      if (pr) {
        this.state.priorityRestockTray = pr;
        this.state.priorityRestockTimer = 12.0;
      }
    }

    const actor = this.chooseActorForTarget(st.x, st.y, true, preferredId);
    if (!actor) {
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: st.x,
        y: st.y,
        text: '暂时过不去！',
        color: 0xfca5a5,
      });
      return;
    }
    actor.manualControlTimer = 8.0;

    // Priority 1: Burning station -> 1-tap Auto-Extinguish sequence placed at front of queue!
    if (st.onFire || st.state === 'BURNED_ON_FIRE') {
      const extTask: QueuedTask = {
        kind: 'AUTO_EXTINGUISH',
        x: st.x,
        y: st.y,
        label: '灭火',
        phase: actor.holding?.kind === 'EXTINGUISHER' ? 'EXECUTE' : 'FETCH_TOOL',
      };
      // Replace any duplicate fire task on same tile and put at front
      actor.taskQueue = [
        extTask,
        ...actor.taskQueue.filter((q) => !(q.kind === 'AUTO_EXTINGUISH' && q.x === st.x && q.y === st.y)),
      ].slice(0, 3);
      actor.path = [];
      actor.pendingInteractTarget = null;
      this.startHeadQueuedTask(actor);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return;
    }

    // Deduplicate trailing task on same station
    const alreadyQueued = actor.taskQueue.some((q) => q.x === st.x && q.y === st.y);
    if (!alreadyQueued) {
      const task: QueuedTask = {
        kind: 'TAP_STATION',
        x: st.x,
        y: st.y,
        label: this.getStationShortLabel(st),
        phase: 'EXECUTE',
      };
      if (actor.taskQueue.length >= 3) {
        actor.taskQueue[2] = task;
      } else {
        actor.taskQueue.push(task);
      }
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
    }

    if (actor.path.length === 0) {
      this.startHeadQueuedTask(actor);
    }
  }

  /**
   * Non-Cheating Empty-Bowl Guidance (Iron Law #1):
   * Tapping any 0-stock ceramic bowl NEVER teleports food or conjures raw ingredients into appliances!
   * Instead, it highlights the true upstream physical kitchen station with a golden stitch pulse ring.
   */
  private handleRefillEmptyTray(tray: keyof WorkbenchTrays): void {
    let sourceType = TRAY_SOURCE_STATION[tray];

    // Smart upstream resolution so the golden pulse points to the exact next real step!
    if (tray === 'meat') {
      let spitHasMeat = false;
      for (const s of this.state.stations.values()) {
        if (s.type === 'SPIT' && s.spitPortions > 0) {
          spitHasMeat = true;
          break;
        }
      }
      sourceType = spitHasMeat ? 'SPIT' : 'CRATE_MEAT';
    } else if (tray === 'fries' || tray === 'kibbeh') {
      let fryerReady = false;
      for (const s of this.state.stations.values()) {
        if (s.type === 'FRYER' && (s.state === 'READY' || s.state === 'OVERCOOK_WARN')) {
          fryerReady = true;
          break;
        }
      }
      sourceType = fryerReady ? 'FRYER' : tray === 'kibbeh' ? 'CRATE_KIBBEH' : 'CRATE_POTATO';
    } else if (tray === 'tomatoOnion' || tray === 'cheese') {
      let chopReady = false;
      for (const s of this.state.stations.values()) {
        if (s.type === 'CHOP' && s.state === 'READY') {
          chopReady = true;
          break;
        }
      }
      sourceType = chopReady ? 'CHOP' : tray === 'cheese' ? 'CRATE_CHEESE' : 'CRATE_VEG';
    } else if (tray === 'soup') {
      let soupReady = false;
      for (const s of this.state.stations.values()) {
        if (s.type === 'SOUP_POT' && (s.state === 'READY' || s.state === 'OVERCOOK_WARN')) {
          soupReady = true;
          break;
        }
      }
      sourceType = soupReady ? 'SINK' : 'CRATE_LENTIL';
    }

    this.eventQueue.push({
      type: 'EMPTY_TRAY_HINT',
      tray,
      sourceType,
    });
  }

  private startHeadQueuedTask(actor: ActorState): void {
    while (actor.taskQueue.length > 0) {
      const task = actor.taskQueue[0]!;
      let destX = task.x;
      let destY = task.y;

      if (task.kind === 'AUTO_EXTINGUISH') {
        const fireSt = getStationAt(this.state, task.x, task.y);
        if (!fireSt || (!fireSt.onFire && fireSt.state !== 'BURNED_ON_FIRE')) {
          if (actor.holding?.kind === 'EXTINGUISHER') {
            task.phase = 'RETURN_TOOL';
          } else {
            actor.taskQueue.shift();
            continue;
          }
        }
        if (task.phase === 'FETCH_TOOL') {
          if (actor.holding?.kind === 'EXTINGUISHER') {
            task.phase = 'EXECUTE';
          } else {
            const rack = this.findReachableStation(
              actor,
              (s) =>
                (s.type === 'EXTINGUISHER' && s.hasExtinguisher) ||
                s.item?.kind === 'EXTINGUISHER',
            );
            if (!rack) {
              actor.taskQueue.shift();
              this.eventQueue.push({
                type: 'FLOATING_TEXT',
                zone: 'middle',
                x: task.x,
                y: task.y,
                text: '找不到可用灭火器！',
                color: 0xfca5a5,
              });
              continue;
            }
            task.toolX = rack.x;
            task.toolY = rack.y;
            destX = rack.x;
            destY = rack.y;
          }
        } else if (task.phase === 'RETURN_TOOL') {
          const rack = this.findReachableStation(
            actor,
            (s) => s.type === 'EXTINGUISHER' && !s.hasExtinguisher,
          );
          if (!rack) {
            actor.taskQueue.shift();
            continue;
          }
          destX = rack.x;
          destY = rack.y;
        }
      }

      const path = findPathToAdjacent(
        this.state,
        this.asciiMap,
        this.hasTruckSplit,
        actor.x,
        actor.y,
        destX,
        destY,
      );
      if (!path) {
        actor.taskQueue.shift();
        continue;
      }
      actor.pendingInteractTarget = { x: destX, y: destY };
      if (path.length === 0) {
        this.completeActiveQueuedTask(actor);
        return;
      }
      actor.path = path;
      return;
    }
  }

  /**
   * Authentic Physical Single-Step Station Execution (NO magic teleportation or item conjuring!):
   * - AUTO_EXTINGUISH: walks to E rack -> picks up extinguisher -> walks to fire -> stands & sprays 1.8s -> returns rack!
   * - TAP_STATION: walks adjacent to the tapped station and executes real interactWithStation().
   */
  private completeActiveQueuedTask(actor: ActorState): void {
    const task = actor.taskQueue[0];
    if (!task) return;

    // 1. Multi-hop Real Physical Extinguish (walk to E -> stand & spray 1.8s -> return E)
    if (task.kind === 'AUTO_EXTINGUISH') {
      if (task.phase === 'FETCH_TOOL') {
        const rack =
          task.toolX !== undefined && task.toolY !== undefined
            ? getStationAt(this.state, task.toolX, task.toolY)
            : null;
        if (rack) {
          this.faceToward(actor, rack.x, rack.y);
          if (rack.type === 'EXTINGUISHER' && rack.hasExtinguisher) {
            rack.hasExtinguisher = false;
            actor.holding = { kind: 'EXTINGUISHER' };
          } else if (rack.item?.kind === 'EXTINGUISHER') {
            actor.holding = rack.item;
            rack.item = null;
          }
          this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
        }
        task.phase = 'EXECUTE';
        this.startHeadQueuedTask(actor);
        return;
      }

      if (task.phase === 'EXECUTE') {
        const fireSt = getStationAt(this.state, task.x, task.y);
        if (fireSt && (fireSt.onFire || fireSt.state === 'BURNED_ON_FIRE')) {
          this.faceToward(actor, fireSt.x, fireSt.y);
          // Engage continuous 1.8s foam spray (does NOT instant-clear in 0s!)
          interactWithStation(this.state, actor, fireSt, this.mods, this.eventQueue);
          if (fireSt.onFire || fireSt.state === 'BURNED_ON_FIRE') {
            return;
          }
        }
        // Clear extinguished char once fire is out, then return extinguisher to rack
        if (fireSt && fireSt.state === 'EXTINGUISHED_CHAR') {
          fireSt.state = 'IDLE';
          fireSt.item = null;
          fireSt.progress = 0;
          fireSt.overcookTimer = 0;
        }
        task.phase = 'RETURN_TOOL';
        this.startHeadQueuedTask(actor);
        return;
      }

      // RETURN_TOOL
      const rack = this.findReachableStation(
        actor,
        (s) => s.type === 'EXTINGUISHER' && !s.hasExtinguisher,
      );
      if (rack && actor.holding?.kind === 'EXTINGUISHER') {
        rack.hasExtinguisher = true;
        actor.holding = null;
      }
      actor.taskQueue.shift();
      this.startHeadQueuedTask(actor);
      return;
    }

    // 2. Authentic Single-Step Physical Interaction via StationFSM
    actor.taskQueue.shift();
    const st = getStationAt(this.state, task.x, task.y);
    if (!st) {
      this.startHeadQueuedTask(actor);
      return;
    }
    this.faceToward(actor, st.x, st.y);
    interactWithStation(this.state, actor, st, this.mods, this.eventQueue);
    if (!actor.workingStationKey && !this.state.activeSpitShave) {
      this.startHeadQueuedTask(actor);
    }
  }

  /** Step 03: Downward carving knife stroke on the vertical Shawarma Meat Spit (`SPIT_SWIPE_STROKE`). */
  private handleSpitSwipeStroke(): void {
    const active = this.state.activeSpitShave;
    if (!active) return;

    const actor = this.state.actors[active.actorId];
    const st = this.state.stations.get(active.stationKey);
    if (!st || st.type !== 'SPIT' || st.spitPortions <= 0 || (!active.directToBowl && actor.holding)) {
      this.state.activeSpitShave = null;
      return;
    }

    active.strokesDone += 1;
    st.spitShaveTaps = active.strokesDone;
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_KNIFE_SHAVE' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });

    if (active.strokesDone >= active.strokesNeeded) {
      st.spitShaveTaps = 0;
      const taken = Math.min(st.spitPortions, this.mods.spitPortionsPerShave);
      st.spitPortions = Math.max(0, st.spitPortions - taken);
      const sear = st.spitSearProgress ?? 0.55;
      const isGoldenSear = (sear >= 0.45 && sear <= 1.15) || this.mods.spitAutoLv3;
      st.spitSearProgress = 0.05;
      if (active.directToBowl) {
        this.state.workbench.trays.meat = Math.min(
          TRAY_MAX.meat,
          this.state.workbench.trays.meat + taken,
        );
        if (isGoldenSear) {
          this.state.workbench.freshTrays.meat = Math.min(
            TRAY_MAX.meat,
            this.state.workbench.freshTrays.meat + taken,
          );
        }
        this.state.activeSpitShave = null;
        this.addHearthHeat(isGoldenSear ? (this.state.rushHourActive ? 18 : 13) : 5);
        this.eventQueue.push({
          type: 'FLY_RESTOCK',
          spriteKey: 'food_meat',
          fromGridX: st.x,
          fromGridY: st.y,
          fromScreenX: 98,
          fromScreenY: 495,
          tray: 'meat',
          isGolden: isGoldenSear,
        });
        this.eventQueue.push({
          type: 'FLOATING_TEXT',
          zone: 'lower',
          x: 150,
          y: 770,
          text: isGoldenSear ? `滋滋焦香金肉 +${taken}! (+25%小费)` : `现削嫩烤肉 +${taken}`,
          color: isGoldenSear ? 0xfde047 : 0xf4e6d2,
        });
      } else {
        actor.holding = { kind: 'COOKED_MEAT_PORTION' };
        this.state.activeSpitShave = null;
        this.eventQueue.push({
          type: 'FLOATING_TEXT',
          zone: 'middle',
          x: st.x,
          y: st.y,
          text: '削好烤肉！点传菜窗 P 入碗',
          color: 0x86efac,
        });
      }
    }
  }

  /** V6: Quick foreground Spit carving triggered by tapping an empty meat bowl (`WB_QUICK_SHAVE_SPIT`). */
  private handleQuickShaveSpit(): void {
    if (this.state.activeSpitShave) {
      this.handleSpitSwipeStroke();
      return;
    }
    let spit: StationRuntime | null = null;
    for (const s of this.state.stations.values()) {
      if (s.type === 'SPIT' && !s.onFire) {
        spit = s;
        break;
      }
    }
    if (!spit) {
      this.triggerBrigadeHustle('meat', false);
      return;
    }
    if (spit.spitPortions <= 0) {
      this.triggerBrigadeHustle('meat', false);
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: spit.x,
        y: spit.y,
        text: '肉柱已削光！正在取新肉柱上架…',
        color: 0xfca5a5,
      });
      return;
    }
    if (this.mods.spitAutoLv2 || this.mods.spitAutoLv3) {
      const taken = Math.min(spit.spitPortions, this.mods.spitPortionsPerShave);
      spit.spitPortions = Math.max(0, spit.spitPortions - taken);
      this.state.workbench.trays.meat = Math.min(TRAY_MAX.meat, this.state.workbench.trays.meat + taken);
      this.state.workbench.freshTrays.meat = Math.min(
        TRAY_MAX.meat,
        this.state.workbench.freshTrays.meat + taken,
      );
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_KNIFE_SHAVE' });
      this.eventQueue.push({
        type: 'FLY_RESTOCK',
        spriteKey: 'food_meat',
        fromGridX: spit.x,
        fromGridY: spit.y,
        fromScreenX: 98,
        fromScreenY: 495,
        tray: 'meat',
        isGolden: true,
      });
      return;
    }
    this.state.activeSpitShave = {
      actorId: 'P1',
      stationKey: spit.key,
      strokesDone: 0,
      strokesNeeded: Math.max(2, this.mods.spitShaveTaps),
      directToBowl: true,
    };
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_KNIFE_SHAVE' });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'lower',
      x: 165,
      y: 760,
      text: '烤肉碗见底！向下连划削肉补碗!',
      color: 0xfde047,
    });
  }

  private handleSetOldManDuty(duty: OldManDuty): void {
    const normalized: OldManDuty = duty === 'SPIT_SOUP' ? 'GRILL_DRINK' : duty;
    this.state.oldManDuty = normalized;
    const om = this.state.actors.AI_OR_P2;
    if (om.manualControlTimer <= 0 && !om.holding) {
      om.taskQueue = [];
      om.path = [];
      om.pendingInteractTarget = null;
    }
    const label =
      normalized === 'SPIT_POST'
        ? '烤肉柱（自动削肉换柱）'
        : normalized === 'FRY_PREP'
          ? '热油炸锅（自动下篮提篮防糊）'
          : normalized === 'GRILL_DRINK'
            ? '压烤茶饮（金区掀盖 + 接饮补汤）'
            : '大堂防盗（拍小偷 / 敲乞丐 / 扫金币）';
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_TOGGLE' });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'middle',
      x: 375,
      y: 356,
      text: `红帽老头驻守：${label}`,
      color: 0xfde047,
    });
  }

  private handleWakeOldMan(): void {
    const st = this.state;
    if (!st.oldManSleeping) return;
    st.oldManSleeping = false;
    st.oldManAwakeTimer = this.mods.oldManTrained ? 26.0 : 14.0;
    this.addHearthHeat(6);
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });
    const duty = st.oldManDuty === 'SPIT_SOUP' ? 'GRILL_DRINK' : st.oldManDuty;
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: duty === 'HALL_GUARD' ? 'upper' : 'middle',
      x: duty === 'HALL_GUARD' ? 620 : duty === 'SPIT_POST' ? 120 : duty === 'FRY_PREP' ? 282 : 466,
      y: duty === 'HALL_GUARD' ? 240 : 410,
      text: '啪! 老头惊醒满血复工!',
      color: 0x86efac,
    });
  }

  /** V8 L1.3: 3-Chop rapid tactile prep for raw toppings (pickle / tomatoOnion / cheese), scaled by UPG_TOP_01/02! */
  private handleChopPrepTray(
    targetTray?: 'pickle' | 'tomatoOnion' | 'cheese',
    fromBay2 = false,
  ): void {
    const scope = computeActiveWorkbenchScope(this.catalog, this.unlockedRecipes, this.mods);
    const prepCandidates = (['pickle', 'tomatoOnion', 'cheese'] as const).filter((k) =>
      scope.wrapTrays.includes(k),
    );
    let tray: 'pickle' | 'tomatoOnion' | 'cheese' = targetTray ?? 'pickle';
    if (!targetTray) {
      if (prepCandidates.length > 0) {
        let lowest = Infinity;
        for (const k of prepCandidates) {
          const stk = this.state.workbench.trays[k];
          if (stk < lowest) {
            lowest = stk;
            tray = k;
          }
        }
      }
    }

    const needed = Math.max(1, Math.min(3, this.mods.toppingTapsNeeded));
    if (this.state.prepTargetTray !== tray) {
      this.state.prepTargetTray = tray;
      this.state.prepChopCount = 0;
    }
    this.state.prepChopCount += 1;
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_CHOP_WOOD' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });

    const fxX = fromBay2 ? 282 : tray === 'pickle' ? 227 : tray === 'tomatoOnion' ? 523 : 670;
    const fxY = fromBay2 ? 440 : 715;
    if (this.state.prepChopCount < needed) {
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: fromBay2 ? 'middle' : 'lower',
        x: fxX,
        y: fxY,
        text: `哒! 鲜切备菜 ${this.state.prepChopCount}/${needed}`,
        color: 0xfef08a,
      });
      return;
    }

    this.state.prepChopCount = 0;
    this.state.prepTargetTray = null;
    const addAmt = 6;
    this.state.workbench.trays[tray] = Math.min(TRAY_MAX[tray], this.state.workbench.trays[tray] + addAmt);
    this.state.workbench.freshTrays[tray] = Math.min(
      TRAY_MAX[tray],
      this.state.workbench.freshTrays[tray] + 4,
    );
    this.addHearthHeat(8);
    this.eventQueue.push({
      type: 'FLY_RESTOCK',
      spriteKey:
        tray === 'pickle'
          ? 'food_pickle'
          : tray === 'tomatoOnion'
            ? 'food_tomato_onion'
            : 'food_cheese',
      fromGridX: 0,
      fromGridY: 0,
      fromScreenX: 282,
      fromScreenY: 495,
      tray,
      isGolden: true,
    });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: fromBay2 ? 'middle' : 'lower',
      x: fxX,
      y: fxY,
      text: `鲜切满碗 +${addAmt}!`,
      color: 0x86efac,
    });
  }

  /** V7/V8 Bay 1: Direct swipe-down or tap-carve on the big close-up Shawarma Meat Spit with Golden Sear window! */
  private handleBayCarveSpit(strokes = 1): void {
    if (this.state.bayHazard?.bayIndex === 0) {
      this.handleBayClearHazard();
      return;
    }
    const spit = Array.from(this.state.stations.values()).find((s) => s.type === 'SPIT');
    if (!spit) return;
    if (spit.onFire || spit.state === 'BURNED_ON_FIRE') {
      this.handleBayExtinguishAll();
      return;
    }
    if (spit.spitPortions <= 0) {
      spit.spitPortions = spit.spitMaxPortions;
      spit.spitShaveTaps = 0;
      spit.spitSearProgress = 0.15;
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP' });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 98,
        y: 440,
        text: '换上鲜嫩新肉柱！',
        color: 0x86efac,
      });
      return;
    }

    const needed = this.mods.spitAutoLv2 || this.mods.spitAutoLv3 ? 1 : Math.min(2, this.mods.spitShaveTaps);
    spit.spitShaveTaps += Math.max(1, strokes);
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_KNIFE_SHAVE' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });

    if (spit.spitShaveTaps >= needed) {
      spit.spitShaveTaps = 0;
      const taken = Math.min(spit.spitPortions, Math.max(3, this.mods.spitPortionsPerShave));
      spit.spitPortions = Math.max(0, spit.spitPortions - taken);
      const sear = spit.spitSearProgress ?? 0.55;
      const isGoldenSear = (sear >= 0.45 && sear <= 1.15) || this.mods.spitAutoLv3;
      spit.spitSearProgress = 0.05;
      this.state.workbench.trays.meat = Math.min(TRAY_MAX.meat, this.state.workbench.trays.meat + taken);
      if (isGoldenSear) {
        this.state.workbench.freshTrays.meat = Math.min(
          TRAY_MAX.meat,
          this.state.workbench.freshTrays.meat + taken,
        );
      }
      this.state.activeSpitShave = null;
      this.addHearthHeat(isGoldenSear ? (this.state.rushHourActive ? 18 : 13) : 5);
      this.eventQueue.push({
        type: 'FLY_RESTOCK',
        spriteKey: 'food_meat',
        fromGridX: spit.x,
        fromGridY: spit.y,
        fromScreenX: 98,
        fromScreenY: 495,
        tray: 'meat',
        isGolden: isGoldenSear,
      });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 98,
        y: 445,
        text: isGoldenSear
          ? `滋滋焦香金肉 +${taken}! (+25%小费)`
          : `现削嫩烤肉 +${taken} (等金层削享溢价)`,
        color: isGoldenSear ? 0xfde047 : 0xf4e6d2,
      });
    } else {
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 98,
        y: 445,
        text: '再划一刀落碗!',
        color: 0xf4e6d2,
      });
    }
  }

  /** V7/V8 Bay 2: Direct tap on close-up Brass Deep Fryer (or 1-1 tactile 3-chop Fresh Prep Cutting Board!). */
  private handleBayTapFryer(preferKibbeh = false): void {
    if (this.state.bayHazard?.bayIndex === 1) {
      this.handleBayClearHazard();
      return;
    }
    const fryer = Array.from(this.state.stations.values()).find((s) => s.type === 'FRYER');
    if (!fryer) {
      // V8 L1.3: On 1-1 (before fryer unlocks), Bay 2 is the active 3-chop Fresh Prep Cutting Board!
      this.handleChopPrepTray(undefined, true);
      return;
    }

    if (fryer.onFire || fryer.state === 'BURNED_ON_FIRE' || fryer.state === 'EXTINGUISHED_CHAR') {
      fryer.onFire = false;
      fryer.state = 'IDLE';
      fryer.item = null;
      fryer.progress = 0;
      fryer.overcookTimer = 0;
      fryer.fireSpreadTimer = 0;
      fryer.extinguishProgress = 0;
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_FOAM_EXTINGUISH' });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 282,
        y: 440,
        text: '泡沫扑灭油锅 · 恢复待命!',
        color: 0x86efac,
      });
      return;
    }

    if (fryer.state === 'IDLE' || !fryer.item) {
      const hasKibbeh = this.unlockedRecipes.includes('R13_CRISPY_KIBBEH');
      const useKibbeh =
        hasKibbeh &&
        (preferKibbeh || (this.state.workbench.trays.kibbeh <= 0 && this.state.workbench.trays.fries >= 3));
      fryer.item = { kind: useKibbeh ? 'RAW_KIBBEH' : 'CHOPPED_POTATO' };
      fryer.state = 'PROCESSING';
      fryer.progress = 0;
      fryer.overcookTimer = 0;
      fryer.startedByBrigade = false;
      fryer.cookDuration = useKibbeh
        ? Math.max(2.0, this.mods.fryDuration * 0.65)
        : Math.min(3.4, this.mods.fryDuration * 0.78);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_FRY_SIZZLE' });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 282,
        y: 440,
        text: useKibbeh ? '克比下油锅滋滋炸…' : '薯条下篮热油翻滚…',
        color: 0xfde047,
      });
      return;
    }

    if (fryer.state === 'PROCESSING' && fryer.progress < 0.75) {
      // Gentle speed-shake feedback when tapping basket early
      fryer.progress = Math.min(0.75, fryer.progress + 0.08);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_FRY_SIZZLE' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 282,
        y: 440,
        text: '抖篮升温中 · 等金区起锅!',
        color: 0xf4e6d2,
      });
      return;
    }

    // Lift wire basket in Golden Zone (`READY` / `>= 0.75`) or rescue (`OVERCOOK_WARN`)!
    const isKib = fryer.item.kind === 'RAW_KIBBEH' || fryer.item.kind === 'COOKED_KIBBEH';
    const isGolden = fryer.state === 'READY' || (fryer.state === 'PROCESSING' && fryer.progress >= 0.75);
    fryer.item = null;
    fryer.state = 'IDLE';
    fryer.progress = 0;
    fryer.overcookTimer = 0;
    fryer.startedByBrigade = false;

    const targetTray: keyof WorkbenchTrays = isKib ? 'kibbeh' : 'fries';
    this.state.workbench.trays[targetTray] = Math.min(TRAY_MAX[targetTray], this.state.workbench.trays[targetTray] + 4);
    this.state.workbench.freshTrays[targetTray] = Math.min(
      TRAY_MAX[targetTray],
      this.state.workbench.freshTrays[targetTray] + (isGolden ? 4 : 2),
    );
    this.addHearthHeat(isGolden ? 20 : 8);
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_SERVE_COMBO', combo: isGolden ? 4 : 2 });
    this.eventQueue.push({ type: 'HAPTIC', kind: isGolden ? 'medium' : 'light' });
    this.eventQueue.push({
      type: 'FLY_RESTOCK',
      spriteKey: isKib ? 'food_kibbeh' : 'food_fries',
      fromGridX: fryer.x,
      fromGridY: fryer.y,
      fromScreenX: 282,
      fromScreenY: 495,
      tray: targetTray,
      isGolden,
    });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'middle',
      x: 282,
      y: 435,
      text: isGolden ? (isKib ? '金脆炸克比 +4!' : '黄金脆薯提篮 +4!') : '惊险提篮防糊 +4!',
      color: isGolden ? 0xfde047 : 0x86efac,
    });
  }

  /** V7 Option A Bay 3: Direct tap on close-up Cast-Iron Panini Press (load wrap / pop golden lid / extinguish / early-level prep). */
  private handleBayTapGrill(): void {
    if (this.state.bayHazard?.bayIndex === 2) {
      this.handleBayClearHazard();
      return;
    }
    const grill = Array.from(this.state.stations.values()).find((s) => s.type === 'GRILL');
    if (!grill) {
      // On 1-1..1-3 before Panini Grill unlocks: Bay 3 is the Fresh Condiment & Sauce Prep Station!
      this.state.workbench.trays.pickle = Math.min(TRAY_MAX.pickle, this.state.workbench.trays.pickle + 5);
      this.state.workbench.freshTrays.pickle = Math.min(TRAY_MAX.pickle, this.state.workbench.freshTrays.pickle + 4);
      this.state.workbench.trays.mayo = Math.min(TRAY_MAX.mayo, this.state.workbench.trays.mayo + 8);
      this.state.workbench.freshTrays.mayo = Math.min(TRAY_MAX.mayo, this.state.workbench.freshTrays.mayo + 6);
      this.addHearthHeat(10);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_SAUCE_SQUIRT' });
      this.eventQueue.push({
        type: 'FLY_RESTOCK',
        spriteKey: 'food_pickle',
        fromGridX: 0,
        fromGridY: 0,
        fromScreenX: 466,
        fromScreenY: 495,
        tray: 'pickle',
        isGolden: true,
      });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 466,
        y: 440,
        text: '鲜料补货 · 酸黄瓜与白酱满格!',
        color: 0x86efac,
      });
      return;
    }

    if (grill.onFire || grill.state === 'BURNED_ON_FIRE' || grill.state === 'EXTINGUISHED_CHAR') {
      grill.onFire = false;
      grill.state = 'IDLE';
      grill.item = null;
      grill.progress = 0;
      grill.overcookTimer = 0;
      grill.fireSpreadTimer = 0;
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_FOAM_EXTINGUISH' });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 466,
        y: 440,
        text: '泡沫扑灭压烤机!',
        color: 0x86efac,
      });
      return;
    }

    if (grill.state === 'IDLE' || !grill.item?.wrap) {
      if (this.state.workbench.activeWrap && this.state.workbench.activeWrap.bitmask !== 0) {
        this.handleSendWrapToGrill(-1);
      } else if (this.state.workbench.stagingSlots[0] && !this.state.workbench.stagingSlots[0].grilled) {
        this.handleSendWrapToGrill(0);
      } else {
        this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
        this.eventQueue.push({
          type: 'FLOATING_TEXT',
          zone: 'middle',
          x: 466,
          y: 440,
          text: '先在下方卷饼垫抓料再点此压烤!',
          color: 0xfde047,
        });
      }
      return;
    }

    this.handlePullGrill();
  }

  /** V7 Option A Bay 4: Direct tap on Hammered Copper Drink Tap & Lentil Soup Pot (or Hearth Bellows on 1-1/1-2). */
  private handleBayTapDrinkSoup(
    targetSide?: 'orange_juice' | 'cola' | 'soup' | 'basbousa',
  ): void {
    if (this.state.bayHazard?.bayIndex === 3) {
      this.handleBayClearHazard();
      return;
    }
    const scope = computeActiveWorkbenchScope(this.catalog, this.unlockedRecipes, this.mods);
    const bay4Sides = scope.sideTrays.filter(
      (s): s is 'orange_juice' | 'cola' | 'soup' | 'basbousa' =>
        s === 'orange_juice' || s === 'cola' || s === 'soup' || s === 'basbousa',
    );
    if (bay4Sides.length === 0) {
      // On 1-1 & 1-2: Bay 4 is the Charcoal Hearth Bellows boosting Hearth Fever!
      this.addHearthHeat(18);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_GRILL_PRESS' });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 650,
        y: 440,
        text: '鼓风旺火 · 炉温 +18%!',
        color: 0xfde047,
      });
      return;
    }

    const trayFor = (s: 'orange_juice' | 'cola' | 'soup' | 'basbousa'): keyof WorkbenchTrays =>
      s === 'orange_juice' ? 'orangeJuice' : s;

    // Pick requested side, else lowest-stock unlocked side (prioritizing sides ordered by waiting customers!)
    let chosen = targetSide && bay4Sides.includes(targetSide) ? targetSide : bay4Sides[0]!;
    if (!targetSide) {
      let bestScore = Infinity;
      for (const s of bay4Sides) {
        const tk = trayFor(s);
        const stock = this.state.workbench.trays[tk];
        const ordered = this.state.customers.some(
          (c) => c && c.phase === 'WAITING' && c.items.some((it) => it.kind === s && !it.fulfilled),
        );
        const sc = stock - (ordered ? 3 : 0);
        if (sc < bestScore) {
          bestScore = sc;
          chosen = s;
        }
      }
    }

    const soda = Array.from(this.state.stations.values()).find((s) => s.type === 'SODA_MACHINE');
    if (soda && soda.state === 'PROCESSING') {
      // Tapping again while pouring boosts pour speed cleanly!
      soda.progress = Math.min(1, soda.progress + 0.45);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_SINK_WASH' });
      return;
    }

    const tk = trayFor(chosen);
    const amount = chosen === 'orange_juice' ? 3 : chosen === 'basbousa' ? 3 : chosen === 'soup' ? 2 : 2;
    const sprite =
      chosen === 'orange_juice'
        ? 'food_orange_juice'
        : chosen === 'cola'
          ? 'food_cola'
          : chosen === 'basbousa'
            ? 'food_basbousa'
            : 'food_soup_bowl';

    if (soda && chosen === 'cola' && !this.mods.colaAutoCup) {
      soda.state = 'PROCESSING';
      soda.progress = 0;
      soda.cookDuration = 1.25;
      soda.item = { kind: 'COLA_FULL' };
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_SINK_WASH' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 650,
        y: 440,
        text: '紫铜龙头现打冰可乐…',
        color: 0xfde047,
      });
      return;
    }

    this.state.workbench.trays[tk] = Math.min(TRAY_MAX[tk], this.state.workbench.trays[tk] + amount);
    this.state.workbench.freshTrays[tk] = Math.min(
      TRAY_MAX[tk],
      this.state.workbench.freshTrays[tk] + amount,
    );
    this.addHearthHeat(8);
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_SINK_WASH' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
    this.eventQueue.push({
      type: 'FLY_RESTOCK',
      spriteKey: sprite,
      fromGridX: 0,
      fromGridY: 0,
      fromScreenX: 650,
      fromScreenY: 495,
      tray: tk,
      isGolden: true,
    });
    const labelMap: Record<typeof chosen, string> = {
      orange_juice: '冰橙汁冷柜补货 +3!',
      cola: '现打冰可乐 +2!',
      soup: '香料扁豆热汤盛满 +2!',
      basbousa: '巴斯布萨甜点出炉 +3!',
    };
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'middle',
      x: 650,
      y: 440,
      text: labelMap[chosen],
      color: 0x86efac,
    });
  }

  /** V7 Option A Center Pillar Extinguisher: 1-tap foam spray across all burning stations & volcanic sparks! */
  private handleBayExtinguishAll(): void {
    let extinguished = 0;
    for (const st of this.state.stations.values()) {
      if (st.onFire || st.state === 'BURNED_ON_FIRE' || st.state === 'EXTINGUISHED_CHAR') {
        st.onFire = false;
        st.state = 'IDLE';
        st.item = null;
        st.progress = 0;
        st.overcookTimer = 0;
        st.fireSpreadTimer = 0;
        st.extinguishProgress = 0;
        extinguished += 1;
      }
    }
    if (this.state.bayHazard?.kind === 'VOLCANO_SPARK') {
      this.state.bayHazard = null;
      extinguished += 1;
    }
    if (extinguished > 0) {
      this.addHearthHeat(12);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_FOAM_EXTINGUISH' });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'heavy' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 375,
        y: 410,
        text: '泡沫灭火器全灶扑灭!',
        color: 0x86efac,
      });
    } else {
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_TOGGLE' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 375,
        y: 410,
        text: '灭火器待命中（起火时点此一键喷灭）',
        color: 0xf4e6d2,
      });
    }
  }

  /** V7 Option A First-Person Chapter Bay Hazard interaction (bonk Wharf Rat, flick Volcano Spark, unlatch Truck Shutter). */
  private handleBayClearHazard(): void {
    const hz = this.state.bayHazard;
    if (!hz) return;
    hz.tapsLeft -= 1;
    const bayX = [98, 282, 466, 650][hz.bayIndex]!;
    if (hz.tapsLeft > 0) {
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_CHOP_WOOD' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: bayX,
        y: 420,
        text: `再点 ${hz.tapsLeft} 下解除!`,
        color: 0xfde047,
      });
      return;
    }

    this.state.bayHazard = null;
    if (hz.kind === 'WHARF_RAT') {
      this.state.collectedGold += 10;
      this.state.score += 10;
      this.state.bountyGold += 10;
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: bayX,
        y: 420,
        text: '拍飞偷菜鼠！赏金 +10',
        color: 0x86efac,
      });
    } else if (hz.kind === 'VOLCANO_SPARK') {
      this.addHearthHeat(15);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_FOAM_EXTINGUISH' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: bayX,
        y: 420,
        text: '拍灭火山火星！炉温 +15%',
        color: 0xfde047,
      });
    } else {
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: bayX,
        y: 420,
        text: '拉开餐车卷帘门！',
        color: 0x86efac,
      });
    }
  }

  /** V7 ticks SODA_MACHINE auto-completion & Ch2/Ch3/Ch4 first-person bay hazards. */
  private tickFirstPersonBayFlow(dt: number): void {
    const st = this.state;

    // 1. Auto-deliver finished SODA_MACHINE pour straight into right side-dish tray!
    for (const s of st.stations.values()) {
      if (s.type === 'SODA_MACHINE' && s.state === 'READY' && s.item?.kind === 'COLA_FULL') {
        s.state = 'IDLE';
        s.item = null;
        s.progress = 0;
        st.workbench.trays.cola = Math.min(TRAY_MAX.cola, st.workbench.trays.cola + 2);
        st.workbench.freshTrays.cola = Math.min(TRAY_MAX.cola, st.workbench.freshTrays.cola + 2);
        this.eventQueue.push({ type: 'SFX', cue: 'SFX_SERVE_COMBO', combo: 2 });
        this.eventQueue.push({
          type: 'FLY_RESTOCK',
          spriteKey: 'food_cola',
          fromGridX: s.x,
          fromGridY: s.y,
          fromScreenX: 650,
          fromScreenY: 495,
          tray: 'cola',
          isGolden: true,
        });
      }
    }

    // 2. First-Person Chapter Hazards on Bay 1..4 (Ch2 Truck Shutter, Ch3 Wharf Rat, Ch4 Volcano Spark)
    if (st.chapter >= 2 && st.elapsedSec >= 10) {
      if (st.bayHazard) {
        st.bayHazard.timer -= dt;
        if (st.bayHazard.timer <= 0) {
          const expired = st.bayHazard;
          st.bayHazard = null;
          const bayX = [98, 282, 466, 650][expired.bayIndex]!;
          if (expired.kind === 'WHARF_RAT') {
            const victimTray: keyof WorkbenchTrays =
              expired.bayIndex === 0 ? 'meat' : expired.bayIndex === 1 ? 'fries' : 'pickle';
            st.workbench.trays[victimTray] = Math.max(0, st.workbench.trays[victimTray] - 2);
            this.eventQueue.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
            this.eventQueue.push({
              type: 'FLOATING_TEXT',
              zone: 'middle',
              x: bayX,
              y: 430,
              text: '偷菜鼠叼走了 2 份料!',
              color: 0xfca5a5,
            });
          } else if (expired.kind === 'VOLCANO_SPARK') {
            const targetType = expired.bayIndex === 1 ? 'FRYER' : 'GRILL';
            const targetSt = Array.from(st.stations.values()).find((s) => s.type === targetType);
            if (targetSt && !targetSt.onFire) {
              targetSt.onFire = true;
              targetSt.state = 'BURNED_ON_FIRE';
              this.eventQueue.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });
              this.eventQueue.push({
                type: 'FLOATING_TEXT',
                zone: 'middle',
                x: bayX,
                y: 430,
                text: '火星引燃灶台！点灭火器喷灭!',
                color: 0xfca5a5,
              });
            }
          }
        }
      } else {
        const period = st.chapter === 2 ? 19 : st.chapter === 3 ? 17 : 16;
        const prevSlot = Math.floor(st.elapsedSec / period);
        const nextSlot = Math.floor((st.elapsedSec + dt) / period);
        if (nextSlot > prevSlot) {
          const bayIndex = (
            st.chapter === 4
              ? Math.floor(this.rng.next() * 2) + 1
              : Math.floor(this.rng.next() * 3)
          ) as 0 | 1 | 2 | 3;
          st.bayHazard =
            st.chapter === 2
              ? { kind: 'TRUCK_SHUTTER', bayIndex, timer: 4.5, maxTimer: 4.5, tapsLeft: 2 }
              : st.chapter === 3
                ? { kind: 'WHARF_RAT', bayIndex, timer: 4.0, maxTimer: 4.0, tapsLeft: 1 }
                : { kind: 'VOLCANO_SPARK', bayIndex, timer: 3.6, maxTimer: 3.6, tapsLeft: 1 };
          this.eventQueue.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });
        }
      }
    }
  }

  /** V6 Brass Sear Dial: pulls active searing wrap from Cast-Iron Panini Press (`黄金焦脆 +35%` sweet spot!). */
  private handlePullGrill(): void {
    let grill: StationRuntime | null = null;
    for (const s of this.state.stations.values()) {
      if (s.type === 'GRILL' && s.item?.wrap && !s.onFire) {
        grill = s;
        break;
      }
    }
    if (!grill || !grill.item?.wrap) {
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
      return;
    }

    const wrap = grill.item.wrap;
    const isGoldenWindow =
      (grill.state === 'PROCESSING' && grill.progress >= 0.72) ||
      (grill.state === 'READY' && grill.overcookTimer < 2.6);
    const isEarly = grill.state === 'PROCESSING' && grill.progress < 0.72;

    if (isEarly && grill.progress < 0.35) {
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 466,
        y: 420,
        text: '还在升温中，等指针进金区再起锅！',
        color: 0xfde047,
      });
      return;
    }

    wrap.grilled = true;
    wrap.goldenCrisp = isGoldenWindow;
    if (isGoldenWindow) {
      wrap.freshCount += 1;
    }

    if (!returnGrilledWrapToWorkbench(this.state, wrap, this.mods.wrapAutoPackage, this.eventQueue)) {
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'lower',
        x: 100,
        y: 1200,
        text: '出炉架已满！先轻点飞送已烤好的卷',
        color: 0xfca5a5,
      });
      return;
    }

    grill.item = null;
    grill.state = 'IDLE';
    grill.progress = 0;
    grill.overcookTimer = 0;
    grill.startedByBrigade = false;

    if (isGoldenWindow) {
      this.addHearthHeat(20);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_SERVE_COMBO', combo: 4 });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 466,
        y: 420,
        text: '黄金焦脆卡秒出炉！售价 +35%!',
        color: 0xfde047,
      });
    } else if (isEarly) {
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_GRILL_PRESS' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 466,
        y: 420,
        text: '提前起锅（欠火候无焦香溢价）',
        color: 0xf4e6d2,
      });
    } else {
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_GRILL_PRESS' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 466,
        y: 420,
        text: '惊险救出烤卷！下次趁金区起锅',
        color: 0xfca5a5,
      });
    }
    this.updateNearThumbPrompt();
  }

  private handleDash(actor: ActorState, dirX: number, dirY: number): void {
    if (actor.dashCooldown > 0 || actor.respawnTimer > 0) return;
    const len = Math.hypot(dirX, dirY);
    if (len < 0.05) return;
    actor.dashDirX = dirX / len;
    actor.dashDirY = dirY / len;
    actor.dashTimer = 0.22;
    actor.dashCooldown = 1.2;
    actor.path = [];
    this.faceToward(actor, actor.x + dirX, actor.y + dirY);
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_DASH_ZIP' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
  }

  private handleJoystickMove(actor: ActorState, dx: number, dy: number): void {
    if (actor.respawnTimer > 0) return;
    actor.path = [];
    actor.pendingInteractTarget = null;
    const len = Math.hypot(dx, dy);
    if (len > 0.05) {
      actor.vx = dx / Math.max(1, len);
      actor.vy = dy / Math.max(1, len);
      this.faceToward(actor, actor.x + dx, actor.y + dy);
    } else {
      actor.vx = 0;
      actor.vy = 0;
    }
  }

  private handleActionButton(actor: ActorState): void {
    const dirOffsets: Record<ActorState['facing'], [number, number]> = {
      N: [0, -1],
      S: [0, 1],
      E: [1, 0],
      W: [-1, 0],
    };
    const [dx, dy] = dirOffsets[actor.facing];
    const gx = Math.round(actor.x);
    const gy = Math.round(actor.y);
    const front = getStationAt(this.state, gx + dx, gy + dy);
    if (front) {
      interactWithStation(this.state, actor, front, this.mods, this.eventQueue);
      return;
    }
    // Fallback: any orthogonally adjacent station
    for (const [ox, oy] of [
      [0, -1],
      [0, 1],
      [1, 0],
      [-1, 0],
    ] as const) {
      const st = getStationAt(this.state, gx + ox, gy + oy);
      if (st && interactWithStation(this.state, actor, st, this.mods, this.eventQueue)) {
        return;
      }
    }
  }

  private handleThrowRaw(actor: ActorState, targetX: number, targetY: number): void {
    if (!actor.holding) return;
    if (!RAW_THROWABLE_KINDS.has(actor.holding.kind)) {
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: actor.x,
        y: actor.y,
        text: '熟食/餐具不能抛投！',
        color: 0xfca5a5,
      });
      return;
    }

    const tx = Math.max(0, Math.min(this.state.cols - 1, Math.round(targetX)));
    const ty = Math.max(0, Math.min(this.state.rows - 1, Math.round(targetY)));
    const dist = Math.hypot(tx - actor.x, ty - actor.y);
    if (dist < 0.5) return;

    this.state.projectiles.push({
      id: nextProjectileId++,
      item: actor.holding,
      fromX: actor.x,
      fromY: actor.y,
      toX: tx,
      toY: ty,
      elapsed: 0,
      duration: Math.max(0.24, Math.min(0.65, dist * 0.11)),
      throwerId: actor.id,
    });
    actor.holding = null;
    this.faceToward(actor, tx, ty);
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_THROW_WHOOSH' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
  }

  private stepProjectiles(dt: number): void {
    const projs = this.state.projectiles;
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i]!;
      p.elapsed += dt;
      if (p.elapsed < p.duration) continue;
      projs.splice(i, 1);

      // 1. Direct bullseye into a compatible target station (Sink W for dirty bowl, idle Fryer F, idle Chop C, idle Soup U, empty Spit S, Pass P)
      const st = getStationAt(this.state, p.toX, p.toY);
      if (st && !st.onFire) {
        if (st.type === 'PASS' && depositCarryIntoPass(this.state, p.item, this.mods, this.eventQueue, st)) {
          continue;
        }
        if (st.type === 'SINK' && p.item.kind === 'DIRTY_BOWL') {
          st.dirtyBowlsWaiting += 1;
          this.eventQueue.push({ type: 'SFX', cue: 'SFX_SINK_WASH' });
          continue;
        }
        if (st.type === 'SPIT' && st.spitPortions <= 0 && p.item.kind === 'RAW_MEAT_CONE') {
          st.spitPortions = st.spitMaxPortions;
          continue;
        }
        if (
          st.type === 'CHOP' &&
          st.state === 'IDLE' &&
          !st.item &&
          (p.item.kind === 'RAW_POTATO' || p.item.kind === 'RAW_TOMATO_ONION' || p.item.kind === 'RAW_CHEESE')
        ) {
          st.item = p.item;
          st.state = 'PROCESSING';
          st.progress = 0;
          st.cookDuration =
            p.item.kind === 'RAW_CHEESE' || p.item.kind === 'RAW_TOMATO_ONION'
              ? Math.min(1.5, this.mods.chopDuration)
              : this.mods.chopDuration;
          continue;
        }
        if (
          st.type === 'FRYER' &&
          st.state === 'IDLE' &&
          !st.item &&
          (p.item.kind === 'CHOPPED_POTATO' || p.item.kind === 'RAW_KIBBEH')
        ) {
          st.item = p.item;
          st.state = 'PROCESSING';
          st.progress = 0;
          st.overcookTimer = 0;
          st.startedByBrigade = true;
          st.cookDuration =
            p.item.kind === 'RAW_KIBBEH'
              ? Math.max(2.2, this.mods.fryDuration * 0.7)
              : this.mods.fryDuration;
          this.eventQueue.push({ type: 'SFX', cue: 'SFX_FRY_SIZZLE' });
          continue;
        }
        if (st.type === 'SOUP_POT' && st.state === 'IDLE') {
          if (p.item.kind === 'LENTIL_PACK' && !st.soupHasLentil) {
            st.soupHasLentil = true;
            if (st.soupHasVeg) {
              st.state = 'PROCESSING';
              st.progress = 0;
              st.overcookTimer = 0;
              st.cookDuration = this.mods.soupCookDuration;
              st.soupServingsLeft = 3;
            }
            continue;
          }
          if (p.item.kind === 'CHOPPED_TOMATO_ONION' && !st.soupHasVeg) {
            st.soupHasVeg = true;
            if (st.soupHasLentil) {
              st.state = 'PROCESSING';
              st.progress = 0;
              st.overcookTimer = 0;
              st.cookDuration = this.mods.soupCookDuration;
              st.soupServingsLeft = 3;
            }
            continue;
          }
        }
      }

      // 2. Check if teammate/Old Man catches it within 1.35 tiles!
      const receiverId = p.throwerId === 'P1' ? 'AI_OR_P2' : 'P1';
      const receiver = this.state.actors[receiverId];
      if (
        receiver.x >= 0 &&
        !receiver.holding &&
        Math.hypot(receiver.x - p.toX, receiver.y - p.toY) <= 1.35
      ) {
        receiver.holding = p.item;
        this.eventQueue.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP' });
        this.eventQueue.push({
          type: 'FLOATING_TEXT',
          zone: 'middle',
          x: receiver.x,
          y: receiver.y,
          text: '漂亮接球！',
          color: 0x86efac,
        });
        continue;
      }

      // 3. Fallback landing on empty counter or conveyor
      if (st && !st.onFire && (st.type === 'COUNTER' || st.type.startsWith('CONVEYOR')) && !st.item) {
        st.item = p.item;
        continue;
      }

      // 3. Shattered dirty bowl penalty & 3.0s respawn anti-deadlock invariant!
      if (p.item.kind === 'DIRTY_BOWL') {
        this.state.score = Math.max(0, this.state.score - 15);
        this.state.pendingBowlRespawns.push(3.0);
        this.eventQueue.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
        this.eventQueue.push({
          type: 'FLOATING_TEXT',
          zone: 'middle',
          x: p.toX,
          y: p.toY,
          text: '摔碎汤碗 -15 (3s重生)',
          color: 0xfca5a5,
        });
        continue;
      }

      // 4. Otherwise bounced off / fell into chasm harmlessly (raw crates are infinite!)
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_CHOP_WOOD' });
    }
  }

  private handleSwapActor(): void {
    const st = this.state;
    if (st.mode === 'coop_2p' || st.actors.AI_OR_P2.x < 0) return;

    const nextId = st.activeControlledId === 'P1' ? 'AI_OR_P2' : 'P1';
    st.actors[st.activeControlledId].isControlledByPlayer = false;
    st.actors[nextId].isControlledByPlayer = true;
    st.activeControlledId = nextId;
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_DASH_ZIP' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
  }

  /** V8 L1.1 Active Flatbread Slap & 8-Stack Wooden Paddle Replenishment. */
  private handleWorkbenchTapMat(): void {
    const wb = this.state.workbench;
    if (wb.activeWrap) {
      if (wb.trays.tortilla <= 0) {
        wb.trays.tortilla = 8;
        this.eventQueue.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP', combo: 2 });
        this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
        this.eventQueue.push({
          type: 'FLOATING_TEXT',
          zone: 'lower',
          x: 108,
          y: 1030,
          text: '新叠热面饼 +8!',
          color: 0x86efac,
        });
      }
      return;
    }
    if (wb.trays.tortilla <= 0) {
      wb.trays.tortilla = 8;
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'lower',
        x: 108,
        y: 1030,
        text: '新叠热面饼 +8!',
        color: 0x86efac,
      });
    }
    wb.trays.tortilla = Math.max(0, wb.trays.tortilla - 1);
    wb.activeWrap = createFreshWrap();
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP', combo: 1 });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
  }

  private handleWorkbenchTapTray(tray: keyof WorkbenchTrays): void {
    const wb = this.state.workbench;
    const trays = wb.trays;
    const fresh = wb.freshTrays;

    if (tray === 'tortilla') {
      this.handleWorkbenchTapMat();
      return;
    }

    const bitMap: Partial<Record<keyof WorkbenchTrays, WrapBit>> = {
      meat: WrapBit.MEAT_1X,
      pickle: WrapBit.PICKLE,
      mayo: WrapBit.MAYO,
      fries: WrapBit.FRIES,
      tomatoOnion: WrapBit.TOMATO_ONION,
      cheese: WrapBit.CHEESE,
      pomegranate: WrapBit.POMEGRANATE,
      harissa: WrapBit.HARISSA,
    };
    const bit = bitMap[tray];
    if (!bit) return;

    const isInfiniteSauce = tray === 'pomegranate' && this.mods.pomegranateInfinite;
    const isSauceTray = tray === 'mayo' || tray === 'pomegranate' || tray === 'harissa';

    // V8 L1.3: Empty bowls/bottles can be prepped even while mat is empty, using tactile 3-chop / 2-pump rituals!
    if (!isInfiniteSauce && trays[tray] <= 0) {
      if (tray === 'meat') {
        this.handleQuickShaveSpit();
        return;
      }
      if (tray === 'fries') {
        this.handleBayTapFryer(false);
        return;
      }
      if (tray === 'pickle' || tray === 'tomatoOnion' || tray === 'cheese') {
        this.handleChopPrepTray(tray, false);
        return;
      }
      if (isSauceTray) {
        const neededPumps = this.mods.toppingTapsNeeded <= 1 ? 1 : 2;
        if (this.state.saucePumpTarget !== tray) {
          this.state.saucePumpTarget = tray;
          this.state.saucePumpCount = 0;
        }
        this.state.saucePumpCount += 1;
        if (this.state.saucePumpCount < neededPumps) {
          this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_TOGGLE' });
          this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
          this.eventQueue.push({
            type: 'FLOATING_TEXT',
            zone: 'lower',
            x: 375,
            y: 830,
            text: `咕噜! 摇瓶补酱 ${this.state.saucePumpCount}/${neededPumps} (再点补满)`,
            color: 0xfef08a,
          });
          return;
        }
        this.state.saucePumpCount = 0;
        this.state.saucePumpTarget = null;
        const refillAmt = 10;
        trays[tray] = Math.min(TRAY_MAX[tray], refillAmt);
        fresh[tray] = Math.min(TRAY_MAX[tray], 6);
        this.eventQueue.push({ type: 'SFX', cue: 'SFX_SAUCE_SQUIRT' });
        this.eventQueue.push({
          type: 'FLY_RESTOCK',
          spriteKey:
            tray === 'pomegranate'
              ? 'food_pomegranate'
              : tray === 'harissa'
                ? 'food_harissa'
                : 'food_mayo',
          fromGridX: 0,
          fromGridY: 0,
          fromScreenX: 375,
          fromScreenY: 836,
          tray,
          isGolden: true,
        });
        this.eventQueue.push({
          type: 'FLOATING_TEXT',
          zone: 'lower',
          x: 375,
          y: 830,
          text: `酱瓶摇满 +${refillAmt}!`,
          color: 0x86efac,
        });
        // If no wrap is open yet (e.g., player refilled between orders), stop cleanly after refilling
        if (!wb.activeWrap && !(this.mods.autoTortilla || this.state.hearthFeverTimer > 0)) {
          return;
        }
      }
    }

    // V8 L1.1 Active Flatbread Slap Gate: only UPG_WRAP_01 (autoTortilla) or Hearth Fever auto-lays flatbread!
    if (!wb.activeWrap) {
      if (this.mods.autoTortilla || this.state.hearthFeverTimer > 0) {
        this.handleWorkbenchTapMat();
      } else {
        this.emitEmptyTray('tortilla');
        this.eventQueue.push({
          type: 'FLOATING_TEXT',
          zone: 'lower',
          x: 245,
          y: 1030,
          text: '请先拍左下面饼（或点空垫）铺饼!',
          color: 0xfde047,
        });
        return;
      }
    }

    const wrap = wb.activeWrap;
    if (!wrap || wrap.rolled) return;

    const res = addIngredientToWrap(wrap, bit);
    if (!res.changed) return;

    if (!isInfiniteSauce) {
      trays[tray] = Math.max(0, trays[tray] - 1);
    }
    if (fresh[tray] > 0 || isInfiniteSauce) {
      if (!isInfiniteSauce) fresh[tray] -= 1;
      wrap.freshCount += 1;
    }

    // Proactively nudge helper when a bowl drops to last portion (<= 1)
    if (!isInfiniteSauce && trays[tray] <= 1) {
      this.state.priorityRestockTray = tray;
      this.state.priorityRestockTimer = 10.0;
    }

    const isSauce = tray === 'mayo' || tray === 'pomegranate' || tray === 'harissa';
    this.eventQueue.push({
      type: 'SFX',
      cue: isSauce ? 'SFX_SAUCE_SQUIRT' : 'SFX_TORTILLA_SLAP',
      combo: wrap.freshCount > 0 ? 3 : 2,
    });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
  }

  /** Step 16: Squeeze sauce bottle horizontal Z-drizzle (or tap) over open flatbread! */
  private handleWorkbenchDrizzleSauce(tray: 'mayo' | 'pomegranate' | 'harissa'): void {
    this.handleWorkbenchTapTray(tray);
  }

  private emitEmptyTray(tray: keyof WorkbenchTrays): void {
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
    this.eventQueue.push({
      type: 'EMPTY_TRAY_HINT',
      tray,
      sourceType: TRAY_SOURCE_STATION[tray],
    });
  }

  /** V5.1 Step 17: 1 upward swipe smoothly rolls AND tucks into the red-white striped paper sleeve in ONE gesture! */
  private handleWorkbenchSwipeRoll(): void {
    const wrap = this.state.workbench.activeWrap;
    if (!wrap || !wrap.tortillaLaid || wrap.rolled) return;
    wrap.rolled = true;
    wrap.packaged = true;
    wrap.rollAnimTimer = 0.16;
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_WRAP_ROLL_SWOOSH' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
  }

  private handleWorkbenchPackage(slotIndex: -1 | 0 | 1): void {
    const wrap = this.getWrapFromSource(slotIndex);
    if (!wrap || !wrap.rolled || wrap.packaged) return;
    wrap.packaged = true;
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_WRAP_ROLL_SWOOSH' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
  }

  private handleSendWrapToGrill(slotIndex: -1 | 0 | 1): void {
    const wrap = this.getWrapFromSource(slotIndex);
    if (!wrap || wrap.grilled || wrap.burned || wrap.bitmask === 0) {
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'lower',
        x: 640,
        y: 920,
        text: '先往面饼里加料再压烤！',
        color: 0xfde047,
      });
      return;
    }
    // Auto-roll open wrap cleanly when player taps dedicated [压烤铁板槽] button!
    if (!wrap.rolled) {
      wrap.rolled = true;
    }
    wrap.packaged = false;

    // Find an idle Grill G on the kitchen map
    let idleGrill: StationRuntime | null = null;
    for (const st of this.state.stations.values()) {
      if (st.type === 'GRILL' && st.state === 'IDLE' && !st.item && !st.onFire) {
        idleGrill = st;
        break;
      }
    }
    if (!idleGrill) {
      wrap.packaged = true;
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'lower',
        x: 640,
        y: 920,
        text: '压烤铁板正忙，请稍候！',
        color: 0xfca5a5,
      });
      return;
    }

    this.clearWrapFromSource(slotIndex);
    idleGrill.item = { kind: 'WRAP_ITEM', wrap };
    idleGrill.state = 'PROCESSING';
    idleGrill.progress = 0;
    idleGrill.overcookTimer = 0;
    idleGrill.startedByBrigade = true;
    idleGrill.cookDuration = Math.min(2.6, this.mods.grillDuration);

    if ((this.mods.autoTortilla || this.state.hearthFeverTimer > 0) && !this.state.workbench.activeWrap) {
      this.handleWorkbenchTapMat();
    }

    this.eventQueue.push({ type: 'SFX', cue: 'SFX_GRILL_PRESS' });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'middle',
      x: idleGrill.x,
      y: idleGrill.y,
      text: '焦香压烤中…主垫已空出！',
      color: 0xfde047,
    });
  }

  private handleFeedWrapToOldMan(slotIndex: -1 | 0 | 1): void {
    const wrap = this.getWrapFromSource(slotIndex);
    if (!wrap) return;
    this.clearWrapFromSource(slotIndex);
    // V6 Waste Accounting: discarding a ruined/mistake wrap to Old Man costs -6 gold in ingredient waste,
    // creating a real tactical trade-off for his 10s whirlwind buff!
    this.state.wasteCount += 1;
    this.state.wastePenaltyGold += 6;
    this.state.collectedGold = Math.max(0, this.state.collectedGold - 6);
    this.state.score = Math.max(0, this.state.score - 6);
    grantOldManSnackBuff(this.state.actors.AI_OR_P2, this.eventQueue, this.state, this.mods);
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'lower',
      x: 130,
      y: 880,
      text: '废饼喂老头（损耗 -6币 · 换12s旋风!）',
      color: 0xfca5a5,
    });
    if ((this.mods.autoTortilla || this.state.hearthFeverTimer > 0) && !this.state.workbench.activeWrap) {
      this.handleWorkbenchTapMat();
    }
  }

  private getWrapFromSource(slotIndex: -1 | 0 | 1): WrapState | null {
    if (slotIndex === -1) return this.state.workbench.activeWrap;
    return this.state.workbench.stagingSlots[slotIndex];
  }

  private clearWrapFromSource(slotIndex: -1 | 0 | 1): void {
    if (slotIndex === -1) this.state.workbench.activeWrap = null;
    else this.state.workbench.stagingSlots[slotIndex] = null;
  }

  private handleServeWrap(
    customerSlot: number,
    wrapSource: 'active' | 'staging0' | 'staging1',
  ): void {
    const cust = this.state.customers[customerSlot];
    if (!cust || cust.phase !== 'WAITING') return;

    const slotIdx: -1 | 0 | 1 =
      wrapSource === 'active' ? -1 : wrapSource === 'staging0' ? 0 : 1;
    const wrap = this.getWrapFromSource(slotIdx);
    if (!wrap) return;

    // V5.1: Rolled wraps are automatically sleeved in red-white paper bags in 1 step!
    if (wrap.rolled && !wrap.packaged) {
      wrap.packaged = true;
    }

    const wrapOrder = cust.items.find((it) => it.kind === 'wrap' && !it.fulfilled);
    if (!wrapOrder) {
      this.eventQueue.push({
        type: 'DELIVERY_REJECTED',
        customerSlot,
        reason: '这位客人不需要卷饼！',
      });
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
      return;
    }

    const evalRes = evaluateWrapDelivery(wrap, wrapOrder, cust.strictAccuracy);
    if (evalRes.verdict === 'rejected') {
      cust.patience = Math.max(0, cust.patience - cust.maxPatience * 0.2);
      this.eventQueue.push({
        type: 'DELIVERY_REJECTED',
        customerSlot,
        reason: evalRes.reason ?? '出品不符！',
      });
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });
      return;
    }

    // Accepted! Emit parabolic wrap flight arc straight into customer card + auto-sweep slot coins!
    this.clearWrapFromSource(slotIdx);
    this.eventQueue.push({
      type: 'FLY_SERVE',
      spriteKey: 'food_wrap_sleeved',
      fromX: slotIdx === -1 ? 375 : 100,
      fromY: slotIdx === -1 ? 1140 : 1220,
      customerSlot,
    });
    this.fulfillOrderItem(
      cust,
      wrapOrder,
      evalRes.verdict === 'perfect',
      wrap.freshCount,
      Boolean(wrap.goldenCrisp),
    );
    this.collectSlotCoins(customerSlot);

    if (slotIdx === -1 && (this.mods.autoTortilla || this.state.hearthFeverTimer > 0)) {
      this.handleWorkbenchTapMat();
    }
  }

  /**
   * V5.1 1-Tap / Short-Flick Instant Auto-Serve:
   * Launches sleeved wrap along a parabolic arc straight to the best golden-highlighted matching customer!
   */
  private handleAutoServeWrap(wrapSource: 'active' | 'staging0' | 'staging1'): void {
    const slotIdx: -1 | 0 | 1 =
      wrapSource === 'active' ? -1 : wrapSource === 'staging0' ? 0 : 1;
    const wrap = this.getWrapFromSource(slotIdx);
    if (!wrap || !wrap.rolled || wrap.burned) return;
    wrap.packaged = true;

    const match = findMatchingCustomerSlots(this.state.customers, wrap);
    if (match.bestServeSlot !== null) {
      this.handleServeWrap(match.bestServeSlot, wrapSource);
      return;
    }

    // Smart grill guard: if matching customer wants it grilled, guide player gently to dedicated [压烤铁板槽]!
    if (!wrap.grilled) {
      const grilledProbe = { ...wrap, grilled: true };
      const grillMatch = findMatchingCustomerSlots(this.state.customers, grilledProbe);
      if (grillMatch.bestServeSlot !== null) {
        this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
        this.eventQueue.push({
          type: 'FLOATING_TEXT',
          zone: 'lower',
          x: 640,
          y: 920,
          text: '客人要焦香烤卷！点右侧【压烤铁板槽】',
          color: 0xfde047,
        });
        return;
      }
    }

    this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'lower',
      x: 375,
      y: 1120,
      text: '客单不符！点卷饼垫左下【喂老头】或直接点老头重做',
      color: 0xfca5a5,
    });
  }

  private handleServeSide(
    customerSlot: number,
    side: 'fries' | 'orange_juice' | 'cola' | 'kibbeh' | 'basbousa' | 'soup',
  ): void {
    const cust = this.state.customers[customerSlot];
    if (!cust || cust.phase !== 'WAITING') return;

    const trayMap: Record<typeof side, keyof WorkbenchTrays> = {
      fries: 'fries',
      orange_juice: 'orangeJuice',
      cola: 'cola',
      kibbeh: 'kibbeh',
      basbousa: 'basbousa',
      soup: 'soup',
    };
    const spriteMap: Record<typeof side, string> = {
      fries: 'food_fries',
      orange_juice: 'food_orange_juice',
      cola: 'food_cola',
      kibbeh: 'food_kibbeh',
      basbousa: 'food_basbousa',
      soup: 'food_soup_bowl',
    };
    const trayKey = trayMap[side];
    if (this.state.workbench.trays[trayKey] <= 0) {
      if (side === 'fries' || side === 'kibbeh') {
        this.handleBayTapFryer(side === 'kibbeh');
      } else {
        this.handleBayTapDrinkSoup(side);
      }
      this.triggerBrigadeHustle(trayKey, false);
      return;
    }

    const itemOrder = cust.items.find((it) => it.kind === side && !it.fulfilled);
    if (!itemOrder) {
      // Special rule: Basbousa heals patience on ANY waiting customer!
      if (side === 'basbousa') {
        this.handleFeedBasbousa(customerSlot);
        return;
      }
      this.eventQueue.push({
        type: 'DELIVERY_REJECTED',
        customerSlot,
        reason: '客人没有点这份副食！',
      });
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
      return;
    }

    this.state.workbench.trays[trayKey] -= 1;
    // Soup served -> dirty bowl cycles back to sink W in 3.0s!
    if (side === 'soup') {
      this.state.pendingBowlRespawns.push(3.0);
    }

    this.eventQueue.push({
      type: 'FLY_SERVE',
      spriteKey: spriteMap[side],
      fromX: 650,
      fromY: 1140,
      customerSlot,
    });
    this.fulfillOrderItem(cust, itemOrder, true, 0);
    this.collectSlotCoins(customerSlot);
  }

  /**
   * 1-Tap Side Dish Auto-Serve:
   * - If stock === 0 -> immediately dispatches chef in kitchen to cook/refill!
   * - If stock > 0 -> launches directly to the most urgent waiting customer who ordered it!
   */
  private handleAutoServeSide(
    side: 'fries' | 'orange_juice' | 'cola' | 'kibbeh' | 'basbousa' | 'soup',
  ): void {
    const trayMap: Record<typeof side, keyof WorkbenchTrays> = {
      fries: 'fries',
      orange_juice: 'orangeJuice',
      cola: 'cola',
      kibbeh: 'kibbeh',
      basbousa: 'basbousa',
      soup: 'soup',
    };
    const trayKey = trayMap[side];
    if (this.state.workbench.trays[trayKey] <= 0) {
      if (side === 'fries' || side === 'kibbeh') {
        this.handleBayTapFryer(side === 'kibbeh');
      } else {
        this.handleBayTapDrinkSoup(side);
      }
      this.triggerBrigadeHustle(trayKey, false);
      return;
    }

    let bestSlot: number | null = null;
    let lowestRatio = Infinity;
    for (const c of this.state.customers) {
      if (!c || c.phase !== 'WAITING') continue;
      if (c.items.some((it) => it.kind === side && !it.fulfilled)) {
        const r = c.patience / Math.max(1, c.maxPatience);
        if (r < lowestRatio) {
          lowestRatio = r;
          bestSlot = c.slotIndex;
        }
      }
    }

    if (bestSlot !== null) {
      this.handleServeSide(bestSlot, side);
      return;
    }

    // Basbousa fallback: rescue most impatient waiting customer!
    if (side === 'basbousa') {
      for (const c of this.state.customers) {
        if (!c || c.phase !== 'WAITING') continue;
        const r = c.patience / Math.max(1, c.maxPatience);
        if (r < lowestRatio) {
          lowestRatio = r;
          bestSlot = c.slotIndex;
        }
      }
      if (bestSlot !== null) {
        this.handleFeedBasbousa(bestSlot);
        return;
      }
    }

    this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'lower',
      x: 565,
      y: 1120,
      text: '当前没有客人点这份副食',
      color: 0xfde047,
    });
  }

  private fulfillOrderItem(
    cust: NonNullable<StageState['customers'][number]>,
    item: OrderItemSpec,
    isPerfect: boolean,
    freshCount = 0,
    goldenCrisp = false,
  ): void {
    item.fulfilled = true;

    const patienceRatio = cust.patience / Math.max(1, cust.maxPatience);
    const speedTip = !isPerfect
      ? 0
      : patienceRatio > 0.5
        ? item.maxSpeedTip
        : patienceRatio > 0.2
          ? Math.round(item.maxSpeedTip * 0.5)
          : 0;

    if (isPerfect) {
      this.state.combo += 1;
      if (cust.npcId === 'NPC_CUST_CRITIC' || cust.isSultan) {
        this.state.combo += 1;
      }
      this.state.maxCombo = Math.max(this.state.maxCombo, this.state.combo);
      this.state.perfectOrders += 1;
      this.addHearthHeat(18);
    } else {
      this.state.combo = 0;
    }

    // V8 L3.2 Green-Bar Speed Tip (+35% for Commuter NPC_CUST_OFFICE, +18% for other guests at >= 60% patience!)
    const greenSpeedMult =
      isPerfect && patienceRatio >= 0.6
        ? cust.npcId === 'NPC_CUST_OFFICE'
          ? 1.35
          : 1.18
        : 1.0;
    if (isPerfect && patienceRatio >= 0.6 && cust.npcId === 'NPC_CUST_OFFICE') {
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 110 + cust.slotIndex * 175,
        y: 230,
        text: '急客准点极速 +35%!',
        color: 0x86efac,
      });
    }
    const rushMult = isPerfect && this.state.rushHourActive ? 1.15 : 1.0;

    // V5.1 Golden Freshness Bonus (+25% / +45% / +65%) & +15% customer patience heal!
    const freshMult =
      isPerfect && freshCount > 0
        ? freshCount >= 3
          ? 1.65
          : freshCount === 2
            ? 1.45
            : 1.25
        : 1.0;
    const crispMult = isPerfect && goldenCrisp ? 1.35 : 1.0;
    const themeMult =
      isPerfect &&
      ((this.state.shiftTheme === 'FRIES_FEST' &&
        (item.kind === 'fries' || (item.requiredBitmask & WrapBit.FRIES) !== 0)) ||
        (this.state.shiftTheme === 'GRILL_NIGHT' && (item.requiresGrill || goldenCrisp)) ||
        this.state.shiftTheme === 'VIP_INSPECTION')
        ? this.state.shiftTheme === 'FRIES_FEST'
          ? 1.3
          : 1.35
        : 1.0;

    if (isPerfect && (freshCount > 0 || goldenCrisp)) {
      cust.patience = Math.min(cust.maxPatience, cust.patience + cust.maxPatience * 0.15);
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 110 + cust.slotIndex * 175,
        y: 162,
        text: goldenCrisp
          ? `黄金焦脆 +${Math.round((freshMult * crispMult - 1) * 100)}%!`
          : `黄金鲜料 +${Math.round((freshMult - 1) * 100)}%!`,
        color: 0xfde047,
      });
    }

    const comboMult = isPerfect ? getComboMultiplier(this.state.combo) : 1.0;
    const basePart = isPerfect ? item.basePrice : Math.round(item.basePrice * 0.55);
    const feverMult =
      this.state.feverTimer > 0 ? 2.0 : this.state.hearthFeverTimer > 0 ? 1.5 : 1.0;
    const endlessMult =
      this.state.mode === 'endless' ? 1.0 + 0.08 * (this.state.endlessWave - 1) : 1.0;

    const payout = Math.round(
      (basePart + speedTip * cust.tipMultiplier) *
        comboMult *
        greenSpeedMult *
        rushMult *
        freshMult *
        crispMult *
        themeMult *
        feverMult *
        endlessMult,
    );
    cust.pendingGold += payout;
    this.state.grossRevenue += basePart;
    this.state.goldenTipBonus += Math.max(0, payout - basePart);

    // Multi-item partial serve heals +18% patience immediately!
    const allDone = cust.items.every((it) => it.fulfilled);
    if (!allDone) {
      cust.patience = Math.min(cust.maxPatience, cust.patience + cust.maxPatience * 0.18);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_SERVE_COMBO', combo: Math.max(1, this.state.combo) });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 110 + cust.slotIndex * 175,
        y: 200,
        text: '+18% 耐心 ✓',
        color: 0x86efac,
      });
      return;
    }

    // Complete order!
    this.state.servedOrders += 1;
    cust.phase = 'EATING';
    cust.phaseTimer = 0.5;
    cust.expression = isPerfect ? 'HEART_EYES' : 'CHEW';

    // Buzzer beater instant credit during closing 0.5s slow-mo!
    if (this.state.buzzerSlowMoTimer > 0) {
      this.state.collectedGold += cust.pendingGold;
      this.state.score += cust.pendingGold;
      cust.pendingGold = 0;
    }

    this.eventQueue.push({
      type: 'SFX',
      cue: 'SFX_SERVE_COMBO',
      combo: Math.min(4, Math.max(1, this.state.combo)),
    });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'upper',
      x: 110 + cust.slotIndex * 175,
      y: 195,
      text: isPerfect && this.state.combo >= 2
        ? `x${this.state.combo} COMBO! +${cust.pendingGold}`
        : `+${cust.pendingGold} 金币`,
      color: 0xfde047,
    });
  }

  private handleSwipeCoins(coinId?: number): void {
    if (this.state.coinPiles.length === 0) return;

    let rawCollected = 0;
    let sweptCount = 0;
    if (coinId !== undefined) {
      const idx = this.state.coinPiles.findIndex((c) => c.id === coinId);
      if (idx !== -1) {
        rawCollected += this.state.coinPiles[idx]!.amount;
        this.state.coinPiles.splice(idx, 1);
        sweptCount = 1;
      }
    } else {
      sweptCount = this.state.coinPiles.length;
      for (const pile of this.state.coinPiles) {
        rawCollected += pile.amount;
      }
      this.state.coinPiles = [];
    }

    if (rawCollected > 0) {
      // V8 L3.3 Risk-Reward Combo Coin-Sweep: sweeping 2 piles gives +10%, 3+ piles triggers +25% crit + 12 heat!
      let bonus = 0;
      let label = `收币 +${rawCollected}`;
      if (coinId === undefined && sweptCount >= 3) {
        bonus = Math.max(5, Math.round(rawCollected * 0.25));
        this.state.bountyGold += bonus;
        this.addHearthHeat(12);
        label = `一扫而空×${sweptCount} 暴击 +${rawCollected + bonus} (+25%!)`;
        this.eventQueue.push({ type: 'SFX', cue: 'SFX_SERVE_COMBO', combo: 4 });
      } else if (coinId === undefined && sweptCount === 2) {
        bonus = Math.max(2, Math.round(rawCollected * 0.1));
        this.state.bountyGold += bonus;
        label = `双连横扫 +${rawCollected + bonus} (+10%!)`;
      }

      const total = rawCollected + bonus;
      this.state.collectedGold += total;
      this.state.score += total;
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_COIN_SWEEP' });
      this.eventQueue.push({ type: 'HAPTIC', kind: sweptCount >= 3 ? 'medium' : 'light' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 375,
        y: 300,
        text: label,
        color: 0xfde047,
      });

      // Sweeping the last counter coin pile immediately foils an active Thief!
      if (this.state.thief.active) {
        if (this.state.coinPiles.length === 0) {
          this.state.thief.active = false;
          this.state.thief.targetCoinId = null;
          this.state.thief.stunTimer = 9.0;
          this.eventQueue.push({
            type: 'FLOATING_TEXT',
            zone: 'upper',
            x: 190,
            y: 220,
            text: '抢先收币！小偷扑空溜走!',
            color: 0x86efac,
          });
          this.updateNearThumbPrompt();
        } else if (!this.state.coinPiles.some((p) => p.id === this.state.thief.targetCoinId)) {
          this.state.thief.targetCoinId = this.state.coinPiles[0]!.id;
        }
      }
    }
  }

  private handleBonkBeggar(customerSlot: number): void {
    const cust = this.state.customers[customerSlot];
    if (!cust || cust.phase !== 'BEGGAR_FLEEING') return;

    cust.bonksDone += 1;
    cust.expression = 'DIZZY';
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });

    if (cust.bonksDone >= cust.bonksNeeded) {
      const recovery = cust.pendingGold + 10;
      this.state.bountyGold += 10;
      spawnCoinPile(this.state, customerSlot, recovery, this.mods, this.eventQueue);
      this.state.customers[customerSlot] = null;
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: Math.round(48 + cust.lateralX * 654),
        y: 205,
        text: `敲停逃单！追回 ${recovery} 金币`,
        color: 0xfde047,
      });
    }
  }

  private handleWhackThief(): void {
    const th = this.state.thief;
    if (!th.active) return;

    th.hp -= 1;
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });
    if (th.hp > 0) {
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 155,
        y: 205,
        text: `拍得好! 再点 ${th.hp} 下击飞!`,
        color: 0xfde047,
      });
      return;
    }
    th.active = false;
    th.targetCoinId = null;
    th.stunTimer = 12.0;
    this.state.collectedGold += 15;
    this.state.score += 15;
    this.state.bountyGold += 15;
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'upper',
      x: 170,
      y: 215,
      text: '击飞摸金贼！赏金 +15 币!',
      color: 0x86efac,
    });
  }

  private handleFeedBasbousa(customerSlot: number): void {
    const cust = this.state.customers[customerSlot];
    if (!cust || cust.phase !== 'WAITING') return;
    if (cust.basbousaFed) {
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 110 + customerSlot * 175,
        y: 205,
        text: '每位客人限喂 1 块甜点哦',
        color: 0xfde047,
      });
      return;
    }
    if (this.state.workbench.trays.basbousa <= 0) {
      this.emitEmptyTray('basbousa');
      this.handleRefillEmptyTray('basbousa');
      return;
    }
    this.state.workbench.trays.basbousa -= 1;
    cust.basbousaFed = true;
    cust.patience = Math.min(cust.maxPatience, cust.patience + cust.maxPatience * 0.45);
    cust.patienceFreezeTimer = 6.0;
    cust.pendingGold += 12;
    cust.expression = 'HEART_EYES';
    this.eventQueue.push({
      type: 'FLY_SERVE',
      spriteKey: 'food_basbousa',
      fromX: 660,
      fromY: 1160,
      customerSlot,
    });
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_BASBOUSA_HEAL' });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'upper',
      x: 110 + customerSlot * 175,
      y: 205,
      text: '甜点急救 +45% 耐心 (锁6s · 小费+12)',
      color: 0xf9a8d4,
    });
  }

  private handleKickRat(ratId: number): void {
    const idx = this.state.gimmicks.rats.findIndex((r) => r.id === ratId);
    if (idx === -1) return;
    const rat = this.state.gimmicks.rats[idx]!;
    this.state.gimmicks.rats.splice(idx, 1);
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'middle',
      x: rat.x,
      y: rat.y,
      text: '踢飞偷菜鼠！',
      color: 0x86efac,
    });
  }

  /** V5.1: Automatically sweeps any existing brass coin pile sitting in front of the served customer slot! */
  private collectSlotCoins(slotIndex: number): void {
    let collected = 0;
    for (let i = this.state.coinPiles.length - 1; i >= 0; i--) {
      if (this.state.coinPiles[i]!.slotIndex === slotIndex) {
        collected += this.state.coinPiles[i]!.amount;
        this.state.coinPiles.splice(i, 1);
      }
    }
    if (collected > 0) {
      this.state.collectedGold += collected;
      this.state.score += collected;
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_COIN_SWEEP' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 110 + slotIndex * 175,
        y: 280,
        text: `顺手收币 +${collected}`,
        color: 0xfde047,
      });
      if (this.state.thief.active && this.state.coinPiles.length === 0) {
        this.state.thief.active = false;
        this.state.thief.targetCoinId = null;
        this.state.thief.stunTimer = 9.0;
        this.eventQueue.push({
          type: 'FLOATING_TEXT',
          zone: 'upper',
          x: 190,
          y: 220,
          text: '抢先收币！小偷扑空溜走!',
          color: 0x86efac,
        });
      }
    }
  }

  /** V5.1/V8: Positive-feedback Hearth Heat (0..100 -> triggers 10s Hearth Fever; +40% during Act III Rush Hour!) */
  private addHearthHeat(amount: number): void {
    const st = this.state;
    if (st.hearthFeverTimer > 0) return;
    const effective = st.rushHourActive ? Math.round(amount * 1.4) : amount;
    st.hearthHeat = Math.min(100, st.hearthHeat + effective);
    if (st.hearthHeat >= 100) {
      st.hearthFeverTimer = 10.0;
      if (!st.workbench.activeWrap) {
        this.handleWorkbenchTapMat();
      }
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_SERVE_COMBO', combo: 4 });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'heavy' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'lower',
        x: 375,
        y: 660,
        text: '炉火狂热 10s！自动铺饼 · 全单×1.5！',
        color: 0xfde047,
      });
    }
  }

  private findCompatibleRelayTarget(actor: ActorState): StationRuntime | null {
    if (!actor.holding || !RAW_THROWABLE_KINDS.has(actor.holding.kind)) return null;
    const k = actor.holding.kind;
    let best: StationRuntime | null = null;
    let bestDist = 0;
    for (const st of this.state.stations.values()) {
      if (st.onFire) continue;
      const dist = Math.hypot(st.x - actor.x, st.y - actor.y);
      if (dist < 1.8) continue;
      const matches =
        ((k === 'RAW_POTATO' || k === 'RAW_TOMATO_ONION' || k === 'RAW_CHEESE') &&
          st.type === 'CHOP' &&
          st.state === 'IDLE' &&
          !st.item) ||
        ((k === 'CHOPPED_POTATO' || k === 'RAW_KIBBEH') &&
          st.type === 'FRYER' &&
          st.state === 'IDLE' &&
          !st.item) ||
        (k === 'LENTIL_PACK' && st.type === 'SOUP_POT' && !st.soupHasLentil) ||
        (k === 'CHOPPED_TOMATO_ONION' && st.type === 'SOUP_POT' && !st.soupHasVeg) ||
        (k === 'DIRTY_BOWL' && st.type === 'SINK') ||
        (k === 'RAW_MEAT_CONE' && st.type === 'SPIT' && st.spitPortions <= 0);
      if (matches && dist > bestDist) {
        bestDist = dist;
        best = st;
      }
    }
    return best;
  }

  /** V5.1: Converges all back-kitchen highlights into ONE big near-thumb action pill above the bowls! */
  private updateNearThumbPrompt(): void {
    const st = this.state;

    // Priority 1: Fire or Overcook Crisis
    for (const s of st.stations.values()) {
      if (s.onFire || s.state === 'BURNED_ON_FIRE') {
        st.nearThumbPrompt = {
          kind: 'EXTINGUISH',
          label: '一键灭火抢险!',
          sublabel: '双厨疾冲扑灭 · +15炉温',
          stationKey: s.key,
        };
        return;
      }
      if (s.state === 'OVERCOOK_WARN') {
        st.nearThumbPrompt = {
          kind: 'EXTINGUISH',
          label: '抢救出锅防烧焦!',
          sublabel: '即刻收鲜料 · +18炉温',
          stationKey: s.key,
        };
        return;
      }
    }

    // Priority 1.5: Active Corner Thief threatening counter coins -> ergonomic Near-Thumb whack button!
    if (st.thief.active) {
      st.nearThumbPrompt = {
        kind: 'WHACK_THIEF',
        label: `拍飞摸金贼! (剩${st.thief.hp}下)`,
        sublabel: '保住柜台金币 · 击退赏+15币',
      };
      return;
    }

    // Priority 2: Golden Sizzle Window (GRILL Brass Sear Dial, FRYER / CHOP / SODA / SOUP_POT READY or >= 68%!)
    for (const s of st.stations.values()) {
      if (s.onFire) continue;
      if (
        s.type === 'GRILL' &&
        s.item?.wrap &&
        ((s.state === 'PROCESSING' && s.progress >= 0.72) || (s.state === 'READY' && s.overcookTimer < 2.6))
      ) {
        st.nearThumbPrompt = {
          kind: 'GOLDEN_SIZZLE',
          label: '黄金压烤起锅! +35%',
          sublabel: '黄铜表盘金区卡秒 · 焦香溢价',
          stationKey: s.key,
        };
        return;
      }
      const isGoldenHot =
        (s.type === 'FRYER' || s.type === 'SODA_MACHINE' || s.type === 'CHOP') &&
        (s.state === 'READY' || (s.state === 'PROCESSING' && s.progress >= 0.68));
      const isGoldenSoup = s.type === 'SOUP_POT' && s.soupServingsLeft > 0;
      if (isGoldenHot || isGoldenSoup) {
        const itemLabel =
          s.type === 'FRYER'
            ? s.item?.kind === 'RAW_KIBBEH' || s.item?.kind === 'COOKED_KIBBEH'
              ? '克比'
              : '脆薯'
            : s.type === 'CHOP'
              ? s.item?.kind === 'RAW_CHEESE' || s.item?.kind === 'SLICED_CHEESE'
                ? '芝士'
                : s.item?.kind === 'RAW_POTATO' || s.item?.kind === 'CHOPPED_POTATO'
                  ? '薯条'
                  : '鲜蔬'
              : s.type === 'SODA_MACHINE'
                ? '冰可乐'
                : '扁豆汤';
        st.nearThumbPrompt = {
          kind: 'GOLDEN_SIZZLE',
          label: `收黄金${itemLabel} +4!`,
          sublabel: '0秒飞入陶碗 · 售价最高+65%',
          stationKey: s.key,
        };
        return;
      }
    }

    // Priority 3: 1-Tap Aerial Relay Slingshot!
    for (const act of [st.actors.P1, st.actors.AI_OR_P2]) {
      const target = this.findCompatibleRelayTarget(act);
      if (target) {
        st.nearThumbPrompt = {
          kind: 'AERIAL_RELAY',
          label: '一键凌空飞投!',
          sublabel: '跳过走路直入锅 · +22炉温',
          actorId: act.id,
          targetX: target.x,
          targetY: target.y,
        };
        return;
      }
    }

    st.nearThumbPrompt = null;
  }

  /** V5.1: Executes the single unified Near-Thumb Kitchen Boost button right above the bowls! */
  private handleTriggerNearThumbBoost(): void {
    this.updateNearThumbPrompt();
    const prompt = this.state.nearThumbPrompt;
    if (!prompt) return;

    if (prompt.kind === 'EXTINGUISH' && prompt.stationKey) {
      const s = this.state.stations.get(prompt.stationKey);
      if (!s) return;
      if (s.state === 'OVERCOOK_WARN' && !s.onFire) {
        if (s.type === 'GRILL' && s.item?.wrap) {
          returnGrilledWrapToWorkbench(this.state, s.item.wrap, true, this.eventQueue);
          s.item = null;
          s.state = 'IDLE';
          s.progress = 0;
          s.overcookTimer = 0;
        } else if (s.type === 'FRYER' && s.item) {
          const out =
            s.item.kind === 'RAW_KIBBEH' || s.item.kind === 'COOKED_KIBBEH'
              ? ({ kind: 'COOKED_KIBBEH' } as const)
              : ({ kind: 'COOKED_FRIES' } as const);
          s.item = null;
          s.state = 'IDLE';
          s.progress = 0;
          s.overcookTimer = 0;
          depositCarryIntoPass(this.state, out, this.mods, this.eventQueue, s, true);
        } else {
          s.state = 'IDLE';
          s.overcookTimer = 0;
        }
        this.addHearthHeat(18);
        this.eventQueue.push({ type: 'SFX', cue: 'SFX_SERVE_COMBO', combo: 3 });
        this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });
        this.updateNearThumbPrompt();
        return;
      }

      // On fire -> dispatch instant high-speed auto-extinguish!
      this.handleSmartKitchenDispatch(s.x, s.y);
      this.addHearthHeat(15);
      this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });
      return;
    }

    if (prompt.kind === 'WHACK_THIEF') {
      this.handleWhackThief();
      this.addHearthHeat(10);
      this.updateNearThumbPrompt();
      return;
    }

    if (prompt.kind === 'GOLDEN_SIZZLE' && prompt.stationKey) {
      const s = this.state.stations.get(prompt.stationKey);
      if (!s || s.onFire) return;
      if (s.type === 'GRILL') {
        this.handlePullGrill();
        return;
      }

      const addGolden = (tray: keyof WorkbenchTrays, spriteKey: string, amount: number) => {
        this.state.workbench.trays[tray] = Math.min(TRAY_MAX[tray], this.state.workbench.trays[tray] + amount);
        this.state.workbench.freshTrays[tray] = Math.min(
          TRAY_MAX[tray],
          this.state.workbench.freshTrays[tray] + amount,
        );
        this.eventQueue.push({
          type: 'FLY_RESTOCK',
          spriteKey,
          fromGridX: s.x,
          fromGridY: s.y,
          tray,
          isGolden: true,
        });
      };

      if (s.type === 'FRYER') {
        const isKibbeh = s.item?.kind === 'RAW_KIBBEH' || s.item?.kind === 'COOKED_KIBBEH';
        addGolden(isKibbeh ? 'kibbeh' : 'fries', isKibbeh ? 'food_kibbeh' : 'food_fries', 4);
        s.item = null;
        s.state = 'IDLE';
        s.progress = 0;
        s.overcookTimer = 0;
        s.startedByBrigade = false;
      } else if (s.type === 'CHOP') {
        const k = s.item?.kind;
        if (k === 'RAW_CHEESE' || k === 'SLICED_CHEESE') {
          addGolden('cheese', 'food_cheese', 4);
        } else if (k === 'RAW_POTATO' || k === 'CHOPPED_POTATO') {
          addGolden('fries', 'food_fries', 4);
        } else {
          addGolden('tomatoOnion', 'food_tomato_onion', 4);
        }
        s.item = null;
        s.state = 'IDLE';
        s.progress = 0;
      } else if (s.type === 'SODA_MACHINE') {
        addGolden('cola', 'food_cola', 2);
        s.item = null;
        s.state = 'IDLE';
        s.progress = 0;
      } else if (s.type === 'SOUP_POT' && s.soupServingsLeft > 0) {
        s.soupServingsLeft -= 1;
        if (s.soupServingsLeft <= 0) {
          s.state = 'IDLE';
          s.soupHasLentil = false;
          s.soupHasVeg = false;
          s.progress = 0;
        }
        addGolden('soup', 'food_soup_bowl', 1);
      }

      this.addHearthHeat(22);
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_SERVE_COMBO', combo: 4 });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'medium' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: s.x,
        y: s.y,
        text: '黄金鲜料直飞入碗！+4',
        color: 0xfde047,
      });
      this.updateNearThumbPrompt();
      return;
    }

    if (
      prompt.kind === 'AERIAL_RELAY' &&
      prompt.actorId &&
      prompt.targetX !== undefined &&
      prompt.targetY !== undefined
    ) {
      const actor = this.state.actors[prompt.actorId];
      if (!actor.holding || !RAW_THROWABLE_KINDS.has(actor.holding.kind)) return;
      const targetSt = getStationAt(this.state, prompt.targetX, prompt.targetY);
      if (targetSt) targetSt.goldenBoosted = true;
      actor.path = [];
      actor.pendingInteractTarget = null;
      this.handleThrowRaw(actor, prompt.targetX, prompt.targetY);
      actor.manualControlTimer = 0; // Keep brigade fluid immediately after aerial relay!
      if (this.hasTruckSplit && this.state.gimmicks.truckSplitActive) {
        this.state.score += 15;
        this.state.collectedGold += 15;
      }
      this.addHearthHeat(22);
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: prompt.targetX,
        y: prompt.targetY,
        text: '凌空飞投接力！+22炉温',
        color: 0x86efac,
      });
      this.updateNearThumbPrompt();
    }
  }

  private updateTutorialHint(): void {
    const st = this.state;

    // High-priority crisis hints shown in ALL modes (campaign, endless, coop_2p)
    for (const s of st.stations.values()) {
      if (s.onFire || s.state === 'BURNED_ON_FIRE') {
        st.activeTutorial = {
          id: 'tut_fire',
          text: '灶台起火！轻点中台【红灭火器】或右下【一键灭火】大钮！',
          targetZone: 'lower',
          gesture: 'tap',
          targetKey: 'EXTINGUISHER',
        };
        return;
      }
    }
    if (st.thief.active) {
      st.activeTutorial = {
        id: 'tut_thief',
        text: '发现摸金小偷！连点下方【拍飞摸金贼】大钮（或划收柜台金币）即可击退！',
        targetZone: 'lower',
        gesture: 'tap',
        targetKey: 'thief',
      };
      return;
    }

    if (st.mode !== 'campaign') {
      st.activeTutorial = null;
      return;
    }

    // Level 1-1 V5.1 streamlined 4-step ergonomic onboarding (ZERO kitchen walking clutter!)
    if (st.levelId === '1-1') {
      const wb = st.workbench;
      if (st.servedOrders === 0) {
        if (!wb.activeWrap) {
          st.activeTutorial = {
            id: 'tut_1_1_lay',
            text: '① 直接轻点下方中央【卷饼垫】（或左下面饼）铺饼！',
            targetZone: 'lower',
            gesture: 'tap',
            targetKey: 'tortilla',
          };
          return;
        }
        if ((wb.activeWrap.bitmask & WrapBit.MEAT_1X) === 0) {
          st.activeTutorial = {
            id: 'tut_1_1_meat',
            text: '② 点击【烤肉】粗陶碗抓肉（中区肉柱金层划刀享鲜料溢价）！',
            targetZone: 'lower',
            gesture: 'tap',
            targetKey: 'meat',
          };
          return;
        }
        if (!wb.activeWrap.rolled) {
          st.activeTutorial = {
            id: 'tut_1_1_roll',
            text: '③ 在卷饼垫向上一滑，卷紧并套入红白纸袋！',
            targetZone: 'lower',
            gesture: 'swipe_up',
            targetKey: 'wrap_mat',
          };
          return;
        }
        st.activeTutorial = {
          id: 'tut_1_1_serve',
          text: '④ 点上方目标顾客（或朝客人上甩），抛物线飞送出餐！',
          targetZone: 'upper',
          gesture: 'tap',
          targetKey: 'wrap_mat',
        };
        return;
      }
    }

    st.activeTutorial = null;
  }

  private finalizeStage(reason: 'TIME_UP' | 'HEARTS_DEPLETED'): void {
    const st = this.state;
    const forfeited = st.coinPiles.reduce((acc, p) => acc + p.amount, 0);
    st.coinPiles = [];

    let stars: 0 | 1 | 2 | 3 = 0;
    if (this.levelSpec && st.mode === 'campaign') {
      if (st.score >= this.levelSpec.stars.star3) stars = 3;
      else if (st.score >= this.levelSpec.stars.star2) stars = 2;
      else if (st.score >= this.levelSpec.stars.star1) stars = 1;
    } else if (st.mode === 'coop_2p') {
      const mult = this.catalog.coopMode.star_score_multiplier;
      if (st.score >= Math.round(1100 * mult)) stars = 3;
      else if (st.score >= Math.round(750 * mult)) stars = 2;
      else if (st.score >= Math.round(450 * mult)) stars = 1;
    }

    const outcome: StageOutcome = {
      finished: true,
      reason,
      score: st.score,
      collectedGold: st.collectedGold,
      forfeitedGold: forfeited,
      stars,
      servedOrders: st.servedOrders,
      perfectOrders: st.perfectOrders,
      maxCombo: st.maxCombo,
      endlessWaveReached: st.endlessWave,
      grossRevenue: st.grossRevenue,
      goldenTipBonus: st.goldenTipBonus,
      bountyGold: st.bountyGold,
      wastePenaltyGold: st.wastePenaltyGold,
      wasteCount: st.wasteCount,
    };
    st.outcome = outcome;
    this.eventQueue.push({ type: 'STAGE_FINISHED', outcome });
  }

  /** Toggle Host-side AI fallback when the 2P Guest disconnects mid-match. */
  public setCoopPartnerDisconnected(disconnected: boolean): void {
    this.state.coopPartnerDisconnected = disconnected;
  }

  /** Full serializable 15Hz authoritative snapshot for real online 2P Co-op Host -> Guest sync. */
  public exportCoopFullSnapshot(): CoopFullSnapshot {
    const st = this.state;
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const cloneActor = (a: ActorState): ActorState => ({
      ...a,
      x: round2(a.x),
      y: round2(a.y),
      vx: round2(a.vx),
      vy: round2(a.vy),
      walkCycle: round2(a.walkCycle),
      interactProgress: round2(a.interactProgress),
      path: a.path.map((p) => ({ x: p.x, y: p.y })),
      pendingInteractTarget: a.pendingInteractTarget ? { ...a.pendingInteractTarget } : null,
      taskQueue: a.taskQueue.map((q) => ({ ...q })),
      holding: a.holding
        ? { kind: a.holding.kind, wrap: a.holding.wrap ? { ...a.holding.wrap } : undefined }
        : null,
    });

    const stations: CoopStationSnapshot[] = [];
    for (const s of st.stations.values()) {
      stations.push({
        key: s.key,
        x: s.x,
        y: s.y,
        state: s.state,
        progress: round2(s.progress),
        cookDuration: round2(s.cookDuration),
        overcookTimer: round2(s.overcookTimer),
        fireSpreadTimer: round2(s.fireSpreadTimer),
        extinguishProgress: round2(s.extinguishProgress),
        charClearProgress: round2(s.charClearProgress),
        spitPortions: s.spitPortions,
        spitShaveTaps: s.spitShaveTaps,
        spitReloadTimer: round2(s.spitReloadTimer),
        spitSearProgress: s.spitSearProgress !== undefined ? round2(s.spitSearProgress) : undefined,
        item: s.item
          ? { kind: s.item.kind, wrap: s.item.wrap ? { ...s.item.wrap } : undefined }
          : null,
        secondSlotItem: s.secondSlotItem
          ? {
              kind: s.secondSlotItem.kind,
              wrap: s.secondSlotItem.wrap ? { ...s.secondSlotItem.wrap } : undefined,
            }
          : null,
        secondSlotProgress: round2(s.secondSlotProgress),
        secondSlotState: s.secondSlotState,
        secondSlotOvercook: round2(s.secondSlotOvercook),
        soupHasLentil: s.soupHasLentil,
        soupHasVeg: s.soupHasVeg,
        soupServingsLeft: s.soupServingsLeft,
        dirtyBowlsWaiting: s.dirtyBowlsWaiting,
        cleanBowlsReady: s.cleanBowlsReady,
        washProgress: round2(s.washProgress),
        basbousaWarmTimer: round2(s.basbousaWarmTimer),
        basbousaReadyCount: s.basbousaReadyCount,
        hasExtinguisher: s.hasExtinguisher,
        onFire: s.onFire,
        startedByBrigade: s.startedByBrigade,
        goldenBoosted: s.goldenBoosted,
      });
    }

    return {
      countdownTimer: round2(st.countdownTimer),
      elapsedSec: round2(st.elapsedSec),
      remainingSec: round2(st.remainingSec),
      paused: st.paused,
      buzzerSlowMoTimer: round2(st.buzzerSlowMoTimer),
      score: st.score,
      collectedGold: st.collectedGold,
      combo: st.combo,
      maxCombo: st.maxCombo,
      servedOrders: st.servedOrders,
      perfectOrders: st.perfectOrders,
      feverTimer: round2(st.feverTimer),
      hearthHeat: Math.round(st.hearthHeat),
      hearthFeverTimer: round2(st.hearthFeverTimer),
      priorityRestockTray: st.priorityRestockTray,
      priorityRestockTimer: round2(st.priorityRestockTimer),
      brigadeHustleTimer: round2(st.brigadeHustleTimer),
      oldManDuty: st.oldManDuty,
      oldManAwakeTimer: round2(st.oldManAwakeTimer),
      oldManSleeping: st.oldManSleeping,
      prepChopCount: st.prepChopCount,
      prepTargetTray: st.prepTargetTray,
      saucePumpCount: st.saucePumpCount,
      saucePumpTarget: st.saucePumpTarget,
      rushHourActive: st.rushHourActive,
      bayHazard: st.bayHazard ? { ...st.bayHazard } : null,
      shiftTheme: st.shiftTheme,
      grossRevenue: st.grossRevenue,
      goldenTipBonus: st.goldenTipBonus,
      bountyGold: st.bountyGold,
      wastePenaltyGold: st.wastePenaltyGold,
      wasteCount: st.wasteCount,
      actors: {
        P1: cloneActor(st.actors.P1),
        AI_OR_P2: cloneActor(st.actors.AI_OR_P2),
      },
      stations,
      projectiles: st.projectiles.map((p) => ({
        ...p,
        elapsed: round2(p.elapsed),
        item: { kind: p.item.kind, wrap: p.item.wrap ? { ...p.item.wrap } : undefined },
      })),
      workbench: {
        trays: { ...st.workbench.trays },
        freshTrays: { ...st.workbench.freshTrays },
        activeWrap: st.workbench.activeWrap ? { ...st.workbench.activeWrap } : null,
        stagingSlots: [
          st.workbench.stagingSlots[0] ? { ...st.workbench.stagingSlots[0] } : null,
          st.workbench.stagingSlots[1] ? { ...st.workbench.stagingSlots[1] } : null,
        ],
      },
      customers: st.customers.map((c) =>
        c
          ? {
              ...c,
              patience: round2(c.patience),
              phaseTimer: round2(c.phaseTimer),
              lateralX: round2(c.lateralX),
              patienceFreezeTimer: round2(c.patienceFreezeTimer),
              items: c.items.map((it) => ({ ...it, modifiers: [...it.modifiers] })),
            }
          : null,
      ),
      coinPiles: st.coinPiles.map((p) => ({ ...p, age: round2(p.age) })),
      thief: { ...st.thief, stealTimer: round2(st.thief.stealTimer), stunTimer: round2(st.thief.stunTimer) },
      gimmicks: {
        ...st.gimmicks,
        rats: st.gimmicks.rats.map((r) => ({ ...r })),
      },
      activeSpitShave: st.activeSpitShave ? { ...st.activeSpitShave } : null,
      nearThumbPrompt: st.nearThumbPrompt ? { ...st.nearThumbPrompt } : null,
      activeTutorial: st.activeTutorial ? { ...st.activeTutorial } : null,
      coopPartnerDisconnected: Boolean(st.coopPartnerDisconnected),
      outcome: st.outcome ? { ...st.outcome } : null,
    };
  }

  /** Applies Host authoritative snapshot onto a Guest simulation in real online 2P Co-op. */
  public applyCoopFullSnapshot(snap: CoopFullSnapshot): void {
    const st = this.state;
    st.countdownTimer = snap.countdownTimer;
    st.elapsedSec = snap.elapsedSec;
    st.remainingSec = snap.remainingSec;
    st.paused = snap.paused;
    st.buzzerSlowMoTimer = snap.buzzerSlowMoTimer;
    st.score = snap.score;
    st.collectedGold = snap.collectedGold;
    st.combo = snap.combo;
    st.maxCombo = snap.maxCombo;
    st.servedOrders = snap.servedOrders;
    st.perfectOrders = snap.perfectOrders;
    st.feverTimer = snap.feverTimer;
    st.hearthHeat = snap.hearthHeat;
    st.hearthFeverTimer = snap.hearthFeverTimer;
    st.priorityRestockTray = snap.priorityRestockTray;
    st.priorityRestockTimer = snap.priorityRestockTimer;
    st.brigadeHustleTimer = snap.brigadeHustleTimer;
    st.oldManDuty = snap.oldManDuty ?? st.oldManDuty;
    st.oldManAwakeTimer = snap.oldManAwakeTimer ?? st.oldManAwakeTimer;
    st.oldManSleeping = Boolean(snap.oldManSleeping);
    st.prepChopCount = snap.prepChopCount ?? 0;
    st.prepTargetTray = snap.prepTargetTray ?? null;
    st.saucePumpCount = snap.saucePumpCount ?? 0;
    st.saucePumpTarget = snap.saucePumpTarget ?? null;
    st.rushHourActive = Boolean(snap.rushHourActive);
    st.bayHazard = snap.bayHazard ? { ...snap.bayHazard } : null;
    st.shiftTheme = snap.shiftTheme ?? st.shiftTheme;
    st.grossRevenue = snap.grossRevenue ?? st.grossRevenue;
    st.goldenTipBonus = snap.goldenTipBonus ?? st.goldenTipBonus;
    st.bountyGold = snap.bountyGold ?? st.bountyGold;
    st.wastePenaltyGold = snap.wastePenaltyGold ?? st.wastePenaltyGold;
    st.wasteCount = snap.wasteCount ?? st.wasteCount;
    st.coopPartnerDisconnected = snap.coopPartnerDisconnected;

    Object.assign(st.actors.P1, snap.actors.P1);
    Object.assign(st.actors.AI_OR_P2, snap.actors.AI_OR_P2);
    st.actors.P1.isControlledByPlayer = true;
    st.actors.AI_OR_P2.isControlledByPlayer = true;

    for (const sSnap of snap.stations) {
      const target = st.stations.get(sSnap.key);
      if (!target) continue;
      target.x = sSnap.x;
      target.y = sSnap.y;
      target.state = sSnap.state;
      target.progress = sSnap.progress;
      target.cookDuration = sSnap.cookDuration;
      target.overcookTimer = sSnap.overcookTimer;
      target.fireSpreadTimer = sSnap.fireSpreadTimer;
      target.extinguishProgress = sSnap.extinguishProgress;
      target.charClearProgress = sSnap.charClearProgress;
      target.spitPortions = sSnap.spitPortions;
      target.spitShaveTaps = sSnap.spitShaveTaps;
      target.spitReloadTimer = sSnap.spitReloadTimer;
      target.spitSearProgress = sSnap.spitSearProgress;
      target.item = sSnap.item;
      target.secondSlotItem = sSnap.secondSlotItem;
      target.secondSlotProgress = sSnap.secondSlotProgress;
      target.secondSlotState = sSnap.secondSlotState;
      target.secondSlotOvercook = sSnap.secondSlotOvercook;
      target.soupHasLentil = sSnap.soupHasLentil;
      target.soupHasVeg = sSnap.soupHasVeg;
      target.soupServingsLeft = sSnap.soupServingsLeft;
      target.dirtyBowlsWaiting = sSnap.dirtyBowlsWaiting;
      target.cleanBowlsReady = sSnap.cleanBowlsReady;
      target.washProgress = sSnap.washProgress;
      target.basbousaWarmTimer = sSnap.basbousaWarmTimer;
      target.basbousaReadyCount = sSnap.basbousaReadyCount;
      target.hasExtinguisher = sSnap.hasExtinguisher;
      target.onFire = sSnap.onFire;
      target.startedByBrigade = sSnap.startedByBrigade;
      target.goldenBoosted = sSnap.goldenBoosted;
    }

    st.projectiles = snap.projectiles;
    st.workbench = {
      trays: { ...snap.workbench.trays },
      freshTrays: { ...snap.workbench.freshTrays },
      activeWrap: snap.workbench.activeWrap ? { ...snap.workbench.activeWrap } : null,
      stagingSlots: [
        snap.workbench.stagingSlots[0] ? { ...snap.workbench.stagingSlots[0] } : null,
        snap.workbench.stagingSlots[1] ? { ...snap.workbench.stagingSlots[1] } : null,
      ],
    };
    st.customers = snap.customers;
    st.coinPiles = snap.coinPiles;
    st.thief = { ...snap.thief };
    st.gimmicks = { ...snap.gimmicks, rats: [...snap.gimmicks.rats] };
    st.activeSpitShave = snap.activeSpitShave ? { ...snap.activeSpitShave } : null;
    st.nearThumbPrompt = snap.nearThumbPrompt ? { ...snap.nearThumbPrompt } : null;
    st.activeTutorial = snap.activeTutorial ? { ...snap.activeTutorial } : null;
    st.outcome = snap.outcome ? { ...snap.outcome } : null;
  }

  /** Compact serializable snapshot for M5 2P Co-op 20Hz WebSocket broadcast. */
  public exportNetworkSnapshot(): Record<string, unknown> {
    const st = this.state;
    return {
      elapsedSec: Number(st.elapsedSec.toFixed(2)),
      remainingSec: Number(st.remainingSec.toFixed(2)),
      score: st.score,
      collectedGold: st.collectedGold,
      combo: st.combo,
      feverTimer: Number(st.feverTimer.toFixed(2)),
      actors: {
        P1: {
          x: Number(st.actors.P1.x.toFixed(2)),
          y: Number(st.actors.P1.y.toFixed(2)),
          facing: st.actors.P1.facing,
          holding: st.actors.P1.holding?.kind ?? null,
        },
        AI_OR_P2: {
          x: Number(st.actors.AI_OR_P2.x.toFixed(2)),
          y: Number(st.actors.AI_OR_P2.y.toFixed(2)),
          facing: st.actors.AI_OR_P2.facing,
          holding: st.actors.AI_OR_P2.holding?.kind ?? null,
        },
      },
      trays: { ...st.workbench.trays },
      coinPileCount: st.coinPiles.length,
      customerCount: st.customers.filter(Boolean).length,
      outcome: st.outcome,
    };
  }
}
