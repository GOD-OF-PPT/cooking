import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import type { GameCatalog } from '@data/loader';
import { computeActiveWorkbenchScope } from '@sim/WorkbenchVisibility';
import type { OldManDuty, StageState, StationRuntime, UpgradeModifiers } from '@sim/types';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftNineSlice,
  drawDashedRect,
  fitTextWidth,
} from '@ui/CraftComponents';
import type { AtlasRegistry } from './AtlasRegistry';

export const APPLIANCE_BAY_TOP_Y = 306;
export const APPLIANCE_BAY_HEIGHT = 362;
export const APPLIANCE_BAY_BOTTOM_Y = APPLIANCE_BAY_TOP_Y + APPLIANCE_BAY_HEIGHT; // 668

export const BAY_RECTS = [
  { index: 0 as const, x: 10, y: 318, w: 176, h: 334, duty: 'SPIT_POST' as OldManDuty },
  { index: 1 as const, x: 194, y: 318, w: 176, h: 334, duty: 'FRY_PREP' as OldManDuty },
  { index: 2 as const, x: 380, y: 318, w: 176, h: 334, duty: 'GRILL_DRINK' as OldManDuty },
  { index: 3 as const, x: 564, y: 318, w: 176, h: 334, duty: 'GRILL_DRINK' as OldManDuty },
] as const;

export interface ApplianceBayCallbacks {
  onCarveSpit: (strokes: number) => void;
  onTapFryer: (preferKibbeh?: boolean) => void;
  onTapGrill: () => void;
  onTapDrinkSoup: (targetSide?: 'orange_juice' | 'cola' | 'soup' | 'basbousa') => void;
  onExtinguishAll: () => void;
  onClearHazard: () => void;
  onAssignOldManDuty: (duty: OldManDuty) => void;
}

const CHAPTER_WALL_STYLE: Record<number, { wallBg: number; plank: number; tileA: number; tileB: number }> = {
  1: { wallBg: 0x5c3c24, plank: 0x452b18, tileA: 0xb97149, tileB: 0xa45e3a },
  2: { wallBg: 0x454d59, plank: 0x333a44, tileA: 0xa87654, tileB: 0x946446 },
  3: { wallBg: 0x2c4b59, plank: 0x1d3540, tileA: 0xb0704b, tileB: 0x995d3c },
  4: { wallBg: 0x442321, plank: 0x2f1514, tileA: 0x944b36, tileB: 0x7d3c2b },
};

/**
 * V7 Option A — First-Person Close-Up Tactile Appliance Bay (`Y: 306..668`, matching `v7_option_a_appliance_bay.jpg`):
 * Completely replaces the old top-down 8×6 autopilot chessboard with 4 huge finger-sized close-up cooking bays
 * (`SPIT`, `FRYER/PREP`, `PANINI GRILL`, `DRINKS & SOUP`), a center-mounted interactive Red Foam Fire Extinguisher,
 * live rotating Brass Sear Dials, animated steam/oil bubbles, first-person chapter hazards, and the peeking
 * Red-Fez Wool Old Man (`驻守`) behind whichever single bay the player stations him on!
 */
export class ApplianceBayView {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly atlases: AtlasRegistry;
  private readonly unlockedRecipes: readonly string[];
  private readonly mods: UpgradeModifiers;
  private readonly callbacks: ApplianceBayCallbacks;

  private readonly stageRoot = new Container();
  private readonly backdropLayer = new Container();
  private readonly oldManLayer = new Container();
  private readonly baysLayer = new Container();
  private readonly extinguisherLayer = new Container();
  private readonly fxLayer = new Graphics();
  private readonly hazardLayer = new Container();
  private readonly hintHaloLayer = new Graphics();

  private spitKnifeSprite: Sprite | null = null;
  private spitKnifeBaseY = 486;
  private knifeSlashTimer = 0;

  private lastDigest = '';
  private animClock = 0;
  private hintBayIndex: number | null = null;
  private hintTimer = 0;

  constructor(
    catalog: GameCatalog,
    atlases: AtlasRegistry,
    state: StageState,
    unlockedRecipes: readonly string[],
    mods: UpgradeModifiers,
    callbacks: ApplianceBayCallbacks,
  ) {
    this.catalog = catalog;
    this.atlases = atlases;
    this.unlockedRecipes = unlockedRecipes;
    this.mods = mods;
    this.callbacks = callbacks;

    this.stageRoot.pivot.set(375, APPLIANCE_BAY_TOP_Y + APPLIANCE_BAY_HEIGHT / 2);
    this.stageRoot.position.set(375, APPLIANCE_BAY_TOP_Y + APPLIANCE_BAY_HEIGHT / 2);
    this.view.addChild(this.stageRoot);

    this.stageRoot.addChild(
      this.backdropLayer,
      this.oldManLayer,
      this.baysLayer,
      this.extinguisherLayer,
      this.fxLayer,
      this.hintHaloLayer,
      this.hazardLayer,
    );

    this.buildStaticRecessedCounter(state.chapter);
  }

  public flashBayHint(bayIndex: 0 | 1 | 2 | 3): void {
    this.hintBayIndex = bayIndex;
    this.hintTimer = 1.8;
  }

  public getBayScreenCenter(bayIndex: 0 | 1 | 2 | 3): { x: number; y: number } {
    const r = BAY_RECTS[bayIndex]!;
    return { x: r.x + r.w / 2, y: r.y + r.h * 0.52 };
  }

