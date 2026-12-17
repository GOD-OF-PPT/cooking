import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import type { AudioManager } from '@audio/AudioManager';
import type { SfxCueId } from '@audio/SynthSfxBank';
import type { CloudProfileService, GameplaySpeedMult, LeaderboardSnapshot } from '@data/cloudSync';
import type { GameCatalog } from '@data/loader';
import type { SaveStore } from '@data/saveStore';
import { ApplianceBayView } from '@render/ApplianceBayView';
import type { AtlasRegistry } from '@render/AtlasRegistry';
import { UpperStreetView } from '@render/UpperStreetView';
import { VfxLayerView } from '@render/VfxLayerView';
import { DESIGN_WIDTH } from '@render/ViewportScaler';
import {
  WORKBENCH_ZONES,
  WorkbenchView,
  type DragPayload,
  type SauceTrayKey,
} from '@render/WorkbenchView';
import type { CoopNetworkSession } from '@net/CoopClient';
import { StageSimulation, type StageConfig } from '@sim/StageSimulation';
import type { SideServeKind } from '@sim/WorkbenchVisibility';
import {
  evaluateWrapDelivery,
  findMatchingCustomerSlots,
  isWrapMismatchedForAllCustomers,
} from '@sim/WrapAssembly';
import type { OldManDuty, SimCommand, SimEvent, StageOutcome, WorkbenchTrays } from '@sim/types';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftButton,
  createCraftModal,
  createCraftNineSlice,
  drawDashedRect,
  fitTextWidth,
} from './CraftComponents';
import { drawCraftIcon } from './CraftIcons';
import { buildLevelLeaderboardOverlay } from './LeaderboardModal';
import { PreShiftBoardModal } from './PreShiftBoardModal';
import { SettlementView } from './SettlementView';

export interface StageSceneCallbacks {
  onExitToHome: () => void;
  onExitToWorkshop: () => void;
  onPlayNextLevel: (nextLevelId: string) => void;
  onReplay: (config: StageConfig) => void;
}

const DRAG_SPRITE_MAP: Record<SideServeKind, string> = {
  fries: 'food_fries',
  orange_juice: 'food_orange_juice',
  cola: 'food_cola',
  kibbeh: 'food_kibbeh',
  basbousa: 'food_basbousa',
  soup: 'food_soup_bowl',
};

const SAUCE_SPRITE_MAP: Record<SauceTrayKey, { sprite: string; color: number }> = {
  mayo: { sprite: 'prop_bottle_mayo', color: 0xfaf3e0 },
  pomegranate: { sprite: 'prop_bottle_pomegranate', color: 0x881337 },
  harissa: { sprite: 'prop_bottle_harissa', color: 0xdc2626 },
};

/**
 * Unified Zero-Switch, Zero-Joystick, Zero-Border 9:16 Stop-Motion Battle Scene for 《老板来一卷》.
 * - Top (Y: 0..84): Slim walnut HUD bar (zero WeChat capsule overlap!)
 * - Upper (Y: 84..314): Bazaar service window, 3–4 wide clear customer cards with live golden match glow, brass coin sill
 * - Middle (Y: 314..848): Full-width dollhouse kitchen with 1-tap smart dispatch, 3-step stitched queue, 1-tap auto-extinguish & swipe-dash
 * - Bottom (Y: 848..1334): Big ceramic topping bowls (tap empty = auto-dispatch refill!), tap-mat pita slap, 60px parabolic flick-to-serve & 1-tap side dishes
 */
export class StageScene {
  public readonly view = new Container();
  public readonly sim: StageSimulation;

  private readonly catalog: GameCatalog;
  private readonly saveStore: SaveStore;
  private readonly atlases: AtlasRegistry;
  private readonly audio: AudioManager;
  private readonly cloudSync: CloudProfileService;
  private readonly config: StageConfig;
  private readonly callbacks: StageSceneCallbacks;

  private readonly upperView: UpperStreetView;
  private readonly applianceBayView: ApplianceBayView;
  private readonly workbenchView: WorkbenchView;
  private readonly vfxView: VfxLayerView;

  private readonly hudLayer = new Container();
  private readonly coopBanner = new Container();
  private readonly tutorialBanner = new Container();
  private readonly dragGhostLayer = new Container();
  private readonly modalLayer = new Container();

  private readonly coopSession: CoopNetworkSession | null;
  private isOnlineCoop: boolean;
  private isCoopGuest: boolean;
  private coopSnapshotAccum = 0;
  private pendingCoopEvents: SimEvent[] = [];
  private coopBannerText: Text | null = null;

  private scoreText!: Text;
  private timerText!: Text;
  private comboText!: Text;
  private tutorialText!: Text;
  private speedBtnContainer = new Container();
  private speedMultiplier: GameplaySpeedMult = 1;
  private displayedScore = 0;
  private scorePopTimer = 0;
  private microShakeTimer = 0;
  private latestRankSnapshot: LeaderboardSnapshot | null = null;
  private leaderboardModalNode: Container | null = null;

  private activeDrag: DragPayload | null = null;
  private dragStartLocal: { x: number; y: number } | null = null;
  private dragGhostSprite: Sprite | null = null;
  private readonly sauceTrailGfx = new Graphics();
  private sauceDrizzledInDrag = false;
  private activeSettlement: SettlementView | null = null;
  private anyAlertActive = false;
  private settled = false;
  private readonly keysDown = new Set<string>();
  private readonly handleKeyDown: (e: KeyboardEvent) => void;
  private readonly handleKeyUp: (e: KeyboardEvent) => void;

