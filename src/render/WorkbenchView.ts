import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { ActiveWorkbenchScope, SideServeKind } from '@sim/WorkbenchVisibility';
import { WrapBit, type StageState, type WorkbenchTrays, type WrapState } from '@sim/types';
import { CRAFT_FONT, CRAFT_PALETTE, createCraftButton, drawDashedRect } from '@ui/CraftComponents';
import type { AtlasRegistry } from './AtlasRegistry';

export interface WorkbenchCallbacks {
  onTapTray: (tray: keyof WorkbenchTrays) => void;
  onSwipeRoll: () => void;
  onSendToGrill: (slotIndex: -1 | 0 | 1) => void;
  onFeedToOldMan: (slotIndex: -1 | 0 | 1) => void;
  onDragStartItem: (
    payload:
      | { kind: 'wrap'; source: 'active' | 'staging0' | 'staging1' }
      | { kind: 'side'; side: SideServeKind },
    screenX: number,
    screenY: number,
  ) => void;
}

const WRAP_TRAY_META: Readonly<
  Record<keyof WorkbenchTrays, { label: string; sprite: string }>
> = {
  tortilla: { label: '面饼', sprite: 'food_tortilla' },
  meat: { label: '烤肉', sprite: 'food_meat' },
  pickle: { label: '黄瓜', sprite: 'food_pickle' },
  mayo: { label: '白酱', sprite: 'food_mayo' },
  fries: { label: '薯条', sprite: 'food_fries' },
  tomatoOnion: { label: '蔬丁', sprite: 'food_tomato_onion' },
  cheese: { label: '芝士', sprite: 'food_cheese' },
  pomegranate: { label: '石榴', sprite: 'food_pomegranate' },
  harissa: { label: '辣酱', sprite: 'food_harissa' },
  orangeJuice: { label: '橙汁', sprite: 'food_orange_juice' },
  cola: { label: '可乐', sprite: 'food_cola' },
  kibbeh: { label: '克比', sprite: 'food_kibbeh' },
  basbousa: { label: '甜点', sprite: 'food_basbousa' },
  soup: { label: '热汤', sprite: 'st_soup_pot' },
};

const SIDE_META: Readonly<
  Record<SideServeKind, { trayKey: keyof WorkbenchTrays; label: string; sprite: string }>
> = {
  fries: { trayKey: 'fries', label: '薯条盒', sprite: 'food_fries' },
  orange_juice: { trayKey: 'orangeJuice', label: '橙汁', sprite: 'food_orange_juice' },
  cola: { trayKey: 'cola', label: '冰可乐', sprite: 'food_cola' },
  kibbeh: { trayKey: 'kibbeh', label: '炸克比', sprite: 'food_kibbeh' },
  basbousa: { trayKey: 'basbousa', label: '巴斯布萨', sprite: 'food_basbousa' },
  soup: { trayKey: 'soup', label: '扁豆热汤', sprite: 'st_soup_pot' },
};

/**
 * L08 Lower Foreground Handcrafted Wooden Workbench (Y: 940..1334):
 * - Real macro studio balsa butcher-block & charcoal woven-linen placemat backdrop (`bg_workbench.webp`)
 * - Strictly level-scoped wrap & side trays (ZERO locked 0-stock clutter on 1-1, ZERO missing Harissa/Pomegranate on Ch4/2P!)
 * - Real stop-motion clay/felt food cutout sprites on every tray and layered live on the dark linen mat
 * - ZERO OS emojis!
 */
export class WorkbenchView {
  public readonly view = new Container();

  private readonly atlases: AtlasRegistry;
  private readonly scope: ActiveWorkbenchScope;
  private readonly callbacks: WorkbenchCallbacks;

  private readonly traysLayer = new Container();
  private readonly wrapMatLayer = new Container();
  private readonly stagingLayer = new Container();
  private readonly sidesLayer = new Container();
  private readonly actionLayer = new Container();

  private lastDigest = '';
  private emptyFlashTray: keyof WorkbenchTrays | null = null;
  private emptyFlashTimer = 0;

  constructor(
    atlases: AtlasRegistry,
    scope: ActiveWorkbenchScope,
    callbacks: WorkbenchCallbacks,
  ) {
    this.atlases = atlases;
    this.scope = scope;
    this.callbacks = callbacks;

    this.buildWoodSurface();
    this.view.addChild(
      this.traysLayer,
      this.wrapMatLayer,
      this.stagingLayer,
      this.sidesLayer,
      this.actionLayer,
    );
  }

