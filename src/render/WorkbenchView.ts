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

export const WORKBENCH_TOP_Y = 848;
export const WORKBENCH_HEIGHT = 1334 - WORKBENCH_TOP_Y; // 486

export type DragPayload =
  | { kind: 'wrap'; source: 'active' | 'staging0' | 'staging1' }
  | { kind: 'side'; side: SideServeKind };

export interface WorkbenchCallbacks {
  onTapTray: (tray: keyof WorkbenchTrays) => void;
  onSwipeRoll: () => void;
  onAutoServeWrap: (source: 'active' | 'staging0' | 'staging1') => void;
  onAutoServeSide: (side: SideServeKind) => void;
  onSendToGrill: (slotIndex: -1 | 0 | 1) => void;
  onFeedOldMan: (slotIndex: -1 | 0 | 1) => void;
  onDragStartItem: (payload: DragPayload, globalX: number, globalY: number) => void;
}

const TRAY_META: Partial<Record<keyof WorkbenchTrays, { label: string; sprite: string }>> = {
  meat: { label: '烤肉', sprite: 'food_meat' },
  pickle: { label: '黄瓜', sprite: 'food_pickle' },
  mayo: { label: '白酱', sprite: 'food_mayo' },
  fries: { label: '薯条', sprite: 'food_fries' },
  tomatoOnion: { label: '蔬丁', sprite: 'food_tomato_onion' },
  cheese: { label: '芝士', sprite: 'food_cheese' },
  pomegranate: { label: '石榴', sprite: 'food_pomegranate' },
  harissa: { label: '辣酱', sprite: 'food_harissa' },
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
  soup: { tray: 'soup', label: '扁豆热汤', sprite: 'st_soup_pot' },
};

/**
 * Golden-Thumb Foreground Wrap Counter (Y: 848..1334):
 * - ZERO 9-button micro strip! Tortilla slot merged directly into the Hero Wrap Mat (tap empty mat = slap pita!).
 * - Remaining 3–8 toppings arranged in 1×3/1×4 (HUGE 172–232×112px!) or 2×4 (BIG 172×93px!) ceramic bowl cards!
 * - Tapping ANY 0-stock terracotta bowl immediately dispatches the kitchen chef to refill it!
 * - Hero dark-charcoal woven linen wrap mat: tap empty to lay pita -> tap bowls -> flick up 60px to roll ->
 *   flick up 60px again to launch along a parabolic arc straight into the golden-highlighted matching customer!
 * - Right side: 1-Tap Side Dishes (auto-serve urgent customer if >0, auto-dispatch kitchen chef if 0!).
 */
export class WorkbenchView {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly atlases: AtlasRegistry;
  private readonly unlockedRecipes: readonly string[];
  private readonly mods: UpgradeModifiers;
  private readonly callbacks: WorkbenchCallbacks;

  private readonly traysLayer = new Container();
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

