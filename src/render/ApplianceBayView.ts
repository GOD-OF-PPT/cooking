import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import type { GameCatalog } from '@data/loader';
import { computeActiveWorkbenchScope } from '@sim/WorkbenchVisibility';
import { isWrapMismatchedForAllCustomers } from '@sim/WrapAssembly';
import type { OldManDuty, StageState, StationRuntime, UpgradeModifiers } from '@sim/types';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftNineSlice,
  fitTextWidth,
} from '@ui/CraftComponents';
import type { AtlasRegistry } from './AtlasRegistry';

export const APPLIANCE_BAY_TOP_Y = 356;
export const APPLIANCE_BAY_HEIGHT = 308;
export const APPLIANCE_BAY_BOTTOM_Y = APPLIANCE_BAY_TOP_Y + APPLIANCE_BAY_HEIGHT; // 664

export const BAY_RECTS = [
  { index: 0 as const, x: 12, y: 360, w: 176, h: 298, duty: 'SPIT_POST' as OldManDuty },
  { index: 1 as const, x: 194, y: 360, w: 176, h: 298, duty: 'FRY_PREP' as OldManDuty },
  { index: 2 as const, x: 382, y: 360, w: 176, h: 298, duty: 'GRILL_DRINK' as OldManDuty },
  { index: 3 as const, x: 564, y: 360, w: 176, h: 298, duty: 'GRILL_DRINK' as OldManDuty },
] as const;

export interface ApplianceBayCallbacks {
  onCarveSpit: (strokes: number) => void;
  onChopPrep?: () => void;
  onTapFryer: (preferKibbeh?: boolean) => void;
  onTapGrill: () => void;
  onTapDrinkSoup: (targetSide?: 'orange_juice' | 'cola' | 'soup' | 'basbousa') => void;
  onExtinguishAll: () => void;
  onClearHazard: () => void;
  onAssignOldManDuty: (duty: OldManDuty) => void;
  onCycleOldManDuty?: () => void;
  onTapOldMan?: () => void;
  onSpitSlashFx?: (screenX: number, screenY: number) => void;
  onLockedApplianceTap?: (screenX: number, screenY: number, hint: string) => void;
}

const CHAPTER_COUNTER_TINT: Record<number, number> = {
  1: 0xffffff,
  2: 0xeaf0f6,
  3: 0xe3f1f5,
  4: 0xf7e1d8,
};

interface BaySpring {
  timer: number;
  duration: number;
  wobble: boolean;
}