  public flashEmptyTray(tray: keyof WorkbenchTrays): void {
    this.emptyFlashTray = tray;
    this.emptyFlashTimer = 0.6;
    this.lastDigest = '';
  }

  private buildWoodSurface(): void {
    const wbTex = this.atlases.getCraftBackdrop('bg_workbench');
    if (wbTex) {
      const sp = new Sprite(wbTex);
      sp.position.set(0, 940);
      sp.width = 750;
      sp.height = 394;
      this.view.addChild(sp);
    } else {
      const g = new Graphics();
      g.rect(0, 940, 750, 360).fill({ color: 0xb98d5e });
      g.rect(0, 1300, 750, 34).fill({ color: CRAFT_PALETTE.walnutMid });
      this.view.addChild(g);
    }
    // Crisp top separation rail between middle diorama and foreground workbench
    const rail = new Graphics();
    rail.rect(0, 938, 750, 4).fill({ color: CRAFT_PALETTE.espresso });
    this.view.addChild(rail);
  }

  public sync(state: StageState, dt: number): void {
    if (this.emptyFlashTimer > 0) {
      this.emptyFlashTimer = Math.max(0, this.emptyFlashTimer - dt);
      if (this.emptyFlashTimer <= 0) {
        this.emptyFlashTray = null;
        this.lastDigest = '';
      }
    }

    const wb = state.workbench;
    const digest = [
      JSON.stringify(wb.trays),
      wb.activeWrap
        ? `${wb.activeWrap.id}:${wb.activeWrap.bitmask}:${wb.activeWrap.rolled}:${wb.activeWrap.grilled}:${wb.activeWrap.burned}:${wb.activeWrap.packaged}`
        : 'none',
      wb.stagingSlots.map((s) => (s ? `${s.id}:${s.grilled}:${s.packaged}` : '_')).join(','),
      this.emptyFlashTray ?? '',
    ].join('|');

    if (digest === this.lastDigest) return;
    this.lastDigest = digest;

    this.renderIngredientTrays(state);
    this.renderWrapMat(state);
    this.renderStagingSlots(state);
    this.renderSideTrays(state);
  }

