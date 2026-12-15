import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { GameCatalog } from '@data/loader';
import { TRAY_MAX } from '@sim/StationFSM';
import { computeActiveWorkbenchScope, type SideServeKind } from '@sim/WorkbenchVisibility';
import { findMatchingCustomerSlots } from '@sim/WrapAssembly';
import {
  WrapBit,
  type OldManDuty,
  type StageState,
  type UpgradeModifiers,
  type WorkbenchTrays,
  type WrapState,
} from '@sim/types';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftNineSlice,
  drawDashedRect,
  fitTextWidth,
} from '@ui/CraftComponents';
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
  onPullGrill: () => void;
  onFeedOldMan: (slotIndex: -1 | 0 | 1) => void;
  onCycleOldManDuty: () => void;
  onTriggerNearThumbBoost: () => void;
  onDragStartItem: (payload: DragPayload, globalX: number, globalY: number) => void;
}

const SOLID_BOWL_META: Partial<
  Record<keyof WorkbenchTrays, { label: string; sprite: string; bowlPrefix: string; tabooMod?: string }>
> = {
  meat: { label: '烤肉', sprite: 'food_meat', bowlPrefix: 'meat' },
  pickle: { label: '黄瓜', sprite: 'food_pickle', bowlPrefix: 'pickle', tabooMod: 'MOD_NO_PICKLE' },
  fries: { label: '薯条', sprite: 'food_fries', bowlPrefix: 'fries' },
  tomatoOnion: { label: '蔬丁', sprite: 'food_tomato_onion', bowlPrefix: 'veg' },
  cheese: { label: '芝士', sprite: 'food_cheese', bowlPrefix: 'cheese' },
};

