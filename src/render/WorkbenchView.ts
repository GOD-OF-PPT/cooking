import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import type { GameCatalog } from '@data/loader';
import { TRAY_MAX } from '@sim/StationFSM';
import { computeActiveWorkbenchScope, type SideServeKind } from '@sim/WorkbenchVisibility';
import { findMatchingCustomerSlots, isWrapMismatchedForAllCustomers } from '@sim/WrapAssembly';
import {
  WrapBit,
  type StageState,
  type UpgradeModifiers,
  type WorkbenchTrays,
  type WrapState,
} from '@sim/types';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  drawBrassBrad,
  fitTextWidth,
} from '@ui/CraftComponents';
import type { AtlasRegistry } from './AtlasRegistry';

export const WORKBENCH_TOP_Y = 664;
export const WORKBENCH_HEIGHT = 1334 - WORKBENCH_TOP_Y; // 670

export type SauceTrayKey = 'mayo' | 'pomegranate' | 'harissa';

export type DragPayload =
  | { kind: 'wrap'; source: 'active' | 'staging0' | 'staging1' }
  | { kind: 'side'; side: SideServeKind }
  | { kind: 'sauce'; sauce: SauceTrayKey };

export interface WorkbenchCallbacks {
  onTapMat: () => void;
  onTapTray: (tray: keyof WorkbenchTrays) => void;
  onDrizzleSauce: (sauce: SauceTrayKey) => void;
  onSwipeRoll: () => void;
  onPackageWrap: (slotIndex: -1 | 0 | 1) => void;
  onAutoServeWrap: (source: 'active' | 'staging0' | 'staging1') => void;
  onAutoServeSide: (side: SideServeKind) => void;
  onSendToGrill: (slotIndex: -1 | 0 | 1) => void;
  onPullGrill: () => void;
  onFeedOldMan: (slotIndex: -1 | 0 | 1) => void;
  onCycleOldManDuty: () => void;
  onTriggerNearThumbBoost: () => void;
  onExtinguishAll: () => void;
  onDragStartItem: (payload: DragPayload, globalX: number, globalY: number) => void;
  onLockedPropTap?: (screenX: number, screenY: number, hint: string) => void;
  onRollGestureHint?: () => void;
  onSelectCustomerHint?: () => void;
}

const FIXED_FIVE_BOWLS: Array<{
  key: keyof WorkbenchTrays;
  label: string;
  sprite: string;
  bowlPrefix: string;
  unlockHint: string;
  tabooMod?: string;
}> = [
  { key: 'meat', label: '烤肉', sprite: 'food_meat', bowlPrefix: 'meat', unlockHint: '1-1 现削烤肉' },
  {
    key: 'pickle',
    label: '黄瓜',
    sprite: 'food_pickle',
    bowlPrefix: 'pickle',
    unlockHint: '1-1 脆酸黄瓜',
    tabooMod: 'MOD_NO_PICKLE',
  },
  { key: 'fries', label: '薯条', sprite: 'food_fries', bowlPrefix: 'fries', unlockHint: '1-2 解锁黄金脆薯' },
  {
    key: 'tomatoOnion',
    label: '蔬丁',
    sprite: 'food_tomato_onion',
    bowlPrefix: 'veg',
    unlockHint: '2-2 解锁鲜切蔬丁',
  },
  { key: 'cheese', label: '芝士', sprite: 'food_cheese', bowlPrefix: 'cheese', unlockHint: '2-3 解锁拉丝芝士' },
];

const FIXED_THREE_SAUCES: Array<{
  key: SauceTrayKey;
  label: string;
  sprite: string;
  unlockHint: string;
  tabooMod?: string;
}> = [
  {
    key: 'mayo',
    label: '白酱',
    sprite: 'prop_bottle_mayo',
    unlockHint: '1-1 招牌蒜香白酱',
    tabooMod: 'MOD_NO_SAUCE',
  },
  {
    key: 'pomegranate',
    label: '石榴',
    sprite: 'prop_bottle_pomegranate',
    unlockHint: '1-4 解锁石榴糖浆',
  },
  {
    key: 'harissa',
    label: '辣酱',
    sprite: 'prop_bottle_harissa',
    unlockHint: '3-1 解锁火山辣酱',
  },
];

const SIDE_META: Record<
  SideServeKind,
  { tray: keyof WorkbenchTrays; label: string; sprite: string }
> = {
  fries: { tray: 'fries', label: '薯条', sprite: 'food_fries' },
  orange_juice: { tray: 'orangeJuice', label: '橙汁', sprite: 'food_orange_juice' },
  cola: { tray: 'cola', label: '可乐', sprite: 'food_cola' },
  kibbeh: { tray: 'kibbeh', label: '克比', sprite: 'food_kibbeh' },
  basbousa: { tray: 'basbousa', label: '甜点', sprite: 'food_basbousa' },
  soup: { tray: 'soup', label: '热汤', sprite: 'food_soup_bowl' },
};

export const WORKBENCH_ZONES = {
  hearthBeam: { x: 0, y: 664, w: 750, h: 0 },
  hearthGauge: { x: 552, y: 840, w: 184, h: 96 },
  nearThumbAction: { x: 552, y: 840, w: 184, h: 96 },
  bowlShelf: { x: 14, y: 668, w: 722, h: 140 },
  oldManPocket: { x: 16, y: 840, w: 180, h: 96 },
  sauceCaddy: { x: 207, y: 836, w: 336, h: 106 },
  grillButton: { x: 552, y: 840, w: 184, h: 96 },
  flatbreadBoard: { x: 14, y: 960, w: 188, h: 174 },
  stagingCradles: { x: 18, y: 1158, w: 176, h: 144 },
  linenMat: { x: 196, y: 950, w: 358, h: 352 },
  sideTray: { x: 554, y: 966, w: 184, h: 252 },
} as const;

interface BounceImpulse {
  timer: number;
  duration: number;
  strength: number;
  wobble: boolean;
}

/**
 * V7.4 Tactile Stop-Motion Craft Workbench (`Y: 664..1334`):
 * - Sculpted 3D organic Bezier creamy garlic-mayo / pomegranate / harissa drizzle ribbons (ZERO jagged MS-Paint lines!)
 * - True 3D layered walnut Sauce Caddy: bottles physically sit INSIDE the front walnut plank wall (zero front-clipping!)
 * - 5 Terracotta Bowls on dark-walnut shelf: hand-turned walnut wooden lids with brass knobs on locked bowls,
 *   subtle engraved shelf-lip stock numbers (`×4`), swaying kraft `补料!` hangtags, and persistent 60FPS squash-bounce springs!
 * - Responsive flatbread slap, ingredient landing bounce, animated roll-up cue, and warm walnut side tray!
 */
export class WorkbenchView {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly atlases: AtlasRegistry;
  private readonly unlockedRecipes: readonly string[];
  private readonly mods: UpgradeModifiers;
  private readonly callbacks: WorkbenchCallbacks;

  private readonly shelfLayer = new Container();
  private readonly row2Layer = new Container();
  private readonly leftRow3Layer = new Container();
  private readonly wrapMatLayer = new Container();
  private readonly sidesLayer = new Container();

  private readonly bowlCenters = new Map<keyof WorkbenchTrays, { x: number; y: number }>();

  // Persistent animated references updated smoothly at 60FPS across rebuilds
  private readonly bowlNodes = new Map<keyof WorkbenchTrays, Container>();
  private readonly bowlTags = new Map<keyof WorkbenchTrays, Container>();
  private readonly bottleNodes = new Map<SauceTrayKey, Container>();
  private paddleNode: Container | null = null;
  private activeWrapStackNode: Container | null = null;
  private matActionTabNode: Container | null = null;
  private matActionBaseY = 0;

  // Persistent spring impulse timers (survive digest rebuilds so tap animations NEVER snap-cut!)
  private readonly bowlBounces = new Map<keyof WorkbenchTrays, BounceImpulse>();
  private readonly bottleBounces = new Map<SauceTrayKey, BounceImpulse>();
  private paddleBounce: BounceImpulse | null = null;
  private wrapBounce: BounceImpulse | null = null;

  private animClock = 0;
  private lastDigest = '';
  private flashTray: keyof WorkbenchTrays | null = null;
  private flashTimer = 0;
  private pitaFlightHideTimer = 0;

  constructor(
    catalog: GameCatalog,
    atlases: AtlasRegistry,
    unlockedRecipes: readonly string[],
    mods: UpgradeModifiers,
    callbacks: WorkbenchCallbacks,
  ) {
    this.catalog = catalog;
    this.atlases = atlases;
    this.unlockedRecipes = unlockedRecipes;
    this.mods = mods;
    this.callbacks = callbacks;

    this.buildPhotographedWalnutBackdrop();
    this.view.addChild(
      this.shelfLayer,
      this.row2Layer,
      this.leftRow3Layer,
      this.wrapMatLayer,
      this.sidesLayer,
    );
  }