  constructor(
    app: Application,
    catalog: GameCatalog,
    saveStore: SaveStore,
    atlases: AtlasRegistry,
    audio: AudioManager,
    cloudSync: CloudProfileService,
    config: StageConfig,
    callbacks: StageSceneCallbacks,
  ) {
    this.catalog = catalog;
    this.saveStore = saveStore;
    this.atlases = atlases;
    this.audio = audio;
    this.cloudSync = cloudSync;
    this.coopSession = config.coopSession ?? null;
    this.isOnlineCoop = Boolean(this.coopSession);
    this.isCoopGuest = Boolean(this.coopSession && !this.coopSession.isHost());
    this.speedMultiplier = this.isOnlineCoop ? 1 : cloudSync.getProfile().preferredSpeed;
    this.config = config;
    this.callbacks = callbacks;

    this.sim = new StageSimulation(catalog, saveStore.getState(), config);
    if (this.isOnlineCoop) {
      this.sim.state.activeControlledId = this.isCoopGuest ? 'AI_OR_P2' : 'P1';
    }

    const cycleOldManDuty = (): void => {
      const stations = Array.from(this.sim.state.stations.values());
      const hasFryer = stations.some((s) => s.type === 'FRYER');
      const hasGrillOrDrink = stations.some(
        (s) => s.type === 'GRILL' || s.type === 'SODA_MACHINE' || s.type === 'SOUP_POT',
      );
      const hasHallThreat =
        this.sim.state.mode === 'endless' ||
        this.sim.state.chapter >= 2 ||
        this.sim.state.levelId.endsWith('-5') ||
        Boolean(this.sim.levelSpec?.gimmicks.some((g) => /盗|乞丐|偷/.test(g.name)));
      const order: OldManDuty[] = ['SPIT_POST'];
      if (hasFryer) order.push('FRY_PREP');
      if (hasGrillOrDrink) order.push('GRILL_DRINK');
      if (hasHallThreat) order.push('HALL_GUARD');

      if (order.length <= 1) {
        this.audio.playSfx('SFX_UI_LOCKED');
        this.audio.pulseHaptic('light');
        this.vfxView.spawnFloatingText(140, 395, '1-2 解锁更多老头驻守工位', 0xf6e3c2);
        return;
      }
      const cur =
        this.sim.state.oldManDuty === 'SPIT_SOUP' ? 'GRILL_DRINK' : this.sim.state.oldManDuty;
      const idx = order.indexOf(cur);
      const next = order[(idx < 0 ? 0 : idx + 1) % order.length]!;
      this.dispatchCommand({ type: 'SET_OLDMAN_DUTY', duty: next });
    };

    const handleTapOldManSmart = (): void => {
      const st = this.sim.state;
      if (st.workbench.stagingSlots[0]?.burned) {
        this.feedWrapToOldManWithVfx(0);
        return;
      }
      if (st.workbench.stagingSlots[1]?.burned) {
        this.feedWrapToOldManWithVfx(1);
        return;
      }
      if (
        st.workbench.activeWrap &&
        (st.workbench.activeWrap.burned ||
          isWrapMismatchedForAllCustomers(st.customers, st.workbench.activeWrap))
      ) {
        this.feedWrapToOldManWithVfx(-1);
        return;
      }
      // V8 L2: Patting sleeping Red-Fez Old Man immediately wakes him up with a comical hop!
      if (st.oldManSleeping) {
        this.applianceBayView.triggerOldManEatHop();
        this.dispatchCommand({ type: 'WAKE_OLDMAN' });
        return;
      }
      cycleOldManDuty();
    };

    this.upperView = new UpperStreetView(catalog, atlases, {
      onTapCustomerSlot: (slotIdx) => this.handleQuickTapCustomer(slotIdx),
      onBonkBeggar: (slotIdx) =>
        this.dispatchCommand({ type: 'UPPER_BONK_BEGGAR', customerSlot: slotIdx }),
      onSwipeCoins: (coinId) => {
        const piles =
          coinId !== undefined
            ? this.sim.state.coinPiles.filter((p) => p.id === coinId)
            : this.sim.state.coinPiles.slice(0, 3);
        const coinTex = this.atlases.getCraftSprite('prop_coins');
        if (coinTex) {
          piles.forEach((p, idx) => {
            const cx = Math.round(92 + p.xRatio * 566);
            this.vfxView.spawnFlyingSprite(coinTex, cx, 330, 238, 38, {
              size: 36,
              arcHeight: 42 + idx * 14,
              duration: 0.28 + idx * 0.04,
              burstColor: 0xfde047,
              burstCount: 4,
              spinRate: 6,
            });
          });
        }
        this.dispatchCommand({ type: 'UPPER_SWIPE_COINS', coinId });
      },
      onWhackThief: () => this.dispatchCommand({ type: 'UPPER_WHACK_THIEF' }),
      onCycleOldManDuty: cycleOldManDuty,
      onTapHallGuardOldMan: handleTapOldManSmart,
    });

    this.applianceBayView = new ApplianceBayView(
      catalog,
      atlases,
      this.sim.state,
      this.sim.unlockedRecipes,
      this.sim.mods,
      {
        onCarveSpit: (strokes) => this.dispatchCommand({ type: 'BAY_CARVE_SPIT', strokes }),
        onChopPrep: () => this.dispatchCommand({ type: 'BAY_CHOP_PREP' }),
        onTapFryer: (preferKibbeh) => this.dispatchCommand({ type: 'BAY_TAP_FRYER', preferKibbeh }),
        onTapGrill: () => this.dispatchCommand({ type: 'BAY_TAP_GRILL' }),
        onTapDrinkSoup: (targetSide) =>
          this.dispatchCommand({ type: 'BAY_TAP_DRINK_SOUP', targetSide }),
        onExtinguishAll: () => this.dispatchCommand({ type: 'BAY_EXTINGUISH_ALL' }),
        onClearHazard: () => this.dispatchCommand({ type: 'BAY_CLEAR_HAZARD' }),
        onAssignOldManDuty: (duty) => this.dispatchCommand({ type: 'SET_OLDMAN_DUTY', duty }),
        onCycleOldManDuty: cycleOldManDuty,
        onTapOldMan: handleTapOldManSmart,
        onSpitSlashFx: (sx, sy) => this.vfxView.spawnKnifeSlashArc(sx, sy),
        onLockedApplianceTap: (sx, sy, hint) => {
          this.audio.playSfx('SFX_UI_LOCKED');
          this.audio.pulseHaptic('light');
          this.vfxView.spawnFloatingText(sx, sy, hint, 0xf6e3c2);
        },
      },
    );

    const TRAY_FLY_SPRITE: Partial<Record<keyof WorkbenchTrays, string>> = {
      meat: 'food_meat',
      pickle: 'food_pickle',
      fries: 'food_fries',
      tomatoOnion: 'food_tomato_onion',
      cheese: 'food_cheese',
    };

    this.workbenchView = new WorkbenchView(
      catalog,
      atlases,
      this.sim.unlockedRecipes,
      this.sim.mods,
      {
        onTapMat: () => {
          const hadWrap = Boolean(this.sim.state.workbench.activeWrap);
          this.dispatchCommand({ type: 'WB_TAP_MAT' });
          if (!hadWrap && this.sim.state.workbench.activeWrap) {
            this.workbenchView.notifyTortillaFlight(0.15);
            const from = this.workbenchView.getTrayScreenCenter('tortilla');
            const to = this.workbenchView.getWrapMatCenter();
            this.vfxView.spawnFlyingSprite(
              this.atlases.getCraftSprite('food_tortilla'),
              from.x,
              from.y,
              to.x,
              to.y,
              {
                size: 108,
                arcHeight: 46,
                duration: 0.15,
                burstCount: 0,
                spinRate: 3.4,
                onLand: () => {
                  this.vfxView.spawnFlourPuff(to.x, to.y, 9);
                  this.workbenchView.triggerWrapBounce(1.1);
                },
              },
            );
          }
        },
        onTapTray: (tray) => {
          const hadWrap = Boolean(this.sim.state.workbench.activeWrap);
          const stockBefore = this.sim.state.workbench.trays[tray];
          this.dispatchCommand({ type: 'WB_TAP_TRAY', tray });
          if (!hadWrap && this.sim.state.workbench.activeWrap) {
            this.spawnAutoTortillaSlapVfx();
          }
          const spriteKey = TRAY_FLY_SPRITE[tray];
          if (
            stockBefore > 0 &&
            spriteKey &&
            this.sim.state.workbench.activeWrap &&
            this.sim.state.workbench.trays[tray] < stockBefore
          ) {
            const from = this.workbenchView.getTrayScreenCenter(tray);
            const to = this.workbenchView.getWrapMatCenter();
            this.vfxView.spawnFlyingSprite(
              this.atlases.getCraftSprite(spriteKey),
              from.x,
              from.y,
              to.x + (Math.random() - 0.5) * 34,
              to.y + (Math.random() - 0.5) * 26,
              {
                size: 62,
                arcHeight: 54,
                duration: 0.19,
                burstColor: 0xfef3c7,
                burstCount: 5,
                spinRate: from.x <= to.x ? 4.4 : -4.4,
                onLand: () => this.workbenchView.triggerWrapBounce(0.9),
              },
            );
          }
        },
        onDrizzleSauce: (sauce) => this.executeSauceDrizzleWithVfx(sauce),
        onSwipeRoll: () => {
          this.dispatchCommand({ type: 'WB_SWIPE_ROLL' });
          const to = this.workbenchView.getWrapMatCenter();
          this.vfxView.spawnFlourPuff(to.x, to.y, 10);
          this.vfxView.spawnBurst(to.x, to.y, 0xfde047, 7);
        },
        onPackageWrap: (slotIndex) => this.dispatchCommand({ type: 'WB_PACKAGE_WRAP', slotIndex }),
        onAutoServeWrap: (wrapSource) =>
          this.dispatchCommand({ type: 'WB_AUTO_SERVE_WRAP', wrapSource }),
        onAutoServeSide: (side) =>
          this.dispatchCommand({ type: 'WB_AUTO_SERVE_SIDE', side }),
        onSendToGrill: (slotIndex) =>
          this.dispatchCommand({ type: 'WB_SEND_WRAP_TO_GRILL', slotIndex }),
        onPullGrill: () => {
          this.microShakeTimer = 0.12;
          this.dispatchCommand({ type: 'WB_PULL_GRILL' });
        },
        onFeedOldMan: (slotIndex) => this.feedWrapToOldManWithVfx(slotIndex),
        onCycleOldManDuty: cycleOldManDuty,
        onTriggerNearThumbBoost: () =>
          this.dispatchCommand({ type: 'TRIGGER_NEAR_THUMB_BOOST' }),
        onExtinguishAll: () => {
          this.microShakeTimer = 0.14;
          this.dispatchCommand({ type: 'BAY_EXTINGUISH_ALL' });
        },
        onDragStartItem: (payload, gx, gy) => this.beginDrag(payload, gx, gy),
        onLockedPropTap: (sx, sy, hint) => {
          this.audio.playSfx('SFX_UI_LOCKED');
          this.audio.pulseHaptic('light');
          this.vfxView.spawnFloatingText(sx, sy, hint, 0xf6e3c2);
        },
        onRollGestureHint: () => {
          this.audio.playSfx('SFX_UI_CLICK');
          this.audio.pulseHaptic('light');
          this.vfxView.spawnFloatingText(375, 1085, '向上一滑卷起套袋 ↑', 0xfef08a);
        },
        onSelectCustomerHint: () => {
          this.audio.playSfx('SFX_UI_CLICK');
          this.audio.pulseHaptic('light');
          this.vfxView.spawnFloatingText(375, 1055, '点选上方目标顾客出餐（或朝客人上甩）!', 0xfef08a);
        },
      },
    );

    this.vfxView = new VfxLayerView();

    this.view.addChild(
      this.applianceBayView.view,
      this.upperView.view,
      this.workbenchView.view,
      this.vfxView.view,
      this.hudLayer,
      this.coopBanner,
      this.tutorialBanner,
      this.sauceTrailGfx,
      this.dragGhostLayer,
      this.modalLayer,
    );
    void app;

    this.buildTopHud();
    this.buildCoopBanner();
    this.buildTutorialBanner();
    this.bindGlobalDrag();
    this.bindCoopSession();

    // V6 Pre-Shift Corkboard Ritual (solo campaign & endless; skipped in online 2P & QA battle presets)
    if (!this.isOnlineCoop && !config.skipPreShift) {
      this.openPreShiftBoard();
    }

    // Desktop keyboard accessibility (WASD/Arrows + Space + Shift dash)
    this.handleKeyDown = (e: KeyboardEvent) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(
          e.code,
        )
      ) {
        this.keysDown.add(e.code);
      } else if (e.code === 'Space' || e.code === 'Enter') {
        this.dispatchCommand({ type: 'ACTION_BUTTON' });
      } else if (e.code === 'KeyF') {
        this.cycleSpeedMultiplier();
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        const actor = this.sim.state.actors[this.sim.state.activeControlledId];
        const dir =
          actor.facing === 'E'
            ? [1, 0]
            : actor.facing === 'W'
              ? [-1, 0]
              : actor.facing === 'N'
                ? [0, -1]
                : [0, 1];
        this.dispatchCommand({ type: 'DOUBLE_TAP_DASH', dirX: dir[0]!, dirY: dir[1]! });
      }
    };
    this.handleKeyUp = (e: KeyboardEvent) => {
      this.keysDown.delete(e.code);
      if (this.keysDown.size === 0) {
        this.dispatchCommand({ type: 'JOYSTICK_MOVE', dx: 0, dy: 0 });
      }
    };
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private openPreShiftBoard(): void {
    this.sim.dispatch({ type: 'SET_PAUSED', paused: true });
    this.modalLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    const board = new PreShiftBoardModal({
      catalog: this.catalog,
      atlases: this.atlases,
      audio: this.audio,
      levelId: this.sim.state.levelId,
      title: this.sim.state.title,
      levelSpec: this.sim.levelSpec,
      shiftTheme: this.sim.state.shiftTheme,
      initialDuty: this.sim.state.oldManDuty,
      unlockedRecipes: this.sim.unlockedRecipes,
      onCancel: () => {
        this.modalLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
        this.callbacks.onExitToHome();
      },
      onStartShift: (chosenDuty) => {
        this.modalLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
        this.sim.dispatch({ type: 'SET_OLDMAN_DUTY', duty: chosenDuty });
        this.sim.dispatch({ type: 'SET_PAUSED', paused: false });
      },
    });
    this.modalLayer.addChild(board.view);
  }

  private buildIconPatchButton(
    x: number,
    y: number,
    w: number,
    h: number,
    variant: 'linen' | 'cork',
    iconKind: 'pause' | 'book',
    onTap: () => void,
  ): Container {
    const root = new Container();
    root.position.set(x, y);
    const slice = createCraftNineSlice(variant === 'cork' ? 'ui_btn_cork' : 'ui_btn_linen', w, h, 0.24);
    if (slice) {
      root.addChild(slice);
      const ic = new Graphics();
      drawCraftIcon(ic, iconKind, w / 2, h / 2, 23, CRAFT_PALETTE.espresso);
      root.addChild(ic);
    } else {
      const fill = variant === 'cork' ? CRAFT_PALETTE.cork : CRAFT_PALETTE.linen;
      const bg = new Graphics();
      bg.roundRect(0, 0, w, h, 10)
        .fill({ color: fill })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.2 });
      drawDashedRect(bg, 4, 4, w - 8, h - 8, CRAFT_PALETTE.stitchRed, 5, 4, 1.2);
      drawCraftIcon(bg, iconKind, w / 2, h / 2, 24, CRAFT_PALETTE.espresso);
      root.addChild(bg);
    }
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.on('pointertap', () => {
      this.audio.unlockOnGesture();
      this.audio.playSfx('SFX_UI_CLICK');
      onTap();
    });
    return root;
  }

  private tagActorCommand(cmd: SimCommand, actorId: 'P1' | 'AI_OR_P2'): SimCommand {
    switch (cmd.type) {
      case 'TAP_TILE':
      case 'KITCHEN_SMART_DISPATCH':
      case 'DOUBLE_TAP_DASH':
      case 'JOYSTICK_MOVE':
      case 'ACTION_BUTTON':
      case 'THROW_RAW':
        return { ...cmd, actorId };
      default:
        return cmd;
    }
  }

  private dispatchCommand(cmd: SimCommand): void {
    if (this.isOnlineCoop && this.coopSession) {
      const localActor: 'P1' | 'AI_OR_P2' = this.isCoopGuest ? 'AI_OR_P2' : 'P1';
      const tagged = this.tagActorCommand(cmd, localActor);
      if (this.isCoopGuest) {
        this.coopSession.sendCommand(tagged);
        return;
      }
      this.sim.dispatch(tagged);
      return;
    }
    this.sim.dispatch(cmd);
  }

  private bindCoopSession(): void {
    if (!this.coopSession) return;
    this.coopSession.setMatchHandlers({
      onRemoteCommand: (cmd) => {
        if (this.isCoopGuest) return;
        const tagged = this.tagActorCommand(cmd, 'AI_OR_P2');
        this.sim.dispatch(tagged);
      },
      onSnapshot: (snap, remoteEvents) => {
        if (!this.isCoopGuest) return;
        this.sim.applyCoopFullSnapshot(snap);
        this.processSimEvents(remoteEvents);
      },
      onEmote: (_role, name, text) => {
        this.vfxView.spawnFloatingText(375, 138, `${name}：${text}`, 0xfde047);
      },
      onPeerLeft: (_role, name) => {
        if (!this.isCoopGuest) {
          this.sim.setCoopPartnerDisconnected(true);
          this.vfxView.spawnFloatingText(375, 150, `搭档 ${name} 暂离，红帽厨师已自动接管!`, 0xfde047);
          if (this.coopBannerText) {
            this.coopBannerText.text = `联机房 ${this.coopSession?.roomCode ?? ''} · 红帽搭档AI代打中`;
            fitTextWidth(this.coopBannerText, 404);
          }
        } else {
          this.isCoopGuest = false;
          this.isOnlineCoop = false;
          this.sim.setCoopPartnerDisconnected(true);
          this.vfxView.spawnFloatingText(375, 150, `房主 ${name} 断开，已无缝切至本地续玩`, 0xfde047);
          if (this.coopBannerText) {
            this.coopBannerText.text = '联机已断开 · 本地双厨继续营业';
            fitTextWidth(this.coopBannerText, 404);
          }
        }
      },
      onDisconnected: () => {
        if (this.isCoopGuest) {
          this.isCoopGuest = false;
          this.isOnlineCoop = false;
          this.sim.setCoopPartnerDisconnected(true);
          this.vfxView.spawnFloatingText(375, 150, '网络波动断开，已自动切至本地双厨续玩', 0xfde047);
        } else if (this.isOnlineCoop) {
          this.sim.setCoopPartnerDisconnected(true);
        }
      },
    });
  }

  private buildCoopBanner(): void {
    if (!this.isOnlineCoop || !this.coopSession) {
      this.coopBanner.visible = false;
      return;
    }
    this.coopBanner.position.set(165, 80);
    const bg = new Graphics();
    bg.roundRect(0, 0, 420, 28, 9)
      .fill({ color: 0x231710, alpha: 0.9 })
      .stroke({ color: 0xf5c542, width: 1.8 });
    this.coopBanner.addChild(bg);

    const roleLabel = this.isCoopGuest ? '2P 搓卷窗口主理人' : '1P 热厨大厨具主厨';
    const partnerName = this.coopSession.getPartner()?.name;
    const labelText = partnerName
      ? `联机房 ${this.coopSession.roomCode} · ${roleLabel} · 搭档：${partnerName}`
      : `联机房 ${this.coopSession.roomCode} · ${roleLabel}`;
    const txt = new Text({
      text: labelText,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 13,
        fontWeight: '900',
        fill: 0xfef08a,
      },
    });
    txt.anchor.set(0.5);
    txt.position.set(210, 14);
    fitTextWidth(txt, 404);
    this.coopBannerText = txt;
    this.coopBanner.addChild(txt);
    this.coopBanner.visible = true;
  }

  private cycleSpeedMultiplier(): void {
    if (this.isOnlineCoop) {
      this.audio.playSfx('SFX_UI_LOCKED');
      this.vfxView.spawnFloatingText(375, 118, '在线双人联机锁定 1x 同步节奏', 0xfde047);
      return;
    }
    const next: GameplaySpeedMult =
      this.speedMultiplier === 1 ? 1.5 : this.speedMultiplier === 1.5 ? 2 : 1;
    this.speedMultiplier = next;
    this.cloudSync.setPreferredSpeed(next);
    this.audio.unlockOnGesture();
    this.audio.playSfx('SFX_UI_TOGGLE');
    this.audio.setBgmSpeedMultiplier(next);
    this.renderSpeedToggleButton();
    const msg =
      next === 2 ? '极速营业 2.0x！' : next === 1.5 ? '加速营业 1.5x！' : '恢复常速 1.0x';
    this.vfxView.spawnFloatingText(375, 118, msg, 0xfde047);
  }

  private renderSpeedToggleButton(): void {
    this.speedBtnContainer.removeChildren().forEach((c) => c.destroy({ children: true }));
    const w = 90;
    const h = 48;
    const mult = this.speedMultiplier;
    const txtColor = mult === 2 ? 0xfbf7ee : CRAFT_PALETTE.espresso;

    const slice = createCraftNineSlice(
      mult === 2 ? 'ui_btn_terracotta' : mult === 1.5 ? 'ui_btn_cork' : 'ui_btn_linen',
      w,
      h,
      0.22,
    );
    if (slice) {
      if (mult === 1.5) slice.tint = 0xffe49c;
      this.speedBtnContainer.addChild(slice);
    } else {
      const bg = new Graphics();
      bg.roundRect(0, 0, w, h, 10)
        .fill({ color: mult === 2 ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.2 });
      this.speedBtnContainer.addChild(bg);
    }

    const lbl = new Text({
      text: this.isOnlineCoop
        ? '1x 联机'
        : mult === 2
          ? '2x 极速'
          : mult === 1.5
            ? '1.5x 加速'
            : '1x 常速',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 14,
        fontWeight: '900',
        fill: txtColor,
      },
    });
    lbl.anchor.set(0.5);
    lbl.position.set(w / 2, h / 2);
    fitTextWidth(lbl, w - 14);
    this.speedBtnContainer.addChild(lbl);
  }

  /** Dark-walnut horizontal timber lintel HUD (`Y: 0..76`, avoiding WeChat top-right capsule X: 550..750). */
  private buildTopHud(): void {
    const bar = new Graphics();
    bar.rect(0, 0, DESIGN_WIDTH, 76).fill({ color: 0x472c1a });
    // Subtle matte horizontal walnut wood grain streaks matching `v7_option_a_appliance_bay.jpg`
    for (const [gy, col, alpha] of [
      [10, 0x6b4528, 0.35],
      [24, 0x2e1a0e, 0.28],
      [42, 0x734b2b, 0.28],
      [58, 0x2a180d, 0.32],
      [70, 0x6e4729, 0.3],
    ] as const) {
      bar.rect(0, gy, DESIGN_WIDTH, 3).fill({ color: col, alpha });
    }
    bar.moveTo(0, 75.5).lineTo(DESIGN_WIDTH, 75.5).stroke({ color: 0x1e1008, width: 2.5 });
    this.hudLayer.addChild(bar);

    this.hudLayer.addChild(
      this.buildIconPatchButton(12, 14, 50, 48, 'linen', 'pause', () => this.openPauseAndRecipes()),
    );
    this.hudLayer.addChild(
      this.buildIconPatchButton(68, 14, 50, 48, 'cork', 'book', () => this.openPauseAndRecipes()),
    );

    // Tactile 1x / 1.5x / 2x Speed Toggle Button (`X: 124..208`)
    this.speedBtnContainer.position.set(124, 14);
    this.speedBtnContainer.eventMode = 'static';
    this.speedBtnContainer.cursor = 'pointer';
    this.speedBtnContainer.on('pointertap', () => this.cycleSpeedMultiplier());
    this.renderSpeedToggleButton();
    this.audio.setBgmSpeedMultiplier(this.speedMultiplier);
    this.hudLayer.addChild(this.speedBtnContainer);

    // Stitched linen score + timer plaque (`X: 218..544`, 100% clear of speed button & WeChat capsule `554..734`!)
    const infoSlice = createCraftNineSlice('ui_btn_linen', 326, 54, 0.22);
    if (infoSlice) {
      infoSlice.position.set(218, 11);
      this.hudLayer.addChild(infoSlice);
    }
    const infoCard = new Graphics();
    if (!infoSlice) {
      infoCard
        .roundRect(218, 11, 326, 54, 10)
        .fill({ color: CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.2 });
      drawDashedRect(infoCard, 223, 16, 316, 44, CRAFT_PALETTE.stitchRed, 6, 4, 1.1);
    }
    drawCraftIcon(infoCard, 'coin', 240, 38, 20, CRAFT_PALETTE.espresso);
    drawCraftIcon(infoCard, 'clock', 370, 38, 19, CRAFT_PALETTE.terracottaDark);
    this.hudLayer.addChild(infoCard);

    this.scoreText = new Text({
      text: '0 / 300',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 18.5,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    this.scoreText.anchor.set(0, 0.5);
    this.scoreText.position.set(256, 38);

    this.timerText = new Text({
      text: '02:30',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 18.5,
        fontWeight: '900',
        fill: CRAFT_PALETTE.terracottaDark,
      },
    });
    this.timerText.anchor.set(0, 0.5);
    this.timerText.position.set(385, 38);

    this.comboText = new Text({
      text: '',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 13.5,
        fontWeight: '900',
        fill: CRAFT_PALETTE.terracotta,
      },
    });
    this.comboText.anchor.set(1, 0.5);
    this.comboText.position.set(518, 38);

    this.hudLayer.addChild(this.scoreText, this.timerText, this.comboText);
  }

  private buildTutorialBanner(): void {
    // Compact warm stitched kraft slip shown ONLY during actual fire / thief emergencies (ZERO bar on normal gameplay!)
    this.tutorialBanner.position.set(175, 326);
    const slice = createCraftNineSlice('ui_btn_linen', 400, 28, 0.22);
    if (slice) {
      slice.tint = 0xffdfd2;
      this.tutorialBanner.addChild(slice);
    } else {
      const bg = new Graphics();
      bg.roundRect(0, 0, 400, 28, 8)
        .fill({ color: CRAFT_PALETTE.linen, alpha: 0.96 })
        .stroke({ color: 0xb91c1c, width: 1.8 });
      this.tutorialBanner.addChild(bg);
    }
    this.tutorialText = new Text({
      text: '',
      style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: 0x991b1b },
    });
    this.tutorialText.anchor.set(0.5);
    this.tutorialText.position.set(200, 14);
    this.tutorialBanner.addChild(this.tutorialText);
    this.tutorialBanner.visible = false;
  }

  private spawnAutoTortillaSlapVfx(): void {
    this.workbenchView.notifyTortillaFlight(0.15);
    const from = this.workbenchView.getTrayScreenCenter('tortilla');
    const to = this.workbenchView.getWrapMatCenter();
    this.vfxView.spawnFlyingSprite(
      this.atlases.getCraftSprite('food_tortilla'),
      from.x,
      from.y,
      to.x,
      to.y,
      {
        size: 108,
        arcHeight: 46,
        duration: 0.15,
        burstCount: 0,
        spinRate: 3.4,
        onLand: () => {
          this.vfxView.spawnFlourPuff(to.x, to.y, 9);
          this.workbenchView.triggerWrapBounce(1.1);
        },
      },
    );
  }

  private executeSauceDrizzleWithVfx(sauce: SauceTrayKey): void {
    const hadWrap = Boolean(this.sim.state.workbench.activeWrap);
    const bitBefore = this.sim.state.workbench.activeWrap?.bitmask ?? 0;
    this.dispatchCommand({ type: 'WB_DRIZZLE_SAUCE', tray: sauce });
    if (!hadWrap && this.sim.state.workbench.activeWrap) {
      this.spawnAutoTortillaSlapVfx();
    }
    const bitAfter = this.sim.state.workbench.activeWrap?.bitmask ?? 0;
    if (this.sim.state.workbench.activeWrap && bitAfter !== bitBefore) {
      const from = this.workbenchView.getTrayScreenCenter(sauce);
      const to = this.workbenchView.getWrapMatCenter();
      this.vfxView.spawnSauceSplash(from.x, from.y, to.x, to.y, SAUCE_SPRITE_MAP[sauce].color);
      this.workbenchView.triggerWrapBounce(0.85);
    }
  }

  private feedWrapToOldManWithVfx(slotIndex: -1 | 0 | 1): void {
    const st = this.sim.state;
    const wrap =
      slotIndex === -1 ? st.workbench.activeWrap : st.workbench.stagingSlots[slotIndex];
    if (!wrap) return;

    const fromX = slotIndex === -1 ? 375 : 106;
    const fromY = slotIndex === -1 ? 1115 : 1220;
    const target = this.applianceBayView.getOldManScreenPos(st);
    const flyTex = this.atlases.getCraftSprite(
      wrap.rolled ? 'food_wrap_sleeved' : 'food_tortilla',
    );
    if (flyTex) {
      this.vfxView.spawnFlyingSprite(flyTex, fromX, fromY, target.x, target.y, {
        size: 76,
        arcHeight: 96,
        duration: 0.28,
        burstColor: 0xfde047,
        burstCount: 8,
        spinRate: -7,
        onLand: () => this.applianceBayView.triggerOldManEatHop(),
      });
    } else {
      this.applianceBayView.triggerOldManEatHop();
    }
    this.dispatchCommand({ type: 'WB_FEED_WRAP_TO_OLDMAN', slotIndex });
  }

  private beginDrag(payload: DragPayload, globalX: number, globalY: number): void {
    this.activeDrag = payload;
    this.sauceDrizzledInDrag = false;
    this.sauceTrailGfx.clear();
    this.dragGhostLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const local = this.view.toLocal({ x: globalX, y: globalY });
    this.dragStartLocal = { x: local.x, y: local.y };
    if (payload.kind === 'wrap') {
      this.applianceBayView.setWrapDragHighlight(true);
    }

    let key = 'food_wrap_sleeved';
    if (payload.kind === 'sauce') {
      key = SAUCE_SPRITE_MAP[payload.sauce].sprite;
    } else if (payload.kind === 'side') {
      key = DRAG_SPRITE_MAP[payload.side];
    } else {
      const wb = this.sim.state.workbench;
      const w =
        payload.source === 'active'
          ? wb.activeWrap
          : payload.source === 'staging0'
            ? wb.stagingSlots[0]
            : wb.stagingSlots[1];
      key = w && !w.rolled ? 'food_tortilla' : w && !w.packaged ? 'food_wrap_bare' : 'food_wrap_sleeved';
    }

    const tex = this.atlases.getCraftSprite(key);
    if (!tex) return;

    const ghost = new Sprite(tex);
    ghost.anchor.set(0.5);
    ghost.width = payload.kind === 'sauce' ? 62 : 76;
    ghost.height = payload.kind === 'sauce' ? 78 : 76;
    if (payload.kind === 'sauce') ghost.rotation = -2.2; // Inverted squeeze bottle pouring!
    ghost.position.set(local.x, local.y - 36);
    this.dragGhostSprite = ghost;
    this.dragGhostLayer.addChild(ghost);
  }

  private bindGlobalDrag(): void {
    this.view.eventMode = 'static';
    this.view.on('globalpointermove', (ev) => {
      if (!this.activeDrag || !this.dragGhostSprite) return;
      const local = this.view.toLocal(ev.global);
      this.dragGhostSprite.position.set(local.x, local.y - 36);

      // Live Z-drizzle sauce ribbon when dragging a squeeze bottle across the center linen mat!
      if (this.activeDrag.kind === 'sauce') {
        const mz = WORKBENCH_ZONES.linenMat;
        if (
          local.x >= mz.x + 12 &&
          local.x <= mz.x + mz.w - 12 &&
          local.y >= mz.y + 12 &&
          local.y <= mz.y + mz.h - 24
        ) {
          const col = SAUCE_SPRITE_MAP[this.activeDrag.sauce].color;
          this.sauceTrailGfx.circle(local.x, local.y, 6).fill({ color: col, alpha: 0.88 });
          if (!this.sauceDrizzledInDrag) {
            this.sauceDrizzledInDrag = true;
            this.executeSauceDrizzleWithVfx(this.activeDrag.sauce);
          }
        }
        return;
      }

      const slot = this.upperView.findSlotAtScreenPos(
        this.sim.state.customers.length,
        local.x,
        local.y - 36,
      );
      this.upperView.setMagnetHighlight(slot, this.sim.state.customers.length);
    });

    const endDrag = (ev: { global: { x: number; y: number } }) => {
      if (!this.activeDrag) return;
      const payload = this.activeDrag;
      const startLocal = this.dragStartLocal;
      this.activeDrag = null;
      this.dragStartLocal = null;
      this.sauceTrailGfx.clear();
      this.dragGhostLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.dragGhostSprite = null;
      this.applianceBayView.setWrapDragHighlight(false);
      this.upperView.setMagnetHighlight(null, this.sim.state.customers.length);

      const local = this.view.toLocal(ev.global);
      const dropX = local.x;
      const dropY = local.y - 24;

      if (payload.kind === 'sauce') {
        // Forgiving mobile UX: if a fast tap/swipe entered sauce drag and released on/near the workbench without hitting linenMat,
        // STILL squirt the sauce cleanly (only cancel if dragged high above the workbench `local.y < 770`)!
        if (!this.sauceDrizzledInDrag && local.y >= 770) {
          this.executeSauceDrizzleWithVfx(payload.sauce);
        }
        return;
      }

      // 1. Wrap drop onto Hungry Red-Fez Old Man (generous magnet + left table toss fallback!)
      if (payload.kind === 'wrap') {
        const slotIdx: -1 | 0 | 1 =
          payload.source === 'active' ? -1 : payload.source === 'staging0' ? 0 : 1;
        if (
          this.applianceBayView.isPointOnOldMan(this.sim.state, dropX, dropY) ||
          (dropX < 185 && dropY >= 800 && dropY <= 955)
        ) {
          this.feedWrapToOldManWithVfx(slotIdx);
          return;
        }

        // 2. Wrap dropped onto Bay 3 Cast-Iron Panini Press (`X: 370..568, Y: 356..666`) -> slam lid & sear!
        if (dropX >= 370 && dropX <= 568 && dropY >= 356 && dropY <= 666) {
          this.dispatchCommand({ type: 'WB_SEND_WRAP_TO_GRILL', slotIndex: slotIdx });
          return;
        }
      }

      // 3. Dropped onto Upper Street Window customer (Step 20 & Step 21 Basbousa rescue!)
      if (dropY < 370) {
        const slot = this.upperView.findSlotAtScreenPos(
          this.sim.state.customers.length,
          dropX,
          Math.max(116, dropY),
        );
        if (slot !== null) {
          if (payload.kind === 'wrap') {
            this.dispatchCommand({
              type: 'WB_SERVE_WRAP',
              customerSlot: slot,
              wrapSource: payload.source,
            });
          } else {
            this.dispatchCommand({
              type: 'WB_SERVE_SIDE',
              customerSlot: slot,
              side: payload.side,
            });
          }
          return;
        }
      }

      // 4. Quick upward flick released mid-air on a rolled wrap -> smart aim (never misfire straight-upward flick to wrong middle customer!)
      if (payload.kind === 'wrap' && startLocal && startLocal.y - local.y >= 40) {
        const slotIdx: -1 | 0 | 1 =
          payload.source === 'active' ? -1 : payload.source === 'staging0' ? 0 : 1;
        const wrap =
          slotIdx === -1
            ? this.sim.state.workbench.activeWrap
            : this.sim.state.workbench.stagingSlots[slotIdx];
        if (wrap && wrap.rolled) {
          const match = findMatchingCustomerSlots(this.sim.state.customers, wrap);
          const isMistake = isWrapMismatchedForAllCustomers(this.sim.state.customers, wrap);
          const omPos = this.applianceBayView.getOldManScreenPos(this.sim.state);
          if (wrap.burned || (isMistake && match.bestServeSlot === null && Math.abs(local.x - omPos.x) < 220)) {
            this.feedWrapToOldManWithVfx(slotIdx);
          } else {
            // Only force a specific lateral column when player intentionally flicked diagonally (`|dx| >= 75`) toward a compatible customer!
            const lateralDx = Math.abs(local.x - startLocal.x);
            const aimSlot =
              lateralDx >= 75
                ? this.upperView.findSlotAtScreenPos(this.sim.state.customers.length, local.x, 220)
                : null;
            const aimCust = aimSlot !== null ? this.sim.state.customers[aimSlot] : null;
            const aimOrder = aimCust?.items.find((it) => it.kind === 'wrap' && !it.fulfilled);
            const aimAcceptable =
              aimCust &&
              aimCust.phase === 'WAITING' &&
              aimOrder &&
              evaluateWrapDelivery(wrap, aimOrder, aimCust.strictAccuracy).verdict !== 'rejected';
            if (aimSlot !== null && aimAcceptable) {
              this.dispatchCommand({
                type: 'WB_SERVE_WRAP',
                customerSlot: aimSlot,
                wrapSource: payload.source,
              });
            } else {
              this.dispatchCommand({ type: 'WB_AUTO_SERVE_WRAP', wrapSource: payload.source });
            }
          }
        }
      }
    };

    this.view.on('pointerup', endDrag);
    this.view.on('pointerupoutside', endDrag);
  }

  private handleQuickTapCustomer(slotIndex: number): void {
    const wb = this.sim.state.workbench;
    if (wb.activeWrap?.rolled && !wb.activeWrap.burned) {
      this.dispatchCommand({
        type: 'WB_SERVE_WRAP',
        customerSlot: slotIndex,
        wrapSource: 'active',
      });
      return;
    }
    if (wb.stagingSlots[0] && !wb.stagingSlots[0].burned) {
      this.dispatchCommand({
        type: 'WB_SERVE_WRAP',
        customerSlot: slotIndex,
        wrapSource: 'staging0',
      });
      return;
    }
    if (wb.stagingSlots[1] && !wb.stagingSlots[1].burned) {
      this.dispatchCommand({
        type: 'WB_SERVE_WRAP',
        customerSlot: slotIndex,
        wrapSource: 'staging1',
      });
    }
  }

  private processSimEvents(events: readonly SimEvent[]): void {
    const st = this.sim.state;
    for (const ev of events) {
      switch (ev.type) {
        case 'SFX':
          this.audio.playSfx(ev.cue as SfxCueId, ev.combo ?? 1);
          break;
        case 'HAPTIC':
          this.audio.pulseHaptic(ev.kind);
          break;
        case 'FLOATING_TEXT': {
          let sx = ev.x;
          let sy = ev.y;
          if (ev.zone === 'middle' && sx <= 12 && sy <= 12) {
            // Convert legacy grid coordinates cleanly into middle Appliance Bay center
            sx = Math.round(90 + sx * 66);
            sy = 440;
          } else if (ev.zone === 'upper' && sy < 248) {
            // Keep customer walk-off / alert text cleanly below hanging kraft order slips (`Y: 118..200`)
            sy = 256;
          }
          this.vfxView.spawnFloatingText(sx, sy, ev.text, ev.color);
          break;
        }
        case 'EMPTY_TRAY_HINT': {
          this.workbenchView.flashEmptyTray(ev.tray);
          const bayIdx: 0 | 1 | 2 | 3 =
            ev.tray === 'meat'
              ? 0
              : ev.tray === 'fries' || ev.tray === 'kibbeh'
                ? 1
                : ev.tray === 'orangeJuice' || ev.tray === 'cola' || ev.tray === 'soup' || ev.tray === 'basbousa'
                  ? 3
                  : 2;
          this.applianceBayView.flashBayHint(bayIdx);
          break;
        }
        case 'FLY_SERVE': {
          const target = this.upperView.getCustomerCardCenter(st.customers.length, ev.customerSlot);
          this.vfxView.spawnFlyingSprite(
            this.atlases.getCraftSprite(ev.spriteKey),
            ev.fromX,
            ev.fromY,
            target.x,
            target.y,
            { size: 78, arcHeight: 110, duration: 0.34, burstColor: 0xfde047 },
          );
          break;
        }
        case 'FLY_RESTOCK': {
          const fallbackBay: 0 | 1 | 2 | 3 =
            ev.tray === 'meat'
              ? 0
              : ev.tray === 'fries' || ev.tray === 'kibbeh'
                ? 1
                : ev.tray === 'orangeJuice' || ev.tray === 'cola' || ev.tray === 'soup' || ev.tray === 'basbousa'
                  ? 3
                  : 2;
          const bayCtr = this.applianceBayView.getBayScreenCenter(fallbackBay);
          const srcX = ev.fromScreenX ?? bayCtr.x;
          const srcY = ev.fromScreenY ?? bayCtr.y;
          const dst = this.workbenchView.getTrayScreenCenter(ev.tray);
          this.vfxView.spawnFlyingSprite(
            this.atlases.getCraftSprite(ev.spriteKey),
            srcX,
            srcY,
            dst.x,
            dst.y,
            {
              size: ev.isGolden ? 64 : 54,
              arcHeight: ev.isGolden ? 72 : 52,
              duration: 0.3,
              burstColor: ev.isGolden ? 0xf5c542 : 0x86efac,
            },
          );
          break;
        }
        case 'DELIVERY_REJECTED': {
          const target = this.upperView.getCustomerCardCenter(st.customers.length, ev.customerSlot);
          this.vfxView.spawnFloatingText(target.x, target.y, ev.reason, 0xfca5a5);
          break;
        }
        case 'ALERT_STATE':
          this.anyAlertActive = ev.anyOvercookOrFire;
          this.audio.setAlertDucking(ev.anyOvercookOrFire);
          break;
        case 'STAGE_FINISHED':
          if (!this.settled) {
            this.settled = true;
            this.openSettlementModal(ev.outcome);
          }
          break;
      }
    }
  }

  public update(dt: number): void {
    if (this.keysDown.size > 0) {
      let dx = 0;
      let dy = 0;
      if (this.keysDown.has('ArrowLeft') || this.keysDown.has('KeyA')) dx -= 1;
      if (this.keysDown.has('ArrowRight') || this.keysDown.has('KeyD')) dx += 1;
      if (this.keysDown.has('ArrowUp') || this.keysDown.has('KeyW')) dy -= 1;
      if (this.keysDown.has('ArrowDown') || this.keysDown.has('KeyS')) dy += 1;
      if (dx !== 0 || dy !== 0) {
        this.dispatchCommand({ type: 'JOYSTICK_MOVE', dx, dy });
      }
    }

    if (!this.isCoopGuest) {
      const mult = this.isOnlineCoop ? 1 : this.speedMultiplier;
      const subSteps = mult > 1 ? 2 : 1;
      const simDt = (dt * mult) / subSteps;
      for (let i = 0; i < subSteps; i++) {
        this.sim.tick(simDt);
      }
      const events = this.sim.drainEvents();
      this.processSimEvents(events);

      if (this.isOnlineCoop && this.coopSession?.isConnected()) {
        if (events.length > 0) this.pendingCoopEvents.push(...events);
        this.coopSnapshotAccum += dt;
        if (this.coopSnapshotAccum >= 0.066 || events.some((e) => e.type === 'STAGE_FINISHED')) {
          this.coopSnapshotAccum = 0;
          this.coopSession.sendSnapshot(this.sim.exportCoopFullSnapshot(), this.pendingCoopEvents);
          this.pendingCoopEvents = [];
        }
      }
    }
    const st = this.sim.state;

    // Smooth rolling score counter + tactile scale pop on coin gains!
    if (st.score !== this.displayedScore) {
      const diff = st.score - this.displayedScore;
      if (diff > 0) this.scorePopTimer = 0.22;
      const step = Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, dt * 14)));
      this.displayedScore =
        Math.abs(diff) <= Math.abs(step) ? st.score : this.displayedScore + step;
    }
    if (this.scorePopTimer > 0) {
      this.scorePopTimer = Math.max(0, this.scorePopTimer - dt);
    }

    // Subtle crisp tactile micro-thump on fire putout / crispy grill pull
    if (this.microShakeTimer > 0) {
      this.microShakeTimer = Math.max(0, this.microShakeTimer - dt);
      const amp = (this.microShakeTimer / 0.14) * 2.8;
      this.view.position.set(
        Math.sin(this.microShakeTimer * 95) * amp,
        Math.cos(this.microShakeTimer * 80) * amp,
      );
    } else if (this.view.x !== 0 || this.view.y !== 0) {
      this.view.position.set(0, 0);
    }

    const starTarget = this.sim.levelSpec?.stars.star1 ?? 300;
    this.scoreText.text =
      st.mode === 'endless'
        ? `${this.displayedScore} · 心${st.endlessHearts}/${st.endlessMaxHearts}`
        : `${this.displayedScore} / ${starTarget}`;
    this.scoreText.scale.set(1);
    fitTextWidth(this.scoreText, 102);
    if (this.scorePopTimer > 0) {
      const p = this.scorePopTimer / 0.22;
      this.scoreText.scale.set(this.scoreText.scale.x * (1 + Math.sin(p * Math.PI) * 0.16));
    }

    const mins = Math.floor(st.remainingSec / 60);
    const secs = Math.floor(st.remainingSec % 60);
    this.timerText.text =
      st.mode === 'endless'
        ? `第${st.endlessWave}波`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    this.comboText.text =
      st.hearthFeverTimer > 0
        ? `狂热!`
        : st.combo >= 2
          ? `x${st.combo}`
          : st.rushHourActive
            ? `高峰!`
            : '';
    if (this.comboText.text) {
      fitTextWidth(this.comboText, 52);
    }

    const isCrisisHint =
      st.activeTutorial &&
      (st.activeTutorial.id === 'tut_fire' || st.activeTutorial.id === 'tut_thief');
    if (isCrisisHint && st.activeTutorial) {
      this.tutorialBanner.visible = true;
      this.tutorialText.text = st.activeTutorial.text;
      fitTextWidth(this.tutorialText, 376);
    } else {
      this.tutorialBanner.visible = false;
    }

    const isHighEnergy =
      st.hearthFeverTimer > 0 ||
      st.rushHourActive ||
      (st.mode !== 'endless' && st.remainingSec > 0 && st.remainingSec <= 18);
    this.audio.setBgmHighEnergy(isHighEnergy);

    this.upperView.sync(st, dt);
    this.applianceBayView.sync(st, dt);
    this.workbenchView.sync(st, dt);
    this.vfxView.update(st, this.anyAlertActive, dt);
    this.activeSettlement?.update(dt);
  }

  /** Exposes instant settlement preview for visual verification & debug testing. */
  public previewSettlement(outcome: StageOutcome): void {
    this.settled = true;
    this.sim.dispatch({ type: 'SET_PAUSED', paused: true });
    this.openSettlementModal(outcome, true);
  }

  private openPauseAndRecipes(): void {
    if (!this.isOnlineCoop) {
      this.sim.dispatch({ type: 'SET_PAUSED', paused: true });
    }
    this.audio.setAlertDucking(true);
    this.modalLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const resumeStage = () => {
      this.modalLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      if (!this.isOnlineCoop) {
        this.sim.dispatch({ type: 'SET_PAUSED', paused: false });
      }
      this.audio.setAlertDucking(this.anyAlertActive);
    };

    const shell = createCraftModal({
      title: `暂停 · ${this.sim.state.levelId} 菜谱速查`,
      subtitle: this.isOnlineCoop
        ? '在线双人联机中，合上窗口继续与搭档配合作战'
        : '局内倒计时已冻结，合上后立即恢复营业',
      width: 650,
      height: 868,
      onClose: resumeStage,
    });

    const recipes = this.sim.unlockedRecipes
      .map((id) => this.catalog.recipeById.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));

    const lines = recipes
      .map(
        (r) =>
          `• ${r.name_cn}（${r.base_price}币）：${
            r.ingredients
              ?.map((i) => this.catalog.ingredientById.get(i)?.name_cn ?? i)
              .join(' + ') ?? '动态定制修饰'
          }${r.requires_grill ? ' + 压烤G' : ''}`,
      )
      .join('\n');

    const compactRecipes = recipes.length > 7;
    const body = new Text({
      text: lines,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: compactRecipes ? 14 : 16.5,
        lineHeight: compactRecipes ? 21 : 27,
        fill: CRAFT_PALETTE.espresso,
        wordWrap: true,
        wordWrapWidth: 576,
        breakWords: true,
      },
    });
    body.position.set(0, 8);
    if (body.height > 416) {
      body.scale.set(416 / body.height);
    }
    shell.content.addChild(body);

    // Quick BGM & SFX toggle strip right inside pause modal
    const audioSettings = this.saveStore.getState().settings;
    const bgmBtn = createCraftButton({
      label: audioSettings.bgm_volume > 0 ? '背景音乐：开启' : '背景音乐：静音',
      width: 280,
      height: 54,
      variant: audioSettings.bgm_volume > 0 ? 'sage' : 'linen',
      fontSize: 18,
      onTap: () => {
        this.saveStore.updateSettings({
          bgm_volume: audioSettings.bgm_volume > 0 ? 0 : 0.7,
        });
        this.audio.unlockOnGesture();
        this.openPauseAndRecipes();
      },
    });
    bgmBtn.position.set(0, 444);
    shell.content.addChild(bgmBtn);

    const sfxBtn = createCraftButton({
      label: audioSettings.sfx_volume > 0 ? '点击与音效：开启' : '点击与音效：静音',
      width: 280,
      height: 54,
      variant: audioSettings.sfx_volume > 0 ? 'sage' : 'linen',
      fontSize: 18,
      onTap: () => {
        this.saveStore.updateSettings({
          sfx_volume: audioSettings.sfx_volume > 0 ? 0 : 0.85,
        });
        this.openPauseAndRecipes();
      },
    });
    sfxBtn.position.set(298, 444);
    shell.content.addChild(sfxBtn);

    const resumeBtn = createCraftButton({
      label: '继续营业',
      width: 578,
      height: 64,
      variant: 'terracotta',
      fontSize: 22,
      onTap: resumeStage,
    });
    resumeBtn.position.set(0, 516);
    shell.content.addChild(resumeBtn);

    const replayBtn = createCraftButton({
      label: '重开本关',
      width: 280,
      height: 58,
      variant: 'linen',
      fontSize: 20,
      onTap: () => this.callbacks.onReplay({ ...this.config, skipPreShift: true }),
    });
    replayBtn.position.set(0, 594);
    shell.content.addChild(replayBtn);

    const exitBtn = createCraftButton({
      label: '返回烤肉摊',
      width: 280,
      height: 58,
      variant: 'cork',
      fontSize: 20,
      onTap: () => this.callbacks.onExitToHome(),
    });
    exitBtn.position.set(298, 594);
    shell.content.addChild(exitBtn);

    this.modalLayer.addChild(shell.overlay);
  }

  private openStageLeaderboardModal(): void {
    if (this.leaderboardModalNode) {
      this.modalLayer.removeChild(this.leaderboardModalNode);
      this.leaderboardModalNode.destroy({ children: true });
      this.leaderboardModalNode = null;
    }
    const overlay = buildLevelLeaderboardOverlay({
      catalog: this.catalog,
      atlases: this.atlases,
      audio: this.audio,
      cloudSync: this.cloudSync,
      initialLevelId: this.sim.state.levelId,
      initialSnapshot: this.latestRankSnapshot,
      onClose: () => {
        if (this.leaderboardModalNode) {
          this.modalLayer.removeChild(this.leaderboardModalNode);
          this.leaderboardModalNode.destroy({ children: true });
          this.leaderboardModalNode = null;
        }
      },
    });
    this.leaderboardModalNode = overlay;
    this.modalLayer.addChild(overlay);
  }

  private openSettlementModal(outcome: StageOutcome, isPreviewOnly = false): void {
    this.activeSettlement = null;
    this.latestRankSnapshot = null;
    this.audio.setBgmSpeedMultiplier(1);
    this.audio.setBgmHighEnergy(false);
    this.audio.setBgmTrack('menu');
    this.modalLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    let bonusGold = 0;
    if (!isPreviewOnly) {
      if (this.sim.state.mode === 'campaign' && this.sim.levelSpec) {
        const res = this.saveStore.recordStageResult(
          this.sim.levelSpec.id,
          outcome.score,
          outcome.collectedGold,
        );
        bonusGold = res.bonusGold;
      } else {
        this.saveStore.addGold(outcome.collectedGold);
      }
    } else if (outcome.stars >= 1 && this.sim.levelSpec) {
      bonusGold = this.sim.levelSpec.first_clear_gold;
    }

    const levels = this.catalog.levels.campaign_levels;
    const curIdx = levels.findIndex((l) => l.id === this.sim.state.levelId);
    const nextLvl = curIdx >= 0 ? (levels[curIdx + 1] ?? null) : null;

    const hasAffordableUpgrade = this.catalog.upgrades.upgrades.some(
      (u) => this.saveStore.canPurchaseUpgrade(u.id).ok,
    );

    const settlement = new SettlementView(this.atlases, this.audio, {
      mode: this.sim.state.mode,
      levelId: this.sim.state.levelId,
      levelTitle: this.sim.state.title,
      outcome,
      bonusGold,
      levelSpec: this.sim.levelSpec,
      nextLevel: nextLvl,
      hasAffordableUpgrade,
      onPlayNext: (nextId) => this.callbacks.onPlayNextLevel(nextId),
      onReplay: () => this.callbacks.onReplay({ ...this.config, skipPreShift: true }),
      onOpenWorkshop: () => this.callbacks.onExitToWorkshop(),
      onOpenLeaderboard: () => this.openStageLeaderboardModal(),
      onExitToHome: () => this.callbacks.onExitToHome(),
    });
    this.activeSettlement = settlement;
    this.modalLayer.addChild(settlement.view);

    if (!isPreviewOnly) {
      void this.cloudSync.pushCloudSaveNow();
      void this.cloudSync.submitLevelScore(this.sim.state.levelId, outcome).then((snap) => {
        this.latestRankSnapshot = snap;
        settlement.setRankBanner(snap?.myRank ?? null, Boolean(snap?.isNewRecord));
      });
    } else {
      void this.cloudSync.fetchLevelLeaderboard(this.sim.state.levelId).then((snap) => {
        this.latestRankSnapshot = snap;
        settlement.setRankBanner(snap.myRank, false);
      });
    }
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.coopSession?.close();
    this.audio.setBgmSpeedMultiplier(1);
    this.audio.setAlertDucking(false);
    this.applianceBayView.destroy();
    this.view.destroy({ children: true });
  }
}