/**
 * V7.4 Living Stop-Motion First-Person Appliance Counter (`Y: 356..664`):
 * - Photographed backdrop `bg_appliance_counter_v7.webp` bathed in subtle breathing tungsten stall glow & spit embers
 * - Clear visual state for unlocked vs pre-unlock standby appliances (warm linen cover tag & hidden cartoon white dials
 *   on locked appliances; rich antique-brass recessed gauges on active Fryer & Panini Press!)
 * - 60FPS bay squash-stretch springs, curved knife-slash recoil on Bay 1 Spit, and playful Old Man hop on guard switch!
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
  private readonly lightAtmosphereLayer = new Container();
  private readonly oldManLayer = new Container();
  private readonly baysLayer = new Container();
  private readonly extinguisherLayer = new Container();
  private readonly fxLayer = new Graphics();
  private readonly hazardLayer = new Container();
  private readonly hintHaloLayer = new Graphics();

  private stallWarmGlow!: Graphics;
  private spitEmberGlow!: Graphics;

  private spitKnifeSprite: Sprite | null = null;
  private spitKnifeBaseY = 162;
  private knifeSlashTimer = 0;

  private readonly bayAnimWrappers = new Map<number, Container>();
  private readonly baySprings = new Map<number, BaySpring>();
  private oldManWrapper: Container | null = null;
  private oldManZzzNode: Container | null = null;
  private oldManSleepingFlag = false;
  private oldManHopTimer = 0;
  private lastOldManDuty: OldManDuty | null = null;
  private wrapDragHighlight = false;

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
      this.lightAtmosphereLayer,
      this.oldManLayer,
      this.baysLayer,
      this.extinguisherLayer,
      this.fxLayer,
      this.hintHaloLayer,
      this.hazardLayer,
    );

    this.buildPhotographedCounterBackdrop(state.chapter);
    this.buildStallLightingAtmosphere();
  }

  public flashBayHint(bayIndex: 0 | 1 | 2 | 3): void {
    this.hintBayIndex = bayIndex;
    this.hintTimer = 1.6;
    this.triggerBaySpring(bayIndex, true);
  }

  public triggerBaySpring(bayIndex: 0 | 1 | 2 | 3, wobble = false): void {
    this.baySprings.set(bayIndex, { timer: 0, duration: 0.28, wobble });
  }

  public getBayScreenCenter(bayIndex: 0 | 1 | 2 | 3): { x: number; y: number } {
    const r = BAY_RECTS[bayIndex]!;
    return { x: r.x + r.w / 2, y: r.y + r.h * 0.56 };
  }

  public setWrapDragHighlight(active: boolean): void {
    if (this.wrapDragHighlight === active) return;
    this.wrapDragHighlight = active;
    this.lastDigest = '';
  }

  public triggerOldManEatHop(): void {
    this.oldManHopTimer = 0.28;
  }

  public getOldManScreenPos(state: StageState): { x: number; y: number } {
    const duty = state.oldManDuty === 'SPIT_SOUP' ? 'GRILL_DRINK' : state.oldManDuty;
    if (duty === 'HALL_GUARD') {
      return { x: 688, y: 276 };
    }
    const bayIdx = duty === 'SPIT_POST' ? 0 : duty === 'FRY_PREP' ? 1 : 2;
    const rect = BAY_RECTS[bayIdx]!;
    return { x: rect.x + rect.w / 2 + (bayIdx === 0 ? 18 : 0), y: 435 };
  }

  public isPointOnOldMan(state: StageState, sx: number, sy: number): boolean {
    const duty = state.oldManDuty === 'SPIT_SOUP' ? 'GRILL_DRINK' : state.oldManDuty;
    if (duty === 'HALL_GUARD') {
      return sx >= 590 && sx <= 750 && sy >= 170 && sy <= 365;
    }
    const bayIdx = duty === 'SPIT_POST' ? 0 : duty === 'FRY_PREP' ? 1 : 2;
    const rect = BAY_RECTS[bayIdx]!;
    const cx = rect.x + rect.w / 2 + (bayIdx === 0 ? 18 : 0);
    return Math.abs(sx - cx) <= 108 && sy >= 340 && sy <= 585;
  }

  private buildPhotographedCounterBackdrop(chapter: number): void {
    const tex = this.atlases.getCraftBackdrop('bg_appliance_counter_v7');
    if (tex) {
      const sp = new Sprite(tex);
      sp.anchor.set(0, 0);
      sp.position.set(0, APPLIANCE_BAY_TOP_Y);
      sp.width = 750;
      sp.height = APPLIANCE_BAY_HEIGHT;
      sp.tint = CHAPTER_COUNTER_TINT[chapter] ?? 0xffffff;
      this.backdropLayer.addChild(sp);
    } else {
      const fb = new Graphics();
      fb.rect(0, APPLIANCE_BAY_TOP_Y, 750, 204).fill({ color: 0x623f25 });
      fb.rect(0, APPLIANCE_BAY_TOP_Y + 204, 750, 104).fill({ color: 0xb97149 });
      this.backdropLayer.addChild(fb);
    }
  }

  /** Soft tungsten under-sill light wash + glowing charcoal spit ember flicker integrating all 4 appliances. */
  private buildStallLightingAtmosphere(): void {
    this.stallWarmGlow = new Graphics();
    this.stallWarmGlow.blendMode = 'add';
    this.stallWarmGlow.ellipse(375, 456, 310, 118).fill({ color: 0xffb347, alpha: 0.08 });
    this.stallWarmGlow.ellipse(110, 520, 96, 84).fill({ color: 0xff9233, alpha: 0.09 });
    this.lightAtmosphereLayer.addChild(this.stallWarmGlow);

    this.spitEmberGlow = new Graphics();
    this.spitEmberGlow.blendMode = 'add';
    this.spitEmberGlow.ellipse(66, 530, 32, 68).fill({ color: 0xff5a1f, alpha: 0.2 });
    this.spitEmberGlow.ellipse(72, 536, 18, 42).fill({ color: 0xffb84d, alpha: 0.16 });
    this.lightAtmosphereLayer.addChild(this.spitEmberGlow);
  }

  private findStation(state: StageState, type: string): StationRuntime | undefined {
    for (const s of state.stations.values()) {
      if (s.type === type) return s;
    }
    return undefined;
  }

  private computeNeedleDeg(st: StationRuntime | undefined): number {
    if (!st || st.state === 'IDLE') return -72;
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

    // Living warm lighting & charcoal embers
    this.stallWarmGlow.alpha = 0.84 + 0.16 * Math.sin(this.animClock * 2.2);
    this.spitEmberGlow.alpha =
      0.7 + 0.3 * Math.sin(this.animClock * 6.5) * Math.cos(this.animClock * 2.8);

    if (this.knifeSlashTimer > 0) {
      this.knifeSlashTimer = Math.max(0, this.knifeSlashTimer - dt);
      if (this.spitKnifeSprite && !this.spitKnifeSprite.destroyed) {
        if (this.knifeSlashTimer <= 0) {
          this.spitKnifeSprite.position.set(34, this.spitKnifeBaseY);
          this.spitKnifeSprite.rotation = -0.62;
        } else {
          const t = 1 - this.knifeSlashTimer / 0.24;
          this.spitKnifeSprite.position.set(20, -132 + t * 88);
          this.spitKnifeSprite.rotation = -0.24 + Math.sin(t * Math.PI) * 0.36;
        }
      }
    }

    if (state.chapter === 3) {
      this.stageRoot.rotation = Math.sin(this.animClock * 1.6) * 0.012;
    } else {
      this.stageRoot.rotation = 0;
    }

    const spit = this.findStation(state, 'SPIT');
    const fryer = this.findStation(state, 'FRYER');
    const grill = this.findStation(state, 'GRILL');
    const soda = this.findStation(state, 'SODA_MACHINE');
    const soup = this.findStation(state, 'SOUP_POT');

    this.drawLiveParticleFx(fryer, grill, soup);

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

    if (this.lastOldManDuty !== null && this.lastOldManDuty !== state.oldManDuty) {
      this.oldManHopTimer = 0.26;
    }
    this.lastOldManDuty = state.oldManDuty;

    const wantsOldManSnack =
      this.wrapDragHighlight ||
      Boolean(
        state.workbench.activeWrap &&
          isWrapMismatchedForAllCustomers(state.customers, state.workbench.activeWrap),
      ) ||
      Boolean(state.workbench.stagingSlots.some((s) => s?.burned));

    const pulseHalf = Math.floor(this.animClock * 4) % 2;
    const digest = [
      state.oldManDuty,
      state.oldManSleeping ? 1 : 0,
      state.actors.AI_OR_P2.speedBuffTimer > 0 ? 1 : 0,
      wantsOldManSnack ? 1 : 0,
      this.wrapDragHighlight ? 1 : 0,
      spit
        ? `${spit.spitPortions}:${spit.spitShaveTaps}:${Math.floor((spit.spitSearProgress ?? 0.55) * 6)}:${spit.onFire ? 1 : 0}`
        : 'n',
      fryer
        ? `${fryer.state}:${Math.round(fryer.progress * 10)}:${Math.round(this.computeNeedleDeg(fryer) / 6)}:${fryer.item?.kind ?? ''}:${fryer.onFire ? 1 : 0}`
        : `chop:${state.prepChopCount}:${state.workbench.trays.pickle <= 0 ? 1 : 0}`,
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
      activeWrapReadyForGrill ? 1 : 0,
      anyCustomerWantsGrill ? 1 : 0,
      anyFire ? `f${pulseHalf}` : 'ok',
      state.bayHazard
        ? `${state.bayHazard.kind}:${state.bayHazard.bayIndex}:${state.bayHazard.tapsLeft}:${Math.ceil(state.bayHazard.timer)}`
        : 'nh',
    ].join('|');

    if (digest !== this.lastDigest) {
      this.lastDigest = digest;

      this.oldManLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.baysLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.extinguisherLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.hazardLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.bayAnimWrappers.clear();
      this.spitKnifeSprite = null;
      this.oldManWrapper = null;
      this.oldManZzzNode = null;
      this.oldManSleepingFlag = state.oldManSleeping;

      this.renderPeekingOldMan(state, wantsOldManSnack);
      this.renderBay1Spit(state, spit);
      this.renderBay2Fryer(state, fryer);
      this.renderBay3PaniniPress(state, grill, activeWrapReadyForGrill, anyCustomerWantsGrill);
      this.renderBay4DrinkAndSoup(state, soda, soup);
      this.renderCenterExtinguisher(anyFire);
      this.renderBayHazardOverlay(state);
    }

    this.tickSprings(dt);
  }

  private tickSprings(dt: number): void {
    // 1. Bay squash-stretch & wobble springs
    for (const [idx, sp] of this.baySprings) {
      sp.timer += dt;
      const wrap = this.bayAnimWrappers.get(idx);
      if (sp.timer >= sp.duration) {
        if (wrap && !wrap.destroyed) {
          wrap.scale.set(1, 1);
          wrap.rotation = 0;
        }
        this.baySprings.delete(idx);
        continue;
      }
      if (!wrap || wrap.destroyed) continue;
      const p = sp.timer / sp.duration;
      if (sp.wobble) {
        wrap.rotation = Math.sin(p * Math.PI * 5) * 0.045 * (1 - p);
        wrap.scale.set(1, 1);
      } else {
        const w = Math.sin(p * Math.PI * 1.6) * (1 - p);
        wrap.scale.set(1 + w * 0.08, 1 - w * 0.07);
        wrap.rotation = 0;
      }
    }

    // 2. Old Man gentle breathing (slow deep nod while sleeping Zzz) + pop-hop when waking / switching posts
    if (this.oldManWrapper && !this.oldManWrapper.destroyed) {
      if (this.oldManHopTimer > 0) {
        this.oldManHopTimer = Math.max(0, this.oldManHopTimer - dt);
        const p = 1 - this.oldManHopTimer / 0.26;
        const hop = Math.sin(p * Math.PI) * 14;
        const sc = 0.84 + Math.sin(p * Math.PI * 0.7) * 0.22;
        this.oldManWrapper.scale.set(Math.min(1.06, sc));
        this.oldManWrapper.y = -hop;
      } else if (this.oldManSleepingFlag) {
        const b = Math.sin(this.animClock * 1.45);
        this.oldManWrapper.y = 4 - b * 2.2;
        this.oldManWrapper.scale.set(1 + b * 0.015, 0.97 - b * 0.015);
      } else {
        const b = Math.sin(this.animClock * 2.8);
        this.oldManWrapper.y = -b * 1.6;
        this.oldManWrapper.scale.set(1 - b * 0.012, 1 + b * 0.015);
      }
    }
    if (this.oldManZzzNode && !this.oldManZzzNode.destroyed) {
      const floatT = (this.animClock * 0.8) % 1;
      this.oldManZzzNode.y = -floatT * 18;
      this.oldManZzzNode.x = Math.sin(this.animClock * 2.4) * 4;
      this.oldManZzzNode.alpha = 0.45 + 0.55 * Math.sin(floatT * Math.PI);
    }
  }

  private createKraftHangtag(
    label: string,
    w: number,
    h: number,
    urgent: 'normal' | 'gold' | 'crimson' | 'muted' = 'normal',
    rotation = -0.07,
  ): Container {
    const tag = new Container();
    tag.rotation = rotation;
    const tagTex = this.atlases.getCraftSprite('ui_tag_refill');
    if (tagTex) {
      const sp = new Sprite(tagTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      if (urgent === 'crimson') sp.tint = 0xffc8bd;
      else if (urgent === 'gold') sp.tint = 0xfff0b5;
      else if (urgent === 'muted') {
        sp.tint = 0xe7d6bc;
        sp.alpha = 0.92;
      }
      tag.addChild(sp);
    } else {
      const g = new Graphics();
      g.roundRect(-w / 2, -h / 2, w, h, 6)
        .fill({ color: urgent === 'crimson' ? 0xfecaca : CRAFT_PALETTE.kraft })
        .stroke({ color: urgent === 'crimson' ? 0x991b1b : CRAFT_PALETTE.espresso, width: 1.6 });
      tag.addChild(g);
    }
    const txt = new Text({
      text: label,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: urgent === 'muted' ? 13 : 15,
        fontWeight: '900',
        fill:
          urgent === 'crimson'
            ? 0x991b1b
            : urgent === 'muted'
              ? 0x4b2b14
              : CRAFT_PALETTE.espresso,
      },
    });
    txt.anchor.set(0.5);
    txt.position.set(4, 0);
    fitTextWidth(txt, w - 22);
    tag.addChild(txt);
    return tag;
  }

  private drawStopMotionFlame(g: Graphics, cx: number, cy: number, size: number): void {
    const s = size / 68;
    g.moveTo(cx, cy - 34 * s)
      .bezierCurveTo(cx + 22 * s, cy - 14 * s, cx + 28 * s, cy + 16 * s, cx, cy + 30 * s)
      .bezierCurveTo(cx - 28 * s, cy + 16 * s, cx - 22 * s, cy - 14 * s, cx, cy - 34 * s)
      .fill({ color: 0xdc2626 })
      .stroke({ color: 0x3b1708, width: 2 });
    g.moveTo(cx + 2 * s, cy - 20 * s)
      .bezierCurveTo(cx + 16 * s, cy - 4 * s, cx + 19 * s, cy + 15 * s, cx, cy + 25 * s)
      .bezierCurveTo(cx - 19 * s, cy + 15 * s, cx - 15 * s, cy - 5 * s, cx + 2 * s, cy - 20 * s)
      .fill({ color: 0xf97316 });
    g.moveTo(cx, cy - 4 * s)
      .bezierCurveTo(cx + 9 * s, cy + 5 * s, cx + 10 * s, cy + 17 * s, cx, cy + 22 * s)
      .bezierCurveTo(cx - 10 * s, cy + 17 * s, cx - 9 * s, cy + 5 * s, cx, cy - 4 * s)
      .fill({ color: 0xfef08a });
  }

  /** Refined antique-brass recessed gauge (warm brass tint + bronze bezel ring — zero flat white sticker look!). */
  private drawIntegratedBrassDial(
    parent: Container,
    cx: number,
    cy: number,
    size: number,
    deg: number,
    active: boolean,
  ): void {
    const dialTex = this.atlases.getCraftSprite('ui_brass_dial');
    if (!dialTex) return;
    const dial = new Container();
    dial.position.set(cx, cy);

    const bezel = new Graphics();
    bezel.circle(1, 2, size * 0.5 + 1.5).fill({ color: 0x1a0e07, alpha: 0.45 });
    bezel.circle(0, 0, size * 0.49).stroke({ color: 0x5c3e20, width: 2.2 });
    dial.addChild(bezel);

    const dsp = new Sprite(dialTex);
    dsp.anchor.set(0.5);
    dsp.width = size;
    dsp.height = size;
    dsp.tint = active ? 0xf2dfbd : 0xdcc7a4;
    dial.addChild(dsp);

    const rad = ((deg - 90) * Math.PI) / 180;
    const needle = new Graphics();
    needle
      .moveTo(0, 0)
      .lineTo(Math.cos(rad) * (size * 0.33), Math.sin(rad) * (size * 0.33))
      .stroke({ color: 0x2b1708, width: 2.6, cap: 'round' });
    needle.circle(0, 0, 3).fill({ color: 0xba5a3c }).stroke({ color: 0x2b1708, width: 1 });
    dial.addChild(needle);
    parent.addChild(dial);
  }

  private renderPeekingOldMan(state: StageState, wantsSnack = false): void {
    const duty = state.oldManDuty === 'SPIT_SOUP' ? 'GRILL_DRINK' : state.oldManDuty;
    if (duty === 'HALL_GUARD') return;

    const bayIdx = duty === 'SPIT_POST' ? 0 : duty === 'FRY_PREP' ? 1 : 2;
    const rect = BAY_RECTS[bayIdx]!;
    const cx = rect.x + rect.w / 2 + (bayIdx === 0 ? 18 : 0);
    const cy = 492;
    const isBuffed = state.actors.AI_OR_P2.speedBuffTimer > 0;
    const isSleeping = state.oldManSleeping;

    const omGroup = new Container();
    omGroup.eventMode = 'static';
    omGroup.cursor = 'pointer';
    omGroup.hitArea = new Rectangle(cx - 64, 356, 168, 164);
    omGroup.on('pointerdown', (ev) => {
      ev.stopPropagation();
      this.oldManHopTimer = 0.26;
      if (this.callbacks.onTapOldMan) {
        this.callbacks.onTapOldMan();
      } else if (this.callbacks.onCycleOldManDuty) {
        this.callbacks.onCycleOldManDuty();
      } else {
        const order: OldManDuty[] = ['SPIT_POST', 'FRY_PREP', 'GRILL_DRINK', 'HALL_GUARD'];
        const next = order[(order.indexOf(duty) + 1) % order.length]!;
        this.callbacks.onAssignOldManDuty(next);
      }
    });

    if (wantsSnack) {
      const magnet = new Graphics();
      magnet
        .circle(cx, cy - 54, 62)
        .fill({ color: 0xfde047, alpha: this.wrapDragHighlight ? 0.26 : 0.14 })
        .stroke({ color: this.wrapDragHighlight ? 0xf59e0b : 0xfde047, width: this.wrapDragHighlight ? 3.5 : 2.2, alpha: 0.9 });
      omGroup.addChild(magnet);
    }

    const animWrap = new Container();
    omGroup.addChild(animWrap);
    this.oldManWrapper = animWrap;

    const omTex =
      this.atlases.getCraftSprite(isBuffed ? 'char_oldman_work' : 'char_oldman_idle') ??
      this.atlases.getCraftSprite('char_oldman');
    if (omTex) {
      const sp = new Sprite(omTex);
      sp.anchor.set(0.5, 0.82);
      const targetH = 144;
      const ratio = omTex.width / Math.max(1, omTex.height);
      sp.height = targetH;
      sp.width = Math.round(targetH * ratio);
      sp.position.set(cx, cy);
      if (isSleeping) {
        sp.rotation = -0.11;
        sp.tint = 0xe8d9c8;
      }
      animWrap.addChild(sp);
    }

    if (isSleeping) {
      const zzz = new Container();
      const bub = new Graphics();
      bub.circle(cx - 28, cy - 118, 12).fill({ color: 0xfbf5e6, alpha: 0.94 }).stroke({ color: 0x6b4528, width: 1.4 });
      bub.circle(cx - 12, cy - 103, 6).fill({ color: 0xfbf5e6, alpha: 0.9 }).stroke({ color: 0x6b4528, width: 1.2 });
      const zTxt = new Text({
        text: 'Zzz',
        style: { fontFamily: CRAFT_FONT, fontSize: 12, fontWeight: '900', fill: 0x5c3a1e },
      });
      zTxt.anchor.set(0.5);
      zTxt.position.set(cx - 28, cy - 118);
      zzz.addChild(bub, zTxt);
      omGroup.addChild(zzz);
      this.oldManZzzNode = zzz;
    }

    const pinW = wantsSnack || isSleeping ? 98 : 78;
    const pinH = 34;
    const pinX = Math.min(750 - pinW - 18, cx + 44);
    const pinY = 368;
    const pin = new Container();
    pin.position.set(pinX, pinY);
    const sh = new Graphics();
    sh.roundRect(2, 4, pinW, pinH, 8).fill({ color: 0x160d08, alpha: 0.36 });
    pin.addChild(sh);
    const slice = createCraftNineSlice('ui_btn_linen', pinW, pinH, 0.24);
    if (slice) {
      if (wantsSnack) slice.tint = 0xffd996;
      else if (isSleeping) slice.tint = 0xffc8bd;
      else if (isBuffed) slice.tint = 0xffe48c;
      pin.addChild(slice);
    } else {
      const bg = new Graphics();
      bg.roundRect(0, 0, pinW, pinH, 7)
        .fill({ color: wantsSnack ? 0xffd996 : isSleeping ? 0xfecaca : isBuffed ? 0xfacc15 : CRAFT_PALETTE.linen })
        .stroke({ color: isSleeping ? 0x991b1b : CRAFT_PALETTE.espresso, width: 1.6 });
      pin.addChild(bg);
    }
    const txt = new Text({
      text: this.wrapDragHighlight
        ? isSleeping
          ? '喂饼惊醒!'
          : '松手喂我!'
        : wantsSnack
          ? '喂我吃!'
          : isSleeping
            ? '睡着·拍醒!'
            : isBuffed
              ? '旋风12s!'
              : '驻守',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: wantsSnack || isSleeping ? 14 : 16,
        fontWeight: '900',
        fill: wantsSnack || isSleeping ? 0x8b1e16 : CRAFT_PALETTE.espresso,
      },
    });
    txt.anchor.set(0.5);
    txt.position.set(pinW / 2, pinH / 2);
    fitTextWidth(txt, pinW - 14);
    pin.addChild(txt);
    omGroup.addChild(pin);

    this.oldManLayer.addChild(omGroup);
  }

  /** Creates a bottom-anchored spring wrapper inside a bay so taps squash naturally onto the terracotta counter! */
  private createBaySpringWrap(bay: Container, bayIndex: 0 | 1 | 2 | 3, rW: number): Container {
    const wrap = new Container();
    wrap.position.set(rW / 2, 278);
    bay.addChild(wrap);
    this.bayAnimWrappers.set(bayIndex, wrap);
    return wrap;
  }

  /** Bay 1 (`X: 12..188`): Vertical Shawarma Spit + Diagonal Carving Knife + Gleaming Slash FX */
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
    const meatEmpty = state.workbench.trays.meat <= 0;
    const sear = spit?.spitSearProgress ?? 0.55;
    const isGoldenSear = !isEmpty && sear >= 0.45 && sear <= 1.15;
    const isSmokeWarn = !isEmpty && sear > 1.15;

    const sh = new Graphics();
    sh.ellipse(r.w / 2 - 12, 276, 64, 16).fill({ color: 0x100804, alpha: 0.44 });
    bay.addChild(sh);

    const wrap = this.createBaySpringWrap(bay, 0, r.w);

    const spitTex = this.atlases.getCraftSprite(
      this.mods.spitAutoLv2 || this.mods.spitAutoLv3 ? 'st_spit_lv2' : 'st_spit',
    );
    if (spitTex) {
      const sp = new Sprite(spitTex);
      sp.anchor.set(0.5, 0.9);
      const h = 224;
      const ratio = spitTex.width / Math.max(1, spitTex.height);
      sp.height = h;
      sp.width = Math.round(h * ratio * (0.7 + 0.3 * (portions / Math.max(1, maxPortions))));
      sp.position.set(-14, 4);
      if (isEmpty) sp.alpha = 0.58;
      else if (isGoldenSear) sp.tint = 0xffe8b8;
      else if (isSmokeWarn) sp.tint = 0xd9a982;
      wrap.addChild(sp);
    }

    const knifeTex = this.atlases.getCraftSprite('prop_knife_spit');
    if (knifeTex && !isEmpty) {
      const ksp = new Sprite(knifeTex);
      ksp.anchor.set(0.5);
      ksp.width = 78;
      ksp.height = 78;
      ksp.position.set(34, -36);
      ksp.rotation = -0.62;
      this.spitKnifeSprite = ksp;
      this.spitKnifeBaseY = -36;
      wrap.addChild(ksp);
    }

    const tagLabel = isEmpty
      ? '换肉柱!'
      : isSmokeWarn
        ? '快削防焦!'
        : isGoldenSear
          ? '金层可削!'
          : meatEmpty
            ? '削嫩肉'
            : '炙烤升温…';
    const tagUrgent: 'normal' | 'gold' | 'crimson' = isEmpty || isSmokeWarn
      ? 'crimson'
      : isGoldenSear || meatEmpty
        ? 'gold'
        : 'normal';
    const tag = this.createKraftHangtag(tagLabel, 90, 36, tagUrgent, -0.04);
    tag.position.set(r.w / 2, 228);
    bay.addChild(tag);

    // Compact charcoal sear progress gauge directly under hangtag (`56×6px`, marking the golden sear sweet zone!)
    if (!isEmpty) {
      const barW = 60;
      const barX = r.w / 2 - barW / 2;
      const barY = 250;
      const searRatio = Math.max(0, Math.min(1, sear / 1.55));
      const sg = new Graphics();
      sg.roundRect(barX, barY, barW, 6, 3)
        .fill({ color: 0x261409, alpha: 0.85 })
        .stroke({ color: 0x7c5432, width: 1 });
      // Golden sweet zone band (`0.45..1.15` / `1.55`)
      sg.rect(barX + barW * (0.45 / 1.55), barY + 1, barW * (0.7 / 1.55), 4).fill({
        color: 0xf5c542,
        alpha: 0.35,
      });
      sg.roundRect(barX + 1, barY + 1, Math.max(3, (barW - 2) * searRatio), 4, 2).fill({
        color: isSmokeWarn ? 0xef4444 : isGoldenSear ? 0xfacc15 : 0xf4a261,
      });
      bay.addChild(sg);
    }

    let swipeStartY: number | null = null;
    let lastCarveY: number | null = null;
    let swiped = false;
    const fireCarve = (strokes: number) => {
      this.knifeSlashTimer = 0.24;
      this.triggerBaySpring(0, false);
      this.callbacks.onSpitSlashFx?.(r.x + r.w / 2 - 4, r.y + 158);
      this.callbacks.onCarveSpit(strokes);
    };

    bay.on('pointerdown', (ev) => {
      swipeStartY = ev.global.y;
      lastCarveY = ev.global.y;
      swiped = false;
    });
    bay.on('pointermove', (ev) => {
      if (lastCarveY === null) return;
      if (ev.global.y - lastCarveY >= 28) {
        swiped = true;
        lastCarveY = ev.global.y;
        fireCarve(2);
      }
    });
    bay.on('pointerup', () => {
      if (!swiped && swipeStartY !== null) {
        fireCarve(1);
      }
      swipeStartY = null;
      lastCarveY = null;
      swiped = false;
    });
    bay.on('pointerupoutside', () => {
      swipeStartY = null;
      lastCarveY = null;
      swiped = false;
    });

    this.baysLayer.addChild(bay);
  }

  /** Bay 2 (`X: 194..370`): Brushed-Brass Fryer (active vs clean pre-unlock standby cover on 1-1!) */
  private renderBay2Fryer(state: StageState, fryer: StationRuntime | undefined): void {
    const r = BAY_RECTS[1];
    const bay = new Container();
    bay.position.set(r.x, r.y);
    bay.hitArea = new Rectangle(0, 0, r.w, r.h);
    bay.eventMode = 'static';
    bay.cursor = 'pointer';

    const sh = new Graphics();
    sh.ellipse(r.w / 2, 276, 68, 17).fill({ color: 0x100804, alpha: 0.44 });
    bay.addChild(sh);

    const isUnlocked = Boolean(fryer);
    const isBurning = Boolean(fryer && (fryer.onFire || fryer.state === 'BURNED_ON_FIRE'));
    const isWarn = fryer?.state === 'OVERCOOK_WARN';
    const isReady = fryer?.state === 'READY';
    const isCooking = fryer?.state === 'PROCESSING';

    const wrap = this.createBaySpringWrap(bay, 1, r.w);

    // V8 L1.3: On 1-1 (before Fryer unlocks), Bay 2 is an ACTIVE photographed Fresh Prep Cutting Board (`st_chop`)!
    if (!isUnlocked) {
      const chopTex = this.atlases.getCraftSprite('st_chop');
      if (chopTex) {
        const sp = new Sprite(chopTex);
        sp.anchor.set(0.5, 0.88);
        const w = 162;
        sp.width = w;
        sp.height = Math.round((w * chopTex.height) / Math.max(1, chopTex.width));
        sp.position.set(0, -10);
        wrap.addChild(sp);
      }
      const pTex = this.atlases.getCraftSprite('food_pickle');
      if (pTex) {
        const psp = new Sprite(pTex);
        psp.anchor.set(0.5);
        psp.width = 52;
        psp.height = 44;
        psp.position.set(28, -56);
        wrap.addChild(psp);
      }
      const neededChops = Math.max(1, Math.min(3, this.mods.toppingTapsNeeded));
      const pickleEmpty = state.workbench.trays.pickle <= 0;
      const chopTag = this.createKraftHangtag(
        state.prepChopCount > 0
          ? `连切 ${state.prepChopCount}/${neededChops}!`
          : pickleEmpty
            ? '切黄瓜!'
            : '鲜切备菜',
        92,
        36,
        state.prepChopCount > 0 || pickleEmpty ? 'gold' : 'normal',
        0.03,
      );
      chopTag.position.set(r.w / 2, 232);
      bay.addChild(chopTag);

      bay.on('pointerdown', () => {
        this.triggerBaySpring(1, false);
        if (this.callbacks.onChopPrep) this.callbacks.onChopPrep();
        else this.callbacks.onTapFryer(false);
      });
      this.baysLayer.addChild(bay);
      return;
    }

    const fryerTex = this.atlases.getCraftSprite(this.mods.frySlots >= 2 ? 'st_fryer_lv2' : 'st_fryer');
    if (fryerTex) {
      const sp = new Sprite(fryerTex);
      sp.anchor.set(0.5, 0.88);
      const w = 166;
      sp.width = w;
      sp.height = Math.round((w * fryerTex.height) / Math.max(1, fryerTex.width));
      sp.position.set(0, isReady ? -8 : 4);
      wrap.addChild(sp);
    }

    // Antique-brass recessed gauge on active/unlocked fryer
    this.drawIntegratedBrassDial(
      wrap,
      46,
      -34,
      36,
      this.computeNeedleDeg(fryer),
      Boolean(isCooking || isReady || isWarn),
    );

    if (isBurning) {
      const fg = new Graphics();
      this.drawStopMotionFlame(fg, 0, -108, 70);
      wrap.addChild(fg);
    }

    if (isBurning || isWarn || isReady) {
      const tag = this.createKraftHangtag(
        isBurning ? '起火!' : isWarn ? '快糊!' : '提篮!',
        76,
        38,
        isBurning || isWarn ? 'crimson' : 'gold',
        0.06,
      );
      tag.position.set(r.w / 2, 108);
      bay.addChild(tag);
    }

    if (fryer && this.unlockedRecipes.includes('R13_CRISPY_KIBBEH') && fryer.state === 'IDLE' && !isBurning) {
      const kTag = this.createKraftHangtag(
        `克比${state.workbench.trays.kibbeh}`,
        68,
        32,
        state.workbench.trays.kibbeh <= 1 ? 'gold' : 'normal',
        -0.05,
      );
      kTag.position.set(42, 112);
      kTag.eventMode = 'static';
      kTag.cursor = 'pointer';
      kTag.on('pointerdown', (ev) => {
        ev.stopPropagation();
        this.triggerBaySpring(1, false);
        this.callbacks.onTapFryer(true);
      });
      bay.addChild(kTag);
    }

    bay.on('pointerdown', () => {
      if (!isUnlocked) {
        this.triggerBaySpring(1, true);
        this.callbacks.onLockedApplianceTap?.(r.x + r.w / 2, r.y + 130, '1-2 关解锁黄金脆薯炸锅');
        return;
      }
      this.triggerBaySpring(1, false);
      this.callbacks.onTapFryer(false);
    });
    this.baysLayer.addChild(bay);
  }

  /** Bay 3 (`X: 382..558`): Cast-Iron Ribbed Panini Press (active vs clean standby on 1-1..1-3!) */
  private renderBay3PaniniPress(
    _state: StageState,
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
    sh.ellipse(r.w / 2, 276, 68, 17).fill({ color: 0x100804, alpha: 0.44 });
    bay.addChild(sh);

    const isUnlocked = Boolean(grill);
    const isBurning = Boolean(grill && (grill.onFire || grill.state === 'BURNED_ON_FIRE'));
    const isWarn = grill?.state === 'OVERCOOK_WARN';
    const isReady = grill?.state === 'READY';
    const isCooking = grill?.state === 'PROCESSING';
    const isSearing = Boolean(isCooking || isReady || isWarn);

    const wrap = this.createBaySpringWrap(bay, 2, r.w);

    const grillTex = this.atlases.getCraftSprite(isSearing ? 'st_grill_searing' : 'st_grill');
    if (grillTex) {
      const sp = new Sprite(grillTex);
      sp.anchor.set(0.5, 0.88);
      const w = 166;
      sp.width = w;
      sp.height = Math.round((w * grillTex.height) / Math.max(1, grillTex.width));
      sp.position.set(0, 4);
      if (!isUnlocked) {
        sp.tint = 0x8b7968;
        sp.alpha = 0.7;
      }
      wrap.addChild(sp);
    }

    if (isSearing && !isBurning) {
      const wrapTex = this.atlases.getCraftSprite('food_wrap_sleeved');
      if (wrapTex) {
        const wsp = new Sprite(wrapTex);
        wsp.anchor.set(0.5);
        wsp.width = 94;
        wsp.height = 94;
        wsp.rotation = -0.22;
        wsp.position.set(0, -72);
        if (isReady) wsp.tint = 0xffebba;
        else if (isWarn) wsp.tint = 0xc9a08a;
        wrap.addChild(wsp);
      }
    }

    if (isUnlocked) {
      this.drawIntegratedBrassDial(wrap, 34, -28, 34, this.computeNeedleDeg(grill), isSearing);
    } else {
      const standbyTag = this.createKraftHangtag('待解锁 1-4', 88, 34, 'muted', -0.03);
      standbyTag.position.set(r.w / 2, 232);
      bay.addChild(standbyTag);
    }

    if (isBurning) {
      const fg = new Graphics();
      this.drawStopMotionFlame(fg, 0, -108, 70);
      wrap.addChild(fg);
    }

    if (isBurning || isWarn || isReady || (activeWrapReadyForGrill && anyCustomerWantsGrill)) {
      const tag = this.createKraftHangtag(
        isBurning ? '起火!' : isWarn ? '快糊!' : isReady ? '掀盖!' : '压烤!',
        76,
        38,
        isBurning || isWarn ? 'crimson' : 'gold',
        -0.06,
      );
      tag.position.set(44, 126);
      bay.addChild(tag);
    }

    bay.on('pointerdown', () => {
      if (!isUnlocked) {
        this.triggerBaySpring(2, true);
        this.callbacks.onLockedApplianceTap?.(r.x + r.w / 2, r.y + 130, '1-4 关解锁焦香压烤铁板');
        return;
      }
      this.triggerBaySpring(2, false);
      this.callbacks.onTapGrill();
    });
    this.baysLayer.addChild(bay);
  }

  /** Bay 4 (`X: 564..740`): Hammered Copper Drink Dispenser & Clay Lentil Soup Pot */
  private renderBay4DrinkAndSoup(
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
    sh.ellipse(r.w / 2, 276, 70, 18).fill({ color: 0x100804, alpha: 0.44 });
    bay.addChild(sh);

    const scope = computeActiveWorkbenchScope(this.catalog, this.unlockedRecipes, this.mods);
    const bay4Sides = scope.sideTrays.filter(
      (s): s is 'orange_juice' | 'cola' | 'soup' | 'basbousa' =>
        s === 'orange_juice' || s === 'cola' || s === 'soup' || s === 'basbousa',
    );
    const hasActiveBay4 = bay4Sides.length > 0;

    const wrap = this.createBaySpringWrap(bay, 3, r.w);

    const dispTex =
      this.atlases.getCraftSprite('st_soda_lv2') ?? this.atlases.getCraftSprite('st_soda');
    if (dispTex) {
      const sp = new Sprite(dispTex);
      sp.anchor.set(0.5, 0.88);
      const targetH = 166;
      sp.height = targetH;
      sp.width = Math.round((targetH * dispTex.width) / Math.max(1, dispTex.height));
      sp.position.set(-22, -28);
      if (!hasActiveBay4) {
        sp.tint = 0x8b7968;
        sp.alpha = 0.7;
      }
      wrap.addChild(sp);
    }

    const potTex = this.atlases.getCraftSprite('st_soup_pot');
    if (potTex) {
      const sp = new Sprite(potTex);
      sp.anchor.set(0.5, 0.88);
      const w = 112;
      sp.width = w;
      sp.height = Math.round((w * potTex.height) / Math.max(1, potTex.width));
      sp.position.set(30, 8);
      if (!hasActiveBay4) {
        sp.tint = 0x917f6d;
        sp.alpha = 0.72;
      }
      wrap.addChild(sp);
    }

    if (!hasActiveBay4) {
      const standbyTag = this.createKraftHangtag('待解锁 1-3', 88, 34, 'muted', 0.03);
      standbyTag.position.set(r.w / 2 + 2, 232);
      bay.addChild(standbyTag);
    }

    const isPouring = soda?.state === 'PROCESSING';
    if (isPouring && soda) {
      const bar = new Graphics();
      bar.roundRect(18, 258, r.w - 36, 10, 5).fill({ color: 0x1c0f08, alpha: 0.85 });
      bar.roundRect(20, 260, Math.max(8, (r.w - 40) * soda.progress), 6, 3).fill({ color: 0x38bdf8 });
      bay.addChild(bar);
    }

    const anySideEmpty = bay4Sides.some((s) => {
      const tk = s === 'orange_juice' ? 'orangeJuice' : s;
      return state.workbench.trays[tk] <= 0;
    });

    if (soup?.onFire) {
      const fg = new Graphics();
      this.drawStopMotionFlame(fg, 24, -80, 62);
      wrap.addChild(fg);
    }
    if (soup?.onFire || anySideEmpty) {
      const tag = this.createKraftHangtag(
        soup?.onFire ? '起火!' : '补饮!',
        72,
        36,
        soup?.onFire ? 'crimson' : 'gold',
        0.07,
      );
      tag.position.set(r.w / 2, 104);
      bay.addChild(tag);
    }

    bay.on('pointerdown', () => {
      this.triggerBaySpring(3, false);
      this.callbacks.onTapDrinkSoup();
    });
    this.baysLayer.addChild(bay);
  }

  private renderCenterExtinguisher(anyFire: boolean): void {
    const ext = new Container();
    ext.position.set(375, 444);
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
        .circle(0, 0, 36)
        .fill({ color: 0xef4444, alpha: 0.32 })
        .stroke({ color: 0xfef08a, width: 3 });
      ext.addChild(halo);
    }

    const extTex = this.atlases.getCraftSprite('st_extinguisher');
    if (extTex) {
      const sp = new Sprite(extTex);
      sp.anchor.set(0.5);
      const h = anyFire ? 78 : 66;
      sp.height = h;
      sp.width = Math.round((h * extTex.width) / Math.max(1, extTex.height));
      ext.addChild(sp);
    }

    if (anyFire) {
      const tag = this.createKraftHangtag('灭火!', 68, 34, 'crimson', -0.05);
      tag.position.set(0, 46);
      ext.addChild(tag);
    }

    this.extinguisherLayer.addChild(ext);
  }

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
      g.roundRect(6, 34, r.w - 12, r.h - 62, 10)
        .fill({ color: 0x5c3c24, alpha: 0.92 })
        .stroke({ color: 0xfacc15, width: 3 });
      for (let sy = 56; sy < r.h - 36; sy += 22) {
        g.moveTo(12, sy).lineTo(r.w - 12, sy).stroke({ color: 0x3b2416, width: 2 });
      }
      node.addChild(g);
    } else if (hz.kind === 'WHARF_RAT') {
      const g = new Graphics();
      g.circle(r.w / 2, 168, 40)
        .fill({ color: 0x7c746a, alpha: 0.94 })
        .stroke({ color: 0xfacc15, width: 3 });
      g.circle(r.w / 2 - 20, 146, 13).fill({ color: 0x9c9286 });
      g.circle(r.w / 2 + 20, 146, 13).fill({ color: 0x9c9286 });
      g.circle(r.w / 2 - 11, 162, 4.5).fill({ color: 0x231710 });
      g.circle(r.w / 2 + 11, 162, 4.5).fill({ color: 0x231710 });
      node.addChild(g);
    } else {
      const g = new Graphics();
      this.drawStopMotionFlame(g, r.w / 2, 162, 74);
      node.addChild(g);
    }

    const label =
      hz.kind === 'TRUCK_SHUTTER'
        ? `撬开挡板(${hz.tapsLeft})`
        : hz.kind === 'WHARF_RAT'
          ? '拍飞偷菜鼠!'
          : '拍灭火星!';
    const tag = this.createKraftHangtag(label, 118, 42, 'crimson', -0.04);
    tag.position.set(r.w / 2, 222);
    node.addChild(tag);
    this.hazardLayer.addChild(node);
  }

  private drawLiveParticleFx(
    fryer: StationRuntime | undefined,
    grill: StationRuntime | undefined,
    soup: StationRuntime | undefined,
  ): void {
    this.fxLayer.clear();
    const t = this.animClock;

    // Gentle rising wool-steam wisps from rotating Bay 1 Shawarma Spit!
    for (let i = 0; i < 3; i++) {
      const phase = (t * 0.85 + i * 0.33) % 1;
      const sx = 86 + i * 10 + Math.sin(t * 2.4 + i) * 6;
      const sy = 468 - phase * 46;
      this.fxLayer.circle(sx, sy, 4.5 + phase * 6).fill({ color: 0xfbf4e6, alpha: (1 - phase) * 0.26 });
    }

    // Bubbling golden oil specks above active Bay 2 Fryer
    if (fryer && (fryer.state === 'PROCESSING' || fryer.state === 'READY' || fryer.state === 'OVERCOOK_WARN')) {
      const col = fryer.state === 'OVERCOOK_WARN' ? 0x6b7280 : 0xfef08a;
      for (let i = 0; i < 4; i++) {
        const phase = (t * 2.2 + i * 0.25) % 1;
        const bx = 252 + i * 18 + Math.sin(t * 5 + i) * 5;
        const by = 562 - phase * 54;
        this.fxLayer.circle(bx, by, 3.5 + phase * 3.5).fill({ color: col, alpha: (1 - phase) * 0.58 });
      }
    }

    // Soft white cotton-wool steam wisps rising gently above active Bay 3 Panini Press
    if (grill && (grill.state === 'PROCESSING' || grill.state === 'READY' || grill.state === 'OVERCOOK_WARN')) {
      const col = grill.state === 'OVERCOOK_WARN' ? 0x52525b : 0xfbf7ee;
      for (let i = 0; i < 5; i++) {
        const phase = (t * 1.4 + i * 0.22) % 1;
        const sx = 442 + i * 14 + Math.sin(t * 3.2 + i) * 8;
        const sy = 556 - phase * 82;
        this.fxLayer.circle(sx, sy, 6 + phase * 10).fill({ color: col, alpha: (1 - phase) * 0.42 });
      }
    }

    // Simmering steam above Bay 4 Soup Pot ONLY when Soup Pot is unlocked & active
    if (soup && !soup.onFire) {
      for (let i = 0; i < 2; i++) {
        const phase = (t * 0.95 + i * 0.5) % 1;
        const sx = 674 + i * 16 + Math.sin(t * 2.3 + i) * 5;
        const sy = 582 - phase * 42;
        this.fxLayer.circle(sx, sy, 5 + phase * 6).fill({ color: 0xfbf7ee, alpha: (1 - phase) * 0.34 });
      }
    }

    this.hintHaloLayer.clear();
    if (this.hintBayIndex !== null && this.hintTimer > 0) {
      const r = BAY_RECTS[this.hintBayIndex]!;
      const pulse = 0.5 + 0.5 * Math.sin(t * 12);
      this.hintHaloLayer
        .ellipse(r.x + r.w / 2, r.y + r.h - 32, 74, 24)
        .stroke({ color: 0xfde047, width: 3.5, alpha: 0.35 + pulse * 0.5 });
    }
  }

  public destroy(): void {
    this.view.destroy({ children: true });
  }
}