  public flashEmptyTray(tray: keyof WorkbenchTrays): void {
    this.flashTray = tray;
    this.flashTimer = 0.75;
    if (tray === 'tortilla') {
      this.triggerPaddleBounce();
    } else {
      this.triggerBowlBounce(tray, 1.15, true);
    }
    this.lastDigest = '';
  }

  public triggerBowlBounce(tray: keyof WorkbenchTrays, strength = 1.0, wobble = false): void {
    this.bowlBounces.set(tray, { timer: 0, duration: 0.28, strength, wobble });
  }

  public triggerSauceBounce(sauce: SauceTrayKey, strength = 1.0, wobble = false): void {
    this.bottleBounces.set(sauce, { timer: 0, duration: 0.34, strength, wobble });
  }

  public triggerPaddleBounce(): void {
    this.paddleBounce = { timer: 0, duration: 0.26, strength: 1.0, wobble: false };
  }

  public triggerWrapBounce(strength = 1.0): void {
    this.wrapBounce = { timer: 0, duration: 0.28, strength, wobble: false };
  }

  /** Temporarily hides the newly laid flatbread on the mat until the flying tortilla sprite lands from the paddle! */
  public notifyTortillaFlight(duration = 0.15): void {
    this.pitaFlightHideTimer = Math.max(this.pitaFlightHideTimer, duration);
    if (this.activeWrapStackNode && !this.activeWrapStackNode.destroyed) {
      this.activeWrapStackNode.alpha = 0;
    }
  }

  public getTrayScreenCenter(tray: keyof WorkbenchTrays): { x: number; y: number } {
    return this.bowlCenters.get(tray) ?? { x: 375, y: 736 };
  }

  public getWrapMatCenter(): { x: number; y: number } {
    const mz = WORKBENCH_ZONES.linenMat;
    return { x: mz.x + mz.w / 2, y: mz.y + Math.round(mz.h * 0.48) };
  }

  private buildPhotographedWalnutBackdrop(): void {
    const bgTex = this.atlases.getCraftBackdrop('bg_walnut_bench_v7');
    if (bgTex) {
      const sp = new Sprite(bgTex);
      sp.anchor.set(0, 0);
      sp.position.set(0, WORKBENCH_TOP_Y);
      sp.width = 750;
      sp.height = WORKBENCH_HEIGHT;
      this.view.addChild(sp);
    } else {
      const bg = new Graphics();
      bg.rect(0, WORKBENCH_TOP_Y, 750, WORKBENCH_HEIGHT).fill({ color: 0x6f4a2a });
      bg.rect(0, WORKBENCH_TOP_Y, 750, 148).fill({ color: 0x7b5330 });
      this.view.addChild(bg);
    }
  }

  public sync(state: StageState, dt: number): void {
    this.animClock += dt;
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      if (this.flashTimer <= 0) {
        this.flashTray = null;
        this.lastDigest = '';
      }
    }

    const wb = state.workbench;
    const t = wb.trays;
    const f = wb.freshTrays;
    const activeMatch = findMatchingCustomerSlots(state.customers, wb.activeWrap);
    const hasMatchTarget = activeMatch.bestServeSlot !== null ? 1 : 0;
    const isMistakeWrap = isWrapMismatchedForAllCustomers(state.customers, wb.activeWrap);
    const hasGrillStation = Array.from(state.stations.values()).some((s) => s.type === 'GRILL');
    const grillMatch =
      wb.activeWrap && !wb.activeWrap.grilled && !wb.activeWrap.burned && hasGrillStation
        ? findMatchingCustomerSlots(state.customers, { ...wb.activeWrap, grilled: true })
        : null;
    const wantsGrillNow = Boolean(
      grillMatch && grillMatch.bestServeSlot !== null && activeMatch.bestServeSlot === null,
    );

    const tabooSet = new Set<string>();
    // V8 L3.1: Display taboo red-X markers whenever ANY active waiting customer carries NO_PICKLE / NO_SAUCE!
    const firstWaiting = state.customers.find((c) => c && c.phase === 'WAITING');
    if (firstWaiting) {
      for (const it of firstWaiting.items) {
        for (const m of it.modifiers) tabooSet.add(m);
      }
    }

    const waitingWrapCustCount = state.customers.filter(
      (c) => c && c.phase === 'WAITING' && c.items.some((it) => it.kind === 'wrap' && !it.fulfilled),
    ).length;

    const digest = [
      t.tortilla,
      t.meat,
      t.pickle,
      t.mayo,
      t.fries,
      t.tomatoOnion,
      t.cheese,
      t.pomegranate,
      t.harissa,
      t.orangeJuice,
      t.cola,
      t.kibbeh,
      t.basbousa,
      t.soup,
      f.meat,
      f.pickle,
      f.mayo,
      f.fries,
      f.tomatoOnion,
      f.cheese,
      f.pomegranate,
      f.harissa,
      wb.activeWrap
        ? `${wb.activeWrap.id}:${wb.activeWrap.bitmask}:${wb.activeWrap.freshCount}:${wb.activeWrap.rolled ? 1 : 0}:${wb.activeWrap.packaged ? 1 : 0}:${wb.activeWrap.grilled ? 1 : 0}:${wb.activeWrap.burned ? 1 : 0}`
        : 'none',
      wb.stagingSlots[0]
        ? `${wb.stagingSlots[0].id}:${wb.stagingSlots[0].grilled ? 1 : 0}:${wb.stagingSlots[0].goldenCrisp ? 1 : 0}`
        : '-',
      wb.stagingSlots[1] ? `${wb.stagingSlots[1].id}` : '-',
      hasMatchTarget,
      waitingWrapCustCount,
      isMistakeWrap ? 1 : 0,
      wantsGrillNow ? 1 : 0,
      state.hearthFeverTimer > 0 ? 1 : 0,
      state.prepChopCount,
      state.prepTargetTray ?? '',
      state.saucePumpCount,
      state.saucePumpTarget ?? '',
      Array.from(tabooSet).join(','),
      this.flashTray ?? '',
      state.priorityRestockTimer > 0 ? (state.priorityRestockTray ?? '') : '',
    ].join('|');

    if (digest !== this.lastDigest) {
      this.lastDigest = digest;

      const scope = computeActiveWorkbenchScope(this.catalog, this.unlockedRecipes, this.mods);
      const unlockedWrapSet = new Set<keyof WorkbenchTrays>(scope.wrapTrays);

      this.bowlCenters.clear();
      this.renderRow1FiveTerracottaBowls(state, unlockedWrapSet, tabooSet);
      this.renderRow2CenteredSauceCaddy(state, unlockedWrapSet, tabooSet);
      this.renderRow3LeftFlatbreadPaddleAndReturnNapkin(state);
      this.renderRow3CenterParchmentWrapMat(
        state,
        activeMatch.bestServeSlot !== null,
        isMistakeWrap,
        wantsGrillNow,
        waitingWrapCustCount,
      );
      this.renderRow3RightWalnutSideTray(state, scope.sideTrays);
    }