    this.buildStaticBenchBackdrop();
    this.view.addChild(this.traysLayer, this.wrapMatLayer, this.sidesLayer);
  }

  public flashEmptyTray(tray: keyof WorkbenchTrays): void {
    this.flashTray = tray;
    this.flashTimer = 0.7;
    this.lastDigest = '';
  }

  public getTrayScreenCenter(tray: keyof WorkbenchTrays): { x: number; y: number } {
    return this.bowlCenters.get(tray) ?? { x: 204, y: 1185 };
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
      bg.rect(0, WORKBENCH_TOP_Y, 750, WORKBENCH_HEIGHT).fill({ color: 0xc9a074 });
      this.view.addChild(bg);
    }

    // Subtle warm walnut trim lip joining the kitchen floor seamlessly into the foreground workbench
    const lip = new Graphics();
    lip.rect(0, WORKBENCH_TOP_Y, 750, 6).fill({ color: CRAFT_PALETTE.espresso, alpha: 0.75 });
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
        ? `${wb.activeWrap.id}:${wb.activeWrap.bitmask}:${wb.activeWrap.rolled ? 1 : 0}:${wb.activeWrap.grilled ? 1 : 0}:${wb.activeWrap.burned ? 1 : 0}`
        : 'none',
      wb.stagingSlots[0] ? `${wb.stagingSlots[0].id}:${wb.stagingSlots[0].grilled ? 1 : 0}` : '-',
      wb.stagingSlots[1] ? `${wb.stagingSlots[1].id}:${wb.stagingSlots[1].grilled ? 1 : 0}` : '-',
      hasMatchTarget,
      this.flashTray ?? '',
    ].join('|');

    if (digest === this.lastDigest) return;
    this.lastDigest = digest;

    const scope = computeActiveWorkbenchScope(this.catalog, this.unlockedRecipes, this.mods);
    // Remove 'tortilla' from top ceramic bowl rack — tapping the empty linen Wrap Mat directly slaps pita!
    const toppingKeys = scope.wrapTrays.filter((k) => k !== 'tortilla');
    const twoRows = toppingKeys.length > 4;
    const lowerTopY = twoRows ? 1058 : 986;

    this.renderCeramicBowls(state, toppingKeys, twoRows);
    this.renderHeroWrapMat(state, lowerTopY, activeMatch.bestServeSlot !== null);
    this.renderSidesAndGuide(state, scope.sideTrays, lowerTopY);
  }

  private renderCeramicBowls(
    state: StageState,
    keys: Array<keyof WorkbenchTrays>,
    twoRows: boolean,
  ): void {
    this.traysLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.bowlCenters.clear();

    const cols = twoRows ? 4 : Math.max(1, keys.length);
    const padX = 16;
    const gapX = 10;
    const gapY = 8;
    const cardW = Math.floor((750 - padX * 2 - gapX * (cols - 1)) / cols);
    const cardH = twoRows ? 92 : 112;
    const startY = 860;

    keys.forEach((key, idx) => {
      const meta = TRAY_META[key];
      if (!meta) return;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = padX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      this.bowlCenters.set(key, { x: x + cardW / 2, y: y + cardH / 2 });

      const stock = state.workbench.trays[key];
      const isInfinite = key === 'pomegranate' && this.mods.pomegranateInfinite;
      const isEmpty = !isInfinite && stock <= 0;
      const isFlash = this.flashTray === key;

      const btn = new Container();
      btn.position.set(x, y);
      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      btn.on('pointerdown', () => this.callbacks.onTapTray(key));

      const shadow = new Graphics();
      shadow.roundRect(1, 4, cardW, cardH, 12).fill({ color: 0x160d08, alpha: 0.34 });
      btn.addChild(shadow);

      const bg = new Graphics();
      bg.roundRect(0, 0, cardW, cardH, 12)
        .fill({
          color: isFlash
            ? 0xf3a995
            : isEmpty
              ? 0xe8baa8
              : CRAFT_PALETTE.linen,
        })
        .stroke({
          color: isEmpty || isFlash ? 0xb91c1c : CRAFT_PALETTE.kraftEdge,
          width: isEmpty ? 2.6 : 2,
        });
      drawDashedRect(
        bg,
        4,
        4,
        cardW - 8,
        cardH - 8,
        isEmpty ? 0xb91c1c : CRAFT_PALETTE.stitchRed,
        5,
        4,
        1.1,
      );
      btn.addChild(bg);

      // Ceramic bowl plate recess + real clay food sprite (BIG and unmistakable!)
      const spTex = this.atlases.getCraftSprite(meta.sprite);
      const iconDim = twoRows ? 54 : 64;
      const iconCx = twoRows ? 38 : Math.round(cardW * 0.32);
      const iconCy = Math.round(cardH / 2);

      const dish = new Graphics();
      dish
        .circle(iconCx, iconCy, iconDim * 0.52)
        .fill({ color: isEmpty ? 0xc87d63 : 0xe4d5bc })
        .stroke({ color: isEmpty ? 0x8f3422 : 0xb39a76, width: 1.8 });
      btn.addChild(dish);

      if (spTex) {
        const sp = new Sprite(spTex);
        sp.anchor.set(0.5);
        sp.width = iconDim;
        sp.height = iconDim;
        sp.position.set(iconCx, iconCy);
        if (isEmpty) sp.alpha = 0.42;
        btn.addChild(sp);
      }

      // Crisp right-aligned label & stock badge (zero squishing!)
      const textX = iconCx + iconDim * 0.58 + 6;
      const titleTxt = new Text({
        text: meta.label,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: twoRows ? 18 : 21,
          fontWeight: '900',
          fill: isEmpty ? 0x991b1b : CRAFT_PALETTE.espresso,
        },
      });
      titleTxt.position.set(textX, twoRows ? 18 : 24);
      btn.addChild(titleTxt);

      const subText = isInfinite ? '无限' : isEmpty ? '点补货!' : `余 ${stock}`;
      const subBg = new Graphics();
      const pillW = Math.min(cardW - textX - 8, isEmpty ? 72 : 62);
      subBg
        .roundRect(textX, twoRows ? 48 : 58, Math.max(52, pillW), 26, 7)
        .fill({ color: isEmpty ? 0xb91c1c : stock <= 2 && !isInfinite ? 0xd97706 : 0xe6dac5 });
      btn.addChild(subBg);

      const stockTxt = new Text({
        text: subText,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: isEmpty ? 13 : 15,
          fontWeight: '900',
          fill: isEmpty || (stock <= 2 && !isInfinite) ? 0xfbf7ee : CRAFT_PALETTE.espresso,
        },
      });
      stockTxt.anchor.set(0.5);
      stockTxt.position.set(textX + Math.max(52, pillW) / 2, (twoRows ? 48 : 58) + 13);
      btn.addChild(stockTxt);

      this.traysLayer.addChild(btn);
    });
  }

  /**
   * Bottom-Left Hero Woven Linen Wrap Mat:
   * - Empty: tap mat directly slaps fresh clay pita (no separate pita button!)
   * - Open: shows real layered clay shawarma; swipe up 36px OR tap CTA rolls it!
   * - Rolled: flick up 38px OR tap CTA launches parabolic arc straight into golden matching customer!
   */
  private renderHeroWrapMat(
    state: StageState,
    topY: number,
    hasMatchingCustomer: boolean,
  ): void {
    this.wrapMatLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const matX = 16;
    const matW = 376;
    const matH = 1322 - topY;
    this.bowlCenters.set('tortilla', { x: matX + matW / 2, y: topY + matH / 2 });

    const mat = new Container();
    mat.position.set(matX, topY);

    // Rich hemmed charcoal woven linen placemat frame
    const matShadow = new Graphics();
    matShadow.roundRect(3, 6, matW, matH, 14).fill({ color: 0x160d08, alpha: 0.4 });
    mat.addChild(matShadow);

    const matBg = new Graphics();
    matBg
      .roundRect(0, 0, matW, matH, 14)
      .fill({ color: 0x3b3532, alpha: 0.92 })
      .stroke({ color: 0x6f5e53, width: 2.5 });
    drawDashedRect(matBg, 7, 7, matW - 14, matH - 14, 0xd4c3ae, 8, 5, 1.4);
    mat.addChild(matBg);

    const wrap = state.workbench.activeWrap;
    const pitaStock = state.workbench.trays.tortilla;

    if (!wrap) {
      // Interactive empty mat -> 1 TAP directly slaps fresh pita (or dispatches refill if 0!)
      const pitaTex = this.atlases.getCraftSprite('food_tortilla');
      if (pitaTex) {
        const sp = new Sprite(pitaTex);
        sp.anchor.set(0.5);
        sp.width = 112;
        sp.height = 112;
        sp.alpha = pitaStock > 0 ? 0.55 : 0.25;
        sp.position.set(matW / 2, matH / 2 - 22);
        mat.addChild(sp);
      }

      const ctaBg = new Graphics();
      ctaBg
        .roundRect(42, matH - 64, matW - 84, 48, 12)
        .fill({ color: pitaStock > 0 ? CRAFT_PALETTE.terracotta : 0xb91c1c })
        .stroke({ color: CRAFT_PALETTE.linenLight, width: 2 });
      mat.addChild(ctaBg);

      const ctaTxt = new Text({
        text: pitaStock > 0 ? `轻点铺面饼 (余 ${pitaStock})` : '面饼空 · 点此派厨师补货!',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 19,
          fontWeight: '900',
          fill: 0xfbf7ee,
        },
      });
      ctaTxt.anchor.set(0.5);
      ctaTxt.position.set(matW / 2, matH - 40);
      mat.addChild(ctaTxt);

      mat.eventMode = 'static';
      mat.cursor = 'pointer';
      mat.on('pointerdown', () => this.callbacks.onTapTray('tortilla'));
      this.wrapMatLayer.addChild(mat);
      return;
    }

    // Active wrap visual stack right at center of linen mat
    const stack = this.buildRealClayWrapStack(wrap);
    stack.position.set(matW / 2, Math.round(matH * 0.44));
    mat.addChild(stack);

    // Compact top-right utility pills inside mat (`压烤` when grill exists & rolled; `喂老头` when needed)
    let hasGrill = false;
    for (const s of state.stations.values()) {
      if (s.type === 'GRILL') {
        hasGrill = true;
        break;
      }
    }

    if (wrap.rolled && !wrap.grilled && !wrap.burned && hasGrill) {
      const grillPill = this.buildMiniCornerPill(matW - 92, 12, 80, 36, 0x9a3412, '送压烤', () =>
        this.callbacks.onSendToGrill(-1),
      );
      mat.addChild(grillPill);
    }
    const feedPill = this.buildMiniCornerPill(
      12,
      12,
      wrap.burned ? 102 : 76,
      36,
      wrap.burned ? 0xb91c1c : 0x5c4a3a,
      wrap.burned ? '糊了·清掉' : '喂老头',
      () => this.callbacks.onFeedOldMan(-1),
    );
    mat.addChild(feedPill);

    // Primary ergonomic bottom CTA bar inside the wrap mat (works by BOTH 1-tap AND 60px upward flick!)
    const ctaFill = wrap.burned
      ? 0xb91c1c
      : wrap.rolled
        ? hasMatchingCustomer
          ? CRAFT_PALETTE.sage
          : CRAFT_PALETTE.terracotta
        : CRAFT_PALETTE.terracotta;
    const ctaLabel = wrap.burned
      ? '烤糊啦 · 点左上清理'
      : wrap.rolled
        ? hasMatchingCustomer
          ? '↑ 轻划 / 点此直飞金边客人'
          : '↑ 上滑或点上方客人出餐'
        : '↑ 上滑或点此卷起';

    const ctaBtn = new Container();
    ctaBtn.position.set(22, matH - 60);
    const cBg = new Graphics();
    cBg
      .roundRect(0, 0, matW - 44, 46, 12)
      .fill({ color: ctaFill })
      .stroke({ color: CRAFT_PALETTE.linenLight, width: 2 });
    drawDashedRect(cBg, 4, 4, matW - 52, 38, 0xfbf7ee, 6, 4, 1.1);
    ctaBtn.addChild(cBg);

    const cTxt = new Text({
      text: ctaLabel,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 18,
        fontWeight: '900',
        fill: 0xfbf7ee,
      },
    });
    cTxt.anchor.set(0.5);
    cTxt.position.set((matW - 44) / 2, 23);
    ctaBtn.addChild(cTxt);
    ctaBtn.eventMode = 'static';
    ctaBtn.cursor = 'pointer';
    ctaBtn.on('pointerdown', (ev) => {
      ev.stopPropagation();
      if (wrap.burned) {
        this.callbacks.onFeedOldMan(-1);
      } else if (!wrap.rolled) {
        this.callbacks.onSwipeRoll();
      } else {
        this.callbacks.onAutoServeWrap('active');
      }
    });
    mat.addChild(ctaBtn);

    // Fluid upward flick gesture on the mat body:
    // - Open wrap + swipe up >= 36px -> Roll!
    // - Rolled wrap + swipe up >= 38px -> Auto-Serve Parabolic Launch!
    // - Rolled wrap + drag way up into customer window -> still supports targeted drop!
    let downPos: { x: number; y: number } | null = null;
    let flickConsumed = false;
    mat.eventMode = 'static';
    mat.cursor = 'grab';
    mat.on('pointerdown', (ev) => {
      downPos = { x: ev.global.x, y: ev.global.y };
      flickConsumed = false;
    });
    mat.on('pointermove', (ev) => {
      if (!downPos || flickConsumed) return;
      const dy = downPos.y - ev.global.y;
      if (!wrap.rolled && dy >= 34) {
        flickConsumed = true;
        downPos = null;
        this.callbacks.onSwipeRoll();
      } else if (wrap.rolled && !wrap.burned && dy >= 42) {
        flickConsumed = true;
        downPos = null;
        this.callbacks.onAutoServeWrap('active');
      }
    });
    mat.on('pointerup', () => {
      downPos = null;
      flickConsumed = false;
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
    bg.roundRect(0, 0, w, h, 9)
      .fill({ color })
      .stroke({ color: CRAFT_PALETTE.linenLight, width: 1.6 });
    const lbl = new Text({
      text,
      style: { fontFamily: CRAFT_FONT, fontSize: 14, fontWeight: '900', fill: 0xfbf7ee },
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
      const tex = this.atlases.getCraftSprite('food_wrap_sleeved');
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5);
        sp.width = 148;
        sp.height = 148;
        if (wrap.burned) sp.tint = 0x453b36;
        else if (wrap.grilled) sp.tint = 0xe8c79b;
        g.addChild(sp);
      }
      if (wrap.grilled && !wrap.burned) {
        const tag = new Graphics();
        tag.roundRect(-42, -62, 84, 24, 6).fill({ color: 0xb45309 });
        const txt = new Text({
          text: '焦香压烤 ✓',
          style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: 0xfbf7ee },
        });
        txt.anchor.set(0.5);
        txt.position.set(0, -50);
        g.addChild(tag, txt);
      }
      return g;
    }

    const pitaTex = this.atlases.getCraftSprite('food_tortilla');
    if (pitaTex) {
      const pita = new Sprite(pitaTex);
      pita.anchor.set(0.5);
      pita.width = 160;
      pita.height = 160;
      g.addChild(pita);
    }

    const layerDefs: Array<{ bit: WrapBit; sprite: string; dx: number; dy: number; size: number }> = [
      { bit: WrapBit.MEAT_1X, sprite: 'food_meat', dx: 0, dy: 4, size: 96 },
      { bit: WrapBit.DOUBLE_MEAT, sprite: 'food_meat', dx: 14, dy: -8, size: 78 },
      { bit: WrapBit.PICKLE, sprite: 'food_pickle', dx: -30, dy: -16, size: 60 },
      { bit: WrapBit.MAYO, sprite: 'food_mayo', dx: 30, dy: -18, size: 54 },
      { bit: WrapBit.FRIES, sprite: 'food_fries', dx: -24, dy: 24, size: 58 },
      { bit: WrapBit.TOMATO_ONION, sprite: 'food_tomato_onion', dx: 26, dy: 22, size: 56 },
      { bit: WrapBit.CHEESE, sprite: 'food_cheese', dx: 0, dy: -28, size: 56 },
      { bit: WrapBit.POMEGRANATE, sprite: 'food_pomegranate', dx: -44, dy: 4, size: 46 },
      { bit: WrapBit.HARISSA, sprite: 'food_harissa', dx: 44, dy: 6, size: 46 },
    ];

    for (const l of layerDefs) {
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

    return g;
  }

  /**
   * Bottom-Right 1-Tap Side Dishes + Staged Grilled Wraps (or clean Recipe Quick-Card on 1-1!).
   */
  private renderSidesAndGuide(
    state: StageState,
    sides: SideServeKind[],
    topY: number,
  ): void {
    this.sidesLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const rightX = 404;
    const rightW = 330;
    const availH = 1322 - topY;

    // Show prominent Staged Grilled Wrap bar at bottom of right panel whenever a grilled wrap returns!
    const staged0 = state.workbench.stagingSlots[0];
    const staged1 = state.workbench.stagingSlots[1];
    const hasStaged = Boolean(staged0 || staged1);
    const sidesH = hasStaged ? availH - 72 : availH;

    if (sides.length === 0) {
      // Clean visual stitched craft recipe & gesture reference card on 1-1!
      const card = new Graphics();
      card
        .roundRect(rightX, topY, rightW, sidesH, 14)
        .fill({ color: CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.2 });
      drawDashedRect(card, rightX + 6, topY + 6, rightW - 12, sidesH - 12, CRAFT_PALETTE.stitchRed, 6, 4, 1.2);
      this.sidesLayer.addChild(card);

      const title = new Text({
        text: '手工快捷秘籍',
        style: { fontFamily: CRAFT_FONT, fontSize: 19, fontWeight: '900', fill: CRAFT_PALETTE.terracottaDark },
      });
      title.position.set(rightX + 18, topY + 18);
      this.sidesLayer.addChild(title);

      const lines = new Text({
        text:
          '• 点左布铺饼，点大碗加料\n' +
          '• 上滑卷起，再轻划直飞金边客人\n' +
          '• 空碗点一下，主厨自动去补货\n' +
          '• 着火直接点灶台，一键自动灭火',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 16,
          fontWeight: '700',
          fill: CRAFT_PALETTE.espresso,
          lineHeight: 31,
          wordWrap: true,
          breakWords: true,
          wordWrapWidth: rightW - 32,
        },
      });
      lines.position.set(rightX + 16, topY + 58);
      this.sidesLayer.addChild(lines);
    } else {
      // 2-column grid of BIG 1-Tap Side Dish cards (1-tap auto-serves urgent customer OR dispatches refill!)
      const cols = sides.length <= 2 ? 1 : 2;
      const rows = Math.ceil(sides.length / cols);
      const gapX = 10;
      const gapY = 10;
      const cardW = Math.floor((rightW - gapX * (cols - 1)) / cols);
      const cardH = Math.min(96, Math.floor((sidesH - gapY * (rows - 1)) / Math.max(1, rows)));

      sides.forEach((sideKind, idx) => {
        const meta = SIDE_META[sideKind];
        const stock = state.workbench.trays[meta.tray];
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = rightX + col * (cardW + gapX);
        const y = topY + row * (cardH + gapY);
        this.bowlCenters.set(meta.tray, { x: x + cardW / 2, y: y + cardH / 2 });

        const isEmpty = stock <= 0;
        const btn = new Container();
        btn.position.set(x, y);
        btn.eventMode = 'static';
        btn.cursor = 'pointer';

        const shadow = new Graphics();
        shadow.roundRect(1, 4, cardW, cardH, 11).fill({ color: 0x160d08, alpha: 0.3 });
        btn.addChild(shadow);

        const bg = new Graphics();
        bg.roundRect(0, 0, cardW, cardH, 11)
          .fill({ color: isEmpty ? 0xe8baa8 : CRAFT_PALETTE.linen })
          .stroke({ color: isEmpty ? 0xb91c1c : CRAFT_PALETTE.kraftEdge, width: isEmpty ? 2.4 : 2 });
        drawDashedRect(
          bg,
          4,
          4,
          cardW - 8,
          cardH - 8,
          isEmpty ? 0xb91c1c : CRAFT_PALETTE.stitchRed,
          5,
          4,
          1.1,
        );
        btn.addChild(bg);

        const sTex = this.atlases.getCraftSprite(meta.sprite);
        if (sTex) {
          const sp = new Sprite(sTex);
          sp.anchor.set(0.5);
          sp.width = 46;
          sp.height = 46;
          sp.position.set(32, cardH / 2);
          if (isEmpty) sp.alpha = 0.45;
          btn.addChild(sp);
        }

        const lbl = new Text({
          text: meta.label,
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: 16,
            fontWeight: '900',
            fill: isEmpty ? 0x991b1b : CRAFT_PALETTE.espresso,
          },
        });
        lbl.position.set(60, Math.max(10, cardH / 2 - 22));
        btn.addChild(lbl);

        const cnt = new Text({
          text: isEmpty ? '空·点补' : `直出 · 存${stock}`,
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: 13,
            fontWeight: '800',
            fill: isEmpty ? 0xb91c1c : CRAFT_PALETTE.sage,
          },
        });
        cnt.position.set(60, Math.max(32, cardH / 2 + 2));
        btn.addChild(cnt);

        // 1-Tap Side Dish -> instantly auto-serves urgent matching customer OR dispatches refill!
        btn.on('pointerdown', () => {
          this.callbacks.onAutoServeSide(sideKind);
        });

        this.sidesLayer.addChild(btn);
      });
    }

    // Staged ready/grilled wraps quick-launch buttons
    if (hasStaged) {
      const stageY = topY + sidesH + 10;
      const slots: Array<{ idx: 0 | 1; wrap: WrapState | null }> = [
        { idx: 0, wrap: staged0 },
        { idx: 1, wrap: staged1 },
      ];
      slots.forEach(({ idx, wrap }) => {
        if (!wrap) return;
        const sx = rightX + idx * 168;
        const sw = staged0 && staged1 ? 160 : rightW;
        const sb = new Container();
        sb.position.set(sx, stageY);
        sb.eventMode = 'static';
        sb.cursor = 'pointer';

        const bg = new Graphics();
        bg.roundRect(0, 0, sw, 60, 11)
          .fill({ color: wrap.burned ? 0xb91c1c : CRAFT_PALETTE.sage })
          .stroke({ color: CRAFT_PALETTE.linenLight, width: 2 });
        sb.addChild(bg);

        const wTex = this.atlases.getCraftSprite('food_wrap_sleeved');
        if (wTex) {
          const sp = new Sprite(wTex);
          sp.anchor.set(0.5);
          sp.width = 44;
          sp.height = 44;
          sp.position.set(30, 30);
          sb.addChild(sp);
        }

        const txt = new Text({
          text: wrap.burned ? '糊卷·点清理' : wrap.grilled ? '压烤卷·点直出!' : '暂存卷·点直出',
          style: { fontFamily: CRAFT_FONT, fontSize: 15, fontWeight: '900', fill: 0xfbf7ee },
        });
        txt.position.set(58, 20);
        sb.addChild(txt);

        sb.on('pointerdown', () => {
          if (wrap.burned) {
            this.callbacks.onFeedOldMan(idx);
          } else {
            this.callbacks.onAutoServeWrap(idx === 0 ? 'staging0' : 'staging1');
          }
        });
        this.sidesLayer.addChild(sb);
      });
    }
  }
}