  /** Renders 100% of active wrap ingredients cleanly (never truncating Pomegranate or Harissa!) */
  private renderIngredientTrays(state: StageState): void {
    this.traysLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    const trays = state.workbench.trays;
    const keys = this.scope.wrapTrays;

    // Fit cleanly in 1 single row (4..9 items, compact gracefully when >= 7 so Harissa & Pomegranate are ALWAYS visible!)
    const gap = keys.length >= 8 ? 4 : 7;
    const totalW = 726;
    const w = Math.floor((totalW - gap * (keys.length - 1)) / Math.max(1, keys.length));
    const h = 88;

    keys.forEach((key, idx) => {
      const meta = WRAP_TRAY_META[key];
      const stock = trays[key];
      const x = 12 + idx * (w + gap);
      const y = 948;
      const isFlash = this.emptyFlashTray === key;

      const btn = new Container();
      btn.position.set(x, y);
      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      btn.on('pointerdown', () => this.callbacks.onTapTray(key));

      const shadow = new Graphics();
      shadow.roundRect(1, 4, w, h, 10).fill({ color: 0x160d08, alpha: 0.32 });
      btn.addChild(shadow);

      const bg = new Graphics();
      bg.roundRect(0, 0, w, h, 10)
        .fill({ color: isFlash ? 0xf5b5a8 : stock > 0 ? CRAFT_PALETTE.linen : 0xd4c7b2 })
        .stroke({ color: isFlash ? 0xb91c1c : CRAFT_PALETTE.kraftEdge, width: 2 });
      drawDashedRect(bg, 4, 4, w - 8, h - 8, CRAFT_PALETTE.stitchRed, 5, 4, 1.1);
      btn.addChild(bg);

      const spTex = this.atlases.getCraftSprite(meta.sprite);
      if (spTex) {
        const sp = new Sprite(spTex);
        sp.anchor.set(0.5);
        const iconDim = Math.min(w - 14, 50);
        sp.width = iconDim;
        sp.height = iconDim;
        sp.position.set(w / 2, 32);
        if (stock <= 0) sp.alpha = 0.45;
        btn.addChild(sp);
      }

      const lbl = new Text({
        text: keys.length >= 8 ? `${meta.label}${stock}` : `${meta.label} ${stock}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: keys.length >= 8 ? 12 : 14,
          fontWeight: '900',
          fill: stock > 0 ? CRAFT_PALETTE.espresso : 0xb91c1c,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(w / 2, 71);
      btn.addChild(lbl);

      this.traysLayer.addChild(btn);
    });
  }

  /** Renders real stop-motion wool & clay layered shawarma directly over the dark woven linen mat! */
  private renderWrapMat(state: StageState): void {
    this.wrapMatLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.actionLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    // Aligned cleanly over the real dark charcoal linen placemat in bg_workbench.webp!
    const matX = 28;
    const matY = 1048;
    const matW = 282;
    const matH = 232;

    const mat = new Container();
    mat.position.set(matX, matY);

    // Subtle transparent hit frame preserving the real woven linen mat photograph underneath
    const hitG = new Graphics();
    hitG
      .roundRect(0, 0, matW, matH, 12)
      .fill({ color: 0x160d08, alpha: 0.08 })
      .stroke({ color: 0xf4ecdc, width: 1.5, alpha: 0.35 });
    mat.addChild(hitG);

    const wrap = state.workbench.activeWrap;
    if (!wrap) {
      const hint = new Text({
        text: '点上方【面饼】铺饼\n开启手工卷饼台',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 19,
          fontWeight: '800',
          fill: CRAFT_PALETTE.linen,
          align: 'center',
          lineHeight: 28,
          stroke: { color: 0x231710, width: 3 },
        },
      });
      hint.anchor.set(0.5);
      hint.position.set(matW / 2, matH / 2);
      mat.addChild(hint);
    } else {
      const stack = this.buildRealClayWrapStack(wrap);
      stack.position.set(matW / 2, matH / 2 - 12);
      mat.addChild(stack);

      const statusBanner = new Graphics();
      statusBanner
        .roundRect(18, matH - 36, matW - 36, 28, 7)
        .fill({ color: 0x231710, alpha: 0.82 });
      mat.addChild(statusBanner);

      const statusTxt = new Text({
        text: wrap.burned
          ? '烤糊啦 · 点【喂老头】清理'
          : wrap.rolled
            ? '上拖或点客人卡出餐'
            : '点料槽加料 · 上滑或点【卷起】',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 14,
          fontWeight: '800',
          fill: wrap.burned ? 0xfca5a5 : 0xf4ecdc,
        },
      });
      statusTxt.anchor.set(0.5);
      statusTxt.position.set(matW / 2, matH - 22);
      mat.addChild(statusTxt);

      let downPos: { x: number; y: number } | null = null;
      mat.eventMode = 'static';
      mat.cursor = 'grab';
      mat.on('pointerdown', (ev) => {
        const gPos = ev.global;
        downPos = { x: gPos.x, y: gPos.y };
        if (wrap.rolled && !wrap.burned) {
          this.callbacks.onDragStartItem({ kind: 'wrap', source: 'active' }, gPos.x, gPos.y);
        }
      });
      mat.on('pointermove', (ev) => {
        if (!downPos || wrap.rolled) return;
        if (downPos.y - ev.global.y >= 28) {
          downPos = null;
          this.callbacks.onSwipeRoll();
        }
      });
      mat.on('pointerup', () => {
        downPos = null;
      });

      let hasGrill = false;
      for (const s of state.stations.values()) {
        if (s.type === 'GRILL') {
          hasGrill = true;
          break;
        }
      }

      if (!wrap.rolled) {
        const rollBtn = createCraftButton({
          label: '↑ 卷起',
          width: 112,
          height: 58,
          variant: 'terracotta',
          fontSize: 20,
          onTap: () => this.callbacks.onSwipeRoll(),
        });
        rollBtn.position.set(322, 1052);
        this.actionLayer.addChild(rollBtn);
      } else {
        if (hasGrill && !wrap.grilled && !wrap.burned) {
          const grillBtn = createCraftButton({
            label: '送压烤',
            width: 112,
            height: 58,
            variant: 'cork',
            fontSize: 19,
            onTap: () => this.callbacks.onSendToGrill(-1),
          });
          grillBtn.position.set(322, 1052);
          this.actionLayer.addChild(grillBtn);
        }
        const feedBtn = createCraftButton({
          label: '喂老头',
          width: 112,
          height: 52,
          variant: 'linen',
          fontSize: 18,
          onTap: () => this.callbacks.onFeedToOldMan(-1),
        });
        feedBtn.position.set(322, 1120);
        this.actionLayer.addChild(feedBtn);
      }
    }

    this.wrapMatLayer.addChild(mat);
  }

  /** Layers real handcrafted clay/felt ingredients right onto the flatbread pita! */
  private buildRealClayWrapStack(wrap: WrapState): Container {
    const c = new Container();

    const addPart = (key: string, w: number, ox = 0, oy = 0, rot = 0, tint = 0xffffff) => {
      const tex = this.atlases.getCraftSprite(key);
      if (!tex) return;
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      const ratio = tex.width / Math.max(1, tex.height);
      sp.width = w;
      sp.height = Math.round(w / ratio);
      sp.position.set(ox, oy);
      sp.rotation = rot;
      sp.tint = tint;
      c.addChild(sp);
    };

    if (!wrap.rolled) {
      addPart('food_tortilla', 164, 0, 0);
      if ((wrap.bitmask & WrapBit.MAYO) !== 0) {
        const smear = new Graphics();
        smear
          .moveTo(-42, -16)
          .bezierCurveTo(-15, -36, 15, 6, 42, -12)
          .stroke({ color: 0xf6efde, width: 12, cap: 'round', alpha: 0.92 });
        c.addChild(smear);
      }
      if ((wrap.bitmask & WrapBit.MEAT_1X) !== 0) {
        addPart('food_meat', (wrap.bitmask & WrapBit.DOUBLE_MEAT) !== 0 ? 116 : 92, 0, 4);
      }
      if ((wrap.bitmask & WrapBit.FRIES) !== 0) addPart('food_fries', 58, -28, -22, -0.35);
      if ((wrap.bitmask & WrapBit.PICKLE) !== 0) addPart('food_pickle', 68, 22, -14);
      if ((wrap.bitmask & WrapBit.TOMATO_ONION) !== 0) addPart('food_tomato_onion', 54, -22, 22);
      if ((wrap.bitmask & WrapBit.CHEESE) !== 0) addPart('food_cheese', 74, 6, -4, 0.15);
      if ((wrap.bitmask & WrapBit.POMEGRANATE) !== 0) {
        const pom = new Graphics();
        pom
          .moveTo(-36, 18)
          .bezierCurveTo(-8, -8, 12, 28, 38, 6)
          .stroke({ color: 0x8f1d38, width: 6, cap: 'round', alpha: 0.9 });
        c.addChild(pom);
      }
      if ((wrap.bitmask & WrapBit.HARISSA) !== 0) {
        const har = new Graphics();
        har
          .moveTo(-32, -8)
          .bezierCurveTo(0, 20, 14, -20, 38, 14)
          .stroke({ color: 0xc93b1c, width: 6, cap: 'round', alpha: 0.9 });
        c.addChild(har);
      }
    } else {
      const tint = wrap.burned ? 0x453b36 : wrap.grilled ? 0xe6c39c : 0xffffff;
      addPart('food_wrap_sleeved', 132, 0, 0, 0, tint);
      if (wrap.grilled && !wrap.burned) {
        // Subtle toasted grill marks badge
        const mark = new Text({
          text: '焦香',
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: 14,
            fontWeight: '900',
            fill: 0xfbf7ee,
            stroke: { color: 0x6b2f16, width: 4 },
          },
        });
        mark.anchor.set(0.5);
        mark.position.set(38, -44);
        c.addChild(mark);
      }
    }

    return c;
  }

  private renderStagingSlots(state: StageState): void {
    this.stagingLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    // Only show dual staging slots when Grill G exists on the map OR a wrap is sitting in staging!
    let hasGrill = false;
    for (const s of state.stations.values()) {
      if (s.type === 'GRILL') {
        hasGrill = true;
        break;
      }
    }
    const anyStaged = state.workbench.stagingSlots[0] !== null || state.workbench.stagingSlots[1] !== null;
    if (!hasGrill && !anyStaged) return;

    for (let i = 0; i < 2; i++) {
      const slotWrap = state.workbench.stagingSlots[i as 0 | 1];
      const x = 322;
      const y = 1184 + i * 52;
      const box = new Container();
      box.position.set(x, y);

      const bg = new Graphics();
      bg.roundRect(0, 0, 112, 46, 8)
        .fill({ color: slotWrap ? CRAFT_PALETTE.linen : 0xd5c4a8, alpha: 0.94 })
        .stroke({ color: slotWrap ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.kraftEdge, width: 2 });
      box.addChild(bg);

      if (slotWrap) {
        const wTex = this.atlases.getCraftSprite('food_wrap_sleeved');
        if (wTex) {
          const sp = new Sprite(wTex);
          sp.anchor.set(0.5);
          sp.width = 30;
          sp.height = 30;
          sp.position.set(22, 23);
          box.addChild(sp);
        }
      }

      const lbl = new Text({
        text: slotWrap ? `焦香槽${i + 1}` : `暂存槽 ${i === 0 ? 'A' : 'B'}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 14,
          fontWeight: '800',
          fill: slotWrap ? CRAFT_PALETTE.terracottaDark : CRAFT_PALETTE.espressoMuted,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(slotWrap ? 70 : 56, 23);
      box.addChild(lbl);

      if (slotWrap) {
        box.eventMode = 'static';
        box.cursor = 'grab';
        box.on('pointerdown', (ev) => {
          this.callbacks.onDragStartItem(
            { kind: 'wrap', source: i === 0 ? 'staging0' : 'staging1' },
            ev.global.x,
            ev.global.y,
          );
        });
      }

      this.stagingLayer.addChild(box);
    }
  }

  /** Renders ONLY the side/drink/dessert/soup trays actually unlocked in this level (clean & zero clutter on 1-1!) */
  private renderSideTrays(state: StageState): void {
    this.sidesLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    const activeSides = this.scope.sideTrays;

    if (activeSides.length === 0) {
      // On 1-1 (wrap-only onboarding), show a cozy clean stitched recipe card right on the balsa wood!
      const tipCard = new Container();
      tipCard.position.set(452, 1068);
      const bg = new Graphics();
      bg.roundRect(0, 0, 276, 194, 12)
        .fill({ color: CRAFT_PALETTE.linen, alpha: 0.94 })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.5 });
      drawDashedRect(bg, 6, 6, 264, 182, CRAFT_PALETTE.stitchRed, 6, 4, 1.3);
      tipCard.addChild(bg);

      const t = new Text({
        text: '本关手工食谱卡\n\n1. 纯肉卷 = 面饼 + 烤肉\n2. 传统卷 = 面饼 + 烤肉\n    + 黄瓜 + 白酱\n\n卷起后直接点上方客人出餐！',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 16,
          fontWeight: '800',
          fill: CRAFT_PALETTE.espresso,
          lineHeight: 25,
        },
      });
      t.position.set(18, 16);
      tipCard.addChild(t);
      this.sidesLayer.addChild(tipCard);
      return;
    }

    activeSides.forEach((sideKind, idx) => {
      const cfg = SIDE_META[sideKind];
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 448 + col * 146;
      const y = 1052 + row * 78;
      const stock = state.workbench.trays[cfg.trayKey];

      const card = new Container();
      card.position.set(x, y);

      const shadow = new Graphics();
      shadow.roundRect(1, 4, 138, 68, 10).fill({ color: 0x160d08, alpha: 0.3 });
      card.addChild(shadow);

      const bg = new Graphics();
      bg.roundRect(0, 0, 138, 68, 10)
        .fill({ color: stock > 0 ? CRAFT_PALETTE.linen : 0xd2c4ae })
        .stroke({ color: stock > 0 ? CRAFT_PALETTE.espresso : CRAFT_PALETTE.kraftEdge, width: 2 });
      drawDashedRect(bg, 4, 4, 130, 60, CRAFT_PALETTE.kraftEdge, 5, 4, 1.1);
      card.addChild(bg);

      const spTex = this.atlases.getCraftSprite(cfg.sprite);
      if (spTex) {
        const sp = new Sprite(spTex);
        sp.anchor.set(0.5);
        sp.width = 44;
        sp.height = 44;
        sp.position.set(30, 34);
        if (stock <= 0) sp.alpha = 0.45;
        card.addChild(sp);
      }

      const txt = new Text({
        text: `${cfg.label}\n存 ${stock}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 15,
          fontWeight: '900',
          fill: stock > 0 ? CRAFT_PALETTE.espresso : CRAFT_PALETTE.espressoMuted,
          lineHeight: 21,
        },
      });
      txt.position.set(58, 12);
      card.addChild(txt);

      if (stock > 0) {
        card.eventMode = 'static';
        card.cursor = 'grab';
        card.on('pointerdown', (ev) => {
          this.callbacks.onDragStartItem({ kind: 'side', side: sideKind }, ev.global.x, ev.global.y);
        });
      }

      this.sidesLayer.addChild(card);
    });
  }
}
