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
import { CRAFT_FONT, CRAFT_PALETTE, drawDashedRect, fitTextWidth } from '@ui/CraftComponents';
import type { AtlasRegistry } from './AtlasRegistry';

export const WORKBENCH_TOP_Y = 620;
export const WORKBENCH_HEIGHT = 1334 - WORKBENCH_TOP_Y; // 714 (53.5% expanded thumb sweet-spot!)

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
  onFeedOldMan: (slotIndex: -1 | 0 | 1) => void;
  onTriggerNearThumbBoost: () => void;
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

/**
 * V5.1 Mobile-Ergonomic Workbench Coordinates (750×1334 @2x = 375×667 CSS pt):
 * Every frequent tap zone >= 56×56 CSS pt (112×112 design px) with generous edge inset!
 */
export const WORKBENCH_ZONES = {
  hearthBeam: { x: 0, y: 620, w: 750, h: 96 },
  hearthGauge: { x: 16, y: 628, w: 300, h: 80 },
  nearThumbAction: { x: 326, y: 624, w: 408, h: 88 },
  bowlShelf: { x: 18, y: 720, w: 714, h: 130 },
  oldManPocket: { x: 18, y: 856, w: 164, h: 112 },
  sauceCaddy: { x: 192, y: 856, w: 366, h: 112 },
  grillButton: { x: 568, y: 856, w: 164, h: 112 },
  flatbreadBoard: { x: 18, y: 976, w: 164, h: 162 },
  stagingCradles: { x: 18, y: 1146, w: 164, h: 160 },
  linenMat: { x: 192, y: 976, w: 366, h: 330 },
  sideTray: { x: 568, y: 976, w: 164, h: 330 },
} as const;

/**
 * V5.1 Mobile-Ergonomic Foreground Workbench (Y: 620..1334, 53.5% of screen!):
 * - Near-Thumb Hearth & Unified Action Beam (Y: 620..716): Left Brass Hearth Heat + Right 204×44pt Big Action Pill!
 * - Row 1 (Y: 720..850): 2..5 oversized circular Two-Tier Terracotta Bowls (>= 71×63pt: 🔥鲜料 vs 常备∞ — ZERO lockout!)
 * - Row 2 (Y: 856..968): Left Red-Fez Old Man (喂错饼·10s旋风) + Center 1..3 Squeeze Sauces (>= 59×56pt above mat!) + Right dedicated [压烤铁板槽]!
 * - Row 3 (Y: 976..1306): Left Flatbread Stack + Crispy Return Cradle / Center Huge Hero Wrap Mat (tap empty=slap, swipe up=roll+sleeve, tap ready=fly-serve!) / Right 1-Tap Side-Dish Tiles!
 */
export class WorkbenchView {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly atlases: AtlasRegistry;
  private readonly unlockedRecipes: readonly string[];
  private readonly mods: UpgradeModifiers;
  private readonly callbacks: WorkbenchCallbacks;

  private readonly hearthBeamLayer = new Container();
  private readonly shelfLayer = new Container();
  private readonly row2Layer = new Container();
  private readonly leftRow3Layer = new Container();
  private readonly wrapMatLayer = new Container();
  private readonly sidesLayer = new Container();

  private readonly bowlCenters = new Map<keyof WorkbenchTrays, { x: number; y: number }>();

