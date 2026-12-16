import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import type { GameCatalog } from '@data/loader';
import { TRAY_MAX } from '@sim/StationFSM';
import { computeActiveWorkbenchScope, type SideServeKind } from '@sim/WorkbenchVisibility';
import { findMatchingCustomerSlots } from '@sim/WrapAssembly';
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
}

const FIXED_FIVE_BOWLS: Array<{
  key: keyof WorkbenchTrays;
  label: string;
  sprite: string;
  bowlPrefix: string;
  tabooMod?: string;
}> = [
  { key: 'meat', label: '烤肉', sprite: 'food_meat', bowlPrefix: 'meat' },
  { key: 'pickle', label: '黄瓜', sprite: 'food_pickle', bowlPrefix: 'pickle', tabooMod: 'MOD_NO_PICKLE' },
  { key: 'fries', label: '薯条', sprite: 'food_fries', bowlPrefix: 'fries' },
  { key: 'tomatoOnion', label: '蔬丁', sprite: 'food_tomato_onion', bowlPrefix: 'veg' },
  { key: 'cheese', label: '芝士', sprite: 'food_cheese', bowlPrefix: 'cheese' },
];

const FIXED_THREE_SAUCES: Array<{
  key: SauceTrayKey;
  label: string;
  sprite: string;
  tabooMod?: string;
}> = [
  { key: 'mayo', label: '白酱', sprite: 'prop_bottle_mayo', tabooMod: 'MOD_NO_SAUCE' },
  { key: 'pomegranate', label: '石榴', sprite: 'prop_bottle_pomegranate' },
  { key: 'harissa', label: '辣酱', sprite: 'prop_bottle_harissa' },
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

/**
 * V7.2 Option A Workbench Coordinates (`Y: 664..1334`, 1:1 with `v7_option_a_appliance_bay.jpg`):
 * - Row 1 (`Y: 668..812`): 5 full-size unglazed terracotta bowls on the raised dark-walnut shelf
 * - Row 2 (`Y: 840..942`): Compact centered 3-slot walnut Sauce Caddy ONLY (clean walnut wood left & right!)
 * - Row 3 (`Y: 948..1312`): Left Wooden Flatbread Paddle (+ conditional crispy wrap napkin) /
 *   Center Crinkled Kraft Parchment Wrap Mat / Right Carved Walnut Divided Serving Tray
 */
export const WORKBENCH_ZONES = {
  hearthBeam: { x: 0, y: 664, w: 750, h: 0 },
  hearthGauge: { x: 552, y: 840, w: 184, h: 96 },
  nearThumbAction: { x: 552, y: 840, w: 184, h: 96 },
  bowlShelf: { x: 14, y: 668, w: 722, h: 140 },
  oldManPocket: { x: 16, y: 840, w: 180, h: 96 },
  sauceCaddy: { x: 257, y: 844, w: 236, h: 94 },
  grillButton: { x: 552, y: 840, w: 184, h: 96 },
  flatbreadBoard: { x: 14, y: 960, w: 188, h: 174 },
  stagingCradles: { x: 18, y: 1158, w: 176, h: 144 },
  linenMat: { x: 196, y: 950, w: 358, h: 352 },
  sideTray: { x: 554, y: 966, w: 184, h: 252 },
} as const;

/**
 * V7.2 Option A — Pure Tactile Stop-Motion Craft Workbench (`Y: 664..1334`):
 * - Photographed dark-walnut two-level backdrop (`bg_walnut_bench_v7.webp`): raised walnut 5-bowl shelf + walnut table
 * - ZERO bright yellow vector pills under bowls/bottles, ZERO neon circles, ZERO left/right Row 2 clutter cards,
 *   ZERO `丝滑四步` white instruction text walls, and ZERO giant white circles over the crinkled parchment mat!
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

  private lastDigest = '';
  private flashTray: keyof WorkbenchTrays | null = null;
  private flashTimer = 0;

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
    this.lastDigest = '';
  }

  public getTrayScreenCenter(tray: keyof WorkbenchTrays): { x: number; y: number } {
    return this.bowlCenters.get(tray) ?? { x: 375, y: 736 };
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

    // Collect focused customer taboos for UPG_TOP_05 anti-mistake stamp
    const tabooSet = new Set<string>();
    if (this.mods.customModifiersUnlocked) {
      const firstWaiting = state.customers.find((c) => c && c.phase === 'WAITING');
      if (firstWaiting) {
        for (const it of firstWaiting.items) {
          for (const m of it.modifiers) tabooSet.add(m);
        }
      }
    }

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
      state.hearthFeverTimer > 0 ? 1 : 0,
      Array.from(tabooSet).join(','),
      this.flashTray ?? '',
      state.priorityRestockTimer > 0 ? (state.priorityRestockTray ?? '') : '',
    ].join('|');

    if (digest === this.lastDigest) return;
    this.lastDigest = digest;

    const scope = computeActiveWorkbenchScope(this.catalog, this.unlockedRecipes, this.mods);
    const unlockedWrapSet = new Set<keyof WorkbenchTrays>(scope.wrapTrays);

    this.bowlCenters.clear();
    this.renderRow1FiveTerracottaBowls(state, unlockedWrapSet, tabooSet);
    this.renderRow2CenteredSauceCaddy(state, unlockedWrapSet, tabooSet);
    this.renderRow3LeftFlatbreadPaddleAndReturnNapkin(state);
    this.renderRow3CenterParchmentWrapMat(state, activeMatch.bestServeSlot !== null);
    this.renderRow3RightWalnutSideTray(state, scope.sideTrays);
  }

  /**
   * Row 1 (`Y: 668..812`): ALL 5 Unglazed Terracotta Bowls sitting side-by-side on the raised dark-walnut shelf!
   * - ZERO yellow vector count pills underneath bowls, ZERO neon vector stroke circles!
   * - Empty unlocked bowls hang the iconic twine-tied kraft paper tag `补料!` over the front shelf edge!
   */
  private renderRow1FiveTerracottaBowls(
    state: StageState,
    unlockedWrapSet: ReadonlySet<keyof WorkbenchTrays>,
    tabooSet: ReadonlySet<string>,
  ): void {
    this.shelfLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const xs = [80, 227, 375, 523, 670];
    const centerY = 736;
    const dim = 132;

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

      if (isUnlocked) {
        bowl.eventMode = 'static';
        bowl.cursor = 'pointer';
        bowl.hitArea = new Rectangle(-68, -66, 136, 146);
        bowl.on('pointerdown', () => this.callbacks.onTapTray(meta.key));
      }

      // Soft natural contact shadow directly on the dark-walnut wooden shelf
      const sh = new Graphics();
      sh.ellipse(2, 18, 56, 36).fill({ color: 0x160d08, alpha: 0.42 });
      if (isFlashing) {
        sh.circle(0, 0, 62).stroke({ color: 0xfef08a, width: 3, alpha: 0.85 });
      }
      bowl.addChild(sh);

      // Authentic 3-state top-down unglazed terracotta bowl sprite (`full` / `half` / `empty_clay`)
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
          sp.alpha = 0.88;
          sp.tint = 0xd6c1ad;
        }
        bowl.addChild(sp);
      }

      // Subtle warm golden culinary glint inside freshly carved/fried bowls (organic sparkle, zero neon border!)
      if (isGoldenFresh) {
        const glint = new Graphics();
        glint.circle(-18, -14, 3.2).fill({ color: 0xfef08a, alpha: 0.88 });
        glint.circle(20, -6, 2.5).fill({ color: 0xfef9c3, alpha: 0.82 });
        glint.circle(-4, 14, 2.6).fill({ color: 0xfde047, alpha: 0.78 });
        bowl.addChild(glint);
      }

      // Taboo warning cross ONLY when customer explicitly forbids this ingredient
      if (isTaboo) {
        const xMark = new Graphics();
        xMark.circle(36, -34, 14).fill({ color: 0x991b1b }).stroke({ color: 0xfef08a, width: 2 });
        xMark
          .moveTo(30, -40)
          .lineTo(42, -28)
          .moveTo(42, -40)
          .lineTo(30, -28)
          .stroke({ color: 0xfef9c3, width: 2.6, cap: 'round' });
        bowl.addChild(xMark);
      }

      // Signature twine-tied swinging kraft `补料!` hangtag over the front walnut shelf lip when an unlocked bowl hits 0!
      if (isUnlocked && stock <= 0) {
        const twine = new Graphics();
        twine
          .moveTo(0, 28)
          .quadraticCurveTo(6, 44, 2, 54)
          .stroke({ color: 0xd9c3a3, width: 2.2, alpha: 0.9 });
        bowl.addChild(twine);

        const tagHolder = new Container();
        tagHolder.position.set(2, 68);
        tagHolder.rotation = -0.06;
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

        const tTxt = new Text({
          text: '补料!',
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: 18,
            fontWeight: '900',
            fill: CRAFT_PALETTE.espresso,
          },
        });
        tTxt.anchor.set(0.5);
        tTxt.position.set(4, 1);
        tagHolder.addChild(tTxt);
        bowl.addChild(tagHolder);
      }

      this.shelfLayer.addChild(bowl);
    });
  }

  /**
   * Row 2 (`Y: 840..944`): ONLY the compact centered 3-slot dark-walnut wooden Sauce Caddy (`v7_option_a_appliance_bay.jpg` 1:1!)
   * Clean dark-walnut butcher-block wood left & right — ZERO cork cards, ZERO hearth progress boxes, ZERO yellow bottle pills!
   */
  private renderRow2CenteredSauceCaddy(
    state: StageState,
    unlockedWrapSet: ReadonlySet<keyof WorkbenchTrays>,
    tabooSet: ReadonlySet<string>,
  ): void {
    this.row2Layer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const scz = WORKBENCH_ZONES.sauceCaddy;
    const shadow = new Graphics();
    shadow.roundRect(scz.x + 4, scz.y + 10, scz.w - 4, scz.h - 4, 10).fill({ color: 0x160d08, alpha: 0.44 });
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

    const xs = [302, 375, 448];
    FIXED_THREE_SAUCES.forEach((meta, idx) => {
      const cx = xs[idx]!;
      const cy = scz.y + 20;
      this.bowlCenters.set(meta.key, { x: cx, y: cy });

      const isUnlocked = unlockedWrapSet.has(meta.key);
      const stock = state.workbench.trays[meta.key];
      const isInfinite = meta.key === 'pomegranate' && this.mods.pomegranateInfinite;
      const isEmpty = isUnlocked && !isInfinite && stock <= 0;
      const isTaboo = Boolean(isUnlocked && meta.tabooMod && tabooSet.has(meta.tabooMod));

      const bottle = new Container();
      bottle.position.set(cx, cy);

      const bTex = this.atlases.getCraftSprite(meta.sprite);
      if (bTex) {
        const sp = new Sprite(bTex);
        sp.anchor.set(0.5);
        const ratio = bTex.width / Math.max(1, bTex.height);
        sp.height = 92;
        sp.width = Math.round(92 * ratio);
        sp.position.set(0, -4);
        if (!isUnlocked) {
          sp.tint = 0x9b8c7e;
          sp.alpha = 0.84;
        } else if (isEmpty) {
          sp.alpha = 0.55;
          sp.rotation = 0.14;
        }
        bottle.addChild(sp);
      }

      if (isTaboo) {
        const xMark = new Graphics();
        xMark.circle(18, -32, 11).fill({ color: 0x991b1b }).stroke({ color: 0xfef08a, width: 1.6 });
        xMark
          .moveTo(13, -37)
          .lineTo(23, -27)
          .moveTo(23, -37)
          .lineTo(13, -27)
          .stroke({ color: 0xfef9c3, width: 2.2, cap: 'round' });
        bottle.addChild(xMark);
      }

      if (isEmpty) {
        const pill = new Graphics();
        pill.roundRect(-22, 16, 44, 20, 5).fill({ color: CRAFT_PALETTE.kraft }).stroke({ color: 0x991b1b, width: 1.4 });
        const txt = new Text({
          text: '补酱',
          style: { fontFamily: CRAFT_FONT, fontSize: 11, fontWeight: '900', fill: 0x991b1b },
        });
        txt.anchor.set(0.5);
        txt.position.set(0, 26);
        bottle.addChild(pill, txt);
      }

      if (isUnlocked) {
        bottle.eventMode = 'static';
        bottle.cursor = 'pointer';
        bottle.hitArea = new Rectangle(-34, -52, 68, 114);

        let downAt: { x: number; y: number } | null = null;
        let dragStarted = false;
        bottle.on('pointerdown', (ev) => {
          downAt = { x: ev.global.x, y: ev.global.y };
          dragStarted = false;
        });
        bottle.on('pointermove', (ev) => {
          if (!downAt || dragStarted) return;
          if (Math.hypot(ev.global.x - downAt.x, ev.global.y - downAt.y) >= 14) {
            dragStarted = true;
            this.callbacks.onDragStartItem({ kind: 'sauce', sauce: meta.key }, ev.global.x, ev.global.y);
          }
        });
        bottle.on('pointerup', () => {
          if (!dragStarted && downAt) {
            this.callbacks.onDrizzleSauce(meta.key);
          }
          downAt = null;
          dragStarted = false;
        });
      }

      this.row2Layer.addChild(bottle);
    });
  }

  /**
   * Row 3 Left (`X: 14..204, Y: 960..1302`):
   * - Angled Wooden Flatbread Paddle (`prop_flatbread_board`) resting naturally on the walnut butcher-block table
   *   (ZERO `拍面饼 x12` vector pill, ZERO yellow border, ZERO permanent empty `焦香出炉盘` box!)
   * - When a finished grilled wrap actually sits in `stagingSlots[0/1]`, displays it on a small folded cream napkin below!
   */
  private renderRow3LeftFlatbreadPaddleAndReturnNapkin(state: StageState): void {
    this.leftRow3Layer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const fz = WORKBENCH_ZONES.flatbreadBoard;
    this.bowlCenters.set('tortilla', { x: fz.x + fz.w / 2, y: fz.y + fz.h / 2 });

    const pitaBoard = new Container();
    pitaBoard.position.set(fz.x + fz.w / 2, fz.y + fz.h / 2);
    pitaBoard.eventMode = 'static';
    pitaBoard.cursor = 'pointer';
    pitaBoard.hitArea = new Rectangle(-94, -84, 188, 170);
    pitaBoard.on('pointerdown', () => this.callbacks.onTapMat());

    const sh = new Graphics();
    sh.ellipse(4, 18, 78, 52).fill({ color: 0x160d08, alpha: 0.4 });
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
    this.leftRow3Layer.addChild(pitaBoard);

    // Conditional Crispy Return Napkin — appears ONLY when a pre-grilled wrap is actually waiting in stagingSlots!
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
      nSh.roundRect(-58, -42, 118, 92, 10).fill({ color: 0x160d08, alpha: 0.36 });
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

  /**
   * Row 3 Center (`X: 196..554, Y: 950..1302`): Crinkled Kraft Parchment & Folded Cream-Linen Hero Wrap Mat!
   * - ZERO giant opaque white circle (`轻点铺面饼 或直点陶碗!`), ZERO red bottom button bar, ZERO top-left red vector pill!
   * - Even when `activeWrap === null`, displays a clean artisan flatbread waiting on crinkled kraft paper (1:1 with mockup!)
   */
  private renderRow3CenterParchmentWrapMat(state: StageState, _hasMatchingCustomer: boolean): void {
    this.wrapMatLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const mz = WORKBENCH_ZONES.linenMat;
    const mat = new Container();
    mat.position.set(mz.x, mz.y);

    const wrap = state.workbench.activeWrap;
    const isFever = state.hearthFeverTimer > 0;

    const parchmentTex = this.atlases.getCraftSprite('ui_parchment_mat');
    if (parchmentTex) {
      const sh = new Graphics();
      sh.roundRect(10, 14, mz.w - 16, mz.h - 16, 16).fill({ color: 0x160d08, alpha: 0.36 });
      mat.addChild(sh);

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

    // When idle (`!wrap`), rest an inviting artisan flatbread directly on the crinkled kraft parchment (1:1 with mockup!)
    if (!wrap) {
      const pitaTex = this.atlases.getCraftSprite('food_tortilla');
      if (pitaTex) {
        const pita = new Sprite(pitaTex);
        pita.anchor.set(0.5);
        pita.width = 224;
        pita.height = 224;
        pita.position.set(mz.w / 2, mz.h / 2 - 4);
        pita.alpha = 0.94;
        mat.addChild(pita);
      }
      mat.eventMode = 'static';
      mat.cursor = 'pointer';
      mat.hitArea = new Rectangle(0, 0, mz.w, mz.h);
      mat.on('pointerdown', () => this.callbacks.onTapMat());
      this.wrapMatLayer.addChild(mat);
      return;
    }

    // Active wrap visual stack centered right on the parchment paper
    const stack = this.buildRealClayWrapStack(wrap);
    stack.position.set(mz.w / 2, Math.round(mz.h * 0.48));
    mat.addChild(stack);

    // Subtle, non-intrusive stitched kraft corner tab ONLY when ready to roll/serve (never covers the flatbread!)
    if (!wrap.rolled && wrap.bitmask !== 0 && !wrap.burned) {
      const rollTab = new Container();
      rollTab.position.set(mz.w - 58, mz.h - 32);
      const tagTex = this.atlases.getCraftSprite('ui_tag_refill');
      if (tagTex) {
        const sp = new Sprite(tagTex);
        sp.anchor.set(0.5);
        sp.width = 88;
        sp.height = 36;
        rollTab.addChild(sp);
      } else {
        const g = new Graphics();
        g.roundRect(-40, -16, 80, 32, 7).fill({ color: CRAFT_PALETTE.kraft }).stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
        rollTab.addChild(g);
      }
      const txt = new Text({
        text: '卷起 ↑',
        style: { fontFamily: CRAFT_FONT, fontSize: 14, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
      });
      txt.anchor.set(0.5);
      txt.position.set(4, 0);
      rollTab.addChild(txt);
      rollTab.eventMode = 'static';
      rollTab.cursor = 'pointer';
      rollTab.on('pointerdown', (ev) => {
        ev.stopPropagation();
        this.callbacks.onSwipeRoll();
      });
      mat.addChild(rollTab);
    } else if (wrap.rolled && !wrap.burned) {
      const serveTab = new Container();
      serveTab.position.set(mz.w / 2, mz.h - 30);
      const tagTex = this.atlases.getCraftSprite('ui_tag_refill');
      if (tagTex) {
        const sp = new Sprite(tagTex);
        sp.anchor.set(0.5);
        sp.width = 110;
        sp.height = 38;
        sp.tint = 0xfff0b5;
        serveTab.addChild(sp);
      }
      const txt = new Text({
        text: '轻点飞送!',
        style: { fontFamily: CRAFT_FONT, fontSize: 15, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
      });
      txt.anchor.set(0.5);
      txt.position.set(4, 0);
      serveTab.addChild(txt);
      serveTab.eventMode = 'static';
      serveTab.cursor = 'pointer';
      serveTab.on('pointerdown', (ev) => {
        ev.stopPropagation();
        this.callbacks.onAutoServeWrap('active');
      });
      mat.addChild(serveTab);
    }

    // Mobile Gestures on the Hero Mat:
    // - Open wrap with fillings: swipe up (>= 28px) OR tap rolls & sleeves in 1 step! Drag left feeds Old Man!
    // - Rolled wrap: tap OR short upward flick flies straight to matching customer; drag aims at customer or Panini Press!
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
      if (!wrap.rolled) {
        if (dyUp >= 28 && wrap.bitmask !== 0) {
          consumed = true;
          downPos = null;
          this.callbacks.onSwipeRoll();
        } else if (dx <= -36) {
          consumed = true;
          downPos = null;
          this.callbacks.onDragStartItem({ kind: 'wrap', source: 'active' }, ev.global.x, ev.global.y);
        }
      } else if (dyUp >= 26 && Math.abs(dx) < 36) {
        consumed = true;
        downPos = null;
        this.callbacks.onAutoServeWrap('active');
      } else if (Math.hypot(dx, dyUp) >= 34) {
        consumed = true;
        downPos = null;
        this.callbacks.onDragStartItem({ kind: 'wrap', source: 'active' }, ev.global.x, ev.global.y);
      }
    });
    mat.on('pointerup', () => {
      if (!consumed && downPos) {
        if (wrap.burned) {
          this.callbacks.onFeedOldMan(-1);
        } else if (wrap.rolled) {
          this.callbacks.onAutoServeWrap('active');
        } else if (wrap.bitmask !== 0) {
          this.callbacks.onSwipeRoll();
        }
      }
      downPos = null;
      consumed = false;
    });

    this.wrapMatLayer.addChild(mat);
  }

  private buildRealClayWrapStack(wrap: WrapState): Container {
    const g = new Container();

    if (wrap.rolled) {
      const tex = this.atlases.getCraftSprite('food_wrap_sleeved');
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5);
        sp.width = 178;
        sp.height = 178;
        if (wrap.burned) sp.tint = 0x453b36;
        else if (wrap.grilled) sp.tint = 0xe8be88;
        g.addChild(sp);
      }
      return g;
    }

    const pitaTex = this.atlases.getCraftSprite('food_tortilla');
    if (pitaTex) {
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

    const drawZigzagSauce = (color: number, offsetY: number, strokeW: number): void => {
      const sg = new Graphics();
      sg.moveTo(-58, -36 + offsetY)
        .lineTo(52, -20 + offsetY)
        .lineTo(-52, 0 + offsetY)
        .lineTo(54, 20 + offsetY)
        .lineTo(-42, 38 + offsetY)
        .stroke({ color, width: strokeW, alpha: 0.94, cap: 'round', join: 'round' });
      g.addChild(sg);
    };
    if ((wrap.bitmask & WrapBit.MAYO) !== 0) drawZigzagSauce(0xfaf3e0, 0, 10);
    if ((wrap.bitmask & WrapBit.POMEGRANATE) !== 0) drawZigzagSauce(0x881337, 6, 8);
    if ((wrap.bitmask & WrapBit.HARISSA) !== 0) drawZigzagSauce(0xdc2626, -6, 8);

    if (wrap.freshCount > 0) {
      const spark = new Graphics();
      for (const [sx, sy] of [
        [-48, -48],
        [52, -34],
        [-42, 46],
        [48, 40],
      ] as const) {
        spark.circle(sx, sy, 4).fill({ color: 0xfef08a, alpha: 0.9 });
      }
      g.addChild(spark);
    }

    return g;
  }

  /**
   * Row 3 Right (`X: 554..738, Y: 966..1218`): Carved Walnut Divided Wooden Serving Tray (`v7_option_a_appliance_bay.jpg` 1:1!)
   * - ZERO `丝滑四步` white instruction text wall!
   * - ZERO opaque beige/white vector `roundRect` grid tiles covering the walnut wood!
   * - Unlocked 3D side food props sit DIRECTLY inside the dark-walnut wooden recesses with soft contact shadows!
   */
  private renderRow3RightWalnutSideTray(
    state: StageState,
    unlockedSides: SideServeKind[],
  ): void {
    this.sidesLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const tz = WORKBENCH_ZONES.sideTray;

    const sh = new Graphics();
    sh.roundRect(tz.x + 5, tz.y + 10, tz.w - 4, tz.h - 4, 14).fill({ color: 0x160d08, alpha: 0.42 });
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
      // On 1-1 before sides unlock, the carved walnut serving tray sits cleanly empty on the table — ZERO text walls!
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

      // Subtle warm glow ONLY if a waiting customer actively wants this stocked side dish
      if (isWanted && !isEmpty) {
        const glow = new Graphics();
        glow.circle(0, 0, Math.min(cellW, cellH) * 0.42).fill({ color: 0xfde047, alpha: 0.24 });
        slot.addChild(glow);
      }

      // Soft contact shadow directly on the dark walnut wood recess
      const sSh = new Graphics();
      sSh.ellipse(2, 16, Math.min(34, cellW * 0.36), 11).fill({ color: 0x160d08, alpha: 0.38 });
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

      // Tiny discreet kraft count pip tucked at bottom-right corner (`×3` or `补!`) — never obscures the food prop!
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
