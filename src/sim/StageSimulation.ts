import type { GameCatalog } from '@data/loader';
import type { CampaignLevelSpec, PlayerSaveData } from '@data/types';
import {
  DeterministicRng,
  getComboMultiplier,
  spawnCoinPile,
  tickCustomersAndThief,
} from './CustomerDirector';
import { tickGimmicks, tryPortalWarp } from './GimmickEngine';
import { canStandOn, findGridPath, findPathToAdjacent, getStationAt, tileKey } from './GridNav';
import { grantOldManSnackBuff, tickOldManAI } from './OldManAI';
import {
  depositCarryIntoPass,
  interactWithStation,
  TRAY_SOURCE_STATION,
  tickStations,
} from './StationFSM';
import { computeUpgradeModifiers } from './UpgradeEngine';
import { addIngredientToWrap, createFreshWrap, evaluateWrapDelivery } from './WrapAssembly';
import { computeActiveWorkbenchScope } from './WorkbenchVisibility';
import {
  RAW_THROWABLE_KINDS,
  WrapBit,
  type ActorState,
  type OrderItemSpec,
  type SimCommand,
  type SimEvent,
  type StageMode,
  type StageOutcome,
  type StageState,
  type StationRuntime,
  type UpgradeModifiers,
  type WorkbenchTrays,
  type WrapState,
} from './types';

let nextProjectileId = 1;

