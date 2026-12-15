import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { GameCatalog } from '@data/loader';
import { computeActiveWorkbenchScope, type SideServeKind } from '@sim/WorkbenchVisibility';
import { findMatchingCustomerSlots } from '@sim/WrapAssembly';
import {
  WrapBit,
  type StageState,
  type UpgradeModifiers,
  type WorkbenchTrays,
  type WrapState,
} from '@sim/types';
import { CRAFT_FONT, CRAFT_PALETTE, drawDashedRect } from '@ui/CraftComponents';
import type { AtlasRegistry } from './AtlasRegistry';

export const WORKBENCH_TOP_Y = 852;
export const WORKBENCH_HEIGHT = 1334 - WORKBENCH_TOP_Y; // 482

export type SauceTrayKey = 'mayo' | 'pomegranate' | 'harissa';

export type DragPayload =
  | { kind: 'wrap'; source: 'active' | 'staging0' | 'staging1' }
  | { kind: 'side'; side: SideServeKind }
  | { kind: 'sauce'; sauce: SauceTrayKey };

export interface WorkbenchCallbacks {
  onTapTray: (tray: keyof WorkbenchTrays) => void;
  onDrizzleSauce: (sauce: SauceTrayKey) => void;
  onSwipeRoll: () => void;
  onPackageWrap: (slotIndex: -1 | 0 | 1) => void;
  onAutoServeWrap: (source: 'active' | 'staging0' | 'staging1') => void;
  onAutoServeSide: (side: SideServeKind) => void;
  onSendToGrill: (slotIndex: -1 | 0 | 1) => void;
  onFeedOldMan: (slotIndex: -1 | 0 | 1) => void;
  onDragStartItem: (payload: DragPayload, globalX: number, globalY: number) => void;
}

const SOLID_BOWL_META: Partial<Record<keyof WorkbenchTrays, { label: string; sprite: string; tabooMod?: string }>> = {
  meat: { label: '烤肉', sprite: 'food_meat' },
  pickle: { label: '黄瓜', sprite: 'food_pickle', tabooMod: 'MOD_NO_PICKLE' },
  fries: { label: '薯条', sprite: 'food_fries' },
  tomatoOnion: { label: '蔬丁', sprite: 'food_tomato_onion' },
  cheese: { label: '芝士', sprite: 'food_cheese' },
};

const SAUCE_BOTTLE_META: Record<SauceTrayKey, { label: string; sprite: string; ribbonColor: number; tabooMod?: string }> = {
  mayo: { label: '白酱', sprite: 'prop_bottle_mayo', ribbonColor: 0xfaf3e0, tabooMod: 'MOD_NO_SAUCE' },
  pomegranate: { label: '石榴', sprite: 'prop_bottle_pomegranate', ribbonColor: 0x881337 },
  harissa: { label: '辣酱', sprite: 'prop_bottle_harissa', ribbonColor: 0xdc2626 },
};

const SIDE_META: Record<
  SideServeKind,
  { tray: keyof WorkbenchTrays; label: string; sprite: string }
> = {
  fries: { tray: 'fries', label: '薯条盒', sprite: 'food_fries' },
  orange_juice: { tray: 'orangeJuice', label: '橙汁', sprite: 'food_orange_juice' },
  cola: { tray: 'cola', label: '冰可乐', sprite: 'food_cola' },
  kibbeh: { tray: 'kibbeh', label: '炸克比', sprite: 'food_kibbeh' },
  basbousa: { tray: 'basbousa', label: '巴斯布萨', sprite: 'food_basbousa' },
  soup: { tray: 'soup', label: '扁豆汤', sprite: 'food_soup_bowl' },
};

export const WORKBENCH_ZONES = {
  oldManPocket: { x: 14, y: 976, w: 138, h: 108 },
  flatbreadBoard: { x: 14, y: 1092, w: 138, h: 214 },
  linenMat: { x: 162, y: 976, w: 280, h: 330 },
  paperSleeves: { x: 452, y: 976, w: 122, h: 142 },
  stagingCradles: { x: 452, y: 1126, w: 122, h: 180 },
  sideTray: { x: 584, y: 976, w: 154, h: 330 },
} as const;

/**
 * Authentic V4 6-Step Shawarma Butcher-Block Workbench (Y: 852..1334, matches design_v4_stall_cutaway_battle.jpg):
 * - Top Raised Wooden Shelf (Y: 856..968): Open unglazed terracotta clay bowls (left/center) + upright matte squeeze sauce bottles (right, Z-drizzle or tap!)
 * - Bottom-Left: Peeking hungry Red-Fez Old Man (drag mistake/burned wrap here for +8s speed buff — ZERO trash button!) + Blistered Flatbread Stack on wood board
 * - Bottom-Center: Dark charcoal woven linen wrap mat (layered open wrap with Z-sauce ribbons -> bare rolled wrap -> grill / red-white paper sleeve!)
 * - Center-Right: Crisp stack of Red-and-White Striped Paper Sleeves + Dual Wooden Wrap Staging Cradles A/B (for Grill G returns)
 * - Far-Right: Partitioned Walnut Side-Dish Serving Tray (drag to customer or 1-tap quick serve)
 */
export class WorkbenchView {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly atlases: AtlasRegistry;
  private readonly unlockedRecipes: readonly string[];
  private readonly mods: UpgradeModifiers;
  private readonly callbacks: WorkbenchCallbacks;

  private readonly shelfLayer = new Container();
  private readonly leftZoneLayer = new Container();
  private readonly wrapMatLayer = new Container();
  private readonly sleeveAndStageLayer = new Container();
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