  private lastDigest = '';
  private flashTray: keyof WorkbenchTrays | null = null;
  private flashTimer = 0;
  private pulseClock = 0;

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
      this.hearthBeamLayer,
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
    return this.bowlCenters.get(tray) ?? { x: 375, y: 785 };
  }

  private buildStaticBenchBackdrop(): void {
    // Near-thumb Pass-Through Walnut Beam (Y: 620..716)
    const beamBg = new Graphics();
    beamBg.rect(0, 620, 750, 96).fill({ color: 0x4b2e1b });
    beamBg.rect(0, 620, 750, 5).fill({ color: 0x26160c });
    beamBg.rect(0, 712, 750, 4).fill({ color: 0x26160c });
    this.view.addChild(beamBg);

    // Warm butcher-block wooden workbench surface (Y: 716..1334)
    const bgTex = this.atlases.getCraftBackdrop('bg_workbench');
    if (bgTex) {
      const sp = new Sprite(bgTex);
      sp.position.set(0, 716);
      sp.width = 750;
      sp.height = 1334 - 716;
      this.view.addChild(sp);
    } else {
      const bg = new Graphics();
      bg.rect(0, 716, 750, 1334 - 716).fill({ color: 0x9e7147 });
      bg.rect(0, 716, 750, 136).fill({ color: 0xc9a578 });
      this.view.addChild(bg);
    }

    // Raised shelf shadow divider under Row 1 bowls + bottom 26px Home-Indicator safe wood skirt
    const lip = new Graphics();
    lip.rect(0, 848, 750, 6).fill({ color: 0x2a180d, alpha: 0.45 });
    lip.rect(0, 1308, 750, 26).fill({ color: 0x3b2416, alpha: 0.62 });
    this.view.addChild(lip);
  }

  public sync(state: StageState, dt: number): void {
    this.pulseClock += dt;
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
    const oldManBuffed = state.actors.AI_OR_P2.speedBuffTimer > 0 ? 1 : 0;

    // Inspect Grill G status for the dedicated [压烤铁板槽] button
    let grillProgress = -1;
    let hasGrillStation = false;
    for (const s of state.stations.values()) {
      if (s.type === 'GRILL') {
        hasGrillStation = true;
        if (s.state === 'PROCESSING') {
          grillProgress = Math.round(s.progress * 10);
        }
      }
    }
    const anyCustomerWantsGrill = state.customers.some(
      (c) =>
        c &&
        c.phase === 'WAITING' &&
        c.items.some(
          (it) =>
            it.kind === 'wrap' &&
            !it.fulfilled &&
            (it.requiresGrill || it.modifiers.includes('MOD_EXTRA_CRISPY')),
        ),
    );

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

    const promptSig = state.nearThumbPrompt
      ? `${state.nearThumbPrompt.kind}:${state.nearThumbPrompt.label}:${Math.floor(this.pulseClock * 4) % 2}`
      : 'idle';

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
        ? `${wb.stagingSlots[0].id}:${wb.stagingSlots[0].grilled ? 1 : 0}:${wb.stagingSlots[0].freshCount}`
        : '-',
      wb.stagingSlots[1] ? `${wb.stagingSlots[1].id}` : '-',
      hasMatchTarget,
      oldManBuffed,
      Math.round(state.hearthHeat / 4),
      state.hearthFeverTimer > 0 ? Math.ceil(state.hearthFeverTimer) : 0,
      promptSig,
      grillProgress,
      anyCustomerWantsGrill ? 1 : 0,
      Array.from(tabooSet).join(','),
      this.flashTray ?? '',
      state.priorityRestockTimer > 0 ? (state.priorityRestockTray ?? '') : '',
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
    this.renderNearThumbHearthBeam(state);
    this.renderRow1SolidTerracottaBowls(state, solidKeys, tabooSet);
    this.renderRow2OldManSaucesAndGrill(
      state,
      sauceKeys,
      tabooSet,
      hasGrillStation,
      grillProgress,
      anyCustomerWantsGrill,
    );
    this.renderRow3LeftFlatbreadAndCrispyCradle(state);
    this.renderRow3CenterHeroWrapMat(state, activeMatch.bestServeSlot !== null);
    this.renderRow3RightSideDishTray(state, scope.sideTrays);
  }

  /** Near-Thumb Hearth Heat Gauge + Single 204×44pt Big Action Pill (`Y: 620..716`) */
  private renderNearThumbHearthBeam(state: StageState): void {
    this.hearthBeamLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    // 1. Left Brass & Ember Hearth Heat Gauge (`X: 16..316, Y: 628..708`)
    const gz = WORKBENCH_ZONES.hearthGauge;
    const isFever = state.hearthFeverTimer > 0;
    const heatRatio = Math.max(0, Math.min(1, state.hearthHeat / 100));

    const gauge = new Graphics();
    gauge
      .roundRect(gz.x, gz.y, gz.w, gz.h, 12)
      .fill({ color: isFever ? 0x7c2d12 : 0x2d1a0f })
      .stroke({ color: isFever ? 0xfde047 : 0xb5894d, width: isFever ? 3 : 2.2 });
    // Inner ember track
    const barX = gz.x + 12;
    const barY = gz.y + 42;
    const barW = gz.w - 24;
    const barH = 24;
    gauge.roundRect(barX, barY, barW, barH, 8).fill({ color: 0x1a0e07 });
    if (heatRatio > 0.02) {
      const fillColor = isFever ? 0xfacc15 : state.hearthHeat >= 50 ? 0xea580c : 0xd97706;
      gauge
        .roundRect(barX + 2, barY + 2, Math.max(10, (barW - 4) * heatRatio), barH - 4, 6)
        .fill({ color: fillColor });
    }
    this.hearthBeamLayer.addChild(gauge);

    const gTitle = new Text({
      text: isFever
        ? `炉火狂热 ×1.5 (${Math.ceil(state.hearthFeverTimer)}s)`
        : state.hearthHeat >= 50
          ? `旺火提速 · 炉火热度 ${Math.round(state.hearthHeat)}%`
          : `炉火热度 ${Math.round(state.hearthHeat)}%`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 15,
        fontWeight: '900',
        fill: isFever ? 0xfef08a : 0xf6e3c2,
      },
    });
    gTitle.position.set(gz.x + 14, gz.y + 12);
    this.hearthBeamLayer.addChild(gTitle);

    // 2. Right Oversized 204×44pt Unified Near-Thumb Kitchen Boost Button (`X: 326..734, Y: 624..712`)
    const az = WORKBENCH_ZONES.nearThumbAction;
    const prompt = state.nearThumbPrompt;
    const btn = new Container();
    btn.position.set(az.x, az.y);

    const bg = new Graphics();
    if (prompt) {
      const pulse = Math.floor(this.pulseClock * 4) % 2 === 0;
      const fillCol =
        prompt.kind === 'EXTINGUISH'
          ? pulse
            ? 0xb91c1c
            : 0x991b1b
          : prompt.kind === 'WHACK_THIEF'
            ? pulse
              ? 0xb91c1c
              : 0xd97706
            : prompt.kind === 'GOLDEN_SIZZLE'
              ? pulse
                ? 0xeab308
                : 0xd97706
              : pulse
                ? 0x2f7d4f
                : 0x23623d;
      const strokeCol =
        prompt.kind === 'EXTINGUISH' || prompt.kind === 'WHACK_THIEF' ? 0xfef08a : 0xfbf7ee;
      const textCol =
        prompt.kind === 'GOLDEN_SIZZLE'
          ? 0x2b1708
          : prompt.kind === 'WHACK_THIEF'
            ? 0xfef9c3
            : 0xfbf7ee;

      bg.roundRect(2, 4, az.w, az.h, 14).fill({ color: 0x160d08, alpha: 0.42 });
      bg.roundRect(0, 0, az.w, az.h, 14)
        .fill({ color: fillCol })
        .stroke({ color: strokeCol, width: 3.2 });
      drawDashedRect(bg, 6, 6, az.w - 12, az.h - 12, strokeCol, 7, 5, 1.4);
      btn.addChild(bg);

      const mainTxt = new Text({
        text: prompt.label,
        style: { fontFamily: CRAFT_FONT, fontSize: 22, fontWeight: '900', fill: textCol },
      });
      mainTxt.anchor.set(0.5);
      mainTxt.position.set(az.w / 2, 32);
      fitTextWidth(mainTxt, az.w - 28);

      const subTxt = new Text({
        text: prompt.sublabel,
        style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '800', fill: textCol, wordWrap: false },
      });
      subTxt.anchor.set(0.5);
      subTxt.position.set(az.w / 2, 62);
      fitTextWidth(subTxt, az.w - 28);
      btn.addChild(mainTxt, subTxt);

      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      btn.on('pointerdown', (ev) => {
        ev.stopPropagation();
        this.callbacks.onTriggerNearThumbBoost();
      });
    } else {
      bg.roundRect(0, 4, az.w, az.h - 8, 12)
        .fill({ color: 0x352013, alpha: 0.92 })
        .stroke({ color: 0x7a5535, width: 1.8 });
      drawDashedRect(bg, 6, 10, az.w - 12, az.h - 20, 0x8f6b47, 6, 5, 1.0);
      btn.addChild(bg);

      const idleTxt = new Text({
        text: '双厨自动备料中 · 专心搓卷叠炉温',
        style: { fontFamily: CRAFT_FONT, fontSize: 15, fontWeight: '800', fill: 0xd9c2a3 },
      });
      idleTxt.anchor.set(0.5);
      idleTxt.position.set(az.w / 2, az.h / 2);
      btn.addChild(idleTxt);
    }

    this.hearthBeamLayer.addChild(btn);
  }

  /** Row 1 (`Y: 720..850`): 2..5 Oversized Open Circular Two-Tier Terracotta Bowls (>= 71×63 CSS pt!) */
  private renderRow1SolidTerracottaBowls(
    state: StageState,
    solidKeys: Array<keyof WorkbenchTrays>,
    tabooSet: ReadonlySet<string>,
  ): void {
    this.shelfLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const bz = WORKBENCH_ZONES.bowlShelf;
    const count = Math.max(1, solidKeys.length);
    const slotW = Math.min(168, Math.floor(bz.w / count));
    const startX = bz.x + Math.round((bz.w - slotW * count) / 2);
    const centerY = bz.y + 62;

    solidKeys.forEach((key, idx) => {
      const meta = SOLID_BOWL_META[key];
      if (!meta) return;
      const cx = startX + idx * slotW + Math.round(slotW / 2);
      this.bowlCenters.set(key, { x: cx, y: centerY });

      const freshStock = state.workbench.freshTrays[key];
      const isGoldenFresh = freshStock > 0;
      const isTaboo = Boolean(meta.tabooMod && tabooSet.has(meta.tabooMod));

      const bowl = new Container();
      bowl.position.set(cx, centerY);
      bowl.eventMode = 'static';
      bowl.cursor = 'pointer';
      bowl.on('pointerdown', () => this.callbacks.onTapTray(key));

      const r = Math.min(48, Math.floor(slotW * 0.36));
      const g = new Graphics();
      // Ground shadow on wooden shelf
      g.ellipse(2, 12, r + 4, r * 0.72).fill({ color: 0x160d08, alpha: 0.34 });
      // Subtle warm golden aura + cotton steam wisps when Fresh Golden Stock > 0!
      if (isGoldenFresh) {
        g.circle(0, -2, r + 5).fill({ color: 0xf5c542, alpha: 0.24 });
        g.circle(-16, -r - 4, 6).fill({ color: 0xfef3c7, alpha: 0.55 });
        g.circle(14, -r - 7, 5).fill({ color: 0xfef3c7, alpha: 0.45 });
      }
      // Unglazed terracotta bowl exterior rim (brass-trimmed when fresh!)
      g.circle(0, -2, r)
        .fill({ color: 0xc06843 })
        .stroke({
          color: isTaboo ? 0xef4444 : isGoldenFresh ? 0xf5c542 : CRAFT_PALETTE.espresso,
          width: isTaboo ? 4 : isGoldenFresh ? 3.8 : 2.2,
        });
      // Matte clay interior recess
      g.circle(0, -3, r - 6).fill({ color: 0x8f4c30 });
      g.circle(0, -4, r - 10).fill({ color: 0x5c301e, alpha: 0.52 });
      bowl.addChild(g);

      const spTex = this.atlases.getCraftSprite(meta.sprite);
      if (spTex) {
        const sp = new Sprite(spTex);
        sp.anchor.set(0.5);
        const dim = Math.round(r * 1.54);
        sp.width = dim;
        sp.height = dim;
        sp.position.set(0, -5);
        sp.alpha = isGoldenFresh ? 1.0 : 0.92; // Base stock is ALWAYS full & ready!
        bowl.addChild(sp);
      }

      // Crisp stitched Two-Tier label: `鲜肉 ×4` (gold) vs `黄瓜 常备∞` (calm linen)
      const pillText = isGoldenFresh ? `${meta.label} ×${freshStock}` : `${meta.label} 常备∞`;
      const pillW = Math.max(88, Math.min(slotW - 10, pillText.length * 14 + 18));
      const pill = new Graphics();
      pill
        .roundRect(-pillW / 2, r - 10, pillW, 26, 7)
        .fill({ color: isGoldenFresh ? 0xf6c945 : CRAFT_PALETTE.linen })
        .stroke({ color: isGoldenFresh ? 0x7c2d12 : CRAFT_PALETTE.espresso, width: 1.8 });
      bowl.addChild(pill);

      const lbl = new Text({
        text: pillText,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 13,
          fontWeight: '900',
          fill: isGoldenFresh ? 0x3b1708 : CRAFT_PALETTE.espresso,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(0, r + 3);
      if (lbl.width > pillW - 10) lbl.scale.set((pillW - 10) / lbl.width);
      bowl.addChild(lbl);

      this.shelfLayer.addChild(bowl);
    });
  }

  /** Row 2 (`Y: 856..968`): Left Peeking Old Man + Center Above-Mat Squeeze Sauces + Right Dedicated [压烤铁板槽] */
  private renderRow2OldManSaucesAndGrill(
    state: StageState,
    sauceKeys: SauceTrayKey[],
    tabooSet: ReadonlySet<string>,
    hasGrillStation: boolean,
    grillProgress: number,
    anyCustomerWantsGrill: boolean,
  ): void {
    this.row2Layer.removeChildren().forEach((c) => c.destroy({ children: true }));

    // 1. Left Peeking Red-Fez Old Man (`X: 18..182, Y: 856..968`, 82×56 CSS pt!)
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
      .fill({ color: isBuffed ? 0xb45309 : 0x5c3c24, alpha: 0.92 })
      .stroke({
        color: isBuffed ? 0xfde047 : hasWrap ? 0xd4a373 : CRAFT_PALETTE.espresso,
        width: isBuffed ? 3.2 : 2.2,
      });
    drawDashedRect(omBg, 5, 5, oz.w - 10, oz.h - 10, isBuffed ? 0xfef08a : 0xe6cca0, 5, 4, 1.2);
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
      .roundRect(8, oz.h - 30, oz.w - 16, 24, 6)
      .fill({ color: isBuffed ? 0xfacc15 : CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
    oldManBox.addChild(omTag);

    const omLbl = new Text({
      text: isBuffed ? `旋风暴击 ${Math.ceil(state.actors.AI_OR_P2.speedBuffTimer)}s` : '喂错饼·10s旋风',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 12,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    omLbl.anchor.set(0.5);
    omLbl.position.set(oz.w / 2, oz.h - 18);
    if (omLbl.width > oz.w - 22) omLbl.scale.set((oz.w - 22) / omLbl.width);
    oldManBox.addChild(omLbl);
    this.row2Layer.addChild(oldManBox);

    // 2. Center Above-Mat Squeeze Sauce Bottles (`X: 192..558, Y: 856..968` — >= 59×56 pt, ZERO right-edge palm mis-tap!)
    const scz = WORKBENCH_ZONES.sauceCaddy;
    const caddyBg = new Graphics();
    caddyBg
      .roundRect(scz.x, scz.y, scz.w, scz.h, 12)
      .fill({ color: 0x734b2b, alpha: 0.65 })
      .stroke({ color: 0x4b2f1c, width: 2 });
    this.row2Layer.addChild(caddyBg);

    if (sauceKeys.length > 0) {
      const bStep = Math.floor(scz.w / sauceKeys.length);
      sauceKeys.forEach((sKey, idx) => {
        const meta = SAUCE_BOTTLE_META[sKey];
        const cx = scz.x + idx * bStep + Math.round(bStep / 2);
        const cy = scz.y + scz.h / 2;
        this.bowlCenters.set(sKey, { x: cx, y: cy });

        const freshStock = state.workbench.freshTrays[sKey];
        const isGolden = freshStock > 0 || (sKey === 'pomegranate' && this.mods.pomegranateInfinite);
        const isTaboo = Boolean(meta.tabooMod && tabooSet.has(meta.tabooMod));

        const bottle = new Container();
        bottle.position.set(cx, cy);
        bottle.eventMode = 'static';
        bottle.cursor = 'pointer';

        const cardW = Math.min(114, bStep - 8);
        const card = new Graphics();
        card
          .roundRect(-cardW / 2, -50, cardW, 100, 10)
          .fill({ color: isTaboo ? 0x7f1d1d : isGolden ? 0xf6e6c2 : CRAFT_PALETTE.linen, alpha: 0.94 })
          .stroke({
            color: isTaboo ? 0xef4444 : isGolden ? 0xd97706 : CRAFT_PALETTE.kraftEdge,
            width: isTaboo ? 3.2 : 2.2,
          });
        bottle.addChild(card);

        const bTex = this.atlases.getCraftSprite(meta.sprite);
        if (bTex) {
          const sp = new Sprite(bTex);
          sp.anchor.set(0.5);
          const ratio = bTex.width / Math.max(1, bTex.height);
          sp.height = 68;
          sp.width = Math.round(68 * ratio);
          sp.position.set(0, -14);
          bottle.addChild(sp);
        }

        const pillText = isGolden ? `${meta.label} 鲜` : `${meta.label} ∞`;
        const lbl = new Text({
          text: pillText,
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: 13,
            fontWeight: '900',
            fill: isTaboo ? 0xfef2f2 : CRAFT_PALETTE.espresso,
          },
        });
        lbl.anchor.set(0.5);
        lbl.position.set(0, 34);
        bottle.addChild(lbl);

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

        this.row2Layer.addChild(bottle);
      });
    }

    // 3. Right Dedicated [压烤铁板槽] Button (`X: 568..732, Y: 856..968`, 82×56 CSS pt — ZERO swipe collision!)
    const grz = WORKBENCH_ZONES.grillButton;
    const grillBox = new Container();
    grillBox.position.set(grz.x, grz.y);

    const activeWrap = state.workbench.activeWrap;
    const canSendGrill = Boolean(
      hasGrillStation && activeWrap && activeWrap.bitmask !== 0 && !activeWrap.grilled && !activeWrap.burned,
    );
    const isSearing = grillProgress >= 0;
    const shouldGlow = canSendGrill && anyCustomerWantsGrill;

    const gBg = new Graphics();
    gBg
      .roundRect(0, 0, grz.w, grz.h, 12)
      .fill({
        color: !hasGrillStation
          ? 0x4a3425
          : isSearing
            ? 0x7c2d12
            : shouldGlow
              ? 0xb45309
              : 0x3b2d26,
        alpha: hasGrillStation ? 0.95 : 0.6,
      })
      .stroke({
        color: shouldGlow || isSearing ? 0xfde047 : CRAFT_PALETTE.kraftEdge,
        width: shouldGlow || isSearing ? 3.2 : 2,
      });
    drawDashedRect(gBg, 5, 5, grz.w - 10, grz.h - 10, shouldGlow ? 0xfef08a : 0xa38b75, 5, 4, 1.1);
    grillBox.addChild(gBg);

    const grillTex = this.atlases.getCraftSprite('st_grill');
    if (grillTex) {
      const sp = new Sprite(grillTex);
      sp.anchor.set(0.5);
      sp.width = 66;
      sp.height = 56;
      sp.position.set(grz.w / 2, 38);
      sp.alpha = hasGrillStation ? 1 : 0.35;
      grillBox.addChild(sp);
    }

    if (isSearing) {
      const bar = new Graphics();
      bar.roundRect(14, 64, grz.w - 28, 10, 4).fill({ color: 0x1c0f08 });
      bar
        .roundRect(16, 66, Math.max(6, (grz.w - 32) * (grillProgress / 10)), 6, 3)
        .fill({ color: 0xfacc15 });
      grillBox.addChild(bar);
    }

    const gTag = new Graphics();
    gTag
      .roundRect(8, grz.h - 30, grz.w - 16, 24, 6)
      .fill({ color: shouldGlow ? 0xfacc15 : CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
    grillBox.addChild(gTag);

    const gLbl = new Text({
      text: !hasGrillStation
        ? '本关无压烤'
        : isSearing
          ? '铁板滋滋压烤…'
          : shouldGlow
            ? '点此压烤焦香!'
            : '压烤铁板槽',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 12,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    gLbl.anchor.set(0.5);
    gLbl.position.set(grz.w / 2, grz.h - 18);
    if (gLbl.width > grz.w - 22) gLbl.scale.set((grz.w - 22) / gLbl.width);
    grillBox.addChild(gLbl);

    if (hasGrillStation) {
      grillBox.eventMode = 'static';
      grillBox.cursor = 'pointer';
      grillBox.on('pointerdown', () => this.callbacks.onSendToGrill(-1));
    }
    this.row2Layer.addChild(grillBox);
  }

  /** Row 3 Left (`X: 18..182, Y: 976..1306`): Blistered Flatbread Stack + Crispy Grilled Return Cradle */
  private renderRow3LeftFlatbreadAndCrispyCradle(state: StageState): void {
    this.leftRow3Layer.removeChildren().forEach((c) => c.destroy({ children: true }));

    // 1. Blistered Flatbread Stack (`X: 18..182, Y: 976..1138`, 82×81 CSS pt!)
    const fz = WORKBENCH_ZONES.flatbreadBoard;
    const needsFlatbread = !state.workbench.activeWrap;
    this.bowlCenters.set('tortilla', { x: fz.x + fz.w / 2, y: fz.y + fz.h / 2 });

    const pitaBoard = new Container();
    pitaBoard.position.set(fz.x, fz.y);
    pitaBoard.eventMode = 'static';
    pitaBoard.cursor = 'pointer';
    pitaBoard.on('pointerdown', () => this.callbacks.onTapMat());

    const boardG = new Graphics();
    boardG.roundRect(2, 5, fz.w, fz.h, 12).fill({ color: 0x160d08, alpha: 0.36 });
    boardG
      .roundRect(0, 0, fz.w, fz.h, 12)
      .fill({ color: 0xb68857 })
      .stroke({
        color: needsFlatbread ? 0xf5c542 : CRAFT_PALETTE.espresso,
        width: needsFlatbread ? 3.2 : 2.2,
      });
    drawDashedRect(boardG, 6, 6, fz.w - 12, fz.h - 12, needsFlatbread ? 0xfde047 : 0x6b4528, 6, 4, 1.2);
    pitaBoard.addChild(boardG);

    const pitaTex = this.atlases.getCraftSprite('food_tortilla');
    if (pitaTex) {
      for (let i = 0; i < 3; i++) {
        const sp = new Sprite(pitaTex);
        sp.anchor.set(0.5);
        sp.width = 96;
        sp.height = 96;
        sp.position.set(fz.w / 2 + (i % 2 === 0 ? -2 : 2), 70 - i * 7);
        pitaBoard.addChild(sp);
      }
    }

    const pTag = new Graphics();
    pTag
      .roundRect(10, fz.h - 38, fz.w - 20, 28, 7)
      .fill({ color: needsFlatbread ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 1.6 });
    pitaBoard.addChild(pTag);

    const pLbl = new Text({
      text: '拍面饼 ∞',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 14,
        fontWeight: '900',
        fill: needsFlatbread ? 0xfbf7ee : CRAFT_PALETTE.espresso,
      },
    });
    pLbl.anchor.set(0.5);
    pLbl.position.set(fz.w / 2, fz.h - 24);
    pitaBoard.addChild(pLbl);
    this.leftRow3Layer.addChild(pitaBoard);

    // 2. Crispy Grilled Return Cradle (`X: 18..182, Y: 1146..1306`, 82×80 CSS pt — 1-Tap Instant Serve!)
    const sz = WORKBENCH_ZONES.stagingCradles;
    const wb = state.workbench;
    const activeSlotIdx: 0 | 1 | null = wb.stagingSlots[0] ? 0 : wb.stagingSlots[1] ? 1 : null;
    const readyWrap = activeSlotIdx !== null ? wb.stagingSlots[activeSlotIdx] : null;
    const countReady = (wb.stagingSlots[0] ? 1 : 0) + (wb.stagingSlots[1] ? 1 : 0);

    const cradle = new Container();
    cradle.position.set(sz.x, sz.y);

    const cBg = new Graphics();
    cBg.roundRect(2, 5, sz.w, sz.h, 12).fill({ color: 0x160d08, alpha: 0.34 });
    cBg
      .roundRect(0, 0, sz.w, sz.h, 12)
      .fill({ color: readyWrap ? (readyWrap.burned ? 0x7f1d1d : 0x4d7343) : 0x744f2e, alpha: 0.94 })
      .stroke({
        color: readyWrap ? 0xfde047 : CRAFT_PALETTE.espresso,
        width: readyWrap ? 3.2 : 2,
      });
    drawDashedRect(cBg, 6, 6, sz.w - 12, sz.h - 12, readyWrap ? 0xfef08a : 0xa38b75, 5, 4, 1.1);
    cradle.addChild(cBg);

    if (readyWrap && activeSlotIdx !== null) {
      const wTex = this.atlases.getCraftSprite('food_wrap_sleeved');
      if (wTex) {
        const sp = new Sprite(wTex);
        sp.anchor.set(0.5);
        sp.width = 92;
        sp.height = 92;
        sp.position.set(sz.w / 2, 62);
        if (readyWrap.burned) sp.tint = 0x453b36;
        else sp.tint = 0xf2cfa0;
        cradle.addChild(sp);
      }

      const tag = new Graphics();
      tag
        .roundRect(10, sz.h - 38, sz.w - 20, 28, 7)
        .fill({ color: readyWrap.burned ? 0xb91c1c : 0xfacc15 })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
      cradle.addChild(tag);

      const lbl = new Text({
        text: readyWrap.burned
          ? '烤糊·喂老头'
          : countReady > 1
            ? `焦香出炉×${countReady} 飞送!`
            : '焦香卷·轻点飞送!',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 12,
          fontWeight: '900',
          fill: readyWrap.burned ? 0xfbf7ee : 0x2b1708,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(sz.w / 2, sz.h - 24);
      if (lbl.width > sz.w - 26) lbl.scale.set((sz.w - 26) / lbl.width);
      cradle.addChild(lbl);

      cradle.eventMode = 'static';
      cradle.cursor = 'pointer';
      const src = activeSlotIdx === 0 ? 'staging0' : 'staging1';
      cradle.on('pointerdown', () => {
        if (readyWrap.burned) this.callbacks.onFeedOldMan(activeSlotIdx);
        else this.callbacks.onAutoServeWrap(src);
      });
    } else {
      const emptyBox = new Graphics();
      emptyBox.roundRect(22, 26, sz.w - 44, 72, 10).fill({ color: 0x5c3c20, alpha: 0.7 });
      cradle.addChild(emptyBox);
      const lbl = new Text({
        text: '焦香出炉架\n(压烤后自动落此)',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 12,
          fontWeight: '800',
          fill: 0xe6d2b5,
          align: 'center',
          lineHeight: 19,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(sz.w / 2, sz.h - 32);
      cradle.addChild(lbl);
    }

    this.leftRow3Layer.addChild(cradle);
  }

  /** Row 3 Center (`X: 192..558, Y: 976..1306`, 183×165 CSS pt!): Hero Dark Charcoal Woven Linen Wrap Mat */
  private renderRow3CenterHeroWrapMat(state: StageState, hasMatchingCustomer: boolean): void {
    this.wrapMatLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const mz = WORKBENCH_ZONES.linenMat;
    const mat = new Container();
    mat.position.set(mz.x, mz.y);

    const matShadow = new Graphics();
    matShadow.roundRect(3, 6, mz.w, mz.h, 16).fill({ color: 0x160d08, alpha: 0.44 });
    mat.addChild(matShadow);

    const wrap = state.workbench.activeWrap;
    const isFever = state.hearthFeverTimer > 0;

    const matBg = new Graphics();
    matBg
      .roundRect(0, 0, mz.w, mz.h, 16)
      .fill({ color: 0x36312e, alpha: 0.96 })
      .stroke({ color: isFever ? 0xf5c542 : 0x7c685c, width: isFever ? 3.5 : 2.5 });
    drawDashedRect(matBg, 8, 8, mz.w - 16, mz.h - 16, isFever ? 0xfef08a : 0xd4c3ae, 8, 5, 1.4);
    mat.addChild(matBg);

    if (!wrap) {
      const hintCircle = new Graphics();
      hintCircle
        .circle(mz.w / 2, mz.h / 2 - 12, 86)
        .fill({ color: 0x48403b, alpha: 0.45 })
        .stroke({ color: 0xe5d3bc, width: 2.6, alpha: 0.7 });
      mat.addChild(hintCircle);

      const emptyTxt = new Text({
        text: '轻点此处\n直接铺面饼',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 24,
          fontWeight: '900',
          fill: 0xf4e6d2,
          align: 'center',
          lineHeight: 34,
        },
      });
      emptyTxt.anchor.set(0.5);
      emptyTxt.position.set(mz.w / 2, mz.h / 2 - 12);
      mat.addChild(emptyTxt);

      mat.eventMode = 'static';
      mat.cursor = 'pointer';
      mat.on('pointerdown', () => this.callbacks.onTapMat());
      this.wrapMatLayer.addChild(mat);
      return;
    }

    // Active wrap visual stack (open flatbread with golden flecks & Z-sauce OR crisp red-white sleeved wrap!)
    const stack = this.buildRealClayWrapStack(wrap);
    stack.position.set(mz.w / 2, Math.round(mz.h * 0.43));
    mat.addChild(stack);

    // Upward roll stitch arrow guide when open wrap has fillings
    if (!wrap.rolled && wrap.bitmask !== 0) {
      const arrow = new Graphics();
      arrow
        .moveTo(mz.w - 34, 210)
        .lineTo(mz.w - 34, 108)
        .stroke({ color: 0xfbf7ee, width: 4, alpha: 0.88, cap: 'round' });
      arrow.poly([mz.w - 43, 120, mz.w - 25, 120, mz.w - 34, 98]).fill({ color: 0xfbf7ee, alpha: 0.92 });
      mat.addChild(arrow);
    }

    // Golden freshness seal badge right on the mat when freshCount > 0!
    if (wrap.freshCount > 0 && !wrap.burned) {
      const bonusPct = wrap.freshCount >= 3 ? 65 : wrap.freshCount === 2 ? 45 : 25;
      const seal = new Graphics();
      seal
        .roundRect(14, 14, 114, 30, 8)
        .fill({ color: 0xb91c1c })
        .stroke({ color: 0xfde047, width: 2 });
      const sTxt = new Text({
        text: `金签鲜料 +${bonusPct}%`,
        style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: 0xfef08a },
      });
      sTxt.anchor.set(0.5);
      sTxt.position.set(71, 29);
      mat.addChild(seal, sTxt);
    }

    // Bottom tactile action CTA inside hero mat
    const isReadyWrap = wrap.rolled && !wrap.burned;
    const ctaFill = wrap.burned
      ? 0xb91c1c
      : isReadyWrap
        ? hasMatchingCustomer
          ? CRAFT_PALETTE.sage
          : 0xb45309
        : wrap.bitmask === 0
          ? 0x6b5849
          : CRAFT_PALETTE.terracotta;
    const ctaLabel = wrap.burned
      ? '烤糊啦 · 点此喂老头'
      : isReadyWrap
        ? hasMatchingCustomer
          ? '轻点飞送匹配顾客!'
          : '轻点飞送 / 点右上压烤'
        : wrap.bitmask === 0
          ? '点上方大陶碗抓料'
          : '↑ 上滑一步卷紧套纸袋';

    const ctaBtn = new Container();
    ctaBtn.position.set(18, mz.h - 62);
    const cBg = new Graphics();
    cBg
      .roundRect(0, 0, mz.w - 36, 48, 12)
      .fill({ color: ctaFill })
      .stroke({ color: CRAFT_PALETTE.linenLight, width: 2 });
    drawDashedRect(cBg, 5, 5, mz.w - 46, 38, 0xfbf7ee, 6, 4, 1.1);
    ctaBtn.addChild(cBg);

    const cTxt = new Text({
      text: ctaLabel,
      style: { fontFamily: CRAFT_FONT, fontSize: 18, fontWeight: '900', fill: 0xfbf7ee },
    });
    cTxt.anchor.set(0.5);
    cTxt.position.set((mz.w - 36) / 2, 24);
    ctaBtn.addChild(cTxt);
    ctaBtn.eventMode = 'static';
    ctaBtn.cursor = 'pointer';
    ctaBtn.on('pointerdown', (ev) => {
      ev.stopPropagation();
      if (wrap.burned) {
        this.callbacks.onFeedOldMan(-1);
      } else if (!wrap.rolled) {
        if (wrap.bitmask !== 0) this.callbacks.onSwipeRoll();
      } else {
        this.callbacks.onAutoServeWrap('active');
      }
    });
    mat.addChild(ctaBtn);

    // Decoupled Mobile Gestures on the Hero Mat:
    // - Open wrap: swipe up >= 32px -> 1-step roll + auto red-white paper sleeve! Drag left >= 34px -> drag to Old Man!
    // - Finished sleeved wrap: simple tap OR short upward flick (>= 24px) -> instant parabolic auto-serve to matching customer (ZERO 9cm drag!). Long drag still supported for targeted drop!
    let downPos: { x: number; y: number } | null = null;
    let consumed = false;
    mat.eventMode = 'static';
    mat.cursor = 'pointer';
    mat.on('pointerdown', (ev) => {
      downPos = { x: ev.global.x, y: ev.global.y };
      consumed = false;
    });
    mat.on('pointermove', (ev) => {
      if (!downPos || consumed) return;
      const dx = ev.global.x - downPos.x;
      const dyUp = downPos.y - ev.global.y;
      if (!wrap.rolled) {
        if (dyUp >= 32 && wrap.bitmask !== 0) {
          consumed = true;
          downPos = null;
          this.callbacks.onSwipeRoll();
        } else if (dx <= -36) {
          consumed = true;
          downPos = null;
          this.callbacks.onDragStartItem({ kind: 'wrap', source: 'active' }, ev.global.x, ev.global.y);
        }
      } else if (dyUp >= 26 && Math.abs(dx) < 36) {
        // Short upward flick -> instant auto-serve!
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
          // 1-Tap instant fly-to-customer!
          this.callbacks.onAutoServeWrap('active');
        } else if (this.mods.wrapAutoRoll && wrap.bitmask !== 0) {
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
        sp.width = 166;
        sp.height = 166;
        if (wrap.burned) sp.tint = 0x453b36;
        else if (wrap.grilled) sp.tint = 0xe8be88;
        g.addChild(sp);
      }
      if (wrap.grilled && !wrap.burned) {
        const tag = new Graphics();
        tag.roundRect(-48, -76, 96, 24, 6).fill({ color: 0xb45309 });
        const txt = new Text({
          text: '焦香压烤 ✓',
          style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: 0xfbf7ee },
        });
        txt.anchor.set(0.5);
        txt.position.set(0, -64);
        g.addChild(tag, txt);
      }
      return g;
    }

    const pitaTex = this.atlases.getCraftSprite('food_tortilla');
    if (pitaTex) {
      const pita = new Sprite(pitaTex);
      pita.anchor.set(0.5);
      pita.width = 198;
      pita.height = 198;
      g.addChild(pita);
    }

    const solidLayers: Array<{ bit: WrapBit; sprite: string; dx: number; dy: number; size: number }> = [
      { bit: WrapBit.MEAT_1X, sprite: 'food_meat', dx: 0, dy: 4, size: 112 },
      { bit: WrapBit.DOUBLE_MEAT, sprite: 'food_meat', dx: 16, dy: -10, size: 92 },
      { bit: WrapBit.PICKLE, sprite: 'food_pickle', dx: -36, dy: -18, size: 68 },
      { bit: WrapBit.FRIES, sprite: 'food_fries', dx: -26, dy: 26, size: 66 },
      { bit: WrapBit.TOMATO_ONION, sprite: 'food_tomato_onion', dx: 30, dy: 22, size: 64 },
      { bit: WrapBit.CHEESE, sprite: 'food_cheese', dx: 4, dy: -32, size: 64 },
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
      sg.moveTo(-52, -34 + offsetY)
        .lineTo(46, -18 + offsetY)
        .lineTo(-46, 0 + offsetY)
        .lineTo(48, 18 + offsetY)
        .lineTo(-38, 36 + offsetY)
        .stroke({ color, width: strokeW, alpha: 0.94, cap: 'round', join: 'round' });
      g.addChild(sg);
    };
    if ((wrap.bitmask & WrapBit.MAYO) !== 0) drawZigzagSauce(0xfaf3e0, 0, 9);
    if ((wrap.bitmask & WrapBit.POMEGRANATE) !== 0) drawZigzagSauce(0x881337, 5, 7);
    if ((wrap.bitmask & WrapBit.HARISSA) !== 0) drawZigzagSauce(0xdc2626, -5, 7);

    // Golden sparkle flecks on open wrap when fresh golden ingredients were added!
    if (wrap.freshCount > 0) {
      const spark = new Graphics();
      for (const [sx, sy] of [
        [-44, -44],
        [48, -32],
        [-38, 42],
        [44, 36],
      ] as const) {
        spark.circle(sx, sy, 4).fill({ color: 0xfef08a, alpha: 0.9 });
      }
      g.addChild(spark);
    }

    return g;
  }

  /** Row 3 Right (`X: 568..732, Y: 976..1306`): Big 1-Tap Side-Dish Tray */
  private renderRow3RightSideDishTray(
    state: StageState,
    unlockedSides: SideServeKind[],
  ): void {
    this.sidesLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const tz = WORKBENCH_ZONES.sideTray;

    const frame = new Graphics();
    frame.roundRect(tz.x + 2, tz.y + 5, tz.w, tz.h, 12).fill({ color: 0x160d08, alpha: 0.34 });
    frame
      .roundRect(tz.x, tz.y, tz.w, tz.h, 12)
      .fill({ color: 0x744f2e })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 2.2 });
    frame.roundRect(tz.x + 6, tz.y + 6, tz.w - 12, tz.h - 12, 8).fill({ color: 0x9b7049 });
    this.sidesLayer.addChild(frame);

    if (unlockedSides.length === 0) {
      const card = new Graphics();
      card
        .roundRect(tz.x + 10, tz.y + 12, tz.w - 20, tz.h - 24, 10)
        .fill({ color: CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 1.8 });
      drawDashedRect(card, tz.x + 14, tz.y + 16, tz.w - 28, tz.h - 32, CRAFT_PALETTE.stitchRed, 5, 4, 1.1);
      this.sidesLayer.addChild(card);

      const title = new Text({
        text: '丝滑四步',
        style: { fontFamily: CRAFT_FONT, fontSize: 16, fontWeight: '900', fill: CRAFT_PALETTE.terracottaDark },
      });
      title.anchor.set(0.5);
      title.position.set(tz.x + tz.w / 2, tz.y + 38);

      const guide = new Text({
        text: '① 点空垫铺饼\n② 大陶碗抓料\n③ 上滑卷紧套袋\n④ 轻点飞送!\n\n上方金钮亮起\n顺手一拍\n收黄金鲜料!',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 13,
          fontWeight: '800',
          fill: CRAFT_PALETTE.espresso,
          lineHeight: 24,
        },
      });
      guide.position.set(tz.x + 20, tz.y + 66);
      this.sidesLayer.addChild(title, guide);
      return;
    }

    const wantedSides = new Set<SideServeKind>();
    for (const c of state.customers) {
      if (!c || c.phase !== 'WAITING') continue;
      for (const it of c.items) {
        if (!it.fulfilled && it.kind !== 'wrap') wantedSides.add(it.kind);
      }
    }

    const pad = 10;
    const gap = 8;
    const cols = unlockedSides.length >= 4 ? 2 : 1;
    const rows = Math.ceil(unlockedSides.length / cols);
    const cellW = Math.floor((tz.w - pad * 2 - gap * (cols - 1)) / cols);
    const cellH = Math.floor((tz.h - pad * 2 - gap * (rows - 1)) / rows);

    unlockedSides.forEach((sideKey, idx) => {
      const meta = SIDE_META[sideKey];
      const stock = state.workbench.trays[meta.tray];
      const isEmpty = stock <= 0;
      const isWanted = wantedSides.has(sideKey);
      const isPriority =
        isEmpty && state.priorityRestockTimer > 0 && state.priorityRestockTray === meta.tray;

      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const sx = tz.x + pad + col * (cellW + gap);
      const sy = tz.y + pad + row * (cellH + gap);
      this.bowlCenters.set(meta.tray, { x: sx + cellW / 2, y: sy + cellH / 2 });

      const slot = new Container();
      slot.position.set(sx, sy);

      const sBg = new Graphics();
      sBg
        .roundRect(0, 0, cellW, cellH, 9)
        .fill({
          color: isPriority ? 0x7c4820 : isEmpty ? 0x5c3c24 : isWanted ? 0xfcf2d6 : 0xb58a5e,
          alpha: isEmpty ? 0.85 : 0.95,
        })
        .stroke({
          color: isPriority || (isWanted && !isEmpty) ? 0xf5c542 : CRAFT_PALETTE.espresso,
          width: isPriority || (isWanted && !isEmpty) ? 2.8 : 1.5,
        });
      slot.addChild(sBg);

      const tex = this.atlases.getCraftSprite(meta.sprite);
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5);
        const dim = Math.min(cols === 1 ? 66 : 48, cellH - 36);
        sp.width = dim;
        sp.height = dim;
        sp.position.set(cellW / 2, Math.round((cellH - 22) / 2));
        sp.alpha = isEmpty ? 0.42 : 1;
        slot.addChild(sp);
      }

      const tag = new Graphics();
      tag
        .roundRect(3, cellH - 24, cellW - 6, 20, 5)
        .fill({ color: isPriority ? 0xf5c542 : isEmpty ? 0x7c5333 : CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.1 });
      slot.addChild(tag);

      const lbl = new Text({
        text: isPriority
          ? '⚡赶制中'
          : isEmpty
            ? '点此催单'
            : `${meta.label}${cols === 1 ? ` ×${stock}` : stock}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: cols === 1 ? 13 : 11,
          fontWeight: '900',
          fill: isPriority ? 0x2b1708 : isEmpty ? 0xf4e6d2 : CRAFT_PALETTE.espresso,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(cellW / 2, cellH - 14);
      if (lbl.width > cellW - 10) lbl.scale.set((cellW - 10) / lbl.width);
      slot.addChild(lbl);

      slot.eventMode = 'static';
      slot.cursor = 'pointer';
      slot.on('pointerdown', () => {
        this.callbacks.onAutoServeSide(sideKey);
      });

      this.sidesLayer.addChild(slot);
    });
  }
}
