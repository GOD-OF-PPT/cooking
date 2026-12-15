import { Application, Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import type { LevelThemeTextures } from '@data/types';
import {
  RAW_THROWABLE_KINDS,
  type ActorState,
  type CarryItem,
  type StageState,
  type StationRuntime,
  type UpgradeModifiers,
} from '@sim/types';
import { CRAFT_FONT, CRAFT_PALETTE, drawDashedRect } from '@ui/CraftComponents';
import { drawCraftIcon } from '@ui/CraftIcons';
import type { AtlasRegistry } from './AtlasRegistry';
import {
  bakeStaticDiorama,
  computeBoardProjection,
  gridToScreen,
  KITCHEN_HEIGHT,
  KITCHEN_TOP_Y,
  screenToGrid,
  type BakedStageLayers,
  type BoardProjection,
} from './StaticStageBaker';

const CARRY_CRAFT_KEY: Record<CarryItem['kind'], string> = {
  RAW_MEAT_CONE: 'food_meat',
  COOKED_MEAT_PORTION: 'food_meat',
  TORTILLA_PACK: 'food_tortilla',
  CONDIMENT_PACK: 'food_pickle',
  RAW_POTATO: 'food_fries',
  CHOPPED_POTATO: 'food_fries',
  COOKED_FRIES: 'food_fries',
  RAW_TOMATO_ONION: 'food_tomato_onion',
  CHOPPED_TOMATO_ONION: 'food_tomato_onion',
  RAW_CHEESE: 'food_cheese',
  SLICED_CHEESE: 'food_cheese',
  ORANGE_JUICE_PACK: 'food_orange_juice',
  COLA_FULL: 'food_cola',
  RAW_KIBBEH: 'food_kibbeh',
  COOKED_KIBBEH: 'food_kibbeh',
  BASBOUSA_TRAY: 'food_basbousa',
  LENTIL_PACK: 'st_soup_pot',
  CLEAN_BOWL: 'prop_bowl_clean',
  DIRTY_BOWL: 'prop_bowl_clean',
  SOUP_BOWL_FULL: 'food_soup_bowl',
  BURNED_WASTE: 'food_wrap_bare',
  WRAP_ITEM: 'food_wrap_bare',
  EXTINGUISHER: 'st_extinguisher',
};

const STATION_CRAFT_MAP: Record<string, { sprite: string; crateItem?: string; shortTag?: string }> = {
  COUNTER: { sprite: 'st_counter_wood' },
  PASS: { sprite: 'st_pass_window', shortTag: '传菜' },
  SPIT: { sprite: 'st_spit', shortTag: '烤肉' },
  FRYER: { sprite: 'st_fryer', shortTag: '炸锅' },
  GRILL: { sprite: 'st_grill', shortTag: '压烤' },
  CHOP: { sprite: 'st_chop', shortTag: '切板' },
  SOUP_POT: { sprite: 'st_soup_pot', shortTag: '汤锅' },
  SINK: { sprite: 'st_sink', shortTag: '水槽' },
  EXTINGUISHER: { sprite: 'st_extinguisher', shortTag: '灭火' },
  SODA_MACHINE: { sprite: 'st_soda', shortTag: '可乐' },
  WARMER_BASBOUSA: { sprite: 'st_counter_wood', crateItem: 'food_basbousa', shortTag: '甜点' },
  TRASH: { sprite: 'st_trash_barrel', shortTag: '清理' },
  CRATE_MEAT: { sprite: 'st_crate', crateItem: 'food_meat' },
  CRATE_TORTILLA: { sprite: 'st_crate', crateItem: 'food_tortilla' },
  CRATE_CONDIMENT: { sprite: 'st_crate', crateItem: 'food_pickle' },
  CRATE_POTATO: { sprite: 'st_crate', crateItem: 'food_fries' },
  CRATE_VEG: { sprite: 'st_crate', crateItem: 'food_tomato_onion' },
  CRATE_CHEESE: { sprite: 'st_crate', crateItem: 'food_cheese' },
  FRIDGE_JUICE: { sprite: 'st_crate', crateItem: 'food_orange_juice' },
  CRATE_KIBBEH: { sprite: 'st_crate', crateItem: 'food_kibbeh' },
  CRATE_LENTIL: { sprite: 'st_crate', crateItem: 'st_soup_pot' },
  RAT_HOLE: { sprite: 'st_counter_wood', shortTag: '鼠洞' },
};

export interface DioramaCallbacks {
  onSmartDispatch: (gx: number, gy: number) => void;
  onSwipeDash: (dirX: number, dirY: number) => void;
  onThrowRaw: (gx: number, gy: number) => void;
  onSpitSwipeStroke: () => void;
  onSwapActor: () => void;
}

/**
 * Seamless Full-Width Stop-Motion Dollhouse Kitchen (Y: 314..848):
 * - ZERO black margins, filling edge-to-edge right below the upper window sill!
 * - Native Touch Point-to-Task Conductor: 1-tap queues up to 3 hand-stitched numbered tasks (`① → ② → ③`)
 * - Short swipe on empty floor triggers instant Dash (or Throw when carrying raw ingredients!) — ZERO virtual joystick!
 * - Bold stitched urgent action badges (`点我灭火!`, `快起锅!`, `出锅!`, `换肉柱!`)
 */
export class DioramaKitchenView {
  public readonly view = new Container();
  public readonly proj: BoardProjection;

  private readonly atlases: AtlasRegistry;
  private readonly asciiMap: readonly string[];
  private readonly hasTruckSplit: boolean;
  private readonly mods: UpgradeModifiers;
  private readonly callbacks: DioramaCallbacks;

  private readonly baked: BakedStageLayers;
  private readonly decalLayer = new Graphics();
  private readonly queuePathLayer = new Graphics();
  private readonly queueBadgeLayer = new Container();
  private readonly shadowLayer = new Graphics();
  private readonly ySortedLayer = new Container();
  private readonly dynamicOverlayLayer = new Container();
  private readonly throwAimLine = new Graphics();
  private readonly refillBeamLayer = new Graphics();
  private readonly spitShaveLayer = new Container();
  private readonly swapActorBtn = new Container();

  private readonly stationNodes = new Map<string, Container>();
  private readonly stationDigests = new Map<string, string>();
  private readonly actorNodes: Record<'P1' | 'AI_OR_P2', Container>;
  private readonly actorCarrySprites: Record<'P1' | 'AI_OR_P2', Sprite>;
  private readonly actorMainSprites: Record<'P1' | 'AI_OR_P2', Sprite | null>;
  private readonly actorPoseKey: Record<'P1' | 'AI_OR_P2', string> = { P1: '', AI_OR_P2: '' };

  private lastDynamicDigest = '';
  private lastDecalDigest = '';
  private lastQueueDigest = '';
  private lastSpitShaveDigest = '';
  private lastSwapDigest = '';
  private hintSourceType: string | null = null;
  private hintFromX = 375;
  private hintTimer = 0;
  private animClock = 0;

  private lastStateRef: StageState | null = null;
  private dragStart: { x: number; y: number } | null = null;

  constructor(
    app: Application,
    atlases: AtlasRegistry,
    state: StageState,
    asciiMap: readonly string[],
    themeTextures: LevelThemeTextures | null,
    hasTruckSplit: boolean,
    mods: UpgradeModifiers,
    callbacks: DioramaCallbacks,
  ) {
    this.atlases = atlases;
    this.asciiMap = asciiMap;
    this.hasTruckSplit = hasTruckSplit;
    this.mods = mods;
    this.callbacks = callbacks;
    this.proj = computeBoardProjection(state.cols, state.rows);

    this.baked = bakeStaticDiorama(
      app,
      atlases,
      this.proj,
      asciiMap,
      state.chapter,
      themeTextures,
      hasTruckSplit,
    );

    this.ySortedLayer.sortableChildren = true;
    this.view.addChild(
      this.baked.container,
      this.decalLayer,
      this.queuePathLayer,
      this.shadowLayer,
      this.ySortedLayer,
      this.queueBadgeLayer,
      this.dynamicOverlayLayer,
      this.refillBeamLayer,
      this.throwAimLine,
      this.spitShaveLayer,
      this.swapActorBtn,
    );

    const p1Built = this.createWoolActorNode('P1');
    const p2Built = this.createWoolActorNode('AI_OR_P2');
    this.actorNodes = { P1: p1Built.root, AI_OR_P2: p2Built.root };
    this.actorCarrySprites = { P1: p1Built.carry, AI_OR_P2: p2Built.carry };
    this.actorMainSprites = { P1: p1Built.sprite, AI_OR_P2: p2Built.sprite };
    this.ySortedLayer.addChild(this.actorNodes.P1, this.actorNodes.AI_OR_P2);

    this.buildStationNodes(state);
    this.bindInput();
  }

  public flashSourceHint(sourceType: string, fromScreenX = 375): void {
    this.hintSourceType = sourceType;
    this.hintFromX = fromScreenX;
    this.hintTimer = 2.4;
  }

  private bindInput(): void {
    const hitFill = new Graphics();
    hitFill.rect(0, KITCHEN_TOP_Y, 750, KITCHEN_HEIGHT).fill({ color: 0xffffff, alpha: 0.001 });
    this.view.addChildAt(hitFill, 0);
    this.view.hitArea = new Rectangle(0, KITCHEN_TOP_Y, 750, KITCHEN_HEIGHT);
    this.view.eventMode = 'static';
    this.view.cursor = 'pointer';

    const mapPointToCell = (sx: number, sy: number): { x: number; y: number } | null => {
      const exact = screenToGrid(this.proj, sx, sy);
      if (exact) return exact;
      // Generous edge clamping so tapping tall appliances along perimeter NEVER misses!
      const gx = Math.max(0, Math.min(this.proj.cols - 1, Math.floor((sx - this.proj.originX) / this.proj.tileW)));
      const gy = Math.max(0, Math.min(this.proj.rows - 1, Math.floor((sy - this.proj.originY) / this.proj.tileH)));
      return { x: gx, y: gy };
    };

    this.view.on('pointerdown', (ev) => {
      const pos = this.view.toLocal(ev.global);
      this.dragStart = { x: pos.x, y: pos.y };
    });

    this.view.on('pointermove', (ev) => {
      if (!this.dragStart) return;
      const pos = this.view.toLocal(ev.global);
      const dist = Math.hypot(pos.x - this.dragStart.x, pos.y - this.dragStart.y);
      this.throwAimLine.clear();
      if (dist >= 34) {
        const activeActor = this.lastStateRef
          ? this.lastStateRef.actors[this.lastStateRef.activeControlledId]
          : null;
        const canThrow = Boolean(activeActor?.holding && RAW_THROWABLE_KINDS.has(activeActor.holding.kind));
        if (canThrow && activeActor && this.lastStateRef) {
          // Step 10: Curved white cotton-thread quadratic Bezier parabola + target snap halo!
          const from = gridToScreen(this.proj, activeActor.x, activeActor.y);
          const tgtCell = mapPointToCell(pos.x, pos.y);
          const dst = tgtCell ? gridToScreen(this.proj, tgtCell.x, tgtCell.y) : pos;
          const midX = (from.x + dst.x) / 2;
          const midY = Math.min(from.y, dst.y) - 58;
          const receiver =
            this.lastStateRef.actors[activeActor.id === 'P1' ? 'AI_OR_P2' : 'P1'];
          let isGoodTarget = false;
          if (tgtCell) {
            if (receiver.x >= 0 && Math.hypot(receiver.x - tgtCell.x, receiver.y - tgtCell.y) <= 1.35) {
              isGoodTarget = true;
            } else {
              const st = this.lastStateRef.stations.get(`${tgtCell.x},${tgtCell.y}`);
              if (st && ['CHOP', 'FRYER', 'SOUP_POT', 'SINK', 'PASS', 'SPIT'].includes(st.type)) {
                isGoodTarget = true;
              }
            }
          }
          const arcColor = isGoodTarget ? 0x86efac : 0xfbf7ee;
          const segs = 12;
          for (let i = 0; i < segs; i += 2) {
            const t0 = i / segs;
            const t1 = Math.min(1, (i + 1.2) / segs);
            const qx = (t: number) => (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * midX + t * t * dst.x;
            const qy = (t: number) => (1 - t) * (1 - t) * (from.y - 18) + 2 * (1 - t) * t * midY + t * t * dst.y;
            this.throwAimLine
              .moveTo(qx(t0), qy(t0))
              .lineTo(qx(t1), qy(t1))
              .stroke({ color: arcColor, width: 4, alpha: 0.92, cap: 'round' });
          }
          this.throwAimLine
            .circle(dst.x, dst.y, 18)
            .fill({ color: arcColor, alpha: 0.22 })
            .stroke({ color: arcColor, width: 3.2 });
        } else {
          // Dash direction arrow
          this.throwAimLine
            .moveTo(this.dragStart.x, this.dragStart.y)
            .lineTo(pos.x, pos.y)
            .stroke({ color: 0xfde047, width: 4, alpha: 0.85 });
          this.throwAimLine.circle(pos.x, pos.y, 11).stroke({ color: 0xfde047, width: 3 });
        }
      }
    });

    this.view.on('pointerup', (ev) => {
      this.throwAimLine.clear();
      const pos = this.view.toLocal(ev.global);
      const start = this.dragStart;
      this.dragStart = null;

      if (start) {
        const dx = pos.x - start.x;
        const dy = pos.y - start.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= 38) {
          // Swipe with throwable raw item -> throw across gap; otherwise instant Swipe-Dash dodge!
          const activeActor = this.lastStateRef
            ? this.lastStateRef.actors[this.lastStateRef.activeControlledId]
            : null;
          if (activeActor?.holding && RAW_THROWABLE_KINDS.has(activeActor.holding.kind)) {
            const tgt = mapPointToCell(pos.x, pos.y);
            if (tgt) this.callbacks.onThrowRaw(tgt.x, tgt.y);
          } else {
            this.callbacks.onSwipeDash(dx, dy);
          }
          return;
        }
      }

      const cell = mapPointToCell(pos.x, pos.y);
      if (!cell) return;
      this.callbacks.onSmartDispatch(cell.x, cell.y);
    });

    this.view.on('pointerupoutside', () => {
      this.dragStart = null;
      this.throwAimLine.clear();
    });
  }

  private buildStationNodes(state: StageState): void {
    for (const st of state.stations.values()) {
      const node = new Container();
      const p = gridToScreen(this.proj, st.x, st.y);
      node.position.set(p.x, p.y);
      node.zIndex = Math.round(p.y) * 100 + 25;
      this.ySortedLayer.addChild(node);
      this.stationNodes.set(st.key, node);
    }
  }

  private createWoolActorNode(id: 'P1' | 'AI_OR_P2'): {
    root: Container;
    sprite: Sprite | null;
    carry: Sprite;
  } {
    const root = new Container();

    const shadow = new Graphics();
    shadow.ellipse(0, 14, 24 * this.proj.scale, 10 * this.proj.scale).fill({
      color: 0x160d08,
      alpha: 0.42,
    });
    root.addChild(shadow);

    const texKey = id === 'P1' ? 'char_chef_main' : 'char_oldman';
    const tex = this.atlases.getCraftSprite(texKey);
    let mainSprite: Sprite | null = null;
    if (tex) {
      mainSprite = new Sprite(tex);
      mainSprite.anchor.set(0.5, 0.88);
      const targetH = Math.max(54, Math.round(96 * Math.min(1.05, this.proj.scale * 1.42)));
      const ratio = tex.width / Math.max(1, tex.height);
      mainSprite.height = targetH;
      mainSprite.width = Math.round(targetH * ratio);
      mainSprite.position.set(0, 14);
      root.addChild(mainSprite);
    }

    const carry = new Sprite();
    carry.anchor.set(0.5);
    carry.visible = false;
    root.addChild(carry);

    const marker = new Graphics();
    marker.label = 'marker';
    const topY = -Math.max(46, Math.round(78 * Math.min(1.05, this.proj.scale * 1.42)));
    marker
      .poly([-8, topY - 11, 8, topY - 11, 0, topY])
      .fill({ color: 0xe5b84f })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 2 });
    root.addChild(marker);

    return { root, sprite: mainSprite, carry };
  }

  public sync(state: StageState, dt: number): void {
    this.lastStateRef = state;
    this.animClock += dt;
    if (this.hintTimer > 0) {
      this.hintTimer = Math.max(0, this.hintTimer - dt);
      if (this.hintTimer <= 0) this.hintSourceType = null;
    }

    const splitPx = this.hasTruckSplit ? state.gimmicks.truckSplitOffset * 20 : 0;
    if (this.baked.leftHalf && this.baked.rightHalf) {
      this.baked.leftHalf.x = -splitPx;
      this.baked.rightHalf.x = splitPx;
    }

    const decalDigest = `${state.gimmicks.truckSplitActive}:${state.gimmicks.truckSplitTelegraph}:${state.gimmicks.crosswalkBlocked}:${state.gimmicks.lavaActive}:${state.gimmicks.lavaTelegraph}:${state.gimmicks.bridgeSunk}:${state.gimmicks.bridgeTelegraph}:${Math.floor(this.animClock * 6)}`;
    if (decalDigest !== this.lastDecalDigest) {
      this.lastDecalDigest = decalDigest;
      this.drawFloorDecals(state);
    }

    // Draw golden stitched refill link beam & V5.1 Near-Thumb Boost showcase highlight ring / aerial arc!
    this.refillBeamLayer.clear();
    if (this.hintSourceType && this.hintTimer > 0) {
      let targetSt: StationRuntime | null = null;
      for (const st of state.stations.values()) {
        if (st.type === this.hintSourceType) {
          targetSt = st;
          break;
        }
      }
      if (targetSt) {
        const dst = gridToScreen(this.proj, targetSt.x, targetSt.y);
        const alpha = Math.min(1, this.hintTimer / 0.6) * (0.65 + 0.35 * Math.sin(this.animClock * 10));
        this.drawStitchedLine(this.refillBeamLayer, this.hintFromX, 622, dst.x, dst.y, 0xf5c542, 4, alpha);
      }
    }
    const prompt = state.nearThumbPrompt;
    if (prompt) {
      const pulse = 0.62 + 0.38 * Math.sin(this.animClock * 10);
      if (prompt.stationKey) {
        const st = state.stations.get(prompt.stationKey);
        if (st) {
          const p = gridToScreen(this.proj, st.x, st.y);
          const truckShift = this.hasTruckSplit ? (st.x <= 2 ? -splitPx : st.x >= 4 ? splitPx : 0) : 0;
          const col = prompt.kind === 'EXTINGUISH' ? 0xef4444 : 0xfacc15;
          this.refillBeamLayer
            .circle(p.x + truckShift, p.y - 4, 24 + pulse * 6)
            .fill({ color: col, alpha: 0.22 * pulse })
            .stroke({ color: col, width: 3.5, alpha: pulse });
        }
      } else if (
        prompt.kind === 'AERIAL_RELAY' &&
        prompt.actorId &&
        prompt.targetX !== undefined &&
        prompt.targetY !== undefined
      ) {
        const act = state.actors[prompt.actorId];
        const from = gridToScreen(this.proj, act.x, act.y);
        const dst = gridToScreen(this.proj, prompt.targetX, prompt.targetY);
        const fShift = this.hasTruckSplit ? (act.x <= 2.5 ? -splitPx : act.x >= 3.5 ? splitPx : 0) : 0;
        const dShift = this.hasTruckSplit ? (prompt.targetX <= 2 ? -splitPx : prompt.targetX >= 4 ? splitPx : 0) : 0;
        const fx = from.x + fShift;
        const dx = dst.x + dShift;
        const midX = (fx + dx) / 2;
        const midY = Math.min(from.y, dst.y) - 42;
        const segs = 10;
        for (let i = 0; i < segs; i += 2) {
          const t0 = i / segs;
          const t1 = Math.min(1, (i + 1.2) / segs);
          const qx = (t: number) => (1 - t) * (1 - t) * fx + 2 * (1 - t) * t * midX + t * t * dx;
          const qy = (t: number) => (1 - t) * (1 - t) * (from.y - 12) + 2 * (1 - t) * t * midY + t * t * dst.y;
          this.refillBeamLayer
            .moveTo(qx(t0), qy(t0))
            .lineTo(qx(t1), qy(t1))
            .stroke({ color: 0xfde047, width: 3.5, alpha: pulse, cap: 'round' });
        }
        this.refillBeamLayer
          .circle(dx, dst.y, 16)
          .fill({ color: 0x86efac, alpha: 0.25 * pulse })
          .stroke({ color: 0x86efac, width: 3, alpha: pulse });
      }
    }

    // Draw hand-stitched dotted queue trail (`① → ② → ③`) for P1 & Old Man!
    this.syncTaskQueueVisuals(state, splitPx);

    const pulsePhase = Math.floor(this.animClock * 6);
    for (const st of state.stations.values()) {
      const node = this.stationNodes.get(st.key);
      if (!node) continue;
      const p = gridToScreen(this.proj, st.x, st.y);
      const truckShift = this.hasTruckSplit ? (st.x <= 2 ? -splitPx : st.x >= 4 ? splitPx : 0) : 0;
      node.position.set(p.x + truckShift, p.y);
      node.zIndex = Math.round(p.y) * 100 + 25;

      const isHinted = this.hintSourceType === st.type;
      const needsAnimPulse =
        st.state === 'OVERCOOK_WARN' ||
        st.state === 'READY' ||
        st.onFire ||
        st.state === 'BURNED_ON_FIRE' ||
        isHinted;
      const digest = [
        st.x,
        st.y,
        st.state,
        Math.round(st.progress * 10),
        Math.round(st.overcookTimer * 4),
        Math.round(st.extinguishProgress * 10),
        Math.round(st.washProgress * 10),
        st.spitPortions,
        st.item?.kind ?? '',
        st.hasExtinguisher ? 1 : 0,
        st.onFire ? 1 : 0,
        st.cleanBowlsReady,
        st.dirtyBowlsWaiting,
        st.soupServingsLeft,
        st.basbousaReadyCount,
        isHinted ? 1 : 0,
        needsAnimPulse ? pulsePhase : 0,
      ].join(':');

      if (this.stationDigests.get(st.key) !== digest) {
        this.stationDigests.set(st.key, digest);
        this.renderStation(node, st);
      }
    }

    this.syncActor('P1', state.actors.P1, state.activeControlledId === 'P1', splitPx);
    this.syncActor('AI_OR_P2', state.actors.AI_OR_P2, state.activeControlledId === 'AI_OR_P2', splitPx);
    this.syncSpitShaveOverlay(state, splitPx);
    this.syncSwapActorButton(state);

    // Airborne projectiles & rats
    const dynDigest =
      state.projectiles.length === 0 && state.gimmicks.rats.length === 0
        ? 'empty'
        : `${state.projectiles.map((p) => `${p.id}:${Math.round(p.elapsed * 24)}`).join(',')}|${state.gimmicks.rats
            .map((r) => `${r.id}:${Math.round(r.x * 10)},${Math.round(r.y * 10)}`)
            .join(',')}`;

    if (dynDigest !== this.lastDynamicDigest) {
      this.lastDynamicDigest = dynDigest;
      this.shadowLayer.clear();
      this.dynamicOverlayLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

      for (const p of state.projectiles) {
        const t = Math.min(1, p.elapsed / Math.max(0.05, p.duration));
        const lx = p.fromX + (p.toX - p.fromX) * t;
        const ly = p.fromY + (p.toY - p.fromY) * t;
        const scr = gridToScreen(this.proj, lx, ly);
        const altitude = Math.sin(t * Math.PI) * 90;

        this.shadowLayer.ellipse(scr.x, scr.y + 8, 16 * (1 - altitude / 240), 8).fill({
          color: 0x160d08,
          alpha: 0.35,
        });

        const tex = this.atlases.getCraftSprite(CARRY_CRAFT_KEY[p.item.kind]);
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5);
          sp.width = 40;
          sp.height = 40;
          sp.position.set(scr.x, scr.y - altitude * 0.75);
          this.dynamicOverlayLayer.addChild(sp);
        }
      }

      for (const rat of state.gimmicks.rats) {
        const scr = gridToScreen(this.proj, rat.x, rat.y);
        const rG = new Graphics();
        rG.ellipse(scr.x, scr.y, 16, 10)
          .fill({ color: 0x7c746a })
          .stroke({ color: CRAFT_PALETTE.espresso, width: 2 });
        rG.circle(scr.x - 10, scr.y - 6, 5).fill({ color: 0x9c9286 });
        rG.circle(scr.x + 12, scr.y - 2, 2.5).fill({ color: 0x231710 });
        this.dynamicOverlayLayer.addChild(rG);
      }
    }

    this.ySortedLayer.sortChildren();
  }

  private drawStitchedLine(
    g: Graphics,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    color: number,
    width: number,
    alpha: number,
  ): void {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    if (dist < 4) return;
    const step = 16;
    const dash = 9;
    const steps = Math.floor(dist / step);
    const ux = (x1 - x0) / dist;
    const uy = (y1 - y0) / dist;
    for (let i = 0; i <= steps; i++) {
      const s = i * step;
      const e = Math.min(dist, s + dash);
      g.moveTo(x0 + ux * s, y0 + uy * s)
        .lineTo(x0 + ux * e, y0 + uy * e)
        .stroke({ color, width, alpha, cap: 'round' });
    }
  }

  private syncTaskQueueVisuals(state: StageState, splitPx: number): void {
    const actors: ActorState[] = [state.actors.P1, state.actors.AI_OR_P2];
    const qDigest = actors
      .map(
        (a) =>
          `${a.id}:${Math.round(a.x * 4)},${Math.round(a.y * 4)}:${a.taskQueue
            .map((t) => `${t.x},${t.y},${t.kind}`)
            .join(';')}`,
      )
      .join('|');

    if (qDigest === this.lastQueueDigest) return;
    this.lastQueueDigest = qDigest;

    this.queuePathLayer.clear();
    this.queueBadgeLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    for (const actor of actors) {
      if (actor.x < 0 || actor.taskQueue.length === 0) continue;
      const lineColor = actor.id === 'P1' ? 0xfbf7ee : 0xf4b998;
      let prev = gridToScreen(this.proj, actor.x, actor.y);
      const aShift = this.hasTruckSplit ? (actor.x <= 2.5 ? -splitPx : actor.x >= 3.5 ? splitPx : 0) : 0;
      prev = { x: prev.x + aShift, y: prev.y + 6 };

      actor.taskQueue.forEach((task, idx) => {
        const dstRaw = gridToScreen(this.proj, task.x, task.y);
        const tShift = this.hasTruckSplit ? (task.x <= 2 ? -splitPx : task.x >= 4 ? splitPx : 0) : 0;
        const dst = { x: dstRaw.x + tShift, y: dstRaw.y };
        this.drawStitchedLine(this.queuePathLayer, prev.x, prev.y, dst.x, dst.y, lineColor, 3.5, 0.88);
        prev = dst;

        // Numbered cream craft pin (`1`, `2`, `3`) on queued station!
        const pin = new Container();
        pin.position.set(dst.x + this.proj.tileW * 0.28, dst.y - this.proj.tileH * 0.34);
        const bg = new Graphics();
        bg.circle(0, 0, 14)
          .fill({ color: task.kind === 'AUTO_EXTINGUISH' ? 0xc24124 : CRAFT_PALETTE.terracotta })
          .stroke({ color: CRAFT_PALETTE.linenLight, width: 2.2 });
        const num = new Text({
          text: `${idx + 1}`,
          style: { fontFamily: CRAFT_FONT, fontSize: 14, fontWeight: '900', fill: 0xfbf7ee },
        });
        num.anchor.set(0.5);
        pin.addChild(bg, num);
        this.queueBadgeLayer.addChild(pin);
      });
    }
  }

  private drawFloorDecals(state: StageState): void {
    const g = this.decalLayer;
    g.clear();
    const { tileW, tileH, originX, originY, cols, rows } = this.proj;

    for (let y = 0; y < rows; y++) {
      const row = this.asciiMap[y] ?? '';
      for (let x = 0; x < cols; x++) {
        const ch = row[x] ?? '.';
        const px = originX + x * tileW;
        const py = originY + y * tileH;

        if (ch === '~' && this.hasTruckSplit && !state.gimmicks.truckSplitActive) {
          g.roundRect(px + 2, py + 4, tileW - 4, tileH - 8, 4).fill({
            color: state.gimmicks.truckSplitTelegraph ? 0xd9822b : 0x8d7a64,
            alpha: 0.9,
          });
        } else if (ch === 'I') {
          g.rect(px + 2, py + 2, tileW - 4, tileH - 4).fill({ color: 0x93c5fd, alpha: 0.35 });
        } else if (ch === 'M') {
          for (let s = 0; s < 3; s++) {
            g.rect(px + 8, py + 8 + s * 20, tileW - 16, 8).fill({ color: 0xf4ecdc, alpha: 0.55 });
          }
          if (state.gimmicks.crosswalkBlocked) {
            g.circle(px + tileW / 2, py + tileH / 2, 18).fill({ color: 0xba5a3c, alpha: 0.78 });
          }
        } else if (ch === '=') {
          g.rect(px + 4, py + tileH / 2 - 4, tileW - 8, 8).fill({ color: 0x5c4a3a, alpha: 0.75 });
        } else if (ch === 'A' || ch === 'Q') {
          const col = ch === 'A' ? 0x2d8a8a : 0x7c4a9c;
          const rad = 20 + Math.sin(this.animClock * 5) * 2.5;
          g.circle(px + tileW / 2, py + tileH / 2, rad)
            .fill({ color: col, alpha: 0.25 })
            .stroke({ color: col, width: 3 });
        } else if (ch === 'L') {
          const col = state.gimmicks.lavaActive
            ? 0xc94224
            : state.gimmicks.lavaTelegraph
              ? 0xd98a2b
              : 0x6b2218;
          g.roundRect(px + 4, py + 4, tileW - 8, tileH - 8, 4).fill({
            color: col,
            alpha: state.gimmicks.lavaActive ? 0.85 : 0.45,
          });
        } else if (ch === 'N') {
          const alpha = state.gimmicks.bridgeSunk ? 0.15 : state.gimmicks.bridgeTelegraph ? 0.55 : 0.92;
          g.roundRect(px + 4, py + 4, tileW - 8, tileH - 8, 6)
            .fill({ color: state.gimmicks.bridgeSunk ? 0x7f1d1d : 0x877b70, alpha })
            .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5, alpha: alpha * 0.7 });
        }
      }
    }
  }

  private renderStation(node: Container, st: StationRuntime): void {
    node.removeChildren().forEach((c) => c.destroy({ children: true }));

    const w = this.proj.tileW;
    const h = this.proj.tileH;
    const isConveyor = st.type.startsWith('CONVEYOR');
    const cfg = STATION_CRAFT_MAP[st.type];
    const isPerimeter =
      st.x === 0 || st.x === this.proj.cols - 1 || st.y === 0 || st.y === this.proj.rows - 1;

    // Eliminate the 22 repetitive floating empty wooden cubes around perimeter walls!
    // Perimeter built-in wooden cabinetry is already baked seamlessly into the stall interior in StaticStageBaker.
    if (st.type === 'COUNTER' && isPerimeter && !st.item && !st.onFire) {
      return;
    }

    // 1. Contact shadow (skip on baked perimeter cabinetry counters)
    if (!(st.type === 'COUNTER' && isPerimeter)) {
      const shadow = new Graphics();
      shadow.ellipse(2, h * 0.28, w * 0.44, h * 0.24).fill({ color: 0x160d08, alpha: 0.3 });
      node.addChild(shadow);
    }

    // 2. Balsa counter block / conveyor track + handcrafted appliance sprite
    if (isConveyor) {
      const conv = new Graphics();
      conv
        .roundRect(-w * 0.46, -h * 0.44, w * 0.92, h * 0.88, 6)
        .fill({ color: 0x4b4642 })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 2 });
      node.addChild(conv);
      const arr = new Text({
        text: st.symbol,
        style: { fontFamily: CRAFT_FONT, fontSize: 22, fontWeight: '900', fill: 0xe8c474 },
      });
      arr.anchor.set(0.5);
      node.addChild(arr);
    } else if (st.type === 'PASS') {
      // V6 Real 2.5D wooden Pass-Through Counter Window with folded linen towel & brass service bell!
      const passTex = this.atlases.getCraftSprite('st_pass_window');
      if (passTex) {
        const sp = new Sprite(passTex);
        sp.anchor.set(0.5, 0.64);
        const ratio = passTex.width / Math.max(1, passTex.height);
        const maxDim = Math.round(Math.min(w, h * 1.15) * 1.06);
        sp.width = maxDim;
        sp.height = Math.round(maxDim / ratio);
        sp.y = 8;
        node.addChild(sp);
      } else {
        const hatch = new Graphics();
        hatch
          .roundRect(-w * 0.48, -h * 0.42, w * 0.96, h * 0.84, 8)
          .fill({ color: 0xb98a56 })
          .stroke({ color: CRAFT_PALETTE.espresso, width: 2.2 });
        node.addChild(hatch);
      }
    } else {
      const counterTex = this.atlases.getCraftSprite('st_counter_wood');
      const needsWoodenPedestal =
        (st.type === 'COUNTER' && !isPerimeter) ||
        st.type === 'WARMER_BASBOUSA' ||
        st.type === 'RAT_HOLE';
      if (counterTex && needsWoodenPedestal) {
        const baseSp = new Sprite(counterTex);
        baseSp.anchor.set(0.5, 0.56);
        baseSp.width = Math.round(w * 0.92);
        baseSp.height = Math.round(h * 1.0);
        baseSp.y = 4;
        node.addChild(baseSp);
      }

      // V6 Visible Workshop Appliance Upgrade & Live Searing Texture Selection!
      let resolvedSpriteKey = cfg?.sprite ?? '';
      if (st.type === 'SPIT' && (this.mods.spitAutoLv2 || this.mods.spitAutoLv3)) {
        resolvedSpriteKey = 'st_spit_lv2';
      } else if (st.type === 'FRYER' && this.mods.frySlots >= 2) {
        resolvedSpriteKey = 'st_fryer_lv2';
      } else if (
        st.type === 'GRILL' &&
        (st.state === 'PROCESSING' || st.state === 'READY' || st.state === 'OVERCOOK_WARN')
      ) {
        resolvedSpriteKey = 'st_grill_searing';
      } else if (st.type === 'SODA_MACHINE' && this.mods.colaAutoCup) {
        resolvedSpriteKey = 'st_soda_lv2';
      }

      if (resolvedSpriteKey && resolvedSpriteKey !== 'st_counter_wood') {
        const spTex =
          this.atlases.getCraftSprite(resolvedSpriteKey) ??
          (cfg ? this.atlases.getCraftSprite(cfg.sprite) : null);
        if (spTex) {
          const sp = new Sprite(spTex);
          sp.anchor.set(0.5, 0.72);
          const fit = st.type === 'SPIT' ? 1.14 : st.type === 'SINK' ? 1.02 : st.type === 'TRASH' ? 0.88 : 0.96;
          const maxDim = Math.round(Math.min(w, h * 1.12) * fit);
          const ratio = spTex.width / Math.max(1, spTex.height);
          if (ratio >= 1) {
            sp.width = maxDim;
            sp.height = Math.round(maxDim / ratio);
          } else {
            sp.height = maxDim;
            sp.width = Math.round(maxDim * ratio);
          }
          if (st.type === 'EXTINGUISHER' && !st.hasExtinguisher) sp.alpha = 0.2;
          if (st.type === 'SPIT') {
            const meatRatio = st.spitPortions / Math.max(1, st.spitMaxPortions);
            sp.scale.x *= 0.76 + 0.24 * meatRatio;
          }
          sp.y = st.type === 'SPIT' ? 14 : 10;
          node.addChild(sp);
        }
      }

      if (cfg?.crateItem) {
        const itemTex = this.atlases.getCraftSprite(cfg.crateItem);
        if (itemTex) {
          const isp = new Sprite(itemTex);
          isp.anchor.set(0.5);
          const idim = Math.round(Math.min(w, h) * 0.56);
          isp.width = idim;
          isp.height = idim;
          isp.y = -10;
          node.addChild(isp);
        }
      }

      // Show clean porcelain bowl stack beside Sink W
      if (st.type === 'SINK' && st.cleanBowlsReady > 0) {
        const bTex = this.atlases.getCraftSprite('prop_bowl_clean');
        if (bTex) {
          const bsp = new Sprite(bTex);
          bsp.anchor.set(0.5);
          bsp.width = 28;
          bsp.height = 28;
          bsp.position.set(w * 0.28, -14);
          node.addChild(bsp);
        }
      }
    }

    // 3. Compact stitched-linen status tag
    let pillText = '';
    if (st.type === 'SPIT') pillText = st.spitPortions <= 0 ? '换肉柱!' : `肉 ${st.spitPortions}`;
    else if (st.type === 'PASS') pillText = '传菜';
    else if (st.type === 'TRASH') pillText = '清理';
    else if (st.type === 'SINK') pillText = `${st.cleanBowlsReady}/${st.dirtyBowlsWaiting}`;
    else if (st.type === 'SOUP_POT' && st.soupServingsLeft > 0) pillText = `×${st.soupServingsLeft}`;
    else if (st.type === 'WARMER_BASBOUSA') pillText = `×${st.basbousaReadyCount}`;

    if (pillText) {
      const pw = Math.max(40, pillText.length * 11 + 12);
      const pill = new Graphics();
      pill
        .roundRect(-pw / 2, h * 0.16, pw, 19, 5)
        .fill({ color: st.type === 'SPIT' && st.spitPortions <= 0 ? 0xf5b5a8 : CRAFT_PALETTE.linen, alpha: 0.95 })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
      node.addChild(pill);
      const lbl = new Text({
        text: pillText,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 12,
          fontWeight: '900',
          fill: st.type === 'SPIT' && st.spitPortions <= 0 ? 0xb91c1c : CRAFT_PALETTE.espresso,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(0, h * 0.16 + 9.5);
      node.addChild(lbl);
    }

    // 4. Item currently resting on station
    if (st.item) {
      const iTex = this.atlases.getCraftSprite(CARRY_CRAFT_KEY[st.item.kind]);
      if (iTex) {
        const isp = new Sprite(iTex);
        isp.anchor.set(0.5);
        isp.width = 38;
        isp.height = 38;
        isp.position.set(0, -24);
        node.addChild(isp);
      }
    }

    // 5. Matte progress bar / V6 Mini Brass Sear Dial on FRYER & GRILL
    const isHeatAppliance = st.type === 'FRYER' || st.type === 'GRILL';
    const dialTex = isHeatAppliance ? this.atlases.getCraftSprite('ui_brass_dial') : null;
    if (
      isHeatAppliance &&
      dialTex &&
      (st.state === 'PROCESSING' || st.state === 'READY' || st.state === 'OVERCOOK_WARN')
    ) {
      const dial = new Container();
      dial.position.set(w * 0.28, -32);
      const dsp = new Sprite(dialTex);
      dsp.anchor.set(0.5);
      dsp.width = 34;
      dsp.height = 34;
      dial.addChild(dsp);

      // Compute needle angle: -72 deg (cream) -> 0 deg (golden sweet spot) -> +68 deg (burn red)
      let deg = -72 + st.progress * 48;
      if (st.state === 'READY') {
        const win = st.type === 'GRILL' ? (this.mods.grillSlots >= 2 ? 5.5 : 2.6) : 3.5;
        deg = -20 + Math.min(1, st.overcookTimer / Math.max(0.5, win)) * 44;
      } else if (st.state === 'OVERCOOK_WARN') {
        deg = 28 + Math.min(1, (st.overcookTimer - 2.6) / 3.2) * 44;
      }
      const rad = ((deg - 90) * Math.PI) / 180;
      const needle = new Graphics();
      needle
        .moveTo(0, 0)
        .lineTo(Math.cos(rad) * 12, Math.sin(rad) * 12)
        .stroke({ color: 0x2b1708, width: 2.5, cap: 'round' });
      needle.circle(0, 0, 2.5).fill({ color: 0xba5a3c });
      dial.addChild(needle);
      node.addChild(dial);
    }

    if (st.state === 'PROCESSING') {
      const bar = new Graphics();
      bar
        .roundRect(-26, -46, 52, 10, 4)
        .fill({ color: CRAFT_PALETTE.walnutDeep })
        .stroke({ color: CRAFT_PALETTE.kraft, width: 1.2 });
      bar
        .roundRect(-24, -44, Math.max(4, 48 * st.progress), 6, 3)
        .fill({ color: st.type === 'CHOP' ? 0xf59e0b : 0x5d9c59 });
      node.addChild(bar);
    } else if (st.type === 'SINK' && st.washProgress > 0) {
      const bar = new Graphics();
      bar
        .roundRect(-26, -46, 52, 10, 4)
        .fill({ color: CRAFT_PALETTE.walnutDeep })
        .stroke({ color: 0xbae6fd, width: 1.2 });
      bar
        .roundRect(-24, -44, Math.max(4, 48 * Math.min(1, st.washProgress / 1.8)), 6, 3)
        .fill({ color: 0x38bdf8 });
      node.addChild(bar);
    } else if (st.state === 'READY') {
      const bobY = -54 - Math.abs(Math.sin(this.animClock * 6)) * 4;
      const readyG = new Graphics();
      readyG
        .roundRect(-30, bobY, 60, 22, 6)
        .fill({ color: st.type === 'GRILL' ? 0xd97706 : CRAFT_PALETTE.sage })
        .stroke({ color: st.type === 'GRILL' ? 0xfef08a : CRAFT_PALETTE.linenLight, width: 1.8 });
      node.addChild(readyG);
      const readyTxt = new Text({
        text: st.type === 'GRILL' ? '金脆!' : '出锅!',
        style: { fontFamily: CRAFT_FONT, fontSize: 12, fontWeight: '900', fill: 0xfbf7ee },
      });
      readyTxt.anchor.set(0.5);
      readyTxt.position.set(0, bobY + 11);
      node.addChild(readyTxt);
    }

    // 6. Urgent Crisis Callouts (`快起锅!`, `点我灭火!`, `点清炭`)
    if (st.state === 'OVERCOOK_WARN') {
      const pulse = Math.sin(this.animClock * 16) > 0;
      const badge = new Graphics();
      badge
        .roundRect(-34, -60, 68, 24, 7)
        .fill({ color: pulse ? 0xd97706 : 0xb91c1c })
        .stroke({ color: CRAFT_PALETTE.linenLight, width: 2 });
      node.addChild(badge);
      const warn = new Text({
        text: '快起锅!',
        style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: 0xfbf7ee },
      });
      warn.anchor.set(0.5);
      warn.position.set(0, -48);
      node.addChild(warn);
    } else if (st.onFire || st.state === 'BURNED_ON_FIRE') {
      const fireG = new Graphics();
      const s = 0.92 + Math.sin(this.animClock * 18) * 0.14;
      drawCraftIcon(fireG, 'flame', 0, -24, Math.round(42 * s), CRAFT_PALETTE.espresso);
      node.addChild(fireG);

      const extBadge = new Graphics();
      extBadge
        .roundRect(-40, -64, 80, 24, 7)
        .fill({ color: 0xb91c1c })
        .stroke({ color: 0xfef3c7, width: 2 });
      node.addChild(extBadge);
      const extTxt = new Text({
        text: st.extinguishProgress > 0 ? '喷射灭火…' : '点我灭火!',
        style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: 0xfef3c7 },
      });
      extTxt.anchor.set(0.5);
      extTxt.position.set(0, -52);
      node.addChild(extTxt);

      if (st.extinguishProgress > 0) {
        const sprayBar = new Graphics();
        sprayBar
          .roundRect(-28, -36, 56, 8, 4)
          .fill({ color: 0x1e130c })
          .stroke({ color: 0xfbf7ee, width: 1 });
        sprayBar
          .roundRect(-26, -34, Math.max(4, 52 * Math.min(1, st.extinguishProgress / 1.8)), 4, 2)
          .fill({ color: 0xf8fafc });
        node.addChild(sprayBar);
      }
    } else if (st.state === 'EXTINGUISHED_CHAR') {
      const charG = new Graphics();
      charG
        .roundRect(-28, -48, 56, 22, 6)
        .fill({ color: 0x26211e })
        .stroke({ color: CRAFT_PALETTE.kraft, width: 1.5 });
      node.addChild(charG);
      const charTxt = new Text({
        text: '点清炭',
        style: { fontFamily: CRAFT_FONT, fontSize: 12, fontWeight: '900', fill: CRAFT_PALETTE.linen },
      });
      charTxt.anchor.set(0.5);
      charTxt.position.set(0, -37);
      node.addChild(charTxt);
    }

    // 7. Golden pulse ring when linked from an empty foreground bowl
    if (this.hintSourceType && st.type === this.hintSourceType) {
      const ring = new Graphics();
      const pulse = 0.5 + 0.5 * Math.sin(this.animClock * 12);
      ring
        .roundRect(-w * 0.48, -h * 0.5, w * 0.96, h, 10)
        .stroke({ color: 0xf5c542, width: 4.5, alpha: 0.45 + pulse * 0.55 });
      node.addChild(ring);
    }
  }

  private syncActor(
    id: 'P1' | 'AI_OR_P2',
    actor: ActorState,
    isActiveControlled: boolean,
    splitPx: number,
  ): void {
    const node = this.actorNodes[id];
    if (actor.x < 0 || actor.y < 0 || actor.respawnTimer > 0) {
      node.visible = false;
      return;
    }
    node.visible = true;

    const p = gridToScreen(this.proj, actor.x, actor.y);
    const truckShift = this.hasTruckSplit ? (actor.x <= 2.5 ? -splitPx : actor.x >= 3.5 ? splitPx : 0) : 0;
    const bob = Math.abs(Math.sin(actor.walkCycle)) * 4;
    node.position.set(p.x + truckShift, p.y - bob);
    node.zIndex = Math.round(p.y) * 100 + 50;

    const mainSp = this.actorMainSprites[id];
    if (mainSp) {
      // V6 Multi-Pose Stop-Motion Wool Chef Swap (`work` / `carry` / `idle`)!
      const prefix = id === 'P1' ? 'char_chef' : 'char_oldman';
      const isWorking = Boolean(actor.workingStationKey) || actor.interactProgress > 0.05;
      const desiredPose = isWorking
        ? `${prefix}_work`
        : actor.holding
          ? `${prefix}_carry`
          : `${prefix}_idle`;
      if (this.actorPoseKey[id] !== desiredPose) {
        const nextTex = this.atlases.getCraftSprite(desiredPose);
        if (nextTex) {
          this.actorPoseKey[id] = desiredPose;
          mainSp.texture = nextTex;
          const targetH = Math.max(54, Math.round(96 * Math.min(1.05, this.proj.scale * 1.42)));
          const ratio = nextTex.width / Math.max(1, nextTex.height);
          mainSp.height = targetH;
          mainSp.width = Math.round(targetH * ratio);
        }
      }
      const absSx = Math.abs(mainSp.scale.x);
      const absSy = Math.abs(mainSp.scale.y);
      const squash = isWorking ? Math.sin(this.animClock * 24) * 0.04 : Math.sin(actor.walkCycle * 2) * 0.025;
      mainSp.scale.x = (actor.facing === 'W' ? -1 : 1) * absSx;
      mainSp.scale.y = absSy;
      mainSp.rotation = isWorking
        ? Math.sin(this.animClock * 26) * 0.08
        : Math.sin(actor.walkCycle) * 0.045 + squash * 0.5;
    }

    const carry = this.actorCarrySprites[id];
    if (actor.holding) {
      const cTex = this.atlases.getCraftSprite(CARRY_CRAFT_KEY[actor.holding.kind]);
      if (cTex) {
        carry.texture = cTex;
        carry.width = 36;
        carry.height = 36;
        carry.visible = true;
        carry.position.set(
          actor.facing === 'E' ? 20 : actor.facing === 'W' ? -20 : 0,
          actor.facing === 'N' ? -28 : -8,
        );
        if (actor.facing === 'N') {
          node.setChildIndex(carry, 1);
        } else {
          node.setChildIndex(carry, node.children.length - 1);
        }
      }
    } else {
      carry.visible = false;
    }

    const marker = node.getChildByLabel('marker');
    if (marker) {
      marker.visible = isActiveControlled;
    }
  }

  /** Step 03: In-place Vertical Shawarma Spit Knife-Shaving Track Overlay */
  private syncSpitShaveOverlay(state: StageState, splitPx: number): void {
    const active = state.activeSpitShave;
    const digest = active ? `${active.stationKey}:${active.strokesDone}:${active.strokesNeeded}` : 'none';
    if (digest === this.lastSpitShaveDigest) return;
    this.lastSpitShaveDigest = digest;

    this.spitShaveLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (!active) return;

    const st = state.stations.get(active.stationKey);
    if (!st) return;

    const scr = gridToScreen(this.proj, st.x, st.y);
    const truckShift = this.hasTruckSplit ? (st.x <= 2 ? -splitPx : st.x >= 4 ? splitPx : 0) : 0;
    const cardW = 144;
    const cardH = 188;
    const cx = Math.max(14, Math.min(750 - cardW - 14, Math.round(scr.x + truckShift + 42)));
    const cy = Math.max(KITCHEN_TOP_Y + 12, Math.min(KITCHEN_TOP_Y + KITCHEN_HEIGHT - cardH - 12, Math.round(scr.y - 76)));

    const card = new Container();
    card.position.set(cx, cy);
    card.eventMode = 'static';
    card.cursor = 'ns-resize';

    const bg = new Graphics();
    bg.roundRect(0, 0, cardW, cardH, 14)
      .fill({ color: CRAFT_PALETTE.linen, alpha: 0.96 })
      .stroke({ color: CRAFT_PALETTE.terracotta, width: 3 });
    drawDashedRect(bg, 5, 5, cardW - 10, cardH - 10, CRAFT_PALETTE.stitchRed, 6, 4, 1.2);
    card.addChild(bg);

    const spitTex = this.atlases.getCraftSprite('st_spit');
    if (spitTex) {
      const sp = new Sprite(spitTex);
      sp.anchor.set(0.5);
      sp.width = 74;
      sp.height = 104;
      sp.position.set(50, 96);
      card.addChild(sp);
    }

    const knifeTex = this.atlases.getCraftSprite('prop_knife_spit');
    const knifeSp = knifeTex ? new Sprite(knifeTex) : null;
    if (knifeSp) {
      knifeSp.anchor.set(0.5);
      knifeSp.width = 76;
      knifeSp.height = 76;
      knifeSp.position.set(92, 62);
      card.addChild(knifeSp);
    }

    // Downward stitch arrow guide
    const guide = new Graphics();
    guide.moveTo(116, 48).lineTo(116, 134).stroke({ color: CRAFT_PALETTE.terracotta, width: 3.5, cap: 'round' });
    guide.poly([109, 126, 123, 126, 116, 140]).fill({ color: CRAFT_PALETTE.terracotta });
    card.addChild(guide);

    const title = new Text({
      text: `↓ 下滑削肉 ${active.strokesDone}/${active.strokesNeeded}`,
      style: { fontFamily: CRAFT_FONT, fontSize: 14, fontWeight: '900', fill: CRAFT_PALETTE.terracottaDark },
    });
    title.anchor.set(0.5);
    title.position.set(cardW / 2, 22);
    card.addChild(title);

    const hint = new Text({
      text: '按住向下划切',
      style: { fontFamily: CRAFT_FONT, fontSize: 12, fontWeight: '800', fill: CRAFT_PALETTE.espresso },
    });
    hint.anchor.set(0.5);
    hint.position.set(cardW / 2, cardH - 18);
    card.addChild(hint);

    let startY: number | null = null;
    let stroked = false;
    card.on('pointerdown', (ev) => {
      ev.stopPropagation();
      startY = ev.global.y;
      stroked = false;
    });
    card.on('pointermove', (ev) => {
      if (startY === null || stroked) return;
      ev.stopPropagation();
      const dy = ev.global.y - startY;
      if (knifeSp) knifeSp.y = Math.max(54, Math.min(136, 62 + dy * 0.9));
      if (dy >= 28) {
        stroked = true;
        startY = null;
        this.callbacks.onSpitSwipeStroke();
      }
    });
    card.on('pointerup', (ev) => {
      ev.stopPropagation();
      // Gentle downward tap accessibility fallback if user simply taps the knife card
      if (!stroked && startY !== null && Math.abs(ev.global.y - startY) < 12) {
        this.callbacks.onSpitSwipeStroke();
      }
      startY = null;
      stroked = false;
      if (knifeSp) knifeSp.y = 62;
    });

    this.spitShaveLayer.addChild(card);
  }

  /** V5.1: Hide tiny corner swap button in solo mode (dual chefs run autonomously without micro-button clutter!) */
  private syncSwapActorButton(_state: StageState): void {
    if (this.lastSwapDigest === 'hide') return;
    this.lastSwapDigest = 'hide';
    this.swapActorBtn.removeChildren().forEach((c) => c.destroy({ children: true }));
  }

  public destroy(): void {
    this.baked.destroy();
    this.view.destroy({ children: true });
  }
}