export interface StageConfig {
  mode: StageMode;
  levelId?: string;
  seed?: number;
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
    holding: null,
    dashCooldown: 0,
    dashTimer: 0,
    dashDirX: 0,
    dashDirY: 0,
    respawnTimer: 0,
    speedBuffTimer: 0,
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
        'R11_ORANGE_JUICE',
      ];
      activeNpcIds = [
        'NPC_CUST_REGULAR',
        'NPC_CUST_OFFICE',
        'NPC_CUST_VIP',
        'NPC_BEGGAR',
        'NPC_THIEF',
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
        'NPC_BEGGAR',
        'NPC_THIEF',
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

    this.spawnP1 = sp1;
    this.spawnP2 = sp2;

    const slotCount = mode === 'coop_2p' ? 5 : 4;
    const wbScope = computeActiveWorkbenchScope(catalog, unlockedRecipes, this.mods);
    const hasWrapTray = (k: keyof WorkbenchTrays) => wbScope.wrapTrays.includes(k);
    const hasSide = (s: 'fries' | 'orange_juice' | 'cola' | 'kibbeh' | 'basbousa' | 'soup') =>
      wbScope.sideTrays.includes(s);

    const initialTrays: WorkbenchTrays = {
      tortilla: 8,
      meat: 6,
      pickle: hasWrapTray('pickle') ? 8 : 0,
      mayo: hasWrapTray('mayo') ? 15 : 0,
      fries: hasWrapTray('fries') || hasSide('fries') ? 4 : 0,
      tomatoOnion: hasWrapTray('tomatoOnion') ? 4 : 0,
      cheese: hasWrapTray('cheese') ? 4 : 0,
      pomegranate: hasWrapTray('pomegranate') ? 15 : 0,
      harissa: hasWrapTray('harissa') ? 15 : 0,
      orangeJuice: hasSide('orange_juice') ? 4 : 0,
      cola: hasSide('cola') ? 2 : 0,
      kibbeh: hasSide('kibbeh') ? 3 : 0,
      basbousa: hasSide('basbousa') ? 3 : 0,
      soup: hasSide('soup') ? 1 : 0,
    };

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
      endlessHearts: catalog.endlessMode.reputation_hearts,
      endlessMaxHearts: catalog.endlessMode.reputation_hearts,
      endlessWave: 1,
      endlessWaveTimer: 0,
      pendingBowlRespawns: [],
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
      cmd.type === 'DOUBLE_TAP_DASH' ||
      cmd.type === 'JOYSTICK_MOVE' ||
      cmd.type === 'ACTION_BUTTON' ||
      cmd.type === 'THROW_RAW'
      ? (cmd.actorId ?? st.activeControlledId)
      : st.activeControlledId;
    const actor = st.actors[actorId];

    switch (cmd.type) {
      case 'TAP_TILE':
        this.handleTapTile(actor, cmd.x, cmd.y);
        break;
      case 'DOUBLE_TAP_DASH':
        this.handleDash(actor, cmd.dirX, cmd.dirY);
        break;
      case 'JOYSTICK_MOVE':
        this.handleJoystickMove(actor, cmd.dx, cmd.dy);
        break;
      case 'ACTION_BUTTON':
        this.handleActionButton(actor);
        break;
      case 'THROW_RAW':
        this.handleThrowRaw(actor, cmd.targetX, cmd.targetY);
        break;
      case 'SWAP_CONTROLLED_ACTOR':
        this.handleSwapActor();
        break;
      case 'WB_TAP_TRAY':
        this.handleWorkbenchTapTray(cmd.tray);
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
      case 'WB_SERVE_SIDE':
        this.handleServeSide(cmd.customerSlot, cmd.side);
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

    // 6. Step actors (movement, dash, pathfollowing, portal warp, respawn)
    this.stepActor(st.actors.P1, dt);
    this.stepActor(st.actors.AI_OR_P2, dt);

    // 7. Tick Old Man AI when not player-controlled
    tickOldManAI(st, this.asciiMap, this.hasTruckSplit, this.mods, dt, this.eventQueue);

    // 8. Step flying raw-ingredient projectiles
    this.stepProjectiles(dt);

    // 9. Tick all stations (cooking, overcook warn, fire, spread, Lv3 automation, bowl respawns)
    const anyAlert = tickStations(st, this.mods, dt, this.eventQueue);
    if (anyAlert !== this.lastAlertState) {
      this.lastAlertState = anyAlert;
      this.eventQueue.push({ type: 'ALERT_STATE', anyOvercookOrFire: anyAlert });
    }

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

    // 12. Evaluate non-blocking white-glove tutorial prompt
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
      }
      return;
    }

    if (actor.dashCooldown > 0) actor.dashCooldown = Math.max(0, actor.dashCooldown - dt);

    const baseSpeed =
      actor.id === 'P1'
        ? 4.2
        : 3.4 * this.mods.oldManSpeedMult * (actor.speedBuffTimer > 0 ? 1.3 : 1.0);

    // Dash impulse
    if (actor.dashTimer > 0) {
      actor.dashTimer = Math.max(0, actor.dashTimer - dt);
      const speed = baseSpeed * 2.4;
      this.tryMoveContinuous(actor, actor.dashDirX * speed * dt, actor.dashDirY * speed * dt);
      actor.walkCycle += dt * 16;
      return;
    }

    // Path-following (Mode A & AI)
    if (actor.path.length > 0) {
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

      // Arrived at path end -> execute pending station interaction!
      if (actor.path.length === 0 && actor.pendingInteractTarget) {
        const tgt = actor.pendingInteractTarget;
        actor.pendingInteractTarget = null;
        const st = getStationAt(this.state, tgt.x, tgt.y);
        if (st) {
          this.faceToward(actor, st.x, st.y);
          interactWithStation(this.state, actor, st, this.mods, this.eventQueue);
        }
      }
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
      actor.pendingInteractTarget = null;
    }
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

      // 1. Check if teammate/Old Man catches it within 1.2 tiles!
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

      // 2. Check target station direct-drop (Pass P, Chop C, Fryer F, Soup Pot U, Counter #, Spit S)
      const st = getStationAt(this.state, p.toX, p.toY);
      if (st && !st.onFire) {
        if (st.type === 'PASS' && depositCarryIntoPass(this.state, p.item, this.mods, this.eventQueue)) {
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
          st.cookDuration = this.mods.chopDuration;
          continue;
        }
        if (st.type === 'FRYER' && st.state === 'IDLE' && !st.item && p.item.kind === 'RAW_KIBBEH') {
          st.item = p.item;
          st.state = 'PROCESSING';
          st.progress = 0;
          st.cookDuration = Math.max(2.2, this.mods.fryDuration * 0.7);
          continue;
        }
        if (st.type === 'SOUP_POT' && st.state === 'IDLE' && p.item.kind === 'LENTIL_PACK' && !st.soupHasLentil) {
          st.soupHasLentil = true;
          if (st.soupHasVeg) {
            st.state = 'PROCESSING';
            st.progress = 0;
            st.cookDuration = 8.0;
            st.soupServingsLeft = 3;
          }
          continue;
        }
        if ((st.type === 'COUNTER' || st.type.startsWith('CONVEYOR')) && !st.item) {
          st.item = p.item;
          continue;
        }
      }

      // 3. Otherwise bounced off / fell into chasm harmlessly (raw crates are infinite!)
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

  private handleWorkbenchTapTray(tray: keyof WorkbenchTrays): void {
    const wb = this.state.workbench;
    const trays = wb.trays;

    if (tray === 'tortilla') {
      if (wb.activeWrap) return;
      if (trays.tortilla <= 0) {
        this.emitEmptyTray(tray);
        return;
      }
      trays.tortilla -= 1;
      wb.activeWrap = createFreshWrap();
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP', combo: 1 });
      return;
    }

    // Auto-lay tortilla if player taps meat first and tortilla is in stock (smooth mobile ergonomics!)
    if (!wb.activeWrap && tray === 'meat' && trays.tortilla > 0) {
      trays.tortilla -= 1;
      wb.activeWrap = createFreshWrap();
    }

    const wrap = wb.activeWrap;
    if (!wrap || wrap.rolled) return;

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
    if (!isInfiniteSauce && trays[tray] <= 0) {
      this.emitEmptyTray(tray);
      return;
    }

    const res = addIngredientToWrap(wrap, bit);
    if (!res.changed) return;

    if (!isInfiniteSauce) trays[tray] -= 1;
    const isSauce = tray === 'mayo' || tray === 'pomegranate' || tray === 'harissa';
    this.eventQueue.push({
      type: 'SFX',
      cue: isSauce ? 'SFX_SAUCE_SQUIRT' : 'SFX_TORTILLA_SLAP',
      combo: 2,
    });
    this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
  }

  private emitEmptyTray(tray: keyof WorkbenchTrays): void {
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
    this.eventQueue.push({
      type: 'EMPTY_TRAY_HINT',
      tray,
      sourceType: TRAY_SOURCE_STATION[tray],
    });
  }

  private handleWorkbenchSwipeRoll(): void {
    const wrap = this.state.workbench.activeWrap;
    if (!wrap || !wrap.tortillaLaid || wrap.rolled) return;
    wrap.rolled = true;
    wrap.rollAnimTimer = 0.18;
    // Smooth flow: Lv3 auto-package OR default tap-to-package (auto-package when no grill needed on 1-1? Let's keep explicit tap OR auto when wrapAutoPackage; actually let's allow immediate tap on paper bag OR auto-package if upgraded!)
    if (this.mods.wrapAutoPackage) {
      wrap.packaged = true;
    }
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
    if (!wrap || !wrap.rolled || wrap.grilled || wrap.burned) return;

    // Find an idle Grill G on the kitchen map
    let idleGrill: StationRuntime | null = null;
    for (const st of this.state.stations.values()) {
      if (st.type === 'GRILL' && st.state === 'IDLE' && !st.item && !st.onFire) {
        idleGrill = st;
        break;
      }
    }
    if (!idleGrill) {
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'lower',
        x: 375,
        y: 1050,
        text: '没有空闲的压烤盘 G！',
        color: 0xfca5a5,
      });
      return;
    }

    this.clearWrapFromSource(slotIndex);
    idleGrill.item = { kind: 'WRAP_ITEM', wrap };
    idleGrill.state = 'PROCESSING';
    idleGrill.progress = 0;
    idleGrill.overcookTimer = 0;
    idleGrill.cookDuration = this.mods.grillDuration;

    if (this.mods.autoTortilla && !this.state.workbench.activeWrap && this.state.workbench.trays.tortilla > 0) {
      this.state.workbench.trays.tortilla -= 1;
      this.state.workbench.activeWrap = createFreshWrap();
    }

    this.eventQueue.push({ type: 'SFX', cue: 'SFX_GRILL_PRESS' });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'middle',
      x: idleGrill.x,
      y: idleGrill.y,
      text: '压烤中…主案板已空出！',
      color: 0xfde047,
    });
  }

  private handleFeedWrapToOldMan(slotIndex: -1 | 0 | 1): void {
    const wrap = this.getWrapFromSource(slotIndex);
    if (!wrap) return;
    this.clearWrapFromSource(slotIndex);
    grantOldManSnackBuff(this.state.actors.AI_OR_P2, this.eventQueue);
    if (this.mods.autoTortilla && !this.state.workbench.activeWrap && this.state.workbench.trays.tortilla > 0) {
      this.state.workbench.trays.tortilla -= 1;
      this.state.workbench.activeWrap = createFreshWrap();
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

    // Auto-package if rolled & player drags directly to customer (silky mobile UX!)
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

    // Accepted!
    this.clearWrapFromSource(slotIdx);
    this.fulfillOrderItem(cust, wrapOrder, evalRes.verdict === 'perfect');

    if (
      slotIdx === -1 &&
      this.mods.autoTortilla &&
      this.state.workbench.trays.tortilla > 0
    ) {
      this.state.workbench.trays.tortilla -= 1;
      this.state.workbench.activeWrap = createFreshWrap();
    }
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
    const trayKey = trayMap[side];
    if (this.state.workbench.trays[trayKey] <= 0) {
      this.emitEmptyTray(trayKey);
      return;
    }

    const itemOrder = cust.items.find((it) => it.kind === side && !it.fulfilled);
    if (!itemOrder) {
      // Special rule: dragging Basbousa to ANY waiting customer heals patience!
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

    this.fulfillOrderItem(cust, itemOrder, true);
  }

  private fulfillOrderItem(
    cust: NonNullable<StageState['customers'][number]>,
    item: OrderItemSpec,
    isPerfect: boolean,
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
      this.state.maxCombo = Math.max(this.state.maxCombo, this.state.combo);
      this.state.perfectOrders += 1;
    } else {
      this.state.combo = 0;
    }

    const comboMult = isPerfect ? getComboMultiplier(this.state.combo) : 1.0;
    const basePart = isPerfect ? item.basePrice : Math.round(item.basePrice * 0.55);
    const feverMult = this.state.feverTimer > 0 ? 2.0 : 1.0;
    const endlessMult =
      this.state.mode === 'endless' ? 1.0 + 0.08 * (this.state.endlessWave - 1) : 1.0;

    const payout = Math.round(
      (basePart + speedTip * cust.tipMultiplier) * comboMult * feverMult * endlessMult,
    );
    cust.pendingGold += payout;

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

    let collected = 0;
    if (coinId !== undefined) {
      const idx = this.state.coinPiles.findIndex((c) => c.id === coinId);
      if (idx !== -1) {
        collected += this.state.coinPiles[idx]!.amount;
        this.state.coinPiles.splice(idx, 1);
      }
    } else {
      for (const pile of this.state.coinPiles) {
        collected += pile.amount;
      }
      this.state.coinPiles = [];
    }

    if (collected > 0) {
      this.state.collectedGold += collected;
      this.state.score += collected;
      this.eventQueue.push({ type: 'SFX', cue: 'SFX_COIN_SWEEP' });
      this.eventQueue.push({ type: 'HAPTIC', kind: 'light' });
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 375,
        y: 300,
        text: `收币 +${collected}`,
        color: 0xfde047,
      });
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
      const recovery = cust.pendingGold + 20;
      spawnCoinPile(this.state, customerSlot, recovery, this.mods, this.eventQueue);
      this.state.customers[customerSlot] = null;
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 110 + customerSlot * 175,
        y: 205,
        text: `追回餐费+赔礼 ${recovery}！`,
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
    if (th.hp <= 0) {
      th.active = false;
      th.stunTimer = 12.0;
      this.state.collectedGold += 25;
      this.state.score += 25;
      this.eventQueue.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 630,
        y: 230,
        text: '击飞小偷！赏金 +25',
        color: 0x86efac,
      });
    }
  }

  private handleFeedBasbousa(customerSlot: number): void {
    const cust = this.state.customers[customerSlot];
    if (!cust || cust.phase !== 'WAITING') return;
    if (this.state.workbench.trays.basbousa <= 0) {
      this.emitEmptyTray('basbousa');
      return;
    }
    this.state.workbench.trays.basbousa -= 1;
    cust.patience = Math.min(cust.maxPatience, cust.patience + cust.maxPatience * 0.6);
    cust.expression = 'HEART_EYES';
    this.eventQueue.push({ type: 'SFX', cue: 'SFX_BASBOUSA_HEAL' });
    this.eventQueue.push({
      type: 'FLOATING_TEXT',
      zone: 'upper',
      x: 110 + customerSlot * 175,
      y: 205,
      text: '巴斯布萨甜点急救！耐心大回血',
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

  private updateTutorialHint(): void {
    const st = this.state;
    if (st.mode !== 'campaign') {
      st.activeTutorial = null;
      return;
    }

    // Level 1-1 step-by-step non-blocking white-glove tutorial
    if (st.levelId === '1-1') {
      const wb = st.workbench;
      if (st.servedOrders === 0) {
        if (!wb.activeWrap) {
          st.activeTutorial = {
            id: 'tut_1_1_lay',
            text: '① 点左侧【面饼皮】铺平，再加【烤肉】！',
            targetZone: 'lower',
            gesture: 'tap',
            targetKey: 'tortilla',
          };
          return;
        }
        if ((wb.activeWrap.bitmask & WrapBit.MEAT_1X) === 0) {
          st.activeTutorial = {
            id: 'tut_1_1_meat',
            text: '② 点击【烤肉槽】铺上喷香烤肉！',
            targetZone: 'lower',
            gesture: 'tap',
            targetKey: 'meat',
          };
          return;
        }
        if (!wb.activeWrap.rolled) {
          st.activeTutorial = {
            id: 'tut_1_1_roll',
            text: '③ 在案板向上一滑（或点卷起按钮）卷起卷饼！',
            targetZone: 'lower',
            gesture: 'swipe_up',
            targetKey: 'wrap_mat',
          };
          return;
        }
        st.activeTutorial = {
          id: 'tut_1_1_serve',
          text: '④ 把卷饼拖给上方第一位客人（或点客人头像快速上菜）！',
          targetZone: 'upper',
          gesture: 'drag',
          targetKey: 'customer_0',
        };
        return;
      }

      if (st.coinPiles.length > 0 && st.collectedGold === 0) {
        st.activeTutorial = {
          id: 'tut_1_1_coins',
          text: '⑤ 横划/点击柜台金币收钱！打烊前漏收会作废哦',
          targetZone: 'upper',
          gesture: 'swipe_horiz',
          targetKey: 'coins',
        };
        return;
      }

      if (wb.trays.meat <= 2) {
        st.activeTutorial = {
          id: 'tut_1_1_spit',
          text: '肉快没啦！点中区烤肉柱 S 切肉，再点传菜口 P 补货！',
          targetZone: 'middle',
          gesture: 'tap',
          targetKey: 'SPIT',
        };
        return;
      }
    }

    // Dynamic fire / beggar / thief contextual hints
    for (const s of st.stations.values()) {
      if (s.onFire || s.state === 'BURNED_ON_FIRE') {
        st.activeTutorial = {
          id: 'tut_fire',
          text: '🔥 起火了！点灭火器 E 拿取，再点起火灶台灭火！',
          targetZone: 'middle',
          gesture: 'tap',
          targetKey: 'EXTINGUISHER',
        };
        return;
      }
    }
    if (st.thief.active) {
      st.activeTutorial = {
        id: 'tut_thief',
        text: '🦝 小偷潜入窗角！连点小偷把他击飞！',
        targetZone: 'upper',
        gesture: 'tap',
        targetKey: 'thief',
      };
      return;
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
    };
    st.outcome = outcome;
    this.eventQueue.push({ type: 'STAGE_FINISHED', outcome });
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