  private buildStaticRecessedCounter(chapter: number): void {
    const palette = CHAPTER_WALL_STYLE[chapter] ?? CHAPTER_WALL_STYLE[1]!;

    // 1. Warm recessed balsa-wood stall back wall (`Y: 306..556`)
    const wallG = new Graphics();
    wallG.rect(0, APPLIANCE_BAY_TOP_Y, 750, 250).fill({ color: palette.wallBg });
    for (let x = 24; x < 750; x += 42) {
      wallG
        .moveTo(x, APPLIANCE_BAY_TOP_Y)
        .lineTo(x, 554)
        .stroke({ color: palette.plank, width: 2, alpha: 0.48 });
    }
    // Warm top wood beam & recessed under-sill shadow directly below customer sill
    wallG.rect(0, APPLIANCE_BAY_TOP_Y, 750, 14).fill({ color: 0x1e1109, alpha: 0.52 });
    wallG.rect(0, APPLIANCE_BAY_TOP_Y + 14, 750, 12).fill({ color: 0x1e1109, alpha: 0.22 });
    // Subtle recessed side brick/wood cheeks framing the close-up bay
    wallG.rect(0, APPLIANCE_BAY_TOP_Y, 10, APPLIANCE_BAY_HEIGHT).fill({ color: 0x2e1b10 });
    wallG.rect(740, APPLIANCE_BAY_TOP_Y, 10, APPLIANCE_BAY_HEIGHT).fill({ color: 0x2e1b10 });
    // Subtle vertical divider rail between Bay 2 & Bay 3 supporting the central Red Extinguisher!
    wallG.rect(370, APPLIANCE_BAY_TOP_Y + 6, 10, 246).fill({ color: 0x3b2416 });
    wallG.rect(372, APPLIANCE_BAY_TOP_Y + 6, 2, 246).fill({ color: 0x7a5131, alpha: 0.55 });
    this.backdropLayer.addChild(wallG);

    // Optional subtle textured floor photo tint blended into back wall for authentic stop-motion grain
    const floorTex = this.atlases.getCraftBackdrop('bg_diorama_floor');
    if (floorTex) {
      const sp = new Sprite(floorTex);
      sp.anchor.set(0, 0);
      sp.position.set(0, APPLIANCE_BAY_TOP_Y);
      sp.width = 750;
      sp.height = 246;
      sp.alpha = 0.26;
      this.backdropLayer.addChild(sp);
    }

    // 2. 2.5D Terracotta-Tiled Close-Up Appliance Counter Slab (`Y: 546..654`)
    const deckG = new Graphics();
    deckG
      .rect(0, 544, 750, 108)
      .fill({ color: palette.tileA })
      .stroke({ color: 0x3b2416, width: 2 });
    const cols = 10;
    const tileW = 750 / cols;
    const rows = 2;
    const tileH = 54;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = c * tileW;
        const ty = 544 + r * tileH;
        const shade = (r + c) % 2 === 0 ? palette.tileA : palette.tileB;
        deckG
          .rect(tx + 1.5, ty + 1.5, tileW - 3, tileH - 3)
          .fill({ color: shade })
          .stroke({ color: 0x5c3320, width: 1.4, alpha: 0.45 });
        // Warm highlight bevel on tile top edge
        deckG
          .moveTo(tx + 3, ty + 3)
          .lineTo(tx + tileW - 3, ty + 3)
          .stroke({ color: 0xf4d8b8, width: 1.2, alpha: 0.22 });
      }
    }
    // Carved dark-walnut front fascia ledge separating Appliance Bay from Row 1 Terracotta Bowls
    deckG
      .rect(0, 650, 750, 18)
      .fill({ color: 0x4b2f1c })
      .stroke({ color: 0x231710, width: 2 });
    deckG.rect(0, 652, 750, 3).fill({ color: 0x9c6e44, alpha: 0.65 });
    this.backdropLayer.addChild(deckG);
  }

  private findStation(state: StageState, type: string): StationRuntime | undefined {
    for (const s of state.stations.values()) {
      if (s.type === type) return s;
    }
    return undefined;
  }

  private computeNeedleDeg(st: StationRuntime): number {
    if (st.state === 'IDLE') return -72;
    if (st.state === 'PROCESSING') return -72 + st.progress * 48;
    if (st.state === 'READY') {
      const win = st.type === 'GRILL' ? (this.mods.grillSlots >= 2 ? 5.5 : 2.6) : 3.5;
      return -20 + Math.min(1, st.overcookTimer / Math.max(0.5, win)) * 44;
    }
    if (st.state === 'OVERCOOK_WARN') {
      const win = st.type === 'GRILL' ? (this.mods.grillSlots >= 2 ? 5.5 : 2.6) : 3.5;
      return 28 + Math.min(1, Math.max(0, st.overcookTimer - win) / 3.2) * 44;
    }
    return 76;
  }

  public sync(state: StageState, dt: number): void {
    this.animClock += dt;
    if (this.hintTimer > 0) {
      this.hintTimer = Math.max(0, this.hintTimer - dt);
      if (this.hintTimer <= 0) this.hintBayIndex = null;
    }
    if (this.knifeSlashTimer > 0) {
      this.knifeSlashTimer = Math.max(0, this.knifeSlashTimer - dt);
      if (this.spitKnifeSprite && !this.spitKnifeSprite.destroyed) {
        const t = 1 - this.knifeSlashTimer / 0.22;
        this.spitKnifeSprite.y = this.spitKnifeBaseY + Math.sin(t * Math.PI) * 54;
        this.spitKnifeSprite.rotation = -0.35 + Math.sin(t * Math.PI) * 0.25;
      }
    }

    // Subtle pirate-ship wave rock in Chapter 3!
    if (state.chapter === 3) {
      this.stageRoot.rotation = Math.sin(this.animClock * 1.6) * 0.014;
    } else {
      this.stageRoot.rotation = 0;
    }

    const spit = this.findStation(state, 'SPIT');
    const fryer = this.findStation(state, 'FRYER');
    const grill = this.findStation(state, 'GRILL');
    const soda = this.findStation(state, 'SODA_MACHINE');
    const soup = this.findStation(state, 'SOUP_POT');

    // Continuous 60FPS steam / bubbling oil / hint halo effects (zero object rebuild!)
    this.drawLiveParticleFx(state, fryer, grill, soda, soup);

    const anyFire = Array.from(state.stations.values()).some(
      (s) => s.onFire || s.state === 'BURNED_ON_FIRE',
    );
    const activeWrapReadyForGrill = Boolean(
      grill &&
        grill.state === 'IDLE' &&
        !grill.onFire &&
        state.workbench.activeWrap &&
        state.workbench.activeWrap.bitmask !== 0 &&
        !state.workbench.activeWrap.grilled &&
        !state.workbench.activeWrap.burned,
    );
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

    const pulseHalf = Math.floor(this.animClock * 4) % 2;
    const digest = [
      state.oldManDuty,
      state.actors.AI_OR_P2.speedBuffTimer > 0 ? 1 : 0,
      spit ? `${spit.spitPortions}:${spit.spitShaveTaps}:${spit.onFire ? 1 : 0}` : 'n',
      fryer
        ? `${fryer.state}:${Math.round(fryer.progress * 10)}:${Math.round(this.computeNeedleDeg(fryer) / 6)}:${fryer.item?.kind ?? ''}:${fryer.onFire ? 1 : 0}`
        : 'n',
      grill
        ? `${grill.state}:${Math.round(grill.progress * 10)}:${Math.round(this.computeNeedleDeg(grill) / 6)}:${grill.onFire ? 1 : 0}`
        : 'n',
      soda ? `${soda.state}:${Math.round(soda.progress * 8)}` : 'n',
      soup ? `${soup.state}:${soup.soupServingsLeft}:${soup.onFire ? 1 : 0}` : 'n',
      state.workbench.trays.meat,
      state.workbench.trays.fries,
      state.workbench.trays.kibbeh,
      state.workbench.trays.orangeJuice,
      state.workbench.trays.cola,
      state.workbench.trays.soup,
      state.workbench.trays.basbousa,
      activeWrapReadyForGrill ? 1 : 0,
      anyCustomerWantsGrill ? 1 : 0,
      anyFire ? `f${pulseHalf}` : 'ok',
      state.bayHazard
        ? `${state.bayHazard.kind}:${state.bayHazard.bayIndex}:${state.bayHazard.tapsLeft}:${Math.ceil(state.bayHazard.timer)}`
        : 'nh',
    ].join('|');

    if (digest === this.lastDigest) return;
    this.lastDigest = digest;

    this.oldManLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.baysLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.extinguisherLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.hazardLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.spitKnifeSprite = null;

    this.renderPeekingOldMan(state);
    this.renderBay1Spit(state, spit);
    this.renderBay2FryerOrPrep(state, fryer);
    this.renderBay3GrillOrPrep(state, grill, activeWrapReadyForGrill, anyCustomerWantsGrill);
    this.renderBay4DrinkSoupOrHearth(state, soda, soup);
    this.renderCenterExtinguisher(state, anyFire);
    this.renderBayHazardOverlay(state);
  }

  /** Renders the adorable Red-Fez Wool Old Man peeking right behind whichever single bay he is stationed on! */
  private renderPeekingOldMan(state: StageState): void {
    const duty = state.oldManDuty === 'SPIT_SOUP' ? 'GRILL_DRINK' : state.oldManDuty;
    if (duty === 'HALL_GUARD') return; // Shown peeking in UpperStreetView sill when on Hall Guard!

    const bayIdx = duty === 'SPIT_POST' ? 0 : duty === 'FRY_PREP' ? 1 : 2;
    const rect = BAY_RECTS[bayIdx]!;
    const cx = rect.x + rect.w / 2 + (bayIdx === 0 ? 18 : 0);
    const cy = 414;
    const isBuffed = state.actors.AI_OR_P2.speedBuffTimer > 0;

    const omTex =
      this.atlases.getCraftSprite(isBuffed ? 'char_oldman_work' : 'char_oldman_idle') ??
      this.atlases.getCraftSprite('char_oldman');
    if (omTex) {
      const sp = new Sprite(omTex);
      sp.anchor.set(0.5, 0.8);
      const targetH = 122;
      const ratio = omTex.width / Math.max(1, omTex.height);
      sp.height = targetH;
      sp.width = Math.round(targetH * ratio);
      sp.position.set(cx, cy + 44);
      this.oldManLayer.addChild(sp);
    }

    // Stitched cream-linen `驻守` plaque pinned right beside Old Man's shoulder (matching Option A mockup!)
    const pinW = 74;
    const pinH = 30;
    const pinX = Math.min(rect.x + rect.w - pinW - 4, cx + 22);
    const pinY = 326;
    const pin = new Container();
    pin.position.set(pinX, pinY);
    const slice = createCraftNineSlice('ui_btn_linen', pinW, pinH, 0.24);
    if (slice) {
      if (isBuffed) slice.tint = 0xffe48c;
      pin.addChild(slice);
    } else {
      const bg = new Graphics();
      bg.roundRect(0, 0, pinW, pinH, 7)
        .fill({ color: isBuffed ? 0xfacc15 : CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.6 });
      pin.addChild(bg);
    }
    const txt = new Text({
      text: isBuffed ? '旋风!' : '驻守',
      style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
    });
    txt.anchor.set(0.5);
    txt.position.set(pinW / 2, pinH / 2);
    pin.addChild(txt);
    this.oldManLayer.addChild(pin);
  }

  /** Renders a neat top-right clickable `[驻守]` pin on bays Old Man is NOT currently stationed on. */
  private addDutyPin(parent: Container, bayW: number, targetDuty: OldManDuty, currentDuty: OldManDuty): void {
    const normCurrent = currentDuty === 'SPIT_SOUP' ? 'GRILL_DRINK' : currentDuty;
    if (normCurrent === targetDuty) return;

    const pw = 56;
    const ph = 26;
    const pin = new Container();
    pin.position.set(bayW - pw - 6, 8);
    const bg = new Graphics();
    bg.roundRect(0, 0, pw, ph, 7)
      .fill({ color: 0x3b2416, alpha: 0.78 })
      .stroke({ color: 0xd4b483, width: 1.4 });
    const txt = new Text({
      text: '唤老头',
      style: { fontFamily: CRAFT_FONT, fontSize: 11, fontWeight: '800', fill: 0xf4e6d2 },
    });
    txt.anchor.set(0.5);
    txt.position.set(pw / 2, ph / 2);
    pin.addChild(bg, txt);

    pin.eventMode = 'static';
    pin.cursor = 'pointer';
    pin.on('pointerdown', (ev) => {
      ev.stopPropagation();
      this.callbacks.onAssignOldManDuty(targetDuty);
    });
    parent.addChild(pin);
  }

  /** Multi-layered stop-motion felt flame tongues (crimson -> tangerine -> butter-yellow core). */
  private drawStopMotionFlame(g: Graphics, cx: number, cy: number, size: number): void {
    const s = size / 68;
    // Outer crimson felt flame
    g.moveTo(cx, cy - 34 * s)
      .bezierCurveTo(cx + 22 * s, cy - 14 * s, cx + 28 * s, cy + 16 * s, cx, cy + 30 * s)
      .bezierCurveTo(cx - 28 * s, cy + 16 * s, cx - 22 * s, cy - 14 * s, cx, cy - 34 * s)
      .fill({ color: 0xdc2626 })
      .stroke({ color: 0x3b1708, width: 2.2 });
    // Mid tangerine flame
    g.moveTo(cx + 2 * s, cy - 20 * s)
      .bezierCurveTo(cx + 16 * s, cy - 4 * s, cx + 19 * s, cy + 15 * s, cx, cy + 25 * s)
      .bezierCurveTo(cx - 19 * s, cy + 15 * s, cx - 15 * s, cy - 5 * s, cx + 2 * s, cy - 20 * s)
      .fill({ color: 0xf97316 });
    // Inner butter-yellow core
    g.moveTo(cx, cy - 4 * s)
      .bezierCurveTo(cx + 9 * s, cy + 5 * s, cx + 10 * s, cy + 17 * s, cx, cy + 22 * s)
      .bezierCurveTo(cx - 10 * s, cy + 17 * s, cx - 9 * s, cy + 5 * s, cx, cy - 4 * s)
      .fill({ color: 0xfef08a });
  }

  private drawBrassSearDial(parent: Container, cx: number, cy: number, size: number, deg: number, active: boolean): void {
    const dialTex = this.atlases.getCraftSprite('ui_brass_dial');
    if (!dialTex) return;
    const dial = new Container();
    dial.position.set(cx, cy);
    const dsp = new Sprite(dialTex);
    dsp.anchor.set(0.5);
    dsp.width = size;
    dsp.height = size;
    dsp.alpha = active ? 1 : 0.72;
    dial.addChild(dsp);

    const rad = ((deg - 90) * Math.PI) / 180;
    const needle = new Graphics();
    needle
      .moveTo(0, 0)
      .lineTo(Math.cos(rad) * (size * 0.34), Math.sin(rad) * (size * 0.34))
      .stroke({ color: 0x2b1708, width: 3, cap: 'round' });
    needle.circle(0, 0, 3.6).fill({ color: 0xba5a3c }).stroke({ color: 0x2b1708, width: 1.2 });
    dial.addChild(needle);
    parent.addChild(dial);
  }

  private addBottomActionTag(
    parent: Container,
    bayW: number,
    bayH: number,
    label: string,
    tone: 'linen' | 'gold' | 'crimson' | 'sage',
  ): void {
    const tw = bayW - 14;
    const th = 30;
    const tag = new Graphics();
    const fill =
      tone === 'crimson'
        ? 0xb91c1c
        : tone === 'gold'
          ? 0xfacc15
          : tone === 'sage'
            ? CRAFT_PALETTE.sage
            : CRAFT_PALETTE.linen;
    const stroke = tone === 'crimson' ? 0xfef08a : CRAFT_PALETTE.espresso;
    const textFill = tone === 'crimson' || tone === 'sage' ? 0xfef9c3 : CRAFT_PALETTE.espresso;

    tag
      .roundRect(7, bayH - th - 6, tw, th, 8)
      .fill({ color: fill })
      .stroke({ color: stroke, width: 1.8 });
    parent.addChild(tag);

    const txt = new Text({
      text: label,
      style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: textFill },
    });
    txt.anchor.set(0.5);
    txt.position.set(bayW / 2, bayH - th / 2 - 6);
    fitTextWidth(txt, tw - 12);
    parent.addChild(txt);
  }

  /** Bay 1 (`X: 10..186`): Giant Close-Up Rotating Shawarma Meat Spit + Downward Swipe/Tap Carving Knife */
  private renderBay1Spit(state: StageState, spit: StationRuntime | undefined): void {
    const r = BAY_RECTS[0];
    const bay = new Container();
    bay.position.set(r.x, r.y);
    bay.hitArea = new Rectangle(0, 0, r.w, r.h);
    bay.eventMode = 'static';
    bay.cursor = 'ns-resize';

    const portions = spit?.spitPortions ?? 18;
    const maxPortions = spit?.spitMaxPortions ?? 18;
    const isEmpty = portions <= 0;
    const meatLow = state.workbench.trays.meat <= 1;

    // Ground contact shadow on terracotta tile deck
    const sh = new Graphics();
    sh.ellipse(r.w / 2, 266, 68, 22).fill({ color: 0x160d08, alpha: 0.34 });
    if (meatLow || isEmpty) {
      sh.roundRect(2, 2, r.w - 4, r.h - 4, 14).stroke({
        color: isEmpty ? 0xef4444 : 0xfacc15,
        width: 3,
        alpha: 0.85,
      });
    }
    bay.addChild(sh);

    const spitTex = this.atlases.getCraftSprite(
      this.mods.spitAutoLv2 || this.mods.spitAutoLv3 ? 'st_spit_lv2' : 'st_spit',
    );
    if (spitTex) {
      const sp = new Sprite(spitTex);
      sp.anchor.set(0.5, 0.88);
      const h = 198;
      const ratio = spitTex.width / Math.max(1, spitTex.height);
      sp.height = h;
      sp.width = Math.round(h * ratio * (0.68 + 0.32 * (portions / Math.max(1, maxPortions))));
      sp.position.set(r.w / 2 - 8, 276);
      if (isEmpty) sp.alpha = 0.55;
      bay.addChild(sp);
    }

    // Diagonal carving knife hovering beside meat cone (glides down on swipe or tap!)
    const knifeTex = this.atlases.getCraftSprite('prop_knife_spit');
    if (knifeTex && !isEmpty) {
      const ksp = new Sprite(knifeTex);
      ksp.anchor.set(0.5);
      ksp.width = 86;
      ksp.height = 86;
      ksp.position.set(r.w / 2 + 34, 178);
      ksp.rotation = -0.35;
      this.spitKnifeSprite = ksp;
      this.spitKnifeBaseY = 178;
      bay.addChild(ksp);
    }

    // Portion indicator badge at top-left
    const pBadge = new Graphics();
    pBadge
      .roundRect(6, 8, 86, 26, 7)
      .fill({ color: isEmpty ? 0x991b1b : CRAFT_PALETTE.linen, alpha: 0.94 })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
    const pTxt = new Text({
      text: isEmpty ? '肉柱空!' : `肉柱 ${portions}/${maxPortions}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 12,
        fontWeight: '900',
        fill: isEmpty ? 0xfef9c3 : CRAFT_PALETTE.espresso,
      },
    });
    pTxt.anchor.set(0.5);
    pTxt.position.set(49, 21);
    fitTextWidth(pTxt, 78);
    bay.addChild(pBadge, pTxt);

    this.addDutyPin(bay, r.w, 'SPIT_POST', state.oldManDuty);
    this.addBottomActionTag(
      bay,
      r.w,
      r.h,
      isEmpty ? '点此换新肉柱!' : meatLow ? '↓ 划刀削肉补碗!' : '↓ 下滑/点按削肉',
      isEmpty ? 'crimson' : meatLow ? 'gold' : 'linen',
    );

    // Silky Mobile Dual-Gesture: continuous downward swipe (`>= 18px` per stroke) OR simple tap!
    let dragY: number | null = null;
    let swipedInGesture = false;
    bay.on('pointerdown', (ev) => {
      dragY = ev.global.y;
      swipedInGesture = false;
    });
    bay.on('pointermove', (ev) => {
      if (dragY === null) return;
      const dy = ev.global.y - dragY;
      if (this.spitKnifeSprite && !this.spitKnifeSprite.destroyed) {
        this.spitKnifeSprite.y = Math.max(150, Math.min(238, 178 + dy * 0.7));
      }
      if (dy >= 20) {
        swipedInGesture = true;
        dragY = ev.global.y;
        this.knifeSlashTimer = 0.22;
        this.callbacks.onCarveSpit(2); // 1 juicy downward stroke carves full batch!
      }
    });
    bay.on('pointerup', () => {
      if (!swipedInGesture && dragY !== null) {
        this.knifeSlashTimer = 0.22;
        this.callbacks.onCarveSpit(1);
      }
      dragY = null;
      swipedInGesture = false;
    });
    bay.on('pointerupoutside', () => {
      dragY = null;
      swipedInGesture = false;
    });

    this.baysLayer.addChild(bay);
  }

  /** Bay 2 (`X: 194..370`): Close-Up Brass Double-Basket Fryer + Brass Sear Dial (or Fresh Chop Prep on 1-1) */
  private renderBay2FryerOrPrep(state: StageState, fryer: StationRuntime | undefined): void {
    const r = BAY_RECTS[1];
    const bay = new Container();
    bay.position.set(r.x, r.y);
    bay.hitArea = new Rectangle(0, 0, r.w, r.h);
    bay.eventMode = 'static';
    bay.cursor = 'pointer';

    const sh = new Graphics();
    sh.ellipse(r.w / 2, 266, 70, 22).fill({ color: 0x160d08, alpha: 0.34 });
    bay.addChild(sh);

    if (!fryer) {
      // Level 1-1: Fresh Pickle & Garlic Chopping Prep Board!
      const chopTex = this.atlases.getCraftSprite('st_chop');
      if (chopTex) {
        const sp = new Sprite(chopTex);
        sp.anchor.set(0.5, 0.85);
        sp.width = 148;
        sp.height = Math.round((148 * chopTex.height) / Math.max(1, chopTex.width));
        sp.position.set(r.w / 2, 270);
        bay.addChild(sp);
      }
      const needPrep = state.workbench.trays.pickle <= 2 || state.workbench.trays.mayo <= 3;
      this.addDutyPin(bay, r.w, 'FRY_PREP', state.oldManDuty);
      this.addBottomActionTag(
        bay,
        r.w,
        r.h,
        needPrep ? '点此现切黄瓜/酱!' : '鲜切备菜台',
        needPrep ? 'gold' : 'linen',
      );
      bay.on('pointerdown', () => this.callbacks.onTapFryer(false));
      this.baysLayer.addChild(bay);
      return;
    }

    const isBurning = fryer.onFire || fryer.state === 'BURNED_ON_FIRE';
    const isWarn = fryer.state === 'OVERCOOK_WARN';
    const isReady = fryer.state === 'READY';
    const isCooking = fryer.state === 'PROCESSING';
    const friesLow = state.workbench.trays.fries <= 1;

    if (isBurning || isWarn || isReady || (friesLow && fryer.state === 'IDLE')) {
      const ring = new Graphics();
      ring.roundRect(2, 2, r.w - 4, r.h - 4, 14).stroke({
        color: isBurning || isWarn ? 0xef4444 : 0xfacc15,
        width: 3.4,
      });
      bay.addChild(ring);
    }

    const fryerTex = this.atlases.getCraftSprite(this.mods.frySlots >= 2 ? 'st_fryer_lv2' : 'st_fryer');
    if (fryerTex) {
      const sp = new Sprite(fryerTex);
      sp.anchor.set(0.5, 0.86);
      const w = 152;
      sp.width = w;
      sp.height = Math.round((w * fryerTex.height) / Math.max(1, fryerTex.width));
      sp.position.set(r.w / 2, isReady ? 260 : 272);
      bay.addChild(sp);
    }

    // Live Brass Sear Dial mounted right on front-right corner of Fryer!
    this.drawBrassSearDial(bay, r.w - 34, 248, 52, this.computeNeedleDeg(fryer), isCooking || isReady || isWarn);

    if (isBurning) {
      const fg = new Graphics();
      this.drawStopMotionFlame(fg, r.w / 2, 174, 72);
      bay.addChild(fg);
    }

    // Optional Kibbeh quick-drop pill when Kibbeh unlocked (`3-2`+) & Fryer idle
    if (this.unlockedRecipes.includes('R13_CRISPY_KIBBEH') && fryer.state === 'IDLE' && !isBurning) {
      const kBtn = new Container();
      kBtn.position.set(6, 8);
      const kbBg = new Graphics();
      kbBg
        .roundRect(0, 0, 74, 26, 7)
        .fill({ color: state.workbench.trays.kibbeh <= 1 ? 0xfacc15 : CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
      const kbTxt = new Text({
        text: `炸克比(${state.workbench.trays.kibbeh})`,
        style: { fontFamily: CRAFT_FONT, fontSize: 11, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
      });
      kbTxt.anchor.set(0.5);
      kbTxt.position.set(37, 13);
      fitTextWidth(kbTxt, 66);
      kBtn.addChild(kbBg, kbTxt);
      kBtn.eventMode = 'static';
      kBtn.cursor = 'pointer';
      kBtn.on('pointerdown', (ev) => {
        ev.stopPropagation();
        this.callbacks.onTapFryer(true);
      });
      bay.addChild(kBtn);
    }

    this.addDutyPin(bay, r.w, 'FRY_PREP', state.oldManDuty);

    const tagLabel = isBurning
      ? '油锅起火·点此灭火!'
      : isWarn
        ? '冒烟快糊·速提篮!'
        : isReady
          ? '黄金香脆·提篮!'
          : isCooking
            ? `滋滋油炸 ${Math.round(fryer.progress * 100)}%`
            : friesLow
              ? '薯条见底·点此下篮!'
              : '点此下篮炸薯';
    const tagTone =
      isBurning || isWarn ? 'crimson' : isReady || friesLow ? 'gold' : isCooking ? 'sage' : 'linen';
    this.addBottomActionTag(bay, r.w, r.h, tagLabel, tagTone);

    bay.on('pointerdown', () => this.callbacks.onTapFryer(false));
    this.baysLayer.addChild(bay);
  }

  /** Bay 3 (`X: 380..554`): Close-Up Cast-Iron Panini Press + Live Brass Sear Dial (or Condiment Station on 1-1..1-3) */
  private renderBay3GrillOrPrep(
    state: StageState,
    grill: StationRuntime | undefined,
    activeWrapReadyForGrill: boolean,
    anyCustomerWantsGrill: boolean,
  ): void {
    const r = BAY_RECTS[2];
    const bay = new Container();
    bay.position.set(r.x, r.y);
    bay.hitArea = new Rectangle(0, 0, r.w, r.h);
    bay.eventMode = 'static';
    bay.cursor = 'pointer';

    const sh = new Graphics();
    sh.ellipse(r.w / 2, 266, 70, 22).fill({ color: 0x160d08, alpha: 0.34 });
    bay.addChild(sh);

    if (!grill) {
      // Levels 1-1..1-3 before Panini Press unlocks: Fresh Sauce & Pickle Prep Station!
      const mayoTex = this.atlases.getCraftSprite('prop_bottle_mayo');
      const pickTex = this.atlases.getCraftSprite('food_pickle');
      if (pickTex) {
        const psp = new Sprite(pickTex);
        psp.anchor.set(0.5);
        psp.width = 96;
        psp.height = 96;
        psp.position.set(r.w / 2 - 22, 226);
        bay.addChild(psp);
      }
      if (mayoTex) {
        const msp = new Sprite(mayoTex);
        msp.anchor.set(0.5);
        msp.height = 104;
        msp.width = Math.round((104 * mayoTex.width) / Math.max(1, mayoTex.height));
        msp.position.set(r.w / 2 + 34, 214);
        bay.addChild(msp);
      }
      const lowCond = state.workbench.trays.pickle <= 2 || state.workbench.trays.mayo <= 3;
      this.addDutyPin(bay, r.w, 'GRILL_DRINK', state.oldManDuty);
      this.addBottomActionTag(
        bay,
        r.w,
        r.h,
        lowCond ? '点此补黄瓜与白酱!' : '酱料鲜切补给台',
        lowCond ? 'gold' : 'linen',
      );
      bay.on('pointerdown', () => this.callbacks.onTapGrill());
      this.baysLayer.addChild(bay);
      return;
    }

    const isBurning = grill.onFire || grill.state === 'BURNED_ON_FIRE';
    const isWarn = grill.state === 'OVERCOOK_WARN';
    const isReady = grill.state === 'READY';
    const isCooking = grill.state === 'PROCESSING';
    const shouldDropGlow = activeWrapReadyForGrill && anyCustomerWantsGrill;

    if (isBurning || isWarn || isReady || shouldDropGlow) {
      const ring = new Graphics();
      ring.roundRect(2, 2, r.w - 4, r.h - 4, 14).stroke({
        color: isBurning || isWarn ? 0xef4444 : 0xfacc15,
        width: 3.4,
      });
      if (shouldDropGlow) {
        drawDashedRect(ring, 8, 8, r.w - 16, r.h - 46, 0xfef08a, 7, 5, 1.8);
      }
      bay.addChild(ring);
    }

    const isSearing = isCooking || isReady || isWarn;
    const grillTex = this.atlases.getCraftSprite(isSearing ? 'st_grill_searing' : 'st_grill');
    if (grillTex) {
      const sp = new Sprite(grillTex);
      sp.anchor.set(0.5, 0.86);
      const w = 152;
      sp.width = w;
      sp.height = Math.round((w * grillTex.height) / Math.max(1, grillTex.width));
      sp.position.set(r.w / 2, 272);
      bay.addChild(sp);
    }

    // Live Brass Sear Dial mounted right on front-right of Panini Press!
    this.drawBrassSearDial(bay, r.w - 34, 248, 52, this.computeNeedleDeg(grill), isSearing);

    if (isBurning) {
      const fg = new Graphics();
      this.drawStopMotionFlame(fg, r.w / 2, 174, 72);
      bay.addChild(fg);
    }

    this.addDutyPin(bay, r.w, 'GRILL_DRINK', state.oldManDuty);

    const tagLabel = isBurning
      ? '压烤起火·点此灭火!'
      : isWarn
        ? '快糊了·立刻掀盖!'
        : isReady
          ? '黄金焦脆+35%·掀盖!'
          : isCooking
            ? `滋滋压烤 ${Math.round(grill.progress * 100)}%`
            : shouldDropGlow
              ? '点此放入卷饼压烤!'
              : '铸铁压烤铁板';
    const tagTone =
      isBurning || isWarn ? 'crimson' : isReady || shouldDropGlow ? 'gold' : isCooking ? 'sage' : 'linen';
    this.addBottomActionTag(bay, r.w, r.h, tagLabel, tagTone);

    bay.on('pointerdown', () => this.callbacks.onTapGrill());
    this.baysLayer.addChild(bay);
  }

  /** Bay 4 (`X: 564..740`): Hammered Copper Drink Dispenser & Clay Lentil Soup Pot (or Charcoal Hearth Bellows on 1-1/1-2) */
  private renderBay4DrinkSoupOrHearth(
    state: StageState,
    soda: StationRuntime | undefined,
    soup: StationRuntime | undefined,
  ): void {
    const r = BAY_RECTS[3];
    const bay = new Container();
    bay.position.set(r.x, r.y);
    bay.hitArea = new Rectangle(0, 0, r.w, r.h);
    bay.eventMode = 'static';
    bay.cursor = 'pointer';

    const sh = new Graphics();
    sh.ellipse(r.w / 2, 266, 68, 22).fill({ color: 0x160d08, alpha: 0.34 });
    bay.addChild(sh);

    const scope = computeActiveWorkbenchScope(this.catalog, this.unlockedRecipes, this.mods);
    const bay4Sides = scope.sideTrays.filter(
      (s): s is 'orange_juice' | 'cola' | 'soup' | 'basbousa' =>
        s === 'orange_juice' || s === 'cola' || s === 'soup' || s === 'basbousa',
    );

    if (bay4Sides.length === 0) {
      // Levels 1-1..1-2: Warm Charcoal Hearth Bellows boosting Hearth Fever!
      const glow = new Graphics();
      glow.ellipse(r.w / 2, 232, 54, 18).fill({ color: 0x2b1708, alpha: 0.72 });
      glow.circle(r.w / 2, 200, 52).fill({ color: 0xf97316, alpha: 0.22 });
      this.drawStopMotionFlame(glow, r.w / 2, 194, 76);
      bay.addChild(glow);
      this.addBottomActionTag(bay, r.w, r.h, '点此鼓风旺火 +18%', 'gold');
      bay.on('pointerdown', () => this.callbacks.onTapDrinkSoup());
      this.baysLayer.addChild(bay);
      return;
    }

    const hasCola = bay4Sides.includes('cola');
    const hasSoup = bay4Sides.includes('soup');
    const hasOJ = bay4Sides.includes('orange_juice');
    const hasBasbousa = bay4Sides.includes('basbousa');

    // Copper Drink Dispenser (`st_soda_lv2` / `st_soda`) or Orange Juice Cooler
    if (hasCola || hasOJ) {
      const dispTex = this.atlases.getCraftSprite(
        hasCola ? (this.mods.colaAutoCup ? 'st_soda_lv2' : 'st_soda') : 'food_orange_juice',
      );
      if (dispTex) {
        const sp = new Sprite(dispTex);
        sp.anchor.set(0.5, 0.86);
        const targetH = hasCola ? 148 : 122;
        sp.height = targetH;
        sp.width = Math.round((targetH * dispTex.width) / Math.max(1, dispTex.height));
        sp.position.set(hasSoup || hasBasbousa ? r.w / 2 - 28 : r.w / 2, 244);
        bay.addChild(sp);
      }
    }

    // Clay Lentil Soup Pot (`st_soup_pot`) or Basbousa warmer tucked beside drink dispenser
    if (hasSoup || hasBasbousa) {
      const potTex = this.atlases.getCraftSprite(hasSoup ? 'st_soup_pot' : 'food_basbousa');
      if (potTex) {
        const sp = new Sprite(potTex);
        sp.anchor.set(0.5, 0.86);
        const w = hasSoup ? 100 : 86;
        sp.width = w;
        sp.height = Math.round((w * potTex.height) / Math.max(1, potTex.width));
        sp.position.set(hasCola || hasOJ ? r.w / 2 + 38 : r.w / 2, 278);
        bay.addChild(sp);
      }
    }

    const isPouring = soda?.state === 'PROCESSING';
    if (isPouring && soda) {
      const bar = new Graphics();
      bar.roundRect(18, 256, r.w - 36, 12, 5).fill({ color: 0x1c0f08 });
      bar.roundRect(20, 258, Math.max(8, (r.w - 40) * soda.progress), 8, 4).fill({ color: 0x38bdf8 });
      bay.addChild(bar);
    }

    const anySideLow = bay4Sides.some((s) => {
      const tk = s === 'orange_juice' ? 'orangeJuice' : s;
      return state.workbench.trays[tk] <= 1;
    });
    if (anySideLow || soup?.onFire) {
      const ring = new Graphics();
      ring.roundRect(2, 2, r.w - 4, r.h - 4, 14).stroke({
        color: soup?.onFire ? 0xef4444 : 0xfacc15,
        width: 3,
      });
      bay.addChild(ring);
    }

    const tagLabel = soup?.onFire
      ? '汤锅起火·灭火!'
      : isPouring
        ? '正在接杯·连点加速'
        : anySideLow
          ? '饮品/汤告急·点补!'
          : hasSoup
            ? '点此接饮 / 盛热汤'
            : hasCola
              ? '点此现打冰可乐'
              : '点此补冰橙汁';
    this.addBottomActionTag(
      bay,
      r.w,
      r.h,
      tagLabel,
      soup?.onFire ? 'crimson' : anySideLow ? 'gold' : isPouring ? 'sage' : 'linen',
    );

    bay.on('pointerdown', () => this.callbacks.onTapDrinkSoup());
    this.baysLayer.addChild(bay);
  }

  /** Center-mounted Interactive Red Foam Fire Extinguisher on the wooden divider post (`X: 375, Y: 386`). */
  private renderCenterExtinguisher(_state: StageState, anyFire: boolean): void {
    const ext = new Container();
    ext.position.set(375, anyFire ? 394 : 386);
    ext.hitArea = new Rectangle(-38, -46, 76, 94);
    ext.eventMode = 'static';
    ext.cursor = 'pointer';
    ext.on('pointerdown', (ev) => {
      ev.stopPropagation();
      this.callbacks.onExtinguishAll();
    });

    if (anyFire) {
      const halo = new Graphics();
      halo
        .circle(0, 0, 38)
        .fill({ color: 0xef4444, alpha: 0.34 })
        .stroke({ color: 0xfef08a, width: 3.2 });
      ext.addChild(halo);
    } else {
      // Subtle brass wall-mount clamp behind idle extinguisher (cleanly tucked on center wood divider!)
      const mount = new Graphics();
      mount
        .roundRect(-14, -22, 28, 44, 6)
        .fill({ color: 0x2b1708, alpha: 0.55 })
        .stroke({ color: 0xb68b54, width: 1.4, alpha: 0.72 });
      ext.addChild(mount);
    }

    const extTex = this.atlases.getCraftSprite('st_extinguisher');
    if (extTex) {
      const sp = new Sprite(extTex);
      sp.anchor.set(0.5);
      const h = anyFire ? 78 : 64;
      sp.height = h;
      sp.width = Math.round((h * extTex.width) / Math.max(1, extTex.height));
      ext.addChild(sp);
    }

    if (anyFire) {
      const pill = new Graphics();
      pill
        .roundRect(-34, 32, 68, 22, 6)
        .fill({ color: 0xb91c1c })
        .stroke({ color: 0xfef08a, width: 1.6 });
      const txt = new Text({
        text: '点我灭火!',
        style: { fontFamily: CRAFT_FONT, fontSize: 11, fontWeight: '900', fill: 0xfef9c3 },
      });
      txt.anchor.set(0.5);
      txt.position.set(0, 43);
      ext.addChild(pill, txt);
    }

    this.extinguisherLayer.addChild(ext);
  }

  /** Renders First-Person Chapter Hazards (Ch2 Truck Shutter, Ch3 Wharf Rat, Ch4 Volcano Spark) directly on the affected Bay! */
  private renderBayHazardOverlay(state: StageState): void {
    const hz = state.bayHazard;
    if (!hz) return;
    const r = BAY_RECTS[hz.bayIndex]!;
    const node = new Container();
    node.position.set(r.x, r.y);
    node.hitArea = new Rectangle(0, 0, r.w, r.h);
    node.eventMode = 'static';
    node.cursor = 'pointer';
    node.on('pointerdown', (ev) => {
      ev.stopPropagation();
      this.callbacks.onClearHazard();
    });

    if (hz.kind === 'TRUCK_SHUTTER') {
      const g = new Graphics();
      g.roundRect(4, 36, r.w - 8, r.h - 74, 10)
        .fill({ color: 0x5c3c24, alpha: 0.92 })
        .stroke({ color: 0xfacc15, width: 3 });
      for (let sy = 56; sy < r.h - 46; sy += 22) {
        g.moveTo(10, sy).lineTo(r.w - 10, sy).stroke({ color: 0x3b2416, width: 2 });
      }
      node.addChild(g);
    } else if (hz.kind === 'WHARF_RAT') {
      const g = new Graphics();
      g.circle(r.w / 2, 168, 42)
        .fill({ color: 0x7c746a, alpha: 0.94 })
        .stroke({ color: 0xfacc15, width: 3.5 });
      g.circle(r.w / 2 - 22, 144, 14).fill({ color: 0x9c9286 });
      g.circle(r.w / 2 + 22, 144, 14).fill({ color: 0x9c9286 });
      g.circle(r.w / 2 - 12, 162, 5).fill({ color: 0x231710 });
      g.circle(r.w / 2 + 12, 162, 5).fill({ color: 0x231710 });
      node.addChild(g);
    } else {
      const g = new Graphics();
      this.drawStopMotionFlame(g, r.w / 2, 162, 74);
      node.addChild(g);
    }

    const pill = new Graphics();
    pill
      .roundRect(12, 198, r.w - 24, 34, 8)
      .fill({ color: 0xb91c1c })
      .stroke({ color: 0xfef08a, width: 2 });
    const txt = new Text({
      text:
        hz.kind === 'TRUCK_SHUTTER'
          ? `餐车错位! 连点撬开(${hz.tapsLeft})`
          : hz.kind === 'WHARF_RAT'
            ? '偷菜鼠! 点我拍飞!'
            : '火山火星! 点我拍灭!',
      style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: 0xfef9c3 },
    });
    txt.anchor.set(0.5);
    txt.position.set(r.w / 2, 215);
    fitTextWidth(txt, r.w - 34);
    node.addChild(pill, txt);
    this.hazardLayer.addChild(node);
  }

  private drawLiveParticleFx(
    _state: StageState,
    fryer: StationRuntime | undefined,
    grill: StationRuntime | undefined,
    _soda: StationRuntime | undefined,
    soup: StationRuntime | undefined,
  ): void {
    this.fxLayer.clear();
    const t = this.animClock;

    // Bubbling golden oil specks above Bay 2 Fryer during frying/ready!
    if (fryer && (fryer.state === 'PROCESSING' || fryer.state === 'READY' || fryer.state === 'OVERCOOK_WARN')) {
      const col = fryer.state === 'OVERCOOK_WARN' ? 0x6b7280 : 0xfef08a;
      for (let i = 0; i < 4; i++) {
        const phase = (t * 2.2 + i * 0.25) % 1;
        const bx = 252 + i * 20 + Math.sin(t * 5 + i) * 6;
        const by = 524 - phase * 58;
        this.fxLayer.circle(bx, by, 4 + phase * 4).fill({ color: col, alpha: (1 - phase) * 0.62 });
      }
    }

    // Soft white cotton steam wisps above Bay 3 Panini Press during searing!
    if (grill && (grill.state === 'PROCESSING' || grill.state === 'READY' || grill.state === 'OVERCOOK_WARN')) {
      const col = grill.state === 'OVERCOOK_WARN' ? 0x52525b : 0xfbf7ee;
      for (let i = 0; i < 4; i++) {
        const phase = (t * 1.6 + i * 0.27) % 1;
        const sx = 436 + i * 20 + Math.sin(t * 3.5 + i) * 9;
        const sy = 516 - phase * 76;
        this.fxLayer.circle(sx, sy, 6 + phase * 10).fill({ color: col, alpha: (1 - phase) * 0.45 });
      }
    }

    // Simmering soup steam above Bay 4 Soup Pot
    if (soup && !soup.onFire) {
      for (let i = 0; i < 2; i++) {
        const phase = (t * 1.1 + i * 0.5) % 1;
        const sx = 672 + i * 16 + Math.sin(t * 2.5 + i) * 5;
        const sy = 526 - phase * 46;
        this.fxLayer.circle(sx, sy, 5 + phase * 6).fill({ color: 0xfbf7ee, alpha: (1 - phase) * 0.36 });
      }
    }

    // Optional golden spotlight halo when linked from an empty bowl below
    this.hintHaloLayer.clear();
    if (this.hintBayIndex !== null && this.hintTimer > 0) {
      const r = BAY_RECTS[this.hintBayIndex]!;
      const pulse = 0.5 + 0.5 * Math.sin(t * 14);
      this.hintHaloLayer
        .roundRect(r.x, r.y, r.w, r.h, 14)
        .stroke({ color: 0xfde047, width: 4.5, alpha: 0.45 + pulse * 0.55 });
    }
  }

  public destroy(): void {
    this.view.destroy({ children: true });
  }
}
