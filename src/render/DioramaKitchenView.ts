import { Application, Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import type { LevelThemeTextures } from '@data/types';
import {
  type ActorState,
  type CarryItem,
  type StageState,
  type StationRuntime,
} from '@sim/types';
import { CRAFT_FONT, CRAFT_PALETTE, drawDashedRect } from '@ui/CraftComponents';
import { drawCraftIcon } from '@ui/CraftIcons';
import type { AtlasRegistry } from './AtlasRegistry';
import {
  bakeStaticDiorama,
  computeBoardProjection,
  gridToScreen,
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
  CLEAN_BOWL: 'st_sink',
  DIRTY_BOWL: 'st_sink',
  SOUP_BOWL_FULL: 'st_soup_pot',
  BURNED_WASTE: 'food_wrap_sleeved',
  WRAP_ITEM: 'food_wrap_sleeved',
  EXTINGUISHER: 'st_extinguisher',
};

const STATION_CRAFT_MAP: Record<string, { sprite: string; crateItem?: string; shortTag?: string }> = {
  COUNTER: { sprite: 'st_counter_wood' },
  PASS: { sprite: 'st_counter_wood', shortTag: '传菜' },
  SPIT: { sprite: 'st_spit', shortTag: '烤肉' },
  FRYER: { sprite: 'st_fryer', shortTag: '炸锅' },
  GRILL: { sprite: 'st_grill', shortTag: '压烤' },
  CHOP: { sprite: 'st_chop', shortTag: '切板' },
  SOUP_POT: { sprite: 'st_soup_pot', shortTag: '汤锅' },
  SINK: { sprite: 'st_sink', shortTag: '水槽' },
  EXTINGUISHER: { sprite: 'st_extinguisher', shortTag: '灭火' },
  SODA_MACHINE: { sprite: 'st_soda', shortTag: '可乐' },
  WARMER_BASBOUSA: { sprite: 'st_counter_wood', crateItem: 'food_basbousa', shortTag: '甜点' },
  TRASH: { sprite: 'st_counter_wood', shortTag: '清理' },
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
  onTapTile: (gx: number, gy: number) => void;
  onDoubleTapDash: (dirX: number, dirY: number) => void;
  onThrowRaw: (gx: number, gy: number) => void;
}

/**
 * Middle 2.5D Stop-Motion Miniature Diorama Kitchen (Y: 360..940):
 * - Real macro clay-tile wooden dollhouse floor (`bg_diorama_floor.webp`)
 * - Real balsa wood counter blocks & handcrafted clay/pewter kitchen stations (`st_*`)
 * - Real needle-felted wool Chef (`char_chef_main`) & Red-Fez Old Man (`char_oldman`) figurines
 * - Dirty-checked station updates for smooth frame pacing, ZERO OS emojis, ZERO neon plastic pills!
 */
export class DioramaKitchenView {
  public readonly view = new Container();
  public readonly proj: BoardProjection;

  private readonly atlases: AtlasRegistry;
  private readonly asciiMap: readonly string[];
  private readonly hasTruckSplit: boolean;
  private readonly callbacks: DioramaCallbacks;

  private readonly baked: BakedStageLayers;
  private readonly decalLayer = new Graphics();
  private readonly shadowLayer = new Graphics();
  private readonly ySortedLayer = new Container();
  private readonly throwAimLine = new Graphics();

  private readonly stationNodes = new Map<string, Container>();
  private readonly stationDigests = new Map<string, string>();
  private readonly actorNodes: Record<'P1' | 'AI_OR_P2', Container>;
  private readonly actorCarrySprites: Record<'P1' | 'AI_OR_P2', Sprite>;
  private readonly actorMainSprites: Record<'P1' | 'AI_OR_P2', Sprite | null>;
  private readonly dynamicOverlayLayer = new Container();

  private lastDynamicDigest = '';
  private lastDecalDigest = '';
  private hintSourceType: string | null = null;
  private hintTimer = 0;
  private animClock = 0;

  private lastTapMs = 0;
  private dragStart: { x: number; y: number } | null = null;

  constructor(
    app: Application,
    atlases: AtlasRegistry,
    state: StageState,
    asciiMap: readonly string[],
    themeTextures: LevelThemeTextures | null,
    hasTruckSplit: boolean,
    callbacks: DioramaCallbacks,
  ) {
    this.atlases = atlases;
    this.asciiMap = asciiMap;
    this.hasTruckSplit = hasTruckSplit;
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
      this.shadowLayer,
      this.ySortedLayer,
      this.dynamicOverlayLayer,
      this.throwAimLine,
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

  public flashSourceHint(sourceType: string): void {
    this.hintSourceType = sourceType;
    this.hintTimer = 2.6;
  }

  private bindInput(): void {
    this.view.hitArea = new Rectangle(0, 360, 750, 580);
    this.view.eventMode = 'static';
    this.view.cursor = 'pointer';

    const mapPointToCell = (sx: number, sy: number): { x: number; y: number } | null => {
      const exact = screenToGrid(this.proj, sx, sy);
      if (exact) return exact;
      if (sy >= this.proj.originY - 46 && sy < this.proj.originY) {
        const gx = Math.floor((sx - this.proj.originX) / this.proj.tileW);
        if (gx >= 0 && gx < this.proj.cols) return { x: gx, y: 0 };
      }
      return null;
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
        this.throwAimLine
          .moveTo(this.dragStart.x, this.dragStart.y)
          .lineTo(pos.x, pos.y)
          .stroke({ color: 0xfde047, width: 4, alpha: 0.85 });
        this.throwAimLine.circle(pos.x, pos.y, 12).stroke({ color: 0xfde047, width: 3 });
      }
    });

    this.view.on('pointerup', (ev) => {
      this.throwAimLine.clear();
      const pos = this.view.toLocal(ev.global);
      const start = this.dragStart;
      this.dragStart = null;

      if (start && Math.hypot(pos.x - start.x, pos.y - start.y) >= 34) {
        const tgt = mapPointToCell(pos.x, pos.y);
        if (tgt) this.callbacks.onThrowRaw(tgt.x, tgt.y);
        return;
      }

      const cell = mapPointToCell(pos.x, pos.y);
      if (!cell) return;

      const now = performance.now();
      if (now - this.lastTapMs < 260) {
        this.callbacks.onDoubleTapDash(cell.x, cell.y);
      } else {
        this.callbacks.onTapTile(cell.x, cell.y);
      }
      this.lastTapMs = now;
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

  /** Builds a real needle-felted wool figurine actor (char_chef_main / char_oldman) with soft studio shadow! */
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
      const targetH = Math.round(92 * this.proj.scale);
      const ratio = tex.width / Math.max(1, tex.height);
      mainSprite.height = targetH;
      mainSprite.width = Math.round(targetH * ratio);
      mainSprite.position.set(0, 16);
      root.addChild(mainSprite);
    }

    // Real clay/wool carried prop sprite (re-ordered behind figurine when facing North!)
    const carry = new Sprite();
    carry.anchor.set(0.5);
    carry.visible = false;
    root.addChild(carry);

    // Subtle matte antique-brass indicator triangle above controlled wool chef
    const marker = new Graphics();
    marker.label = 'marker';
    const topY = -Math.round(78 * this.proj.scale);
    marker
      .poly([-9, topY - 12, 9, topY - 12, 0, topY])
      .fill({ color: 0xe5b84f })
      .stroke({ color: CRAFT_PALETTE.espresso, width: 2 });
    root.addChild(marker);

    return { root, sprite: mainSprite, carry };
  }

  public sync(state: StageState, dt: number): void {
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
        st.state === 'OVERCOOK_WARN' || st.onFire || st.state === 'BURNED_ON_FIRE' || isHinted;
      const digest = [
        st.x,
        st.y,
        st.state,
        Math.round(st.progress * 10),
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
            g.rect(px + 8, py + 8 + s * 18, tileW - 16, 8).fill({ color: 0xf4ecdc, alpha: 0.55 });
          }
          if (state.gimmicks.crosswalkBlocked) {
            g.circle(px + tileW / 2, py + tileH / 2, 16).fill({ color: 0xba5a3c, alpha: 0.78 });
          }
        } else if (ch === '=') {
          g.rect(px + 4, py + tileH / 2 - 4, tileW - 8, 8).fill({ color: 0x5c4a3a, alpha: 0.75 });
        } else if (ch === 'A' || ch === 'Q') {
          const col = ch === 'A' ? 0x2d8a8a : 0x7c4a9c;
          const rad = 18 + Math.sin(this.animClock * 5) * 2.5;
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

    // 1. Soft studio contact shadow underneath every counter/appliance
    const shadow = new Graphics();
    shadow.ellipse(2, h * 0.28, w * 0.44, h * 0.28).fill({ color: 0x160d08, alpha: 0.35 });
    node.addChild(shadow);

    // 2. Render REAL handcrafted balsa counter block underneath appliances, or conveyor track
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
    } else {
      const counterTex = this.atlases.getCraftSprite('st_counter_wood');
      if (counterTex && st.type !== 'SINK' && !st.type.startsWith('CRATE') && st.type !== 'FRIDGE_JUICE') {
        const baseSp = new Sprite(counterTex);
        baseSp.anchor.set(0.5, 0.56);
        baseSp.width = Math.round(w * 0.96);
        baseSp.height = Math.round(h * 1.12);
        baseSp.y = 4;
        node.addChild(baseSp);
      }

      // Pass Hatch gets a warm golden stitched linen runner mat on top of the balsa block
      if (st.type === 'PASS') {
        const runner = new Graphics();
        runner
          .roundRect(-w * 0.38, -h * 0.36, w * 0.76, h * 0.52, 6)
          .fill({ color: 0xe6c882 })
          .stroke({ color: CRAFT_PALETTE.stitchRed, width: 1.8 });
        drawDashedRect(runner, -w * 0.32, -h * 0.3, w * 0.64, h * 0.4, CRAFT_PALETTE.stitchRed, 5, 3, 1.2);
        node.addChild(runner);
      }

      // Main handcrafted clay/pewter appliance sprite sitting naturally on top!
      if (cfg && cfg.sprite !== 'st_counter_wood') {
        const spTex = this.atlases.getCraftSprite(cfg.sprite);
        if (spTex) {
          const sp = new Sprite(spTex);
          sp.anchor.set(0.5, 0.72);
          const fit = st.type === 'SPIT' ? 1.15 : st.type === 'SINK' ? 1.02 : 0.92;
          const maxDim = Math.round(w * fit);
          const ratio = spTex.width / Math.max(1, spTex.height);
          if (ratio >= 1) {
            sp.width = maxDim;
            sp.height = Math.round(maxDim / ratio);
          } else {
            sp.height = maxDim;
            sp.width = Math.round(maxDim * ratio);
          }
          // Extinguisher hides when picked up!
          if (st.type === 'EXTINGUISHER' && !st.hasExtinguisher) {
            sp.alpha = 0.2;
          }
          // Spit narrows slightly as meat is carved down
          if (st.type === 'SPIT') {
            const meatRatio = st.spitPortions / Math.max(1, st.spitMaxPortions);
            sp.scale.x *= 0.78 + 0.22 * meatRatio;
          }
          sp.y = st.type === 'SPIT' ? 14 : 10;
          node.addChild(sp);
        }
      }

      // Crate / Warmer shows the REAL clay ingredient sprite sitting neatly on top!
      if (cfg?.crateItem) {
        const itemTex = this.atlases.getCraftSprite(cfg.crateItem);
        if (itemTex) {
          const isp = new Sprite(itemTex);
          isp.anchor.set(0.5);
          isp.width = Math.round(w * 0.56);
          isp.height = Math.round(w * 0.56);
          isp.y = -12;
          node.addChild(isp);
        }
      }
    }

    // 3. Subtle stitched-linen mini pill ONLY for stations with live numeric status or Pass/Trash clarity
    let pillText = '';
    if (st.type === 'SPIT') pillText = `${st.spitPortions}`;
    else if (st.type === 'PASS') pillText = '传菜';
    else if (st.type === 'TRASH') pillText = '清理';
    else if (st.type === 'SINK') pillText = `${st.cleanBowlsReady}/${st.dirtyBowlsWaiting}`;
    else if (st.type === 'SOUP_POT' && st.soupServingsLeft > 0) pillText = `×${st.soupServingsLeft}`;
    else if (st.type === 'WARMER_BASBOUSA') pillText = `×${st.basbousaReadyCount}`;

    if (pillText) {
      const pw = Math.max(36, pillText.length * 12 + 12);
      const pill = new Graphics();
      pill
        .roundRect(-pw / 2, h * 0.14, pw, 18, 5)
        .fill({ color: CRAFT_PALETTE.linen, alpha: 0.94 })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.5 });
      node.addChild(pill);
      const lbl = new Text({
        text: pillText,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 11,
          fontWeight: '900',
          fill: CRAFT_PALETTE.espresso,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(0, h * 0.14 + 9);
      node.addChild(lbl);
    }

    // 4. Item currently resting on counter / fryer / grill / chop / conveyor
    if (st.item) {
      const iTex = this.atlases.getCraftSprite(CARRY_CRAFT_KEY[st.item.kind]);
      if (iTex) {
        const isp = new Sprite(iTex);
        isp.anchor.set(0.5);
        isp.width = 36;
        isp.height = 36;
        isp.position.set(0, -24);
        node.addChild(isp);
      }
    }

    // 5. Matte progress bar (PROCESSING / READY)
    if (st.state === 'PROCESSING' || st.state === 'READY') {
      const bar = new Graphics();
      bar
        .roundRect(-24, -46, 48, 9, 4)
        .fill({ color: CRAFT_PALETTE.walnutDeep })
        .stroke({ color: CRAFT_PALETTE.kraft, width: 1.2 });
      bar
        .roundRect(-22, -44, Math.max(4, 44 * st.progress), 5, 3)
        .fill({ color: st.state === 'READY' ? CRAFT_PALETTE.sage : 0xd99b38 });
      node.addChild(bar);
    }

    // 6. OvercookWarn / Roaring Fire / Extinguished Char (zero OS emojis!)
    if (st.state === 'OVERCOOK_WARN') {
      const pulse = Math.sin(this.animClock * 16) > 0;
      const badge = new Graphics();
      badge
        .roundRect(-30, -58, 60, 22, 6)
        .fill({ color: pulse ? 0xd97706 : 0xb91c1c })
        .stroke({ color: CRAFT_PALETTE.linenLight, width: 2 });
      node.addChild(badge);
      const warn = new Text({
        text: '快起锅!',
        style: { fontFamily: CRAFT_FONT, fontSize: 12, fontWeight: '900', fill: 0xfbf7ee },
      });
      warn.anchor.set(0.5);
      warn.position.set(0, -47);
      node.addChild(warn);
    } else if (st.onFire || st.state === 'BURNED_ON_FIRE') {
      const fireG = new Graphics();
      const s = 0.92 + Math.sin(this.animClock * 18) * 0.14;
      drawCraftIcon(fireG, 'flame', 0, -28, Math.round(42 * s), CRAFT_PALETTE.espresso);
      node.addChild(fireG);
    } else if (st.state === 'EXTINGUISHED_CHAR') {
      const charG = new Graphics();
      charG
        .roundRect(-26, -46, 52, 20, 5)
        .fill({ color: 0x26211e })
        .stroke({ color: CRAFT_PALETTE.kraft, width: 1.5 });
      node.addChild(charG);
      const charTxt = new Text({
        text: '点清炭',
        style: { fontFamily: CRAFT_FONT, fontSize: 11, fontWeight: '900', fill: CRAFT_PALETTE.linen },
      });
      charTxt.anchor.set(0.5);
      charTxt.position.set(0, -36);
      node.addChild(charTxt);
    }

    // 7. Golden linen pulse ring when player tapped an empty workbench tray
    if (this.hintSourceType && st.type === this.hintSourceType) {
      const ring = new Graphics();
      const pulse = 0.5 + 0.5 * Math.sin(this.animClock * 12);
      ring
        .roundRect(-w * 0.48, -h * 0.5, w * 0.96, h, 10)
        .stroke({ color: 0xf5c542, width: 4, alpha: 0.45 + pulse * 0.55 });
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

    // Gentle wool tilt & horizontal facing flip
    const mainSp = this.actorMainSprites[id];
    if (mainSp) {
      const absSx = Math.abs(mainSp.scale.x);
      mainSp.scale.x = actor.facing === 'W' ? -absSx : absSx;
      mainSp.rotation = Math.sin(actor.walkCycle) * 0.04;
    }

    // Carried prop sprite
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

  public destroy(): void {
    this.baked.destroy();
    this.view.destroy({ children: true });
  }
}