    this.buildStaticBenchBackdrop();
    this.view.addChild(
      this.shelfLayer,
      this.leftZoneLayer,
      this.wrapMatLayer,
      this.sleeveAndStageLayer,
      this.sidesLayer,
    );
  }

  public flashEmptyTray(tray: keyof WorkbenchTrays): void {
    this.flashTray = tray;
    this.flashTimer = 0.75;
    this.lastDigest = '';
  }

  public getTrayScreenCenter(tray: keyof WorkbenchTrays): { x: number; y: number } {
    return this.bowlCenters.get(tray) ?? { x: 302, y: 1140 };
  }

  private buildStaticBenchBackdrop(): void {
    const bgTex = this.atlases.getCraftBackdrop('bg_workbench');
    if (bgTex) {
      const sp = new Sprite(bgTex);
      sp.position.set(0, WORKBENCH_TOP_Y);
      sp.width = 750;
      sp.height = WORKBENCH_HEIGHT;
      this.view.addChild(sp);
    } else {
      const bg = new Graphics();
      bg.rect(0, WORKBENCH_TOP_Y, 750, WORKBENCH_HEIGHT).fill({ color: 0x9e7147 });
      bg.rect(0, WORKBENCH_TOP_Y, 750, 114).fill({ color: 0xc9a578 });
      this.view.addChild(bg);
    }

    // Top walnut rim joining back-kitchen floor seamlessly into foreground butcher block
    const lip = new Graphics();
    lip.rect(0, WORKBENCH_TOP_Y, 750, 5).fill({ color: CRAFT_PALETTE.espresso, alpha: 0.78 });
    // Bottom 26px Home-Indicator non-interactive walnut skirt guard (Y: 1308..1334)
    lip.rect(0, 1308, 750, 26).fill({ color: 0x3b2416, alpha: 0.55 });
    this.view.addChild(lip);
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
    const activeMatch = findMatchingCustomerSlots(state.customers, wb.activeWrap);
    const hasMatchTarget = activeMatch.bestServeSlot !== null ? 1 : 0;
    const oldManBuffed = state.actors.AI_OR_P2.speedBuffTimer > 0 ? 1 : 0;

    // Collect focused customer taboos for UPG_TOP_05 red anti-mistake ring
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
      wb.activeWrap
        ? `${wb.activeWrap.id}:${wb.activeWrap.bitmask}:${wb.activeWrap.rolled ? 1 : 0}:${wb.activeWrap.packaged ? 1 : 0}:${wb.activeWrap.grilled ? 1 : 0}:${wb.activeWrap.burned ? 1 : 0}`
        : 'none',
      wb.stagingSlots[0]
        ? `${wb.stagingSlots[0].id}:${wb.stagingSlots[0].packaged ? 1 : 0}:${wb.stagingSlots[0].grilled ? 1 : 0}`
        : '-',
      wb.stagingSlots[1]
        ? `${wb.stagingSlots[1].id}:${wb.stagingSlots[1].packaged ? 1 : 0}:${wb.stagingSlots[1].grilled ? 1 : 0}`
        : '-',
      hasMatchTarget,
      oldManBuffed,
      Array.from(tabooSet).join(','),
      this.flashTray ?? '',
    ].join('|');

    if (digest === this.lastDigest) return;
    this.lastDigest = digest;

    const scope = computeActiveWorkbenchScope(this.catalog, this.unlockedRecipes, this.mods);
    const solidKeys = scope.wrapTrays.filter(
      (k) => k === 'meat' || k === 'pickle' || k === 'fries' || k === 'tomatoOnion' || k === 'cheese',
    );
    const sauceKeys = scope.wrapTrays.filter(
      (k): k is SauceTrayKey => k === 'mayo' || k === 'pomegranate' || k === 'harissa',
    );

    this.bowlCenters.clear();
    this.renderUpperShelfBowlsAndSauces(state, solidKeys, sauceKeys, tabooSet);
    this.renderLeftOldManAndFlatbread(state);
    this.renderCenterLinenWrapMat(state, activeMatch.bestServeSlot !== null);
    this.renderPaperSleevesAndStagingCradles(state);
    this.renderRightSideDishTray(state, scope.sideTrays);
  }

  /** Upper Wooden Shelf (Y: 856..968): Open Terracotta Clay Bowls + Upright Squeeze Sauce Bottles */
  private renderUpperShelfBowlsAndSauces(
    state: StageState,
    solidKeys: Array<keyof WorkbenchTrays>,
    sauceKeys: SauceTrayKey[],
    tabooSet: ReadonlySet<string>,
  ): void {
    this.shelfLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const sauceZoneW = sauceKeys.length > 0 ? Math.max(82, sauceKeys.length * 70 + 10) : 0;
    const solidZoneW = 750 - 28 - (sauceZoneW > 0 ? sauceZoneW + 10 : 0);
    const bowlSlotW = Math.min(112, Math.floor(solidZoneW / Math.max(1, solidKeys.length)));
    const solidStartX = 14 + Math.round((solidZoneW - bowlSlotW * solidKeys.length) / 2);
    const shelfCenterY = 910;

    // 1. Open Unglazed Terracotta Clay Bowls
    solidKeys.forEach((key, idx) => {
      const meta = SOLID_BOWL_META[key];
      if (!meta) return;
      const cx = solidStartX + idx * bowlSlotW + Math.round(bowlSlotW / 2);
      const cy = shelfCenterY;
      this.bowlCenters.set(key, { x: cx, y: cy });

      const stock = state.workbench.trays[key];
      const isEmpty = stock <= 0;
      const isFlash = this.flashTray === key;
      const isTaboo = Boolean(meta.tabooMod && tabooSet.has(meta.tabooMod));

      const bowl = new Container();
      bowl.position.set(cx, cy);
      bowl.eventMode = 'static';
      bowl.cursor = 'pointer';
      bowl.on('pointerdown', () => this.callbacks.onTapTray(key));

      const r = Math.min(43, Math.floor(bowlSlotW * 0.44));
      const g = new Graphics();
      // Ground shadow on wooden shelf
      g.ellipse(2, 10, r + 2, r * 0.72).fill({ color: 0x160d08, alpha: 0.36 });
      // Unglazed terracotta bowl exterior rim
      g.circle(0, -2, r)
        .fill({ color: isFlash || isEmpty ? 0xb8523d : 0xc06843 })
        .stroke({ color: isTaboo ? 0xef4444 : CRAFT_PALETTE.espresso, width: isTaboo ? 3.5 : 2.2 });
      // Inner matte clay hollow recess
      g.circle(0, -3, r - 6).fill({ color: isEmpty ? 0x7c3e2a : 0x8f4c30 });
      g.circle(0, -4, r - 9).fill({ color: isEmpty ? 0x673120 : 0x5c301e, alpha: 0.55 });
      bowl.addChild(g);

      const spTex = this.atlases.getCraftSprite(meta.sprite);
      if (spTex) {
        const sp = new Sprite(spTex);
        sp.anchor.set(0.5);
        const dim = Math.round(r * 1.48);
        sp.width = dim;
        sp.height = dim;
        sp.position.set(0, -5);
        sp.alpha = isEmpty ? 0.25 : 1.0;
        bowl.addChild(sp);
      }

      // Compact stitched quantity pill nestled neatly at bowl base
      const pillText = isEmpty ? `${meta.label} 空` : `${meta.label} ${stock}`;
      const pillW = Math.max(58, pillText.length * 12 + 12);
      const pill = new Graphics();
      pill
        .roundRect(-pillW / 2, r - 12, pillW, 22, 6)
        .fill({ color: isEmpty ? 0xb91c1c : stock <= 2 ? 0xd97706 : CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.6 });
      bowl.addChild(pill);

      const lbl = new Text({
        text: pillText,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 12,
          fontWeight: '900',
          fill: isEmpty || stock <= 2 ? 0xfbf7ee : CRAFT_PALETTE.espresso,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(0, r - 1);
      bowl.addChild(lbl);

      this.shelfLayer.addChild(bowl);
    });

    // 2. Upright Soft-Squeeze Sauce Bottles (tap OR hold-and-drag Z-drizzle over flatbread!)
    if (sauceKeys.length > 0) {
      const bottleStartX = 750 - 14 - sauceZoneW;
      const bStep = Math.floor(sauceZoneW / sauceKeys.length);

      sauceKeys.forEach((sKey, idx) => {
        const meta = SAUCE_BOTTLE_META[sKey];
        const cx = bottleStartX + idx * bStep + Math.round(bStep / 2);
        const cy = shelfCenterY;
        this.bowlCenters.set(sKey, { x: cx, y: cy });

        const stock = state.workbench.trays[sKey];
        const isInfinite = sKey === 'pomegranate' && this.mods.pomegranateInfinite;
        const isEmpty = !isInfinite && stock <= 0;
        const isTaboo = Boolean(meta.tabooMod && tabooSet.has(meta.tabooMod));

        const bottle = new Container();
        bottle.position.set(cx, cy);
        bottle.eventMode = 'static';
        bottle.cursor = 'grab';

        const g = new Graphics();
        g.ellipse(2, 24, 22, 8).fill({ color: 0x160d08, alpha: 0.34 });
        if (isTaboo || this.flashTray === sKey || isEmpty) {
          g.roundRect(-28, -46, 56, 82, 10)
            .stroke({ color: 0xef4444, width: 2.8, alpha: 0.9 });
        }
        bottle.addChild(g);

        const bTex = this.atlases.getCraftSprite(meta.sprite);
        if (bTex) {
          const sp = new Sprite(bTex);
          sp.anchor.set(0.5);
          const ratio = bTex.width / Math.max(1, bTex.height);
          sp.height = 82;
          sp.width = Math.round(82 * ratio);
          sp.position.set(0, -8);
          sp.alpha = isEmpty ? 0.3 : 1.0;
          bottle.addChild(sp);
        }

        const pillText = isInfinite ? `${meta.label} ∞` : isEmpty ? `${meta.label} 空` : `${meta.label} ${stock}`;
        const pillW = Math.max(54, pillText.length * 11 + 8);
        const pill = new Graphics();
        pill
          .roundRect(-pillW / 2, 26, pillW, 20, 6)
          .fill({ color: isEmpty ? 0xb91c1c : CRAFT_PALETTE.linen })
          .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
        bottle.addChild(pill);

        const lbl = new Text({
          text: pillText,
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: 11,
            fontWeight: '900',
            fill: isEmpty ? 0xfbf7ee : CRAFT_PALETTE.espresso,
          },
        });
        lbl.anchor.set(0.5);
        lbl.position.set(0, 36);
        bottle.addChild(lbl);

        let downAt: { x: number; y: number } | null = null;
        let dragStarted = false;
        bottle.on('pointerdown', (ev) => {
          downAt = { x: ev.global.x, y: ev.global.y };
          dragStarted = false;
        });
        bottle.on('pointermove', (ev) => {
          if (!downAt || dragStarted || isEmpty) return;
          if (Math.hypot(ev.global.x - downAt.x, ev.global.y - downAt.y) >= 14) {
            dragStarted = true;
            this.callbacks.onDragStartItem({ kind: 'sauce', sauce: sKey }, ev.global.x, ev.global.y);
          }
        });
        bottle.on('pointerup', () => {
          if (!dragStarted && downAt) {
            this.callbacks.onDrizzleSauce(sKey);
          }
          downAt = null;
          dragStarted = false;
        });

        this.shelfLayer.addChild(bottle);
      });
    }
  }

  /** Bottom-Left: Peeking Hungry Red-Fez Old Man (No Trash Can!) + Layered Blistered Flatbread Stack */
  private renderLeftOldManAndFlatbread(state: StageState): void {
    this.leftZoneLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    // 1. Peeking Red-Fez Old Man pocket (`X: 14..152, Y: 976..1084`)
    const oz = WORKBENCH_ZONES.oldManPocket;
    const isBuffed = state.actors.AI_OR_P2.speedBuffTimer > 0;
    const hasWrap = Boolean(state.workbench.activeWrap);
    const oldManBox = new Container();
    oldManBox.position.set(oz.x, oz.y);
    oldManBox.eventMode = 'static';
    oldManBox.cursor = 'pointer';
    oldManBox.on('pointerdown', () => {
      if (state.workbench.activeWrap) {
        this.callbacks.onFeedOldMan(-1);
      } else if (state.workbench.stagingSlots[0]?.burned) {
        this.callbacks.onFeedOldMan(0);
      } else if (state.workbench.stagingSlots[1]?.burned) {
        this.callbacks.onFeedOldMan(1);
      }
    });

    const omBg = new Graphics();
    omBg
      .roundRect(0, 0, oz.w, oz.h, 12)
      .fill({ color: isBuffed ? 0x3f6237 : 0x5c3c24, alpha: 0.88 })
      .stroke({ color: isBuffed ? 0x86efac : hasWrap ? 0xd4a373 : CRAFT_PALETTE.espresso, width: 2.4 });
    drawDashedRect(omBg, 4, 4, oz.w - 8, oz.h - 8, isBuffed ? 0x86efac : 0xe6cca0, 5, 4, 1.1);
    oldManBox.addChild(omBg);

    const omTex = this.atlases.getCraftSprite('portrait_oldman');
    if (omTex) {
      const sp = new Sprite(omTex);
      sp.anchor.set(0.5);
      sp.width = 68;
      sp.height = 68;
      sp.position.set(oz.w / 2, 42);
      oldManBox.addChild(sp);
    }

    const omTag = new Graphics();
    omTag
      .roundRect(8, oz.h - 28, oz.w - 16, 22, 6)
      .fill({ color: isBuffed ? 0x166534 : CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 1.4 });
    oldManBox.addChild(omTag);

    const omLbl = new Text({
      text: isBuffed ? '饱餐加速 +8s!' : '喂废饼 +8s',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 12,
        fontWeight: '900',
        fill: isBuffed ? 0xfbf7ee : CRAFT_PALETTE.espresso,
      },
    });
    omLbl.anchor.set(0.5);
    omLbl.position.set(oz.w / 2, oz.h - 17);
    oldManBox.addChild(omLbl);
    this.leftZoneLayer.addChild(oldManBox);

    // 2. Layered Blistered Flatbread Stack on Wooden Paddle (`X: 14..152, Y: 1092..1306`)
    const fz = WORKBENCH_ZONES.flatbreadBoard;
    const pitaStock = state.workbench.trays.tortilla;
    const isEmpty = pitaStock <= 0;
    const needsFlatbread = !state.workbench.activeWrap && !isEmpty;
    this.bowlCenters.set('tortilla', { x: fz.x + fz.w / 2, y: fz.y + fz.h / 2 });

    const pitaBoard = new Container();
    pitaBoard.position.set(fz.x, fz.y);
    pitaBoard.eventMode = 'static';
    pitaBoard.cursor = 'pointer';
    pitaBoard.on('pointerdown', () => this.callbacks.onTapTray('tortilla'));

    const boardG = new Graphics();
    boardG.roundRect(2, 5, fz.w, fz.h, 12).fill({ color: 0x160d08, alpha: 0.36 });
    boardG
      .roundRect(0, 0, fz.w, fz.h, 12)
      .fill({ color: isEmpty ? 0x9b4d3a : 0xb68857 })
      .stroke({
        color: isEmpty ? 0xef4444 : needsFlatbread ? 0xf5c542 : CRAFT_PALETTE.espresso,
        width: needsFlatbread || isEmpty ? 3.2 : 2.2,
      });
    drawDashedRect(boardG, 6, 6, fz.w - 12, fz.h - 12, needsFlatbread ? 0xfde047 : 0x6b4528, 6, 4, 1.2);
    pitaBoard.addChild(boardG);

    const pitaTex = this.atlases.getCraftSprite('food_tortilla');
    if (pitaTex) {
      const stackLayers = isEmpty ? 1 : Math.min(4, Math.max(1, Math.ceil(pitaStock / 2)));
      for (let i = 0; i < stackLayers; i++) {
        const sp = new Sprite(pitaTex);
        sp.anchor.set(0.5);
        sp.width = 104;
        sp.height = 104;
        sp.position.set(fz.w / 2 + (i % 2 === 0 ? -2 : 2), 102 - i * 8);
        sp.alpha = isEmpty ? 0.25 : 1;
        pitaBoard.addChild(sp);
      }
    }

    const pTag = new Graphics();
    pTag
      .roundRect(10, fz.h - 46, fz.w - 20, 34, 8)
      .fill({ color: isEmpty ? 0xb91c1c : needsFlatbread ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 1.6 });
    pitaBoard.addChild(pTag);

    const pLbl = new Text({
      text: isEmpty ? '面饼空!' : `拍面饼 ×${pitaStock}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 15,
        fontWeight: '900',
        fill: isEmpty || needsFlatbread ? 0xfbf7ee : CRAFT_PALETTE.espresso,
      },
    });
    pLbl.anchor.set(0.5);
    pLbl.position.set(fz.w / 2, fz.h - 29);
    pitaBoard.addChild(pLbl);

    this.leftZoneLayer.addChild(pitaBoard);
  }

  /** Bottom-Center: Home-Screen Dark Charcoal Woven Linen Wrap Mat (`X: 162..442, Y: 976..1306`) */
  private renderCenterLinenWrapMat(
    state: StageState,
    hasMatchingCustomer: boolean,
  ): void {
    this.wrapMatLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const mz = WORKBENCH_ZONES.linenMat;
    const mat = new Container();
    mat.position.set(mz.x, mz.y);

    const matShadow = new Graphics();
    matShadow.roundRect(3, 6, mz.w, mz.h, 14).fill({ color: 0x160d08, alpha: 0.44 });
    mat.addChild(matShadow);

    const matBg = new Graphics();
    matBg
      .roundRect(0, 0, mz.w, mz.h, 14)
      .fill({ color: 0x36312e, alpha: 0.96 })
      .stroke({ color: 0x6f5e53, width: 2.5 });
    drawDashedRect(matBg, 7, 7, mz.w - 14, mz.h - 14, 0xd4c3ae, 8, 5, 1.4);
    mat.addChild(matBg);

    const wrap = state.workbench.activeWrap;
    if (!wrap) {
      const hintCircle = new Graphics();
      hintCircle
        .circle(mz.w / 2, mz.h / 2 - 14, 72)
        .stroke({ color: 0x9c8b7a, width: 2.2, alpha: 0.55 });
      mat.addChild(hintCircle);

      const emptyTxt = new Text({
        text: '← 点左下【拍面饼】\n开始手搓沙威玛',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 18,
          fontWeight: '900',
          fill: 0xd6c7b4,
          align: 'center',
          lineHeight: 28,
        },
      });
      emptyTxt.anchor.set(0.5);
      emptyTxt.position.set(mz.w / 2, mz.h / 2 - 10);
      mat.addChild(emptyTxt);

      // Gentle tap convenience: tapping empty mat ALSO slaps flatbread if stock > 0
      mat.eventMode = 'static';
      mat.cursor = 'pointer';
      mat.on('pointerdown', () => this.callbacks.onTapTray('tortilla'));
      this.wrapMatLayer.addChild(mat);
      return;
    }

    // Active wrap visual stack (open layered flatbread with Z-sauce OR bare rolled wrap OR red-white sleeved wrap!)
    const stack = this.buildRealClayWrapStack(wrap);
    stack.position.set(mz.w / 2, Math.round(mz.h * 0.44));
    mat.addChild(stack);

    // Upward roll stitch arrow visual when open wrap has fillings
    if (!wrap.rolled && wrap.bitmask !== 0) {
      const arrow = new Graphics();
      arrow
        .moveTo(mz.w - 30, 198)
        .lineTo(mz.w - 30, 108)
        .stroke({ color: 0xfbf7ee, width: 3.5, alpha: 0.85, cap: 'round' });
      arrow.poly([mz.w - 38, 118, mz.w - 22, 118, mz.w - 30, 100]).fill({ color: 0xfbf7ee, alpha: 0.9 });
      mat.addChild(arrow);
    }

    // Grill press badge when rolled & bare & map contains Grill G
    let hasGrill = false;
    for (const s of state.stations.values()) {
      if (s.type === 'GRILL') {
        hasGrill = true;
        break;
      }
    }
    if (wrap.rolled && !wrap.grilled && !wrap.burned && hasGrill) {
      const grillPill = this.buildMiniCornerPill(mz.w - 92, 12, 80, 34, 0x9a3412, '送压烤G', () =>
        this.callbacks.onSendToGrill(-1),
      );
      mat.addChild(grillPill);
    }

    // Bottom tactile action pill inside the linen mat
    const isBareRolled = wrap.rolled && !wrap.packaged && !wrap.burned;
    const isPackagedReady = wrap.rolled && wrap.packaged && !wrap.burned;

    const ctaFill = wrap.burned
      ? 0xb91c1c
      : isPackagedReady
        ? hasMatchingCustomer
          ? CRAFT_PALETTE.sage
          : CRAFT_PALETTE.terracotta
        : isBareRolled
          ? 0xd97706
          : CRAFT_PALETTE.terracotta;
    const ctaLabel = wrap.burned
      ? '烤糊啦 · 拖喂左老头'
      : isPackagedReady
        ? hasMatchingCustomer
          ? '↑ 拖出 / 轻划直飞金边客'
          : '↑ 拖给窗口客人出餐'
        : isBareRolled
          ? '→ 点右侧红白纸袋套袋'
          : this.mods.wrapAutoRoll
            ? '点此一键卷紧'
            : '↑ 向上滑动卷紧';

    const ctaBtn = new Container();
    ctaBtn.position.set(16, mz.h - 56);
    const cBg = new Graphics();
    cBg
      .roundRect(0, 0, mz.w - 32, 44, 11)
      .fill({ color: ctaFill })
      .stroke({ color: CRAFT_PALETTE.linenLight, width: 1.8 });
    drawDashedRect(cBg, 4, 4, mz.w - 40, 36, 0xfbf7ee, 5, 4, 1.0);
    ctaBtn.addChild(cBg);

    const cTxt = new Text({
      text: ctaLabel,
      style: { fontFamily: CRAFT_FONT, fontSize: 16, fontWeight: '900', fill: 0xfbf7ee },
    });
    cTxt.anchor.set(0.5);
    cTxt.position.set((mz.w - 32) / 2, 22);
    ctaBtn.addChild(cTxt);
    ctaBtn.eventMode = 'static';
    ctaBtn.cursor = 'pointer';
    ctaBtn.on('pointerdown', (ev) => {
      ev.stopPropagation();
      if (wrap.burned) {
        this.callbacks.onFeedOldMan(-1);
      } else if (!wrap.rolled) {
        this.callbacks.onSwipeRoll();
      } else if (!wrap.packaged) {
        this.callbacks.onPackageWrap(-1);
      } else {
        this.callbacks.onAutoServeWrap('active');
      }
    });
    mat.addChild(ctaBtn);

    // Rich gesture handling on the linen mat:
    // - Open wrap: swipe up >= 42px rolls tight; drag left >= 30px drags mistake wrap to peeking Old Man!
    // - Bare rolled wrap: drag anywhere starts wrap drag (drop right onto Paper Sleeves / left onto Old Man / up onto Grill G)!
    // - Packaged wrap: drag up starts targeted customer drag OR quick upward flick launches to matching customer!
    let downPos: { x: number; y: number } | null = null;
    let consumed = false;
    mat.eventMode = 'static';
    mat.cursor = 'grab';
    mat.on('pointerdown', (ev) => {
      downPos = { x: ev.global.x, y: ev.global.y };
      consumed = false;
    });
    mat.on('pointermove', (ev) => {
      if (!downPos || consumed) return;
      const dx = ev.global.x - downPos.x;
      const dyUp = downPos.y - ev.global.y;
      if (!wrap.rolled) {
        if (dyUp >= 40) {
          consumed = true;
          downPos = null;
          this.callbacks.onSwipeRoll();
        } else if (dx <= -34) {
          consumed = true;
          downPos = null;
          this.callbacks.onDragStartItem({ kind: 'wrap', source: 'active' }, ev.global.x, ev.global.y);
        }
      } else if (Math.hypot(dx, dyUp) >= 18) {
        consumed = true;
        downPos = null;
        this.callbacks.onDragStartItem({ kind: 'wrap', source: 'active' }, ev.global.x, ev.global.y);
      }
    });
    mat.on('pointerup', () => {
      if (!consumed && downPos && !wrap.rolled && this.mods.wrapAutoRoll) {
        this.callbacks.onSwipeRoll();
      }
      downPos = null;
      consumed = false;
    });

    this.wrapMatLayer.addChild(mat);
  }

  private buildMiniCornerPill(
    x: number,
    y: number,
    w: number,
    h: number,
    color: number,
    text: string,
    onTap: () => void,
  ): Container {
    const c = new Container();
    c.position.set(x, y);
    const bg = new Graphics();
    bg.roundRect(0, 0, w, h, 8)
      .fill({ color })
      .stroke({ color: CRAFT_PALETTE.linenLight, width: 1.6 });
    const lbl = new Text({
      text,
      style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: 0xfbf7ee },
    });
    lbl.anchor.set(0.5);
    lbl.position.set(w / 2, h / 2);
    c.addChild(bg, lbl);
    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.on('pointerdown', (ev) => {
      ev.stopPropagation();
      onTap();
    });
    return c;
  }

  private buildRealClayWrapStack(wrap: WrapState): Container {
    const g = new Container();

    if (wrap.rolled) {
      // Visually distinct bare rolled pita (`food_wrap_bare`) BEFORE paper sleeve vs crisp striped (`food_wrap_sleeved`) AFTER!
      const key = wrap.packaged ? 'food_wrap_sleeved' : 'food_wrap_bare';
      const tex = this.atlases.getCraftSprite(key) ?? this.atlases.getCraftSprite('food_wrap_sleeved');
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5);
        sp.width = 152;
        sp.height = 152;
        if (wrap.burned) sp.tint = 0x453b36;
        else if (wrap.grilled) sp.tint = 0xe8be88;
        g.addChild(sp);
      }
      if (wrap.grilled && !wrap.burned) {
        const tag = new Graphics();
        tag.roundRect(-42, -68, 84, 22, 6).fill({ color: 0xb45309 });
        const txt = new Text({
          text: '焦香压烤 ✓',
          style: { fontFamily: CRAFT_FONT, fontSize: 12, fontWeight: '900', fill: 0xfbf7ee },
        });
        txt.anchor.set(0.5);
        txt.position.set(0, -57);
        g.addChild(tag, txt);
      }
      return g;
    }

    const pitaTex = this.atlases.getCraftSprite('food_tortilla');
    if (pitaTex) {
      const pita = new Sprite(pitaTex);
      pita.anchor.set(0.5);
      pita.width = 180;
      pita.height = 180;
      g.addChild(pita);
    }

    const solidLayers: Array<{ bit: WrapBit; sprite: string; dx: number; dy: number; size: number }> = [
      { bit: WrapBit.MEAT_1X, sprite: 'food_meat', dx: 0, dy: 4, size: 102 },
      { bit: WrapBit.DOUBLE_MEAT, sprite: 'food_meat', dx: 14, dy: -10, size: 84 },
      { bit: WrapBit.PICKLE, sprite: 'food_pickle', dx: -32, dy: -16, size: 62 },
      { bit: WrapBit.FRIES, sprite: 'food_fries', dx: -24, dy: 24, size: 60 },
      { bit: WrapBit.TOMATO_ONION, sprite: 'food_tomato_onion', dx: 28, dy: 20, size: 58 },
      { bit: WrapBit.CHEESE, sprite: 'food_cheese', dx: 4, dy: -30, size: 58 },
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

    // Authentic Z-shaped glossy sauce ribbons drizzled over the layered fillings!
    const drawZigzagSauce = (color: number, offsetY: number, strokeW: number): void => {
      const sg = new Graphics();
      sg.moveTo(-48, -32 + offsetY)
        .lineTo(42, -18 + offsetY)
        .lineTo(-42, 0 + offsetY)
        .lineTo(44, 16 + offsetY)
        .lineTo(-34, 34 + offsetY)
        .stroke({ color, width: strokeW, alpha: 0.94, cap: 'round', join: 'round' });
      g.addChild(sg);
    };
    if ((wrap.bitmask & WrapBit.MAYO) !== 0) drawZigzagSauce(0xfaf3e0, 0, 8);
    if ((wrap.bitmask & WrapBit.POMEGRANATE) !== 0) drawZigzagSauce(0x881337, 5, 6);
    if ((wrap.bitmask & WrapBit.HARISSA) !== 0) drawZigzagSauce(0xdc2626, -5, 6);

    return g;
  }

  /** Center-Right: Red-and-White Striped Paper Sleeve Stack + Dual Wooden Wrap Staging Cradles A/B */
  private renderPaperSleevesAndStagingCradles(state: StageState): void {
    this.sleeveAndStageLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    // 1. Red-and-White Striped Paper Sleeves (`X: 452..574, Y: 976..1118`)
    const pz = WORKBENCH_ZONES.paperSleeves;
    const wb = state.workbench;
    const bareSlot: -1 | 0 | 1 | null =
      wb.activeWrap?.rolled && !wb.activeWrap.packaged && !wb.activeWrap.burned
        ? -1
        : wb.stagingSlots[0]?.rolled && !wb.stagingSlots[0].packaged && !wb.stagingSlots[0].burned
          ? 0
          : wb.stagingSlots[1]?.rolled && !wb.stagingSlots[1].packaged && !wb.stagingSlots[1].burned
            ? 1
            : null;

    const sleeves = new Container();
    sleeves.position.set(pz.x, pz.y);
    sleeves.eventMode = 'static';
    sleeves.cursor = 'pointer';
    sleeves.on('pointerdown', () => {
      if (bareSlot !== null) {
        this.callbacks.onPackageWrap(bareSlot);
      }
    });

    const pBg = new Graphics();
    pBg.roundRect(2, 5, pz.w, pz.h, 12).fill({ color: 0x160d08, alpha: 0.34 });
    pBg
      .roundRect(0, 0, pz.w, pz.h, 12)
      .fill({ color: bareSlot !== null ? 0xfcf2d6 : CRAFT_PALETTE.linen })
      .stroke({
        color: bareSlot !== null ? 0xd97706 : CRAFT_PALETTE.kraftEdge,
        width: bareSlot !== null ? 3.5 : 2.2,
      });
    drawDashedRect(pBg, 5, 5, pz.w - 10, pz.h - 10, bareSlot !== null ? 0xd97706 : CRAFT_PALETTE.stitchRed, 5, 4, 1.2);
    sleeves.addChild(pBg);

    const sleeveTex = this.atlases.getCraftSprite('prop_paper_sleeves');
    if (sleeveTex) {
      const sp = new Sprite(sleeveTex);
      sp.anchor.set(0.5);
      sp.width = 96;
      sp.height = 80;
      sp.position.set(pz.w / 2, 54);
      sleeves.addChild(sp);
    }

    const sTag = new Graphics();
    sTag
      .roundRect(8, pz.h - 34, pz.w - 16, 26, 7)
      .fill({ color: bareSlot !== null ? CRAFT_PALETTE.terracotta : 0xe6dac5 })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 1.4 });
    sleeves.addChild(sTag);

    const sLbl = new Text({
      text: bareSlot !== null ? '点此套袋!' : '红白纸袋',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 13,
        fontWeight: '900',
        fill: bareSlot !== null ? 0xfbf7ee : CRAFT_PALETTE.espresso,
      },
    });
    sLbl.anchor.set(0.5);
    sLbl.position.set(pz.w / 2, pz.h - 21);
    sleeves.addChild(sLbl);
    this.sleeveAndStageLayer.addChild(sleeves);

    // 2. Dual Wooden Wrap Staging Cradles A / B (`X: 452..574, Y: 1126..1306`)
    const sz = WORKBENCH_ZONES.stagingCradles;
    const cradleH = 84;
    const slots: Array<{ idx: 0 | 1; label: string; wrap: WrapState | null }> = [
      { idx: 0, label: '暂存架 A', wrap: wb.stagingSlots[0] },
      { idx: 1, label: '暂存架 B', wrap: wb.stagingSlots[1] },
    ];

    slots.forEach(({ idx, label, wrap }) => {
      const cy = sz.y + idx * (cradleH + 12);
      const cradle = new Container();
      cradle.position.set(sz.x, cy);

      const bg = new Graphics();
      bg.roundRect(1, 4, sz.w, cradleH, 10).fill({ color: 0x160d08, alpha: 0.34 });
      bg.roundRect(0, 0, sz.w, cradleH, 10)
        .fill({
          color: !wrap
            ? 0x8d633d
            : wrap.burned
              ? 0xb91c1c
              : wrap.packaged
                ? CRAFT_PALETTE.sage
                : 0xd97706,
        })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 2 });
      // Carved V-notch highlight representing a wooden cradle
      if (!wrap) {
        bg.roundRect(10, 12, sz.w - 20, 34, 8).fill({ color: 0x6f4a2a, alpha: 0.72 });
      }
      cradle.addChild(bg);

      if (!wrap) {
        const emptyLbl = new Text({
          text: label,
          style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '800', fill: 0xecdcc4 },
        });
        emptyLbl.anchor.set(0.5);
        emptyLbl.position.set(sz.w / 2, cradleH - 19);
        cradle.addChild(emptyLbl);
      } else {
        const spriteKey = wrap.packaged ? 'food_wrap_sleeved' : 'food_wrap_bare';
        const wTex = this.atlases.getCraftSprite(spriteKey);
        if (wTex) {
          const sp = new Sprite(wTex);
          sp.anchor.set(0.5);
          sp.width = 56;
          sp.height = 56;
          sp.position.set(sz.w / 2, 32);
          if (wrap.burned) sp.tint = 0x453b36;
          cradle.addChild(sp);
        }
        const txt = new Text({
          text: wrap.burned ? '糊卷·喂老头' : wrap.packaged ? '烤卷·拖出!' : '焦香·点套袋',
          style: { fontFamily: CRAFT_FONT, fontSize: 12, fontWeight: '900', fill: 0xfbf7ee },
        });
        txt.anchor.set(0.5);
        txt.position.set(sz.w / 2, cradleH - 14);
        cradle.addChild(txt);

        cradle.eventMode = 'static';
        cradle.cursor = 'grab';
        let downAt: { x: number; y: number } | null = null;
        let dragging = false;
        const srcName = idx === 0 ? 'staging0' : 'staging1';
        cradle.on('pointerdown', (ev) => {
          downAt = { x: ev.global.x, y: ev.global.y };
          dragging = false;
        });
        cradle.on('pointermove', (ev) => {
          if (!downAt || dragging) return;
          if (Math.hypot(ev.global.x - downAt.x, ev.global.y - downAt.y) >= 14) {
            dragging = true;
            this.callbacks.onDragStartItem({ kind: 'wrap', source: srcName }, ev.global.x, ev.global.y);
          }
        });
        cradle.on('pointerup', () => {
          if (!dragging && downAt) {
            if (wrap.burned) this.callbacks.onFeedOldMan(idx);
            else if (!wrap.packaged) this.callbacks.onPackageWrap(idx);
            else this.callbacks.onAutoServeWrap(srcName);
          }
          downAt = null;
          dragging = false;
        });
      }

      this.sleeveAndStageLayer.addChild(cradle);
    });
  }

  /** Far-Right: Partitioned Walnut Side-Dish Serving Tray (`X: 584..738, Y: 976..1306`) */
  private renderRightSideDishTray(state: StageState, sides: SideServeKind[]): void {
    this.sidesLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const rz = WORKBENCH_ZONES.sideTray;

    // Outer carved walnut serving tray frame
    const trayFrame = new Graphics();
    trayFrame.roundRect(rz.x + 2, rz.y + 5, rz.w, rz.h, 12).fill({ color: 0x160d08, alpha: 0.4 });
    trayFrame
      .roundRect(rz.x, rz.y, rz.w, rz.h, 12)
      .fill({ color: 0x6b4528 })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 2.5 });
    trayFrame
      .roundRect(rz.x + 6, rz.y + 6, rz.w - 12, rz.h - 12, 8)
      .fill({ color: 0x4f321c });
    this.sidesLayer.addChild(trayFrame);

    if (sides.length === 0) {
      // Clean stitched 6-step craft reminder card on 1-1 when no side dishes exist yet
      const card = new Graphics();
      card
        .roundRect(rz.x + 10, rz.y + 10, rz.w - 20, rz.h - 20, 8)
        .fill({ color: CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 1.8 });
      drawDashedRect(card, rz.x + 15, rz.y + 15, rz.w - 30, rz.h - 30, CRAFT_PALETTE.stitchRed, 5, 4, 1.1);
      this.sidesLayer.addChild(card);

      const title = new Text({
        text: '手搓 6 步',
        style: { fontFamily: CRAFT_FONT, fontSize: 16, fontWeight: '900', fill: CRAFT_PALETTE.terracottaDark },
      });
      title.anchor.set(0.5, 0);
      title.position.set(rz.x + rz.w / 2, rz.y + 24);
      this.sidesLayer.addChild(title);

      const stepsTxt = new Text({
        text: '① 拍左面饼\n② 粗陶碗抓料\n③ 酱瓶淋酱\n④ 上滑卷紧\n⑤ 点红白纸袋\n⑥ 拖给客人!\n\n错饼拖喂\n左下红帽老头',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 13,
          fontWeight: '800',
          fill: CRAFT_PALETTE.espresso,
          lineHeight: 24,
        },
      });
      stepsTxt.position.set(rz.x + 20, rz.y + 58);
      this.sidesLayer.addChild(stepsTxt);
      return;
    }

    const innerX = rz.x + 10;
    const innerY = rz.y + 10;
    const innerW = rz.w - 20;
    const innerH = rz.h - 20;
    const cols = sides.length <= 3 ? 1 : 2;
    const rows = Math.ceil(sides.length / cols);
    const gap = 8;
    const cellW = Math.floor((innerW - gap * (cols - 1)) / cols);
    const cellH = Math.floor((innerH - gap * (rows - 1)) / Math.max(1, rows));

    sides.forEach((sideKind, idx) => {
      const meta = SIDE_META[sideKind];
      const stock = state.workbench.trays[meta.tray];
      const isEmpty = stock <= 0;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = innerX + col * (cellW + gap);
      const y = innerY + row * (cellH + gap);
      this.bowlCenters.set(meta.tray, { x: x + cellW / 2, y: y + cellH / 2 });

      const cell = new Container();
      cell.position.set(x, y);
      cell.eventMode = 'static';
      cell.cursor = isEmpty ? 'pointer' : 'grab';

      const bg = new Graphics();
      bg.roundRect(0, 0, cellW, cellH, 8)
        .fill({ color: isEmpty ? 0x7c3e2a : 0xb78b5e })
        .stroke({ color: isEmpty ? 0xef4444 : 0x3b2416, width: isEmpty ? 2.2 : 1.6 });
      cell.addChild(bg);

      const sTex = this.atlases.getCraftSprite(meta.sprite);
      if (sTex) {
        const sp = new Sprite(sTex);
        sp.anchor.set(0.5);
        const dim = Math.min(cellW - 10, cellH - 28, 54);
        sp.width = dim;
        sp.height = dim;
        sp.position.set(cellW / 2, Math.max(24, cellH / 2 - 10));
        sp.alpha = isEmpty ? 0.3 : 1;
        cell.addChild(sp);
      }

      const tag = new Graphics();
      tag
        .roundRect(3, cellH - 22, cellW - 6, 19, 5)
        .fill({ color: isEmpty ? 0xb91c1c : CRAFT_PALETTE.linen });
      cell.addChild(tag);

      const lbl = new Text({
        text: cols === 1 ? `${meta.label} ×${stock}` : `${stock}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: cols === 1 ? 12 : 12,
          fontWeight: '900',
          fill: isEmpty ? 0xfbf7ee : CRAFT_PALETTE.espresso,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(cellW / 2, cellH - 12.5);
      cell.addChild(lbl);

      let downAt: { x: number; y: number } | null = null;
      let dragging = false;
      cell.on('pointerdown', (ev) => {
        downAt = { x: ev.global.x, y: ev.global.y };
        dragging = false;
      });
      cell.on('pointermove', (ev) => {
        if (!downAt || dragging || isEmpty) return;
        if (Math.hypot(ev.global.x - downAt.x, ev.global.y - downAt.y) >= 14) {
          dragging = true;
          this.callbacks.onDragStartItem({ kind: 'side', side: sideKind }, ev.global.x, ev.global.y);
        }
      });
      cell.on('pointerup', () => {
        if (!dragging && downAt) {
          this.callbacks.onAutoServeSide(sideKind);
        }
        downAt = null;
        dragging = false;
      });

      this.sidesLayer.addChild(cell);
    });
  }
}