const DUTY_SHORT_LABEL: Record<OldManDuty, string> = {
  FRY_PREP: '切炸岗',
  SPIT_SOUP: '烤肉汤饮岗',
  HALL_GUARD: '大堂防盗岗',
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

    // Inspect Grill G status & Brass Sear Dial needle angle for the dedicated [压烤铁板槽]
    let grillProgress = -1;
    let grillState: 'IDLE' | 'PROCESSING' | 'READY' | 'OVERCOOK_WARN' | 'BURNED' = 'IDLE';
    let grillNeedleDeg = -72;
    let hasGrillStation = false;
    for (const s of state.stations.values()) {
      if (s.type === 'GRILL') {
        hasGrillStation = true;
        if (s.state === 'PROCESSING') {
          grillState = 'PROCESSING';
          grillProgress = Math.round(s.progress * 10);
          grillNeedleDeg = -72 + s.progress * 48;
        } else if (s.state === 'READY') {
          grillState = 'READY';
          grillProgress = 10;
          const win = this.mods.grillSlots >= 2 ? 5.5 : 2.6;
          grillNeedleDeg = -20 + Math.min(1, s.overcookTimer / Math.max(0.5, win)) * 44;
        } else if (s.state === 'OVERCOOK_WARN') {
          grillState = 'OVERCOOK_WARN';
          grillProgress = 10;
          const win = this.mods.grillSlots >= 2 ? 5.5 : 2.6;
          grillNeedleDeg = 28 + Math.min(1, (s.overcookTimer - win) / 3.2) * 44;
        } else if (s.state === 'BURNED_ON_FIRE' || s.onFire) {
          grillState = 'BURNED';
          grillNeedleDeg = 76;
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
        ? `${wb.stagingSlots[0].id}:${wb.stagingSlots[0].grilled ? 1 : 0}:${wb.stagingSlots[0].goldenCrisp ? 1 : 0}:${wb.stagingSlots[0].freshCount}`
        : '-',
      wb.stagingSlots[1] ? `${wb.stagingSlots[1].id}` : '-',
      hasMatchTarget,
      oldManBuffed,
      state.oldManDuty,
      Math.round(state.hearthHeat / 4),
      state.hearthFeverTimer > 0 ? Math.ceil(state.hearthFeverTimer) : 0,
      promptSig,
      grillState,
      grillProgress,
      Math.round(grillNeedleDeg / 6),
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
      grillState,
      grillNeedleDeg,
      anyCustomerWantsGrill,
    );
    this.renderRow3LeftFlatbreadAndCrispyCradle(state);
    this.renderRow3CenterHeroWrapMat(state, activeMatch.bestServeSlot !== null);
    this.renderRow3RightSideDishTray(state, scope.sideTrays);
  }

  /** Near-Thumb Hearth Heat Gauge + Single 204×44pt Big Action Pill (`Y: 620..716`) */
  private renderNearThumbHearthBeam(state: StageState): void {
    this.hearthBeamLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    // 1. Left Carved Walnut & Ember Hearth Heat Gauge (`X: 16..316, Y: 628..708`)
    const gz = WORKBENCH_ZONES.hearthGauge;
    const isFever = state.hearthFeverTimer > 0;
    const heatRatio = Math.max(0, Math.min(1, state.hearthHeat / 100));

    const plaque = createCraftNineSlice('ui_walnut_plaque', gz.w, gz.h, 0.22);
    if (plaque) {
      plaque.position.set(gz.x, gz.y);
      if (isFever) plaque.tint = 0xffd7a8;
      this.hearthBeamLayer.addChild(plaque);
    }

    const gauge = new Graphics();
    if (!plaque) {
      gauge
        .roundRect(gz.x, gz.y, gz.w, gz.h, 12)
        .fill({ color: isFever ? 0x7c2d12 : 0x2d1a0f })
        .stroke({ color: isFever ? 0xfde047 : 0xb5894d, width: isFever ? 3 : 2.2 });
    } else if (isFever) {
      gauge.roundRect(gz.x + 2, gz.y + 2, gz.w - 4, gz.h - 4, 10).stroke({ color: 0xfde047, width: 3 });
    }
    // Inner ember track
    const barX = gz.x + 16;
    const barY = gz.y + 44;
    const barW = gz.w - 32;
    const barH = 21;
    gauge
      .roundRect(barX, barY, barW, barH, 8)
      .fill({ color: 0x1a0e07 })
      .stroke({ color: 0x8f6b47, width: 1.4 });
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
    gTitle.position.set(gz.x + 18, gz.y + 14);
    fitTextWidth(gTitle, gz.w - 36);
    this.hearthBeamLayer.addChild(gTitle);

    // 2. Right Oversized 204×44pt Unified Near-Thumb Kitchen Boost Button (`X: 326..734, Y: 624..712`)
    const az = WORKBENCH_ZONES.nearThumbAction;
    const prompt = state.nearThumbPrompt;
    const btn = new Container();
    btn.position.set(az.x, az.y);

    if (prompt) {
      const pulse = Math.floor(this.pulseClock * 4) % 2 === 0;
      const sliceKey =
        prompt.kind === 'EXTINGUISH' || prompt.kind === 'WHACK_THIEF'
          ? 'ui_btn_terracotta'
          : prompt.kind === 'GOLDEN_SIZZLE'
            ? 'ui_btn_cork'
            : 'ui_btn_terracotta';
      const slice = createCraftNineSlice(sliceKey, az.w, az.h, 0.2);
      const textCol = prompt.kind === 'GOLDEN_SIZZLE' ? 0x2b1708 : 0xfef9c3;

      if (slice) {
        if (prompt.kind === 'EXTINGUISH' || prompt.kind === 'WHACK_THIEF') {
          slice.tint = pulse ? 0xffcfc2 : 0xe8a696;
        } else if (prompt.kind === 'GOLDEN_SIZZLE') {
          slice.tint = pulse ? 0xffe48c : 0xf5cc68;
        } else {
          slice.tint = pulse ? 0xa3d49c : 0x87bd80;
        }
        btn.addChild(slice);
        const halo = new Graphics();
        halo
          .roundRect(2, 2, az.w - 4, az.h - 4, 14)
          .stroke({ color: 0xfef08a, width: pulse ? 3.2 : 2.0 });
        btn.addChild(halo);
      } else {
        const bg = new Graphics();
        bg.roundRect(0, 0, az.w, az.h, 14)
          .fill({ color: prompt.kind === 'GOLDEN_SIZZLE' ? 0xeab308 : 0xb91c1c })
          .stroke({ color: 0xfef08a, width: 3 });
        btn.addChild(bg);
      }

      const mainTxt = new Text({
        text: prompt.label,
        style: { fontFamily: CRAFT_FONT, fontSize: 21, fontWeight: '900', fill: textCol },
      });
      mainTxt.anchor.set(0.5);
      mainTxt.position.set(az.w / 2, 31);
      fitTextWidth(mainTxt, az.w - 34);

      const subTxt = new Text({
        text: prompt.sublabel,
        style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '800', fill: textCol, wordWrap: false },
      });
      subTxt.anchor.set(0.5);
      subTxt.position.set(az.w / 2, 60);
      fitTextWidth(subTxt, az.w - 34);
      btn.addChild(mainTxt, subTxt);

      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      btn.on('pointerdown', (ev) => {
        ev.stopPropagation();
        this.callbacks.onTriggerNearThumbBoost();
      });
    } else {
      const idlePlaque = createCraftNineSlice('ui_walnut_plaque', az.w, az.h - 8, 0.22);
      if (idlePlaque) {
        idlePlaque.y = 4;
        btn.addChild(idlePlaque);
      } else {
        const bg = new Graphics();
        bg.roundRect(0, 4, az.w, az.h - 8, 12)
          .fill({ color: 0x352013, alpha: 0.92 })
          .stroke({ color: 0x7a5535, width: 1.8 });
        btn.addChild(bg);
      }

      const dutyHint = DUTY_SHORT_LABEL[state.oldManDuty];
      const idleTxt = new Text({
        text: `红帽老头[${dutyHint}]待命 · 盯紧料碗与黄铜火候盘`,
        style: { fontFamily: CRAFT_FONT, fontSize: 14, fontWeight: '800', fill: 0xe6d2b5 },
      });
      idleTxt.anchor.set(0.5);
      idleTxt.position.set(az.w / 2, az.h / 2);
      fitTextWidth(idleTxt, az.w - 34);
      btn.addChild(idleTxt);
    }

    this.hearthBeamLayer.addChild(btn);
  }

  /** Row 1 (`Y: 720..850`): 2..5 Real Top-Down 3-State Terracotta Bowls (Full / Half / Empty Clay + Refill Hangtag!) */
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
    const centerY = bz.y + 56;

    solidKeys.forEach((key, idx) => {
      const meta = SOLID_BOWL_META[key];
      if (!meta) return;
      const cx = startX + idx * slotW + Math.round(slotW / 2);
      this.bowlCenters.set(key, { x: cx, y: centerY });

      const stock = state.workbench.trays[key];
      const maxStock = Math.max(1, TRAY_MAX[key]);
      const freshStock = state.workbench.freshTrays[key];
      const isEmpty = stock <= 0;
      const isGoldenFresh = !isEmpty && freshStock > 0;
      const isTaboo = Boolean(meta.tabooMod && tabooSet.has(meta.tabooMod));
      const isFlashing = this.flashTray === key;
      const isPriority =
        isEmpty && state.priorityRestockTimer > 0 && state.priorityRestockTray === key;

      const bowl = new Container();
      bowl.position.set(cx, centerY);
      bowl.eventMode = 'static';
      bowl.cursor = 'pointer';
      bowl.on('pointerdown', () => this.callbacks.onTapTray(key));

      const dim = Math.min(110, Math.round(slotW * 0.78));
      const r = Math.round(dim * 0.48);

      // Soft warm shadow & status aura (Golden fresh rim / Crimson taboo / Alert flash)
      const g = new Graphics();
      g.ellipse(2, 12, r + 4, r * 0.72).fill({ color: 0x160d08, alpha: 0.34 });
      if (isGoldenFresh) {
        g.circle(0, -2, r + 6).fill({ color: 0xf5c542, alpha: 0.28 }).stroke({ color: 0xfacc15, width: 3 });
      } else if (isTaboo) {
        g.circle(0, -2, r + 6).stroke({ color: 0xef4444, width: 4 });
      } else if (isFlashing || isEmpty) {
        g.circle(0, -2, r + 5).stroke({ color: isPriority ? 0xf5c542 : 0xb91c1c, width: 3, alpha: 0.9 });
      }
      bowl.addChild(g);

      // V6 Genuine 3-State Top-Down Terracotta Bowl Sprite (`full` / `half` / `empty_clay`)!
      const spriteKey = isEmpty
        ? 'bowl_empty_clay'
        : stock / maxStock >= 0.55
          ? `bowl_${meta.bowlPrefix}_full`
          : `bowl_${meta.bowlPrefix}_half`;
      const bowlTex =
        this.atlases.getCraftSprite(spriteKey) ?? this.atlases.getCraftSprite(meta.sprite);
      if (bowlTex) {
        const sp = new Sprite(bowlTex);
        sp.anchor.set(0.5);
        sp.width = dim;
        sp.height = dim;
        sp.position.set(0, -3);
        bowl.addChild(sp);
      }

      if (isEmpty) {
        // Swinging Kraft Refill Hangtag (`ui_tag_refill`) anchored across empty clay bowl!
        const tagHolder = new Container();
        tagHolder.position.set(0, 6);
        tagHolder.rotation = -0.09;
        const tagTex = this.atlases.getCraftSprite('ui_tag_refill');
        if (tagTex) {
          const tsp = new Sprite(tagTex);
          tsp.anchor.set(0.5);
          tsp.width = Math.min(slotW - 14, 108);
          tsp.height = 44;
          tagHolder.addChild(tsp);
        } else {
          const fallbackTag = new Graphics();
          fallbackTag
            .roundRect(-48, -18, 96, 36, 6)
            .fill({ color: CRAFT_PALETTE.kraft })
            .stroke({ color: 0xb91c1c, width: 2 });
          tagHolder.addChild(fallbackTag);
        }
        const emptyLabel =
          key === 'meat' ? '削肉补料!' : isPriority ? '老头赶补中' : '点此补料!';
        const tTxt = new Text({
          text: emptyLabel,
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: 13,
            fontWeight: '900',
            fill: isPriority ? 0x7c2d12 : 0x991b1b,
          },
        });
        tTxt.anchor.set(0.5);
        tTxt.position.set(5, 0);
        fitTextWidth(tTxt, Math.min(slotW - 30, 82));
        tagHolder.addChild(tTxt);
        bowl.addChild(tagHolder);
      }

      // Crisp stitched count tag underneath bowl (`烤肉 ×6` / `鲜烤肉 ×6` / `芝士 0`)
      const pillText = isEmpty
        ? `${meta.label} 见底`
        : isGoldenFresh
          ? `鲜${meta.label} ×${stock}`
          : `${meta.label} ×${stock}`;
      const pillW = Math.max(82, Math.min(slotW - 8, pillText.length * 14 + 18));
      const pillY = r - 6;
      const pill = new Graphics();
      pill
        .roundRect(-pillW / 2, pillY, pillW, 25, 7)
        .fill({
          color: isEmpty ? 0x991b1b : isGoldenFresh ? 0xf6c945 : CRAFT_PALETTE.linen,
        })
        .stroke({
          color: isEmpty ? 0xfef08a : isGoldenFresh ? 0x7c2d12 : CRAFT_PALETTE.espresso,
          width: 1.8,
        });
      bowl.addChild(pill);

      const lbl = new Text({
        text: pillText,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 13,
          fontWeight: '900',
          fill: isEmpty ? 0xfef9c3 : isGoldenFresh ? 0x3b1708 : CRAFT_PALETTE.espresso,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(0, pillY + 12.5);
      fitTextWidth(lbl, pillW - 10);
      bowl.addChild(lbl);

      this.shelfLayer.addChild(bowl);
    });
  }

  /** Row 2 (`Y: 856..968`): Left Peeking Old Man (Duty Switcher + Mistake Feeder) + Center Wooden Sauce Caddy + Right Cast-Iron Panini Press & Brass Sear Dial */
  private renderRow2OldManSaucesAndGrill(
    state: StageState,
    sauceKeys: SauceTrayKey[],
    tabooSet: ReadonlySet<string>,
    hasGrillStation: boolean,
    grillState: 'IDLE' | 'PROCESSING' | 'READY' | 'OVERCOOK_WARN' | 'BURNED',
    grillNeedleDeg: number,
    anyCustomerWantsGrill: boolean,
  ): void {
    this.row2Layer.removeChildren().forEach((c) => c.destroy({ children: true }));

    // 1. Left Peeking Red-Fez Old Man (`X: 18..182, Y: 856..968`): tap to switch Duty Post (or feed burned wrap)!
    const oz = WORKBENCH_ZONES.oldManPocket;
    const isBuffed = state.actors.AI_OR_P2.speedBuffTimer > 0;
    const hasBurnedWrap = Boolean(
      state.workbench.activeWrap?.burned ||
        state.workbench.stagingSlots[0]?.burned ||
        state.workbench.stagingSlots[1]?.burned,
    );
    const oldManBox = new Container();
    oldManBox.position.set(oz.x, oz.y);
    oldManBox.eventMode = 'static';
    oldManBox.cursor = 'pointer';
    oldManBox.on('pointerdown', () => {
      if (state.workbench.activeWrap?.burned) {
        this.callbacks.onFeedOldMan(-1);
      } else if (state.workbench.stagingSlots[0]?.burned) {
        this.callbacks.onFeedOldMan(0);
      } else if (state.workbench.stagingSlots[1]?.burned) {
        this.callbacks.onFeedOldMan(1);
      } else {
        this.callbacks.onCycleOldManDuty();
      }
    });

    const omSlice = createCraftNineSlice('ui_btn_cork', oz.w, oz.h, 0.22);
    if (omSlice) {
      if (isBuffed) omSlice.tint = 0xffdf8a;
      else if (hasBurnedWrap) omSlice.tint = 0xf0b5a4;
      oldManBox.addChild(omSlice);
    } else {
      const omBg = new Graphics();
      omBg
        .roundRect(0, 0, oz.w, oz.h, 12)
        .fill({ color: isBuffed ? 0xb45309 : 0x5c3c24, alpha: 0.92 })
        .stroke({ color: isBuffed ? 0xfde047 : CRAFT_PALETTE.espresso, width: 2.2 });
      oldManBox.addChild(omBg);
    }

    const omTex =
      this.atlases.getCraftSprite('portrait_oldman') ?? this.atlases.getCraftSprite('char_oldman_idle');
    if (omTex) {
      const sp = new Sprite(omTex);
      sp.anchor.set(0.5);
      sp.width = 66;
      sp.height = 66;
      sp.position.set(oz.w / 2, 41);
      oldManBox.addChild(sp);
    }

    const omTag = new Graphics();
    omTag
      .roundRect(8, oz.h - 32, oz.w - 16, 25, 6)
      .fill({ color: isBuffed ? 0xfacc15 : hasBurnedWrap ? 0xb91c1c : CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
    oldManBox.addChild(omTag);

    const omLbl = new Text({
      text: isBuffed
        ? `旋风暴击 ${Math.ceil(state.actors.AI_OR_P2.speedBuffTimer)}s`
        : hasBurnedWrap
          ? '点此喂焦糊饼'
          : `${DUTY_SHORT_LABEL[state.oldManDuty]} ↻`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 12,
        fontWeight: '900',
        fill: hasBurnedWrap ? 0xfef9c3 : CRAFT_PALETTE.espresso,
      },
    });
    omLbl.anchor.set(0.5);
    omLbl.position.set(oz.w / 2, oz.h - 19.5);
    fitTextWidth(omLbl, oz.w - 22);
    oldManBox.addChild(omLbl);
    this.row2Layer.addChild(oldManBox);

    // 2. Center Dovetail Walnut 3-Slot Wooden Sauce Caddy (`X: 192..558, Y: 856..968`)
    const scz = WORKBENCH_ZONES.sauceCaddy;
    const caddyTex = this.atlases.getCraftSprite('ui_sauce_caddy');
    if (caddyTex) {
      const csp = new Sprite(caddyTex);
      csp.anchor.set(0, 0);
      csp.position.set(scz.x, scz.y + 8);
      csp.width = scz.w;
      csp.height = scz.h - 8;
      this.row2Layer.addChild(csp);
    } else {
      const caddyBg = new Graphics();
      caddyBg
        .roundRect(scz.x, scz.y, scz.w, scz.h, 12)
        .fill({ color: 0x734b2b, alpha: 0.72 })
        .stroke({ color: 0x4b2f1c, width: 2 });
      this.row2Layer.addChild(caddyBg);
    }

    if (sauceKeys.length > 0) {
      const bStep = Math.floor(scz.w / sauceKeys.length);
      sauceKeys.forEach((sKey, idx) => {
        const meta = SAUCE_BOTTLE_META[sKey];
        const cx = scz.x + idx * bStep + Math.round(bStep / 2);
        const cy = scz.y + scz.h / 2;
        this.bowlCenters.set(sKey, { x: cx, y: cy });

        const stock = state.workbench.trays[sKey];
        const isInfinite = sKey === 'pomegranate' && this.mods.pomegranateInfinite;
        const isEmpty = !isInfinite && stock <= 0;
        const freshStock = state.workbench.freshTrays[sKey];
        const isGolden = !isEmpty && (freshStock > 0 || isInfinite);
        const isTaboo = Boolean(meta.tabooMod && tabooSet.has(meta.tabooMod));

        const bottle = new Container();
        bottle.position.set(cx, cy);
        bottle.eventMode = 'static';
        bottle.cursor = 'pointer';

        if (isTaboo || isEmpty) {
          const alertRing = new Graphics();
          alertRing
            .roundRect(-48, -48, 96, 96, 10)
            .fill({ color: isTaboo ? 0x7f1d1d : 0x5c1d1d, alpha: 0.48 })
            .stroke({ color: 0xef4444, width: 2.8 });
          bottle.addChild(alertRing);
        }

        const bTex = this.atlases.getCraftSprite(meta.sprite);
        if (bTex) {
          const sp = new Sprite(bTex);
          sp.anchor.set(0.5);
          const ratio = bTex.width / Math.max(1, bTex.height);
          sp.height = 74;
          sp.width = Math.round(74 * ratio);
          sp.position.set(0, -14);
          sp.alpha = isEmpty ? 0.45 : 1;
          bottle.addChild(sp);
        }

        const tagW = Math.min(102, bStep - 10);
        const tagBg = new Graphics();
        tagBg
          .roundRect(-tagW / 2, 24, tagW, 23, 6)
          .fill({ color: isEmpty ? 0x991b1b : isGolden ? 0xf6c945 : CRAFT_PALETTE.linen })
          .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
        bottle.addChild(tagBg);

        const pillText = isEmpty
          ? `${meta.label} 补酱!`
          : isInfinite
            ? `${meta.label} ∞`
            : `${meta.label} ×${stock}`;
        const lbl = new Text({
          text: pillText,
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: 12,
            fontWeight: '900',
            fill: isEmpty ? 0xfef9c3 : CRAFT_PALETTE.espresso,
          },
        });
        lbl.anchor.set(0.5);
        lbl.position.set(0, 35.5);
        fitTextWidth(lbl, tagW - 10);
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

    // 3. Right Cast-Iron Panini Press & V6 Live Brass Sear Dial (`X: 568..732, Y: 856..968`)
    const grz = WORKBENCH_ZONES.grillButton;
    const grillBox = new Container();
    grillBox.position.set(grz.x, grz.y);

    const activeWrap = state.workbench.activeWrap;
    const isActiveSear =
      grillState === 'PROCESSING' || grillState === 'READY' || grillState === 'OVERCOOK_WARN';
    const canSendGrill = Boolean(
      hasGrillStation &&
        !isActiveSear &&
        activeWrap &&
        activeWrap.bitmask !== 0 &&
        !activeWrap.grilled &&
        !activeWrap.burned,
    );
    const shouldGlow =
      (canSendGrill && anyCustomerWantsGrill) ||
      grillState === 'READY' ||
      grillState === 'OVERCOOK_WARN';

    const gPlaque = createCraftNineSlice('ui_walnut_plaque', grz.w, grz.h, 0.2);
    if (gPlaque) {
      if (!hasGrillStation) gPlaque.alpha = 0.55;
      else if (grillState === 'READY') gPlaque.tint = 0xffe4a0;
      else if (grillState === 'OVERCOOK_WARN') gPlaque.tint = 0xffa899;
      grillBox.addChild(gPlaque);
    } else {
      const gBg = new Graphics();
      gBg
        .roundRect(0, 0, grz.w, grz.h, 12)
        .fill({ color: 0x3b2d26, alpha: hasGrillStation ? 0.95 : 0.6 })
        .stroke({ color: shouldGlow ? 0xfde047 : CRAFT_PALETTE.kraftEdge, width: 2.5 });
      grillBox.addChild(gBg);
    }

    if (shouldGlow) {
      const ring = new Graphics();
      ring
        .roundRect(1, 1, grz.w - 2, grz.h - 2, 12)
        .stroke({ color: grillState === 'OVERCOOK_WARN' ? 0xef4444 : 0xfacc15, width: 3.4 });
      grillBox.addChild(ring);
    }

    const grillTex = this.atlases.getCraftSprite(isActiveSear ? 'st_grill_searing' : 'st_grill');
    if (grillTex) {
      const sp = new Sprite(grillTex);
      sp.anchor.set(0.5);
      const gDim = isActiveSear ? 66 : 70;
      const ratio = grillTex.width / Math.max(1, grillTex.height);
      sp.width = gDim;
      sp.height = Math.round(gDim / ratio);
      sp.position.set(hasGrillStation ? 46 : grz.w / 2, 42);
      sp.alpha = hasGrillStation ? 1 : 0.35;
      grillBox.addChild(sp);
    }

    // Live Brass Sear Dial (`ui_brass_dial`) mounted right beside the cast-iron press!
    const dialTex = hasGrillStation ? this.atlases.getCraftSprite('ui_brass_dial') : null;
    if (dialTex) {
      const dial = new Container();
      dial.position.set(120, 42);
      const dsp = new Sprite(dialTex);
      dsp.anchor.set(0.5);
      dsp.width = 62;
      dsp.height = 62;
      dsp.alpha = isActiveSear ? 1 : 0.62;
      dial.addChild(dsp);

      // Rotating matte espresso & terracotta brass needle!
      const rad = ((grillNeedleDeg - 90) * Math.PI) / 180;
      const needle = new Graphics();
      needle
        .moveTo(0, 0)
        .lineTo(Math.cos(rad) * 21, Math.sin(rad) * 21)
        .stroke({ color: 0x2b1708, width: 3.2, cap: 'round' });
      needle.circle(0, 0, 4).fill({ color: 0xba5a3c }).stroke({ color: 0x2b1708, width: 1.2 });
      dial.addChild(needle);
      grillBox.addChild(dial);
    }

    const gTag = new Graphics();
    gTag
      .roundRect(8, grz.h - 32, grz.w - 16, 25, 6)
      .fill({
        color:
          grillState === 'OVERCOOK_WARN'
            ? 0xb91c1c
            : grillState === 'READY'
              ? 0xfacc15
              : shouldGlow
                ? 0xf6c945
                : CRAFT_PALETTE.linen,
      })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
    grillBox.addChild(gTag);

    const gLbl = new Text({
      text: !hasGrillStation
        ? '本关无压烤'
        : grillState === 'READY'
          ? '黄金焦脆 · 速取!'
          : grillState === 'OVERCOOK_WARN'
            ? '冒烟快糊 · 速取!'
            : grillState === 'PROCESSING'
              ? '压烤升温中…'
              : shouldGlow
                ? '点此压烤焦香!'
                : '压烤铁板槽',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 12,
        fontWeight: '900',
        fill: grillState === 'OVERCOOK_WARN' ? 0xfef9c3 : CRAFT_PALETTE.espresso,
      },
    });
    gLbl.anchor.set(0.5);
    gLbl.position.set(grz.w / 2, grz.h - 19.5);
    fitTextWidth(gLbl, grz.w - 22);
    grillBox.addChild(gLbl);

    if (hasGrillStation) {
      grillBox.eventMode = 'static';
      grillBox.cursor = 'pointer';
      grillBox.on('pointerdown', () => {
        if (isActiveSear) {
          this.callbacks.onPullGrill();
        } else {
          this.callbacks.onSendToGrill(-1);
        }
      });
    }
    this.row2Layer.addChild(grillBox);
  }

  /** Row 3 Left (`X: 18..182, Y: 976..1306`): Blistered Flatbread Stack + Crispy Grilled Return Cradle */
  private renderRow3LeftFlatbreadAndCrispyCradle(state: StageState): void {
    this.leftRow3Layer.removeChildren().forEach((c) => c.destroy({ children: true }));

    // 1. Blistered Flatbread Paddle (`X: 18..182, Y: 976..1138`, 82×81 CSS pt!)
    const fz = WORKBENCH_ZONES.flatbreadBoard;
    const needsFlatbread = !state.workbench.activeWrap;
    this.bowlCenters.set('tortilla', { x: fz.x + fz.w / 2, y: fz.y + fz.h / 2 });

    const pitaBoard = new Container();
    pitaBoard.position.set(fz.x, fz.y);
    pitaBoard.eventMode = 'static';
    pitaBoard.cursor = 'pointer';
    pitaBoard.on('pointerdown', () => this.callbacks.onTapMat());

    const paddleTex = this.atlases.getCraftSprite('prop_flatbread_board');
    if (paddleTex) {
      const sh = new Graphics();
      sh.ellipse(fz.w / 2 + 2, 74, 70, 48).fill({ color: 0x160d08, alpha: 0.32 });
      if (needsFlatbread) {
        sh.roundRect(2, 2, fz.w - 4, fz.h - 4, 14).stroke({ color: 0xf5c542, width: 3.2, alpha: 0.9 });
      }
      pitaBoard.addChild(sh);
      const psp = new Sprite(paddleTex);
      psp.anchor.set(0.5);
      const pr = paddleTex.width / Math.max(1, paddleTex.height);
      psp.width = 148;
      psp.height = Math.round(148 / pr);
      psp.position.set(fz.w / 2, 66);
      pitaBoard.addChild(psp);
    } else {
      const boardG = new Graphics();
      boardG
        .roundRect(0, 0, fz.w, fz.h, 12)
        .fill({ color: 0xb68857 })
        .stroke({ color: needsFlatbread ? 0xf5c542 : CRAFT_PALETTE.espresso, width: 2.5 });
      pitaBoard.addChild(boardG);
      const pitaTex = this.atlases.getCraftSprite('food_tortilla');
      if (pitaTex) {
        const sp = new Sprite(pitaTex);
        sp.anchor.set(0.5);
        sp.width = 96;
        sp.height = 96;
        sp.position.set(fz.w / 2, 64);
        pitaBoard.addChild(sp);
      }
    }

    const pTag = new Graphics();
    pTag
      .roundRect(10, fz.h - 36, fz.w - 20, 28, 7)
      .fill({ color: needsFlatbread ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 1.6 });
    pitaBoard.addChild(pTag);

    const tortillaCount = state.workbench.trays.tortilla;
    const pLbl = new Text({
      text: tortillaCount >= 99 ? '拍面饼 ∞' : `拍面饼 ×${tortillaCount}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 14,
        fontWeight: '900',
        fill: needsFlatbread ? 0xfbf7ee : CRAFT_PALETTE.espresso,
      },
    });
    pLbl.anchor.set(0.5);
    pLbl.position.set(fz.w / 2, fz.h - 22);
    fitTextWidth(pLbl, fz.w - 28);
    pitaBoard.addChild(pLbl);
    this.leftRow3Layer.addChild(pitaBoard);

    // 2. Carved Wooden Crispy Grilled Return Tray (`X: 18..182, Y: 1146..1306`, 82×80 CSS pt — 1-Tap Instant Serve!)
    const sz = WORKBENCH_ZONES.stagingCradles;
    const wb = state.workbench;
    const activeSlotIdx: 0 | 1 | null = wb.stagingSlots[0] ? 0 : wb.stagingSlots[1] ? 1 : null;
    const readyWrap = activeSlotIdx !== null ? wb.stagingSlots[activeSlotIdx] : null;
    const countReady = (wb.stagingSlots[0] ? 1 : 0) + (wb.stagingSlots[1] ? 1 : 0);

    const cradle = new Container();
    cradle.position.set(sz.x, sz.y);

    const trayTex = this.atlases.getCraftSprite('ui_wood_tray_divided');
    if (trayTex) {
      const sh = new Graphics();
      sh.roundRect(3, 6, sz.w - 2, sz.h - 2, 12).fill({ color: 0x160d08, alpha: 0.36 });
      cradle.addChild(sh);
      const tsp = new Sprite(trayTex);
      tsp.anchor.set(0, 0);
      tsp.position.set(0, 0);
      tsp.width = sz.w;
      tsp.height = sz.h;
      if (readyWrap) tsp.tint = readyWrap.burned ? 0xd99b93 : 0xfff0c4;
      cradle.addChild(tsp);
      if (readyWrap) {
        const ring = new Graphics();
        ring
          .roundRect(1, 1, sz.w - 2, sz.h - 2, 12)
          .stroke({ color: readyWrap.burned ? 0xef4444 : 0xfacc15, width: 3.2 });
        cradle.addChild(ring);
      }
    } else {
      const cBg = new Graphics();
      cBg
        .roundRect(0, 0, sz.w, sz.h, 12)
        .fill({ color: readyWrap ? 0x4d7343 : 0x744f2e, alpha: 0.94 })
        .stroke({ color: readyWrap ? 0xfde047 : CRAFT_PALETTE.espresso, width: 2.2 });
      cradle.addChild(cBg);
    }

    if (readyWrap && activeSlotIdx !== null) {
      const wTex = this.atlases.getCraftSprite('food_wrap_sleeved');
      if (wTex) {
        const sp = new Sprite(wTex);
        sp.anchor.set(0.5);
        sp.width = 92;
        sp.height = 92;
        sp.position.set(sz.w / 2, 62);
        if (readyWrap.burned) sp.tint = 0x453b36;
        else sp.tint = readyWrap.goldenCrisp ? 0xffe49c : 0xf2cfa0;
        cradle.addChild(sp);
      }

      const tag = new Graphics();
      tag
        .roundRect(10, sz.h - 38, sz.w - 20, 28, 7)
        .fill({ color: readyWrap.burned ? 0xb91c1c : readyWrap.goldenCrisp ? 0xfacc15 : CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
      cradle.addChild(tag);

      const lbl = new Text({
        text: readyWrap.burned
          ? '烤糊·喂老头'
          : readyWrap.goldenCrisp
            ? '金脆+35% 飞送!'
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
      fitTextWidth(lbl, sz.w - 26);
      cradle.addChild(lbl);

      cradle.eventMode = 'static';
      cradle.cursor = 'pointer';
      const src = activeSlotIdx === 0 ? 'staging0' : 'staging1';
      cradle.on('pointerdown', () => {
        if (readyWrap.burned) this.callbacks.onFeedOldMan(activeSlotIdx);
        else this.callbacks.onAutoServeWrap(src);
      });
    } else {
      const lbl = new Text({
        text: '焦香出炉盘\n(压烤出锅落此)',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 12,
          fontWeight: '900',
          fill: 0xf4e6d2,
          align: 'center',
          lineHeight: 19,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(sz.w / 2, sz.h / 2);
      cradle.addChild(lbl);
    }

    this.leftRow3Layer.addChild(cradle);
  }

  /** Row 3 Center (`X: 192..558, Y: 976..1306`, 183×165 CSS pt!): V6 Crinkled Parchment & Folded Linen Hero Wrap Mat */
  private renderRow3CenterHeroWrapMat(state: StageState, hasMatchingCustomer: boolean): void {
    this.wrapMatLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const mz = WORKBENCH_ZONES.linenMat;
    const mat = new Container();
    mat.position.set(mz.x, mz.y);

    const wrap = state.workbench.activeWrap;
    const isFever = state.hearthFeverTimer > 0;

    const parchmentTex = this.atlases.getCraftSprite('ui_parchment_mat');
    if (parchmentTex) {
      const sh = new Graphics();
      sh.roundRect(6, 10, mz.w - 8, mz.h - 8, 16).fill({ color: 0x160d08, alpha: 0.36 });
      mat.addChild(sh);
      const psp = new Sprite(parchmentTex);
      psp.anchor.set(0, 0);
      psp.position.set(0, 0);
      psp.width = mz.w;
      psp.height = mz.h;
      if (isFever) psp.tint = 0xfff0c8;
      mat.addChild(psp);
      if (isFever) {
        const ring = new Graphics();
        ring.roundRect(4, 4, mz.w - 8, mz.h - 8, 14).stroke({ color: 0xfacc15, width: 3.5 });
        mat.addChild(ring);
      }
    } else {
      const matBg = new Graphics();
      matBg
        .roundRect(0, 0, mz.w, mz.h, 16)
        .fill({ color: CRAFT_PALETTE.linen, alpha: 0.96 })
        .stroke({ color: isFever ? 0xf5c542 : CRAFT_PALETTE.kraftEdge, width: 2.5 });
      mat.addChild(matBg);
    }

    if (!wrap) {
      const hintCircle = new Graphics();
      hintCircle
        .circle(mz.w / 2, mz.h / 2 - 10, 82)
        .fill({ color: 0xfbf5e6, alpha: 0.72 })
        .stroke({ color: CRAFT_PALETTE.terracotta, width: 2.6, alpha: 0.85 });
      mat.addChild(hintCircle);

      const emptyTxt = new Text({
        text: '轻点铺面饼\n开始搓卷!',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 23,
          fontWeight: '900',
          fill: CRAFT_PALETTE.espresso,
          align: 'center',
          lineHeight: 33,
        },
      });
      emptyTxt.anchor.set(0.5);
      emptyTxt.position.set(mz.w / 2, mz.h / 2 - 10);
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
        .stroke({ color: CRAFT_PALETTE.terracottaDark, width: 4.5, alpha: 0.92, cap: 'round' });
      arrow
        .poly([mz.w - 43, 120, mz.w - 25, 120, mz.w - 34, 98])
        .fill({ color: CRAFT_PALETTE.terracottaDark, alpha: 0.95 });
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

    // Bottom tactile stitched fabric CTA inside hero mat
    const isReadyWrap = wrap.rolled && !wrap.burned;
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
    const ctaW = mz.w - 36;
    const ctaH = 48;
    const ctaSlice = createCraftNineSlice(
      wrap.bitmask === 0 && !isReadyWrap ? 'ui_btn_linen' : 'ui_btn_terracotta',
      ctaW,
      ctaH,
      0.22,
    );
    if (ctaSlice) {
      if (isReadyWrap && hasMatchingCustomer) ctaSlice.tint = 0x8cc285;
      else if (isReadyWrap) ctaSlice.tint = 0xe8b566;
      else if (wrap.burned) ctaSlice.tint = 0xd97062;
      ctaBtn.addChild(ctaSlice);
    } else {
      const cBg = new Graphics();
      cBg
        .roundRect(0, 0, ctaW, ctaH, 12)
        .fill({ color: CRAFT_PALETTE.terracotta })
        .stroke({ color: CRAFT_PALETTE.linenLight, width: 2 });
      ctaBtn.addChild(cBg);
    }

    const cTxt = new Text({
      text: ctaLabel,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 17,
        fontWeight: '900',
        fill: wrap.bitmask === 0 && !isReadyWrap ? CRAFT_PALETTE.espresso : 0xfbf7ee,
      },
    });
    cTxt.anchor.set(0.5);
    cTxt.position.set(ctaW / 2, ctaH / 2);
    fitTextWidth(cTxt, ctaW - 24);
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

    const traySlice = createCraftNineSlice('ui_wood_tray_divided', tz.w, tz.h, 0.16);
    if (traySlice) {
      const sh = new Graphics();
      sh.roundRect(tz.x + 3, tz.y + 6, tz.w - 2, tz.h - 2, 12).fill({ color: 0x160d08, alpha: 0.34 });
      this.sidesLayer.addChild(sh);
      traySlice.position.set(tz.x, tz.y);
      this.sidesLayer.addChild(traySlice);
    } else {
      const frame = new Graphics();
      frame.roundRect(tz.x + 2, tz.y + 5, tz.w, tz.h, 12).fill({ color: 0x160d08, alpha: 0.34 });
      frame
        .roundRect(tz.x, tz.y, tz.w, tz.h, 12)
        .fill({ color: 0x744f2e })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 2.2 });
      frame.roundRect(tz.x + 6, tz.y + 6, tz.w - 12, tz.h - 12, 8).fill({ color: 0x9b7049 });
      this.sidesLayer.addChild(frame);
    }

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