    // Continuous 60FPS squash-stretch springs, swaying tags, and breathing roll/serve pull-tabs
    this.tickAnimations(dt);
  }

  private tickAnimations(dt: number): void {
    // 1. Terracotta bowl tap bounces & locked-lid rattles
    for (const [key, b] of this.bowlBounces) {
      b.timer += dt;
      const node = this.bowlNodes.get(key);
      if (b.timer >= b.duration) {
        if (node && !node.destroyed) {
          node.scale.set(1, 1);
          node.rotation = 0;
        }
        this.bowlBounces.delete(key);
        continue;
      }
      if (!node || node.destroyed) continue;
      const p = b.timer / b.duration;
      if (b.wobble) {
        node.rotation = Math.sin(p * Math.PI * 5) * 0.08 * (1 - p) * b.strength;
        node.scale.set(1 + Math.sin(p * Math.PI) * 0.04);
      } else {
        // Tactile clay squash-then-pop (`0.88 -> 1.07 -> 1.0`)
        const wave = Math.sin(p * Math.PI * 1.65) * (1 - p);
        const sx = 1 - wave * 0.14 * b.strength;
        const sy = 1 + wave * 0.12 * b.strength;
        node.scale.set(sx, sy);
        node.rotation = 0;
      }
    }

    // 2. Gentle ambient sway on any empty-bowl twine hangtag (`补料!`)
    let tagIdx = 0;
    for (const tag of this.bowlTags.values()) {
      if (!tag.destroyed) {
        tag.rotation = -0.055 + Math.sin(this.animClock * 2.4 + tagIdx * 1.1) * 0.045;
      }
      tagIdx += 1;
    }

    // 3. Squeeze bottle playful lift-tilt-squirt spring!
    for (const [key, b] of this.bottleBounces) {
      b.timer += dt;
      const node = this.bottleNodes.get(key);
      if (b.timer >= b.duration) {
        if (node && !node.destroyed) {
          node.scale.set(1, 1);
          node.rotation = 0;
          node.y = 0;
        }
        this.bottleBounces.delete(key);
        continue;
      }
      if (!node || node.destroyed) continue;
      const p = b.timer / b.duration;
      if (b.wobble) {
        node.rotation = Math.sin(p * Math.PI * 5) * 0.1 * (1 - p);
        node.y = 0;
      } else {
        const lift = Math.sin(p * Math.PI);
        node.y = -lift * 18;
        node.rotation = lift * -0.24;
        node.scale.set(1 + lift * 0.08, 1 - lift * 0.1);
      }
    }

    // 4. Flatbread paddle tap bounce
    if (this.paddleBounce) {
      this.paddleBounce.timer += dt;
      if (this.paddleBounce.timer >= this.paddleBounce.duration) {
        if (this.paddleNode && !this.paddleNode.destroyed) this.paddleNode.scale.set(1, 1);
        this.paddleBounce = null;
      } else if (this.paddleNode && !this.paddleNode.destroyed) {
        const p = this.paddleBounce.timer / this.paddleBounce.duration;
        const wave = Math.sin(p * Math.PI * 1.5) * (1 - p);
        this.paddleNode.scale.set(1 - wave * 0.1, 1 + wave * 0.09);
      }
    }

    // 5. Active wrap flight-landing reveal & squash-stretch bounce
    if (this.pitaFlightHideTimer > 0) {
      this.pitaFlightHideTimer = Math.max(0, this.pitaFlightHideTimer - dt);
      if (this.activeWrapStackNode && !this.activeWrapStackNode.destroyed) {
        if (this.pitaFlightHideTimer > 0) {
          this.activeWrapStackNode.alpha = 0;
        } else {
          this.activeWrapStackNode.alpha = 1;
          this.triggerWrapBounce(1.1);
        }
      }
    }
    if (this.wrapBounce) {
      this.wrapBounce.timer += dt;
      if (this.wrapBounce.timer >= this.wrapBounce.duration) {
        if (this.activeWrapStackNode && !this.activeWrapStackNode.destroyed) {
          this.activeWrapStackNode.scale.set(1, 1);
        }
        this.wrapBounce = null;
      } else if (this.activeWrapStackNode && !this.activeWrapStackNode.destroyed) {
        const p = this.wrapBounce.timer / this.wrapBounce.duration;
        const pop = Math.sin(p * Math.PI * 1.6) * (1 - p) * this.wrapBounce.strength;
        this.activeWrapStackNode.scale.set(1 + pop * 0.12, 1 - pop * 0.09);
      }
    }

    // 6. Gentle breathing float on the kraft `卷起 ↑` / `轻点飞送!` action tab
    if (this.matActionTabNode && !this.matActionTabNode.destroyed) {
      const bob = Math.sin(this.animClock * 4.2);
      this.matActionTabNode.y = this.matActionBaseY + bob * 3.2;
      this.matActionTabNode.scale.set(1 + bob * 0.028);
    }
  }

  /**
   * Row 1 (`Y: 668..812`): 5 Grounded Unglazed Terracotta Bowls on the Raised Dark-Walnut Shelf:
   * - Unlocked bowls show real 3-state food levels + subtle burnt-wood tally number on shelf front lip (`×4`)
   * - Locked bowls on early levels wear a charming hand-turned walnut lid with matte brass knob (tap -> gentle rattle + unlock whisper!)
   */
  private renderRow1FiveTerracottaBowls(
    state: StageState,
    unlockedWrapSet: ReadonlySet<keyof WorkbenchTrays>,
    tabooSet: ReadonlySet<string>,
  ): void {
    this.shelfLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.bowlNodes.clear();
    this.bowlTags.clear();

    const xs = [80, 227, 375, 523, 670];
    const centerY = 736;
    const dim = 130;

    FIXED_FIVE_BOWLS.forEach((meta, idx) => {
      const cx = xs[idx]!;
      this.bowlCenters.set(meta.key, { x: cx, y: centerY });

      const isUnlocked = unlockedWrapSet.has(meta.key);
      const stock = state.workbench.trays[meta.key];
      const maxStock = Math.max(1, TRAY_MAX[meta.key]);
      const freshStock = state.workbench.freshTrays[meta.key];
      const isEmpty = !isUnlocked || stock <= 0;
      const isGoldenFresh = isUnlocked && stock > 0 && freshStock > 0;
      const isTaboo = Boolean(isUnlocked && meta.tabooMod && tabooSet.has(meta.tabooMod));
      const isFlashing = this.flashTray === meta.key;

      const bowl = new Container();
      bowl.position.set(cx, centerY);
      bowl.eventMode = 'static';
      bowl.cursor = 'pointer';
      bowl.hitArea = new Rectangle(-68, -66, 136, 146);

      if (isUnlocked) {
        bowl.on('pointerdown', () => {
          this.triggerBowlBounce(meta.key, 1.0, false);
          this.callbacks.onTapTray(meta.key);
        });
      } else {
        bowl.on('pointerdown', () => {
          this.triggerBowlBounce(meta.key, 0.9, true);
          this.callbacks.onLockedPropTap?.(cx, centerY - 26, meta.unlockHint);
        });
      }

      // Smooth grounded dark-walnut contact shadow directly beneath each terracotta bowl
      const sh = new Graphics();
      sh.ellipse(2, 19, 50, 23).fill({ color: 0x120904, alpha: 0.36 });
      if (isFlashing) {
        sh.ellipse(0, 0, 62, 54).stroke({ color: 0xfef08a, width: 3, alpha: 0.85 });
      }
      bowl.addChild(sh);

      const spriteKey = isEmpty
        ? 'bowl_empty_clay'
        : stock / maxStock >= 0.5
          ? `bowl_${meta.bowlPrefix}_full`
          : `bowl_${meta.bowlPrefix}_half`;
      const bowlTex =
        this.atlases.getCraftSprite(spriteKey) ?? this.atlases.getCraftSprite(meta.sprite);
      if (bowlTex) {
        const sp = new Sprite(bowlTex);
        sp.anchor.set(0.5);
        sp.width = dim;
        sp.height = dim;
        sp.position.set(0, -2);
        if (!isUnlocked) {
          sp.tint = 0xd2bca6;
        } else if (isGoldenFresh) {
          sp.tint = 0xfff8ec;
        }
        bowl.addChild(sp);
      }

      // Photorealistic hand-turned walnut wooden bowl lid snugly nested INSIDE the 3/4 terracotta rim
      if (!isUnlocked) {
        const lidTex = this.atlases.getCraftSprite('prop_walnut_bowl_lid');
        if (lidTex) {
          const lidSh = new Graphics();
          lidSh.ellipse(1, -1, 51, 41).fill({ color: 0x180c06, alpha: 0.34 });
          bowl.addChild(lidSh);
          const lsp = new Sprite(lidTex);
          lsp.anchor.set(0.5);
          lsp.width = 120;
          lsp.height = 106;
          lsp.position.set(0, -5);
          bowl.addChild(lsp);
        } else {
          const lid = new Graphics();
          lid.ellipse(0, -1, 52, 43).fill({ color: 0x180c06, alpha: 0.44 });
          lid
            .ellipse(0, -4, 51, 41)
            .fill({ color: 0x4c2c16 })
            .stroke({ color: 0x2b170b, width: 1.8 });
          lid
            .ellipse(0, -8, 49, 39)
            .fill({ color: 0x6f4627 })
            .stroke({ color: 0x422512, width: 1.5 });
          drawBrassBrad(lid, 0, -9, 8.5);
          bowl.addChild(lid);
        }
      } else {
        // Subtle compact espresso shelf-lip badge (`×10`, `×5`) resting cleanly on the sunlit walnut front lip
        if (stock > 0) {
          const isLow = stock === 1;
          const pill = new Graphics();
          pill
            .roundRect(-21, 52, 42, 20, 6)
            .fill({ color: 0x261409, alpha: 0.78 })
            .stroke({ color: isLow ? 0xfde047 : 0x7c5432, width: 1.1, alpha: 0.65 });
          bowl.addChild(pill);

          const tally = new Text({
            text: `×${stock}`,
            style: {
              fontFamily: CRAFT_FONT,
              fontSize: 12.5,
              fontWeight: '900',
              fill: isLow ? 0xfde047 : 0xf2e3c9,
            },
          });
          tally.anchor.set(0.5);
          tally.position.set(0, 62);
          bowl.addChild(tally);
        }
      }

      if (isTaboo) {
        const xMark = new Graphics();
        xMark.circle(38, -34, 14).fill({ color: 0x991b1b }).stroke({ color: 0xfef08a, width: 2 });
        xMark
          .moveTo(32, -40)
          .lineTo(44, -28)
          .moveTo(44, -40)
          .lineTo(32, -28)
          .stroke({ color: 0xfef9c3, width: 2.6, cap: 'round' });
        bowl.addChild(xMark);
      }

      // Swinging twine-tied kraft `补料!` hangtag over the front walnut shelf lip when an unlocked bowl hits 0
      if (isUnlocked && stock <= 0) {
        const twine = new Graphics();
        twine
          .moveTo(0, 28)
          .quadraticCurveTo(6, 44, 2, 54)
          .stroke({ color: 0xd9c3a3, width: 2.2, alpha: 0.9 });
        bowl.addChild(twine);

        const tagHolder = new Container();
        tagHolder.position.set(2, 68);
        tagHolder.rotation = -0.055;
        const tagTex = this.atlases.getCraftSprite('ui_tag_refill');
        if (tagTex) {
          const tsp = new Sprite(tagTex);
          tsp.anchor.set(0.5);
          tsp.width = 104;
          tsp.height = 56;
          tagHolder.addChild(tsp);
        } else {
          const fb = new Graphics();
          fb.roundRect(-48, -22, 96, 44, 6)
            .fill({ color: CRAFT_PALETTE.kraft })
            .stroke({ color: CRAFT_PALETTE.espresso, width: 1.8 });
          tagHolder.addChild(fb);
        }

        const neededChops = Math.max(1, Math.min(3, this.mods.toppingTapsNeeded));
        const isChopTray =
          meta.key === 'pickle' || meta.key === 'tomatoOnion' || meta.key === 'cheese';
        const tagText =
          meta.key === 'meat'
            ? '削肉!'
            : meta.key === 'fries'
              ? '炸薯!'
              : isChopTray && state.prepTargetTray === meta.key && state.prepChopCount > 0
                ? `切 ${state.prepChopCount}/${neededChops}!`
                : isChopTray && neededChops > 1
                  ? '连切补料!'
                  : '补料!';
        const tTxt = new Text({
          text: tagText,
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: tagText.length > 4 ? 14.5 : 17,
            fontWeight: '900',
            fill: CRAFT_PALETTE.espresso,
          },
        });
        tTxt.anchor.set(0.5);
        tTxt.position.set(4, 1);
        fitTextWidth(tTxt, 82);
        tagHolder.addChild(tTxt);
        bowl.addChild(tagHolder);
        this.bowlTags.set(meta.key, tagHolder);
      }

      this.bowlNodes.set(meta.key, bowl);
      this.shelfLayer.addChild(bowl);
    });
  }

  /**
   * Row 2 (`Y: 840..944`): True 3D Layered Wooden Sauce Caddy!
   * Bottles stand physically INSIDE the 3 wooden slots behind a real walnut front plank lip (ZERO front-edge clipping!).
   */
  private renderRow2CenteredSauceCaddy(
    state: StageState,
    unlockedWrapSet: ReadonlySet<keyof WorkbenchTrays>,
    tabooSet: ReadonlySet<string>,
  ): void {
    this.row2Layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.bottleNodes.clear();

    const scz = WORKBENCH_ZONES.sauceCaddy;

    // 1. Cast shadow + rear walnut caddy box
    const shadow = new Graphics();
    shadow.roundRect(scz.x + 5, scz.y + 12, scz.w - 6, scz.h - 4, 8).fill({ color: 0x100804, alpha: 0.48 });
    this.row2Layer.addChild(shadow);

    const caddyTex = this.atlases.getCraftSprite('ui_sauce_caddy');
    if (caddyTex) {
      const csp = new Sprite(caddyTex);
      csp.anchor.set(0, 0);
      csp.position.set(scz.x, scz.y);
      csp.width = scz.w;
      csp.height = scz.h;
      this.row2Layer.addChild(csp);
    } else {
      const caddyBg = new Graphics();
      caddyBg
        .roundRect(scz.x, scz.y, scz.w, scz.h, 8)
        .fill({ color: 0x5c3a1e })
        .stroke({ color: 0x2b1708, width: 2 });
      this.row2Layer.addChild(caddyBg);
    }

    // Subtle warm wood back-panel highlight inside the 3 widened caddy slots so dark reserve bottles stay clearly visible
    const slotBackLight = new Graphics();
    for (const sx of [219, 331, 443]) {
      slotBackLight.roundRect(sx, scz.y + 8, 88, 48, 4).fill({ color: 0xa67649, alpha: 0.2 });
    }
    this.row2Layer.addChild(slotBackLight);

    // 2. Three squeeze bottles nested visually INSIDE the wooden slots (purely visual masked layer — zero hit-mask dead zone!)
    const wallY = scz.y + 56;
    const wallH = scz.h - 56;
    const bottlesLayer = new Container();
    bottlesLayer.eventMode = 'none';
    const slotMask = new Graphics();
    slotMask.rect(scz.x - 16, scz.y - 64, scz.w + 32, wallY - (scz.y - 64) + 4).fill({ color: 0xffffff });
    this.row2Layer.addChild(slotMask);
    bottlesLayer.mask = slotMask;
    this.row2Layer.addChild(bottlesLayer);

    const xs = [263, 375, 487];
    FIXED_THREE_SAUCES.forEach((meta, idx) => {
      const cx = xs[idx]!;
      const baseY = scz.y + 28;
      this.bowlCenters.set(meta.key, { x: cx, y: baseY - 12 });

      const isUnlocked = unlockedWrapSet.has(meta.key);
      const stock = state.workbench.trays[meta.key];
      const isInfinite = meta.key === 'pomegranate' && this.mods.pomegranateInfinite;
      const isEmpty = isUnlocked && !isInfinite && stock <= 0;
      const isTaboo = Boolean(isUnlocked && meta.tabooMod && tabooSet.has(meta.tabooMod));

      const holder = new Container();
      holder.position.set(cx, baseY);

      const animNode = new Container();
      holder.addChild(animNode);

      const bTex = this.atlases.getCraftSprite(meta.sprite);
      if (bTex) {
        const sp = new Sprite(bTex);
        sp.anchor.set(0.5);
        const ratio = bTex.width / Math.max(1, bTex.height);
        sp.height = isUnlocked ? 102 : 84;
        sp.width = Math.round(sp.height * ratio);
        sp.position.set(0, isUnlocked ? -4 : 6);
        if (!isUnlocked) {
          sp.tint = 0xcbb8a6;
          sp.alpha = 0.82;
        } else if (isEmpty) {
          sp.alpha = 0.65;
          sp.rotation = 0.12;
        }
        animNode.addChild(sp);
      }

      if (isTaboo) {
        const xMark = new Graphics();
        xMark.circle(22, -36, 11).fill({ color: 0x991b1b }).stroke({ color: 0xfef08a, width: 1.6 });
        xMark
          .moveTo(17, -41)
          .lineTo(27, -31)
          .moveTo(27, -41)
          .lineTo(17, -31)
          .stroke({ color: 0xfef9c3, width: 2.2, cap: 'round' });
        animNode.addChild(xMark);
      }

      this.bottleNodes.set(meta.key, animNode);
      bottlesLayer.addChild(holder);
    });

    // 3. Foreground Photographic Walnut Front Plank Lip (exact pixel-matched lower slice of `ui_sauce_caddy`!)
    // Overlaid across the bottom of the bottles -> 100% seamless real wood grain with authentic 3D recessed box depth!
    const innerLipShadow = new Graphics();
    innerLipShadow.rect(scz.x + 12, wallY - 3, scz.w - 24, 4).fill({ color: 0x160c06, alpha: 0.42 });
    this.row2Layer.addChild(innerLipShadow);

    if (caddyTex) {
      const frontClip = new Graphics();
      frontClip.rect(scz.x, wallY, scz.w, wallH + 4).fill({ color: 0xffffff });
      this.row2Layer.addChild(frontClip);
      const frontCaddy = new Sprite(caddyTex);
      frontCaddy.anchor.set(0, 0);
      frontCaddy.position.set(scz.x, scz.y);
      frontCaddy.width = scz.w;
      frontCaddy.height = scz.h;
      frontCaddy.mask = frontClip;
      this.row2Layer.addChild(frontCaddy);
    } else {
      const frontWall = new Graphics();
      frontWall
        .roundRect(scz.x + 4, wallY, scz.w - 8, wallH, 4)
        .fill({ color: 0x624024 })
        .stroke({ color: 0x2f1b0d, width: 1.6 });
      this.row2Layer.addChild(frontWall);
    }

    // Crisp named stock labels (`白酱 ×12` / `摇瓶 1/2!` / `连摇补酱`) on front plank lip ONLY for unlocked sauces
    const neededPumps = this.mods.toppingTapsNeeded <= 1 ? 1 : 2;
    FIXED_THREE_SAUCES.forEach((meta, idx) => {
      if (!unlockedWrapSet.has(meta.key)) return;
      const stock = state.workbench.trays[meta.key];
      const isInfinite = meta.key === 'pomegranate' && this.mods.pomegranateInfinite;
      const isEmpty = !isInfinite && stock <= 0;
      const pumpingThis = isEmpty && state.saucePumpTarget === meta.key && state.saucePumpCount > 0;
      const lbl = new Text({
        text: pumpingThis
          ? `摇瓶 ${state.saucePumpCount}/${neededPumps}!`
          : isEmpty
            ? neededPumps > 1
              ? '连摇补酱'
              : '点此补酱'
            : isInfinite
              ? `${meta.label} ∞`
              : `${meta.label} ×${stock}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 13,
          fontWeight: '900',
          fill: isEmpty ? 0xfef08a : 0xf5e7ce,
          stroke: { color: 0x241308, width: 3 },
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(xs[idx]!, wallY + Math.round(wallH * 0.56));
      fitTextWidth(lbl, 96);
      this.row2Layer.addChild(lbl);
    });

    // 4. UNMASKED full-slot mobile thumb hit layer ABOVE frontCaddy (`112×128` per bottle -> ZERO lower-half dead zone!)
    const sauceHitLayer = new Container();
    FIXED_THREE_SAUCES.forEach((meta, idx) => {
      const cx = xs[idx]!;
      const isUnlocked = unlockedWrapSet.has(meta.key);
      const hitBox = new Container();
      hitBox.position.set(cx, scz.y + scz.h / 2);
      hitBox.eventMode = 'static';
      hitBox.cursor = 'pointer';
      hitBox.hitArea = new Rectangle(-56, -64, 112, 128);

      if (isUnlocked) {
        let downAt: { x: number; y: number } | null = null;
        let handled = false;
        hitBox.on('pointerdown', (ev) => {
          downAt = { x: ev.global.x, y: ev.global.y };
          handled = false;
          this.triggerSauceBounce(meta.key, 1.0, false);
        });
        hitBox.on('pointermove', (ev) => {
          if (!downAt || handled) return;
          const dx = ev.global.x - downAt.x;
          const dy = ev.global.y - downAt.y;
          // Quick downward flick toward the flatbread -> immediate squirt!
          if (dy >= 26 && Math.abs(dx) < 50) {
            handled = true;
            downAt = null;
            this.callbacks.onDrizzleSauce(meta.key);
            return;
          }
          // Intentional drag only after generous 34px movement (prevents fast-tap thumb jitter from eating taps!)
          if (Math.hypot(dx, dy) >= 34) {
            handled = true;
            downAt = null;
            this.callbacks.onDragStartItem({ kind: 'sauce', sauce: meta.key }, ev.global.x, ev.global.y);
          }
        });
        hitBox.on('pointerup', () => {
          if (!handled && downAt) {
            this.callbacks.onDrizzleSauce(meta.key);
          }
          downAt = null;
          handled = false;
        });
        hitBox.on('pointerupoutside', () => {
          if (!handled && downAt) {
            this.callbacks.onDrizzleSauce(meta.key);
          }
          downAt = null;
          handled = false;
        });
      } else {
        hitBox.on('pointerdown', () => {
          this.triggerSauceBounce(meta.key, 0.9, true);
          this.callbacks.onLockedPropTap?.(cx, scz.y - 10, meta.unlockHint);
        });
      }
      sauceHitLayer.addChild(hitBox);
    });
    this.row2Layer.addChild(sauceHitLayer);
  }

  /** Row 3 Left (`X: 14..204, Y: 960..1302`): Angled Wooden Flatbread Paddle + Conditional Crispy Return Napkin */
  private renderRow3LeftFlatbreadPaddleAndReturnNapkin(state: StageState): void {
    this.leftRow3Layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.paddleNode = null;

    const fz = WORKBENCH_ZONES.flatbreadBoard;
    this.bowlCenters.set('tortilla', { x: fz.x + fz.w / 2, y: fz.y + fz.h / 2 });

    const pitaBoard = new Container();
    pitaBoard.position.set(fz.x + fz.w / 2, fz.y + fz.h / 2);
    pitaBoard.eventMode = 'static';
    pitaBoard.cursor = 'pointer';
    pitaBoard.hitArea = new Rectangle(-94, -84, 188, 170);
    pitaBoard.on('pointerdown', () => {
      this.triggerPaddleBounce();
      this.callbacks.onTapMat();
    });

    const sh = new Graphics();
    sh.ellipse(4, 20, 80, 50).fill({ color: 0x100804, alpha: 0.44 });
    pitaBoard.addChild(sh);

    const paddleTex = this.atlases.getCraftSprite('prop_flatbread_board');
    if (paddleTex) {
      const psp = new Sprite(paddleTex);
      psp.anchor.set(0.5);
      const pr = paddleTex.width / Math.max(1, paddleTex.height);
      psp.width = 188;
      psp.height = Math.round(188 / pr);
      pitaBoard.addChild(psp);
    } else {
      const pitaTex = this.atlases.getCraftSprite('food_tortilla');
      if (pitaTex) {
        const sp = new Sprite(pitaTex);
        sp.anchor.set(0.5);
        sp.width = 124;
        sp.height = 124;
        pitaBoard.addChild(sp);
      }
    }
    // V8.1 Wooden Flatbread Paddle Stack Counter (`拍饼 ×8` when mat empty -> `×7` when mat occupied, or `点此补饼!`)
    const pitaStock = state.workbench.trays.tortilla;
    const matEmpty = !state.workbench.activeWrap;
    const isFlashingPaddle = this.flashTray === 'tortilla';
    const pitaLabel =
      pitaStock <= 0 ? '点此补饼!' : matEmpty ? `拍饼 ×${pitaStock}` : `×${pitaStock}`;
    const pitaBadgeW = pitaStock <= 0 ? 80 : matEmpty ? 76 : 48;
    const pitaBadge = new Graphics();
    pitaBadge
      .roundRect(-pitaBadgeW / 2, 52, pitaBadgeW, 22, 6)
      .fill({ color: isFlashingPaddle ? 0x991b1b : matEmpty ? 0x472c1a : 0x261409, alpha: 0.9 })
      .stroke({
        color: pitaStock <= 1 || isFlashingPaddle || matEmpty ? 0xfde047 : 0x7c5432,
        width: matEmpty || isFlashingPaddle ? 1.6 : 1.3,
      });
    pitaBoard.addChild(pitaBadge);
    const pitaTxt = new Text({
      text: pitaLabel,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 12.5,
        fontWeight: '900',
        fill: pitaStock <= 1 || isFlashingPaddle || matEmpty ? 0xfde047 : 0xf2e3c9,
      },
    });
    pitaTxt.anchor.set(0.5);
    pitaTxt.position.set(0, 63);
    fitTextWidth(pitaTxt, pitaBadgeW - 10);
    pitaBoard.addChild(pitaTxt);

    this.paddleNode = pitaBoard;
    this.leftRow3Layer.addChild(pitaBoard);

    // Conditional Crispy Return Napkin — appears ONLY when a pre-grilled wrap sits in stagingSlots
    const wb = state.workbench;
    const activeSlotIdx: 0 | 1 | null = wb.stagingSlots[0] ? 0 : wb.stagingSlots[1] ? 1 : null;
    const readyWrap = activeSlotIdx !== null ? wb.stagingSlots[activeSlotIdx] : null;
    if (readyWrap && activeSlotIdx !== null) {
      const sz = WORKBENCH_ZONES.stagingCradles;
      const napkin = new Container();
      napkin.position.set(sz.x + sz.w / 2, sz.y + sz.h / 2);
      napkin.eventMode = 'static';
      napkin.cursor = 'pointer';
      napkin.hitArea = new Rectangle(-74, -64, 148, 128);
      const src = activeSlotIdx === 0 ? 'staging0' : 'staging1';
      napkin.on('pointerdown', () => {
        if (readyWrap.burned) this.callbacks.onFeedOldMan(activeSlotIdx);
        else this.callbacks.onAutoServeWrap(src);
      });

      const nSh = new Graphics();
      nSh.roundRect(-58, -42, 118, 92, 10).fill({ color: 0x160d08, alpha: 0.38 });
      nSh.roundRect(-60, -46, 118, 90, 10)
        .fill({ color: CRAFT_PALETTE.linen })
        .stroke({ color: readyWrap.burned ? 0x991b1b : 0xb89668, width: 1.8 });
      napkin.addChild(nSh);

      const wTex = this.atlases.getCraftSprite('food_wrap_sleeved');
      if (wTex) {
        const sp = new Sprite(wTex);
        sp.anchor.set(0.5);
        sp.width = 104;
        sp.height = 104;
        sp.position.set(0, -6);
        if (readyWrap.burned) sp.tint = 0x453b36;
        else sp.tint = readyWrap.goldenCrisp ? 0xffe49c : 0xf2cfa0;
        napkin.addChild(sp);
      }

      const tag = new Graphics();
      tag.roundRect(-44, 24, 88, 22, 6)
        .fill({ color: readyWrap.burned ? 0x991b1b : CRAFT_PALETTE.kraft })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.4 });
      const lbl = new Text({
        text: readyWrap.burned ? '喂老头' : readyWrap.goldenCrisp ? '金脆飞送!' : '焦香飞送!',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 12,
          fontWeight: '900',
          fill: readyWrap.burned ? 0xfef9c3 : CRAFT_PALETTE.espresso,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(0, 35);
      fitTextWidth(lbl, 78);
      napkin.addChild(tag, lbl);
      this.leftRow3Layer.addChild(napkin);
    }
  }

  /** Row 3 Center (`X: 196..554, Y: 950..1302`): Crinkled Kraft Parchment & Folded Cream-Linen Hero Wrap Mat */
  private renderRow3CenterParchmentWrapMat(
    state: StageState,
    hasMatchingCustomer: boolean,
    isMistakeWrap: boolean,
    wantsGrillNow: boolean,
    waitingWrapCustCount: number,
  ): void {
    this.wrapMatLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.activeWrapStackNode = null;
    this.matActionTabNode = null;

    const mz = WORKBENCH_ZONES.linenMat;
    const mat = new Container();
    mat.position.set(mz.x, mz.y);

    const wrap = state.workbench.activeWrap;
    const isFever = state.hearthFeverTimer > 0;

    const parchmentTex = this.atlases.getCraftSprite('ui_parchment_mat');
    if (parchmentTex) {
      // Exact silhouette-matched drop shadow following tilted linen folds (ZERO dark rectangular box!)
      const pSh = new Sprite(parchmentTex);
      pSh.anchor.set(0, 0);
      pSh.position.set(6, 10);
      pSh.width = mz.w;
      pSh.height = mz.h;
      pSh.tint = 0x100804;
      pSh.alpha = 0.36;
      mat.addChild(pSh);

      const psp = new Sprite(parchmentTex);
      psp.anchor.set(0, 0);
      psp.position.set(0, 0);
      psp.width = mz.w;
      psp.height = mz.h;
      if (isFever) psp.tint = 0xfff0c8;
      mat.addChild(psp);
    } else {
      const matBg = new Graphics();
      matBg
        .roundRect(0, 0, mz.w, mz.h, 14)
        .fill({ color: CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2 });
      mat.addChild(matBg);
    }

    if (!wrap) {
      // V8.1 WYSIWYG Empty Parchment Mat: NEVER draw a fake food_tortilla when activeWrap === null!
      // Instead render a subtle hand-stitched espresso dashed ring + breathing kraft `点此 / 左铲拍饼` tag.
      const cx = mz.w / 2;
      const cy = mz.h / 2 - 4;
      const ring = new Graphics();
      const segs = 24;
      const r = 86;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 0.56) / segs) * Math.PI * 2;
        ring
          .moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r)
          .lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r)
          .stroke({
            color: this.flashTray === 'tortilla' ? 0xb91c1c : 0x5c3a1e,
            width: 2.2,
            alpha: this.flashTray === 'tortilla' ? 0.72 : 0.34,
            cap: 'round',
          });
      }
      mat.addChild(ring);

      const promptTab = new Container();
      promptTab.position.set(cx, cy + 4);
      const pw = 158;
      const ph = 46;
      const pSh = new Graphics();
      pSh.roundRect(-pw / 2 + 2, -ph / 2 + 4, pw, ph - 2, 8).fill({ color: 0x160d08, alpha: 0.28 });
      promptTab.addChild(pSh);
      const tagTex = this.atlases.getCraftSprite('ui_tag_refill');
      if (tagTex) {
        const sp = new Sprite(tagTex);
        sp.anchor.set(0.5);
        sp.width = pw;
        sp.height = ph;
        sp.tint = this.flashTray === 'tortilla' ? 0xffd2a8 : 0xfff3d4;
        promptTab.addChild(sp);
      } else {
        const g = new Graphics();
        g.roundRect(-pw / 2, -ph / 2, pw, ph, 8)
          .fill({ color: CRAFT_PALETTE.kraft })
          .stroke({ color: CRAFT_PALETTE.espresso, width: 1.6 });
        promptTab.addChild(g);
      }
      const pTxt = new Text({
        text: '点此 / 左铲拍饼',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 15.5,
          fontWeight: '900',
          fill: this.flashTray === 'tortilla' ? 0x8b1e16 : CRAFT_PALETTE.espresso,
        },
      });
      pTxt.anchor.set(0.5);
      pTxt.position.set(4, 0);
      fitTextWidth(pTxt, pw - 22);
      promptTab.addChild(pTxt);
      mat.addChild(promptTab);
      this.matActionTabNode = promptTab;
      this.matActionBaseY = cy + 4;

      mat.eventMode = 'static';
      mat.cursor = 'pointer';
      mat.hitArea = new Rectangle(0, 0, mz.w, mz.h);
      mat.on('pointerdown', () => {
        this.triggerPaddleBounce();
        this.callbacks.onTapMat();
      });
      this.wrapMatLayer.addChild(mat);
      return;
    }

    // Active wrap visual stack centered right on the parchment paper
    const stack = this.buildRealClayWrapStack(wrap);
    stack.position.set(mz.w / 2, Math.round(mz.h * 0.47));
    if (this.pitaFlightHideTimer > 0 && wrap.bitmask === 0 && !wrap.rolled) {
      stack.alpha = 0;
    }
    mat.addChild(stack);
    this.activeWrapStackNode = stack;

    const buildMatPullTab = (
      x: number,
      y: number,
      w: number,
      h: number,
      label: string,
      tint: number,
      textColor: number,
      onTap: () => void,
    ): Container => {
      const tab = new Container();
      tab.position.set(x, y);
      const tSh = new Graphics();
      tSh.roundRect(-w / 2, -h / 2 + 4, w, h - 2, 7).fill({ color: 0x160d08, alpha: 0.34 });
      tab.addChild(tSh);
      const tagTex = this.atlases.getCraftSprite('ui_tag_refill');
      if (tagTex) {
        const sp = new Sprite(tagTex);
        sp.anchor.set(0.5);
        sp.width = w;
        sp.height = h;
        sp.tint = tint;
        tab.addChild(sp);
      } else {
        const g = new Graphics();
        g.roundRect(-w / 2, -h / 2, w, h, 7)
          .fill({ color: tint })
          .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
        tab.addChild(g);
      }
      const txt = new Text({
        text: label,
        style: { fontFamily: CRAFT_FONT, fontSize: 13.5, fontWeight: '900', fill: textColor },
      });
      txt.anchor.set(0.5);
      txt.position.set(4, 0);
      fitTextWidth(txt, w - 22);
      tab.addChild(txt);
      tab.eventMode = 'static';
      tab.cursor = 'pointer';
      tab.hitArea = new Rectangle(-w / 2 - 8, -h / 2 - 8, w + 16, h + 16);
      tab.on('pointerdown', (ev) => {
        ev.stopPropagation();
        onTap();
      });
      return tab;
    };

    // Tactile bottom pull-tabs: ALWAYS allow 1-tap `喂老头` disposal when wrap has fillings/burned, plus smart roll/grill/serve!
    const baseY = mz.h - 32;
    const isRolledUnmatchedMistake = Boolean(
      wrap.rolled && (wrap.burned || (isMistakeWrap && !hasMatchingCustomer && !wantsGrillNow)),
    );

    if (isRolledUnmatchedMistake || wrap.burned) {
      const discardTab = buildMatPullTab(
        mz.w / 2,
        baseY,
        164,
        42,
        wrap.burned ? '烤糊啦 · 点喂老头!' : '做错啦 · 点喂老头!',
        0xffcdc0,
        0x8b1e16,
        () => {
          this.triggerWrapBounce(1.15);
          this.callbacks.onFeedOldMan(-1);
        },
      );
      mat.addChild(discardTab);
      this.matActionTabNode = discardTab;
      this.matActionBaseY = baseY;
    } else if (wrap.bitmask !== 0) {
      // Bottom-Left: Direct 1-tap `喂老头` disposal tab (highlighted coral-kraft if already mismatched!)
      const feedTab = buildMatPullTab(
        68,
        baseY,
        108,
        40,
        isMistakeWrap ? '做错喂老头!' : '喂老头 ↻',
        isMistakeWrap ? 0xffcfc2 : 0xe6d2b5,
        isMistakeWrap ? 0x8b1e16 : CRAFT_PALETTE.espresso,
        () => {
          this.triggerWrapBounce(1.1);
          this.callbacks.onFeedOldMan(-1);
        },
      );
      mat.addChild(feedTab);

      if (!wrap.rolled) {
        const rollTab = buildMatPullTab(
          mz.w - 68,
          baseY,
          108,
          40,
          '上滑卷起 ↑',
          hasMatchingCustomer ? 0xfff0b5 : 0xf4e3c6,
          CRAFT_PALETTE.espresso,
          () => {
            this.triggerWrapBounce(1.3);
            this.callbacks.onSwipeRoll();
          },
        );
        mat.addChild(rollTab);
        this.matActionTabNode = isMistakeWrap ? feedTab : rollTab;
        this.matActionBaseY = baseY;
      } else {
        const multiCustomerTriage = waitingWrapCustCount >= 2 && !this.mods.wrapAutoPackage;
        const rightTab = wantsGrillNow
          ? buildMatPullTab(
              mz.w - 74,
              baseY,
              122,
              42,
              '送压烤铁板 ↑',
              0xffe498,
              CRAFT_PALETTE.espresso,
              () => this.callbacks.onSendToGrill(-1),
            )
          : buildMatPullTab(
              mz.w - 74,
              baseY,
              124,
              42,
              hasMatchingCustomer
                ? multiCustomerTriage
                  ? '点选上方顾客 ↑'
                  : '点客/上甩飞送 ↑'
                : '等客来飞送',
              hasMatchingCustomer ? 0xffe896 : 0xf2dfc0,
              CRAFT_PALETTE.espresso,
              () => {
                if (multiCustomerTriage && hasMatchingCustomer) {
                  this.callbacks.onSelectCustomerHint?.();
                } else {
                  this.callbacks.onAutoServeWrap('active');
                }
              },
            );
        mat.addChild(rightTab);
        this.matActionTabNode = rightTab;
        this.matActionBaseY = baseY;
      }
    }

    let downPos: { x: number; y: number } | null = null;
    let consumed = false;
    mat.eventMode = 'static';
    mat.cursor = 'pointer';
    mat.hitArea = new Rectangle(0, 0, mz.w, mz.h);
    mat.on('pointerdown', (ev) => {
      downPos = { x: ev.global.x, y: ev.global.y };
      consumed = false;
    });
    mat.on('pointermove', (ev) => {
      if (!downPos || consumed) return;
      const dx = ev.global.x - downPos.x;
      const dyUp = downPos.y - ev.global.y;
      const dist = Math.hypot(dx, dyUp);
      if (!wrap.rolled) {
        if ((isMistakeWrap || wrap.burned) && dist >= 24) {
          // Mistake/burned open wrap: drag freely straight up to Old Man!
          consumed = true;
          downPos = null;
          this.callbacks.onDragStartItem({ kind: 'wrap', source: 'active' }, ev.global.x, ev.global.y);
        } else if (dyUp >= 24 && Math.abs(dx) < 64 && wrap.bitmask !== 0) {
          consumed = true;
          downPos = null;
          this.triggerWrapBounce(1.3);
          this.callbacks.onSwipeRoll();
        } else if (dist >= 34 && wrap.bitmask !== 0) {
          consumed = true;
          downPos = null;
          this.callbacks.onDragStartItem({ kind: 'wrap', source: 'active' }, ev.global.x, ev.global.y);
        }
      } else if (dist >= 20) {
        // Rolled wrap: smoothly enter real drag in ANY direction (including straight upward to Old Man, Grill, or Customer!)
        consumed = true;
        downPos = null;
        this.callbacks.onDragStartItem({ kind: 'wrap', source: 'active' }, ev.global.x, ev.global.y);
      }
    });
    mat.on('pointerup', () => {
      if (!consumed && downPos) {
        if (wrap.burned || isRolledUnmatchedMistake) {
          this.callbacks.onFeedOldMan(-1);
        } else if (wrap.rolled) {
          if (wantsGrillNow) {
            this.callbacks.onSendToGrill(-1);
          } else if (waitingWrapCustCount >= 2 && !this.mods.wrapAutoPackage) {
            // V8 L1.5 Player-Chosen Customer Triage: prompt player to pick target customer or flick toward them!
            this.triggerWrapBounce(0.8);
            this.callbacks.onSelectCustomerHint?.();
          } else {
            this.callbacks.onAutoServeWrap('active');
          }
        } else if (wrap.bitmask !== 0) {
          if (this.mods.wrapAutoRoll) {
            this.triggerWrapBounce(1.3);
            this.callbacks.onSwipeRoll();
          } else {
            // V8 L1.4 True Upward Roll-Swipe: Lv0 single-tap gently nudges the upward roll tab instead of auto-rolling!
            this.triggerWrapBounce(0.75);
            this.callbacks.onRollGestureHint?.();
          }
        }
      }
      downPos = null;
      consumed = false;
    });

    this.wrapMatLayer.addChild(mat);
  }

  /**
   * Sculpted organic 3D Bezier creamy squeeze-bottle drizzle ribbon (replaces jagged straight-line MS-Paint "Z"!)
   * Renders soft contact drop shadow -> rich matte rim -> thick creamy core -> delicate rounded highlight thread.
   */
  private drawOrganicSauceRibbon(
    parent: Container,
    baseColor: number,
    edgeColor: number,
    highlightColor: number,
    offsetY: number,
    widthScale = 1.0,
  ): void {
    const traceCurve = (g: Graphics, dx: number, dy: number) => {
      const y = offsetY + dy;
      g.moveTo(-48 + dx, -34 + y)
        .bezierCurveTo(-8 + dx, -42 + y, 56 + dx, -30 + y, 48 + dx, -18 + y)
        .bezierCurveTo(40 + dx, -6 + y, -54 + dx, -12 + y, -46 + dx, 2 + y)
        .bezierCurveTo(-38 + dx, 14 + y, 54 + dx, 8 + y, 46 + dx, 22 + y)
        .bezierCurveTo(38 + dx, 34 + y, -20 + dx, 28 + y, -36 + dx, 38 + y);
    };

    const sg = new Graphics();
    // 1. Soft grounded shadow cast onto flatbread & fillings
    traceCurve(sg, 2.5, 4.5);
    sg.stroke({ color: 0x261409, width: 12 * widthScale, alpha: 0.26, cap: 'round', join: 'round' });

    // 2. Sculpted outer matte rim for real creamy depth
    traceCurve(sg, 0, 0.8);
    sg.stroke({ color: edgeColor, width: 11.2 * widthScale, alpha: 0.94, cap: 'round', join: 'round' });

    // 3. Thick appetizing creamy core
    traceCurve(sg, 0, 0);
    sg.stroke({ color: baseColor, width: 8.4 * widthScale, alpha: 0.98, cap: 'round', join: 'round' });

    // 4. Soft creamy top highlight ridge (matte-velvet, never harsh neon)
    traceCurve(sg, -0.8, -1.6);
    sg.stroke({ color: highlightColor, width: 3.0 * widthScale, alpha: 0.62, cap: 'round', join: 'round' });

    // 5. Little organic squeeze-droplet beads near start & end tips
    sg.circle(-54, -33 + offsetY, 3.6 * widthScale).fill({ color: baseColor, alpha: 0.95 });
    sg.circle(-43, 41 + offsetY, 3.0 * widthScale).fill({ color: baseColor, alpha: 0.92 });

    parent.addChild(sg);
  }

  private buildRealClayWrapStack(wrap: WrapState): Container {
    const g = new Container();

    if (wrap.rolled) {
      const hasVeggiesOrFries =
        (wrap.bitmask & (WrapBit.PICKLE | WrapBit.TOMATO_ONION | WrapBit.FRIES)) !== 0;
      const tex = hasVeggiesOrFries
        ? this.atlases.getCraftSprite('food_wrap_sleeved')
        : (this.atlases.getCraftSprite('food_wrap_meat_sleeved') ??
          this.atlases.getCraftSprite('food_wrap_sleeved'));
      if (tex) {
        // Silhouette-matched diagonal drop shadow directly under rolled wrap (zero offset oval!)
        const shSp = new Sprite(tex);
        shSp.anchor.set(0.5);
        shSp.width = 182;
        shSp.height = 182;
        shSp.position.set(6, 11);
        shSp.tint = 0x120904;
        shSp.alpha = 0.34;
        g.addChild(shSp);

        const sp = new Sprite(tex);
        sp.anchor.set(0.5);
        sp.width = 182;
        sp.height = 182;
        if (wrap.burned) sp.tint = 0x453b36;
        else if (wrap.grilled) sp.tint = 0xe8be88;
        g.addChild(sp);
      }
      return g;
    }

    const pitaTex = this.atlases.getCraftSprite('food_tortilla');
    if (pitaTex) {
      const sh = new Graphics();
      sh.ellipse(3, 10, 102, 86).fill({ color: 0x261409, alpha: 0.16 });
      g.addChild(sh);
      const pita = new Sprite(pitaTex);
      pita.anchor.set(0.5);
      pita.width = 228;
      pita.height = 228;
      g.addChild(pita);
    }

    const solidLayers: Array<{ bit: WrapBit; sprite: string; dx: number; dy: number; size: number }> = [
      { bit: WrapBit.MEAT_1X, sprite: 'food_meat', dx: 0, dy: 4, size: 126 },
      { bit: WrapBit.DOUBLE_MEAT, sprite: 'food_meat', dx: 18, dy: -10, size: 102 },
      { bit: WrapBit.PICKLE, sprite: 'food_pickle', dx: -40, dy: -18, size: 74 },
      { bit: WrapBit.FRIES, sprite: 'food_fries', dx: -28, dy: 28, size: 74 },
      { bit: WrapBit.TOMATO_ONION, sprite: 'food_tomato_onion', dx: 34, dy: 24, size: 70 },
      { bit: WrapBit.CHEESE, sprite: 'food_cheese', dx: 4, dy: -36, size: 70 },
    ];

    for (const l of solidLayers) {
      if ((wrap.bitmask & l.bit) === 0) continue;
      const tex = this.atlases.getCraftSprite(l.sprite);
      if (!tex) continue;
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = l.size;
      sp.height = l.size;
      sp.position.set(l.dx, l.dy);
      g.addChild(sp);
    }

    if ((wrap.bitmask & WrapBit.MAYO) !== 0) {
      const mTex = this.atlases.getCraftSprite('food_sauce_mayo_drizzle');
      if (mTex) {
        const msp = new Sprite(mTex);
        msp.anchor.set(0.5);
        msp.width = 146;
        msp.height = 128;
        msp.position.set(0, 2);
        g.addChild(msp);
      } else {
        this.drawOrganicSauceRibbon(g, 0xfcf5e3, 0xd8c6a6, 0xffffff, 0, 1.0);
      }
    }
    if ((wrap.bitmask & WrapBit.POMEGRANATE) !== 0) {
      const pTex = this.atlases.getCraftSprite('food_sauce_pomegranate_drizzle');
      if (pTex) {
        const psp = new Sprite(pTex);
        psp.anchor.set(0.5);
        psp.width = 140;
        psp.height = 122;
        psp.position.set(5, 6);
        g.addChild(psp);
      } else {
        this.drawOrganicSauceRibbon(g, 0x831838, 0x4c091e, 0xc75274, 7, 0.84);
      }
    }
    if ((wrap.bitmask & WrapBit.HARISSA) !== 0) {
      const hTex = this.atlases.getCraftSprite('food_sauce_harissa_drizzle');
      if (hTex) {
        const hsp = new Sprite(hTex);
        hsp.anchor.set(0.5);
        hsp.width = 140;
        hsp.height = 122;
        hsp.position.set(-5, -3);
        g.addChild(hsp);
      } else {
        this.drawOrganicSauceRibbon(g, 0xd43124, 0x7f1810, 0xf87166, -7, 0.84);
      }
    }

    return g;
  }

  /** Row 3 Right (`X: 554..738, Y: 966..1218`): Carved Walnut Divided Wooden Serving Tray */
  private renderRow3RightWalnutSideTray(
    state: StageState,
    unlockedSides: SideServeKind[],
  ): void {
    this.sidesLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const tz = WORKBENCH_ZONES.sideTray;

    const sh = new Graphics();
    sh.roundRect(tz.x + 5, tz.y + 12, tz.w - 4, tz.h - 4, 14).fill({ color: 0x100804, alpha: 0.46 });
    this.sidesLayer.addChild(sh);

    const trayTex = this.atlases.getCraftSprite('ui_wood_tray_divided');
    if (trayTex) {
      const sp = new Sprite(trayTex);
      sp.anchor.set(0, 0);
      sp.position.set(tz.x, tz.y);
      sp.width = tz.w;
      sp.height = tz.h;
      this.sidesLayer.addChild(sp);
    } else {
      const frame = new Graphics();
      frame
        .roundRect(tz.x, tz.y, tz.w, tz.h, 12)
        .fill({ color: 0x6b4525 })
        .stroke({ color: 0x2b1708, width: 2.2 });
      this.sidesLayer.addChild(frame);
    }

    if (unlockedSides.length === 0) {
      // Keep pure clean photographed walnut twin tray on 1-1; tapping whispers the 1-2 unlock!
      const hit = new Container();
      hit.position.set(tz.x, tz.y);
      hit.hitArea = new Rectangle(0, 0, tz.w, tz.h);
      hit.eventMode = 'static';
      hit.cursor = 'pointer';
      hit.on('pointerdown', () => {
        this.callbacks.onLockedPropTap?.(tz.x + tz.w / 2, tz.y + 84, '1-2 解锁配餐小食托盘');
      });
      this.sidesLayer.addChild(hit);
      return;
    }

    const wantedSides = new Set<SideServeKind>();
    for (const c of state.customers) {
      if (!c || c.phase !== 'WAITING') continue;
      for (const it of c.items) {
        if (!it.fulfilled && it.kind !== 'wrap') wantedSides.add(it.kind);
      }
    }

    const pad = 12;
    const cols = unlockedSides.length >= 2 ? 2 : 1;
    const rows = Math.ceil(unlockedSides.length / cols);
    const cellW = Math.floor((tz.w - pad * 2) / cols);
    const cellH = Math.floor((tz.h - pad * 2) / rows);

    unlockedSides.forEach((sideKey, idx) => {
      const meta = SIDE_META[sideKey];
      const stock = state.workbench.trays[meta.tray];
      const isEmpty = stock <= 0;
      const isWanted = wantedSides.has(sideKey);

      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = tz.x + pad + col * cellW + Math.round(cellW / 2);
      const cy = tz.y + pad + row * cellH + Math.round(cellH / 2);
      this.bowlCenters.set(meta.tray, { x: cx, y: cy });

      const slot = new Container();
      slot.position.set(cx, cy);
      slot.eventMode = 'static';
      slot.cursor = 'pointer';
      slot.hitArea = new Rectangle(-cellW / 2, -cellH / 2, cellW, cellH);
      slot.on('pointerdown', () => this.callbacks.onAutoServeSide(sideKey));

      if (isWanted && !isEmpty) {
        const glow = new Graphics();
        glow.circle(0, 0, Math.min(cellW, cellH) * 0.42).fill({ color: 0xfde047, alpha: 0.24 });
        slot.addChild(glow);
      }

      const sSh = new Graphics();
      sSh.ellipse(2, 16, Math.min(34, cellW * 0.36), 11).fill({ color: 0x100804, alpha: 0.42 });
      slot.addChild(sSh);

      const tex = this.atlases.getCraftSprite(meta.sprite);
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5);
        const dim = Math.min(cols === 1 ? 94 : 74, cellH - 12);
        sp.width = dim;
        sp.height = dim;
        sp.position.set(0, -4);
        sp.alpha = isEmpty ? 0.34 : 1;
        slot.addChild(sp);
      }

      const pip = new Graphics();
      pip.roundRect(cellW / 2 - 34, cellH / 2 - 22, 32, 18, 5)
        .fill({ color: isEmpty ? 0x991b1b : CRAFT_PALETTE.kraft, alpha: 0.92 })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.2 });
      const lbl = new Text({
        text: isEmpty ? '补!' : `×${stock}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 11,
          fontWeight: '900',
          fill: isEmpty ? 0xfef9c3 : CRAFT_PALETTE.espresso,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(cellW / 2 - 18, cellH / 2 - 13);
      slot.addChild(pip, lbl);

      this.sidesLayer.addChild(slot);
    });
  }
}
