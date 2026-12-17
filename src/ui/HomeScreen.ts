import { Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import type { AudioManager } from '@audio/AudioManager';
import type { GameCatalog } from '@data/loader';
import type { SaveStore } from '@data/saveStore';
import type { SafeAreaRect } from '@platform/PlatformAdapter';
import type { AtlasRegistry } from '@render/AtlasRegistry';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '@render/ViewportScaler';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftNineSlice,
  drawBrassBrad,
  fitTextWidth,
} from './CraftComponents';
import { drawCraftIcon } from './CraftIcons';

/**
 * Exact 750×1334 (@2x) interactive hit regions for the clean zero-UI stop-motion Home Screen.
 * Every control clears BOTH the WeChat top-right capsule (554..734, 16..84) and the bottom 34px Home Indicator guard,
 * and leaves the roof signboard (`老板来一卷`, Y: 222..395) 100% unobstructed.
 */
export const HOME_HIT_RECTS = {
  hangtag: { x: 34, y: 24, w: 238, h: 112 } as SafeAreaRect,
  settings: { x: 24, y: 146, w: 114, h: 50 } as SafeAreaRect,
  muteToggle: { x: 146, y: 146, w: 118, h: 50 } as SafeAreaRect,
  playCta: { x: 95, y: 956, w: 560, h: 132 } as SafeAreaRect,
  workshop: { x: 35, y: 1116, w: 212, h: 154 } as SafeAreaRect,
  coop: { x: 269, y: 1116, w: 212, h: 154 } as SafeAreaRect,
  endless: { x: 503, y: 1116, w: 212, h: 154 } as SafeAreaRect,
} as const;

export interface HomeScreenCallbacks {
  onOpenCampaign: () => void;
  onOpenWorkshop: () => void;
  onOpenCoop: () => void;
  onOpenEndless: () => void;
  onOpenSettings: () => void;
}

const CHAPTER_SHORT: Record<number, string> = {
  1: '第一幕 · 街角老店',
  2: '第二幕 · 餐车大街',
  3: '第三幕 · 海盗甲板',
  4: '第四幕 · 火山巴扎',
};

const CHEF_QUIPS = [
  '刚削好的烤肉最焦香！',
  '老板今天稳拿三星！',
  '炭火正旺，随时开卷！',
];

const OLDMAN_QUIPS = [
  '薯条管够，老头给你站岗！',
  '谁敢偷钱我敲他脑门！',
  '点开灶营业，咱们出发！',
];

interface SteamCloud {
  node: Container;
  age: number;
  lifetime: number;
  baseX: number;
  baseY: number;
  driftX: number;
  riseSpeed: number;
  baseScale: number;
  rotSpeed: number;
}

interface DustMote {
  gfx: Graphics;
  baseX: number;
  baseY: number;
  ampX: number;
  ampY: number;
  speed: number;
  phase: number;
  baseAlpha: number;
}

interface SparkParticle {
  gfx: Graphics;
  vx: number;
  vy: number;
  gravity: number;
  age: number;
  lifetime: number;
  rotSpeed: number;
}

interface FloatingQuip {
  node: Container;
  startY: number;
  age: number;
  lifetime: number;
}

interface SpringControl {
  node: Container;
  shadow: Graphics;
  baseX: number;
  baseY: number;
  scaleX: number;
  scaleY: number;
  velScaleX: number;
  velScaleY: number;
  targetScaleX: number;
  targetScaleY: number;
  offsetY: number;
  velY: number;
  targetY: number;
  entranceDelay: number;
  entranceElapsed: number;
  breatheAmp: number;
  breathePhase: number;
}

/**
 * V7.3 Stop-Motion Cinema Home Screen for 《老板来一卷》:
 * - Pure zero-UI macro stop-motion diorama backdrop with breathing tungsten stall glow, charcoal embers,
 *   multi-lobe curling cotton-wool steam, sunlit dust motes, and playful diorama tap easter eggs!
 * - Real damped-pendulum swaying hemp-strung Kraft Ledger Hangtag (zero pasted seam patches!)
 * - Carved walnut Settings + 1-tap Audio Mute pills neatly above the roof signboard (zero overlap!)
 * - Real 3D spring-animated Stitched Terracotta CTA (live dynamic stage label + golden sheen sweep)
 *   and 3 hand-pinned linen/cork craft cards with genuine 3D clay/wool props & staggered entrance choreography!
 */
export class HomeScreen {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly saveStore: SaveStore;
  private readonly atlases: AtlasRegistry;
  private readonly audio: AudioManager;
  private readonly callbacks: HomeScreenCallbacks;

  private readonly atmosphereLayer = new Container();
  private readonly dioramaHitLayer = new Container();
  private readonly uiLayer = new Container();
  private readonly fxLayer = new Container();

  private stallGlowGfx!: Graphics;
  private emberGlowGfx!: Graphics;
  private ctaSheenGfx!: Graphics;

  // Pendulum Hangtag state
  private hangtagPivot!: Container;
  private hangtagAngle = -0.055;
  private hangtagVel = 0;
  private goldText!: Text;
  private starsText!: Text;

  // Audio quick-toggle state
  private muteLabelText!: Text;
  private muteIconGfx!: Graphics;

  // Primary CTA & secondary dynamic labels
  private ctaTitleText!: Text;
  private ctaSubText!: Text;
  private workshopSubText!: Text;
  private workshopBadge!: Container;
  private workshopBadgeText!: Text;
  private endlessSubText!: Text;

  private readonly steamClouds: SteamCloud[] = [];
  private readonly dustMotes: DustMote[] = [];
  private readonly sparks: SparkParticle[] = [];
  private readonly quips: FloatingQuip[] = [];
  private readonly springs: SpringControl[] = [];

  private animClock = 0;
  private sheenClock = 0;
  private chefQuipIdx = 0;
  private oldManQuipIdx = 0;
  private unsubscribeSave: (() => void) | null = null;

  constructor(
    catalog: GameCatalog,
    saveStore: SaveStore,
    atlases: AtlasRegistry,
    audio: AudioManager,
    callbacks: HomeScreenCallbacks,
  ) {
    this.catalog = catalog;
    this.saveStore = saveStore;
    this.atlases = atlases;
    this.audio = audio;
    this.callbacks = callbacks;

    this.buildScene(atlases.getHeroTexture());
    this.syncDynamicState();
    this.playEntrance();
    this.unsubscribeSave = this.saveStore.subscribe(() => this.syncDynamicState());
  }

  private buildScene(heroTex: Texture): void {
    // 1. Clean full-bleed stop-motion diorama background
    const bg = new Sprite(heroTex);
    bg.anchor.set(0, 0);
    bg.width = DESIGN_WIDTH;
    bg.height = DESIGN_HEIGHT;
    this.view.addChild(bg);

    this.view.addChild(this.atmosphereLayer, this.dioramaHitLayer, this.uiLayer, this.fxLayer);

    // 2. Living lighting, embers, layered cotton-wool steam & studio dust motes
    this.buildLivingAtmosphere();

    // 3. Playful diorama tap easter eggs (Chef, Old Man, Meat Spit, Roof Signboard)
    this.buildDioramaEasterEggs();

    // 4. Swaying hemp-tied Kraft Ledger Hangtag (Top-Left, clear of WeChat capsule & signboard)
    this.buildSwayingHangtag();

    // 5. Tactile carved walnut Settings & Audio Mute pills (Y: 146..192, cleanly above signboard Y=222!)
    this.buildTopUtilityPills();

    // 6. Hero Stitched Terracotta Play CTA (`开灶营业`) with spring physics & periodic golden sheen
    this.buildHeroPlayCta();

    // 7. Three hand-pinned craft secondary cards (`升级工坊`, `2P联机`, `无尽巴扎`) with real 3D craft props
    this.buildSecondaryCraftCards();
  }

  private buildLivingAtmosphere(): void {
    // Warm overhead tungsten light pool feathered softly inside the wooden stall BELOW the striped awning (zero hard ring!)
    const glowMask = new Graphics();
    glowMask.rect(0, 492, DESIGN_WIDTH, 420).fill({ color: 0xffffff });
    this.atmosphereLayer.addChild(glowMask);

    this.stallGlowGfx = new Graphics();
    this.stallGlowGfx.blendMode = 'add';
    for (const [rad, col, a] of [
      [175, 0xffa834, 0.015],
      [150, 0xffae3d, 0.016],
      [126, 0xffb84d, 0.017],
      [104, 0xffc25e, 0.018],
      [84, 0xffcb70, 0.018],
      [64, 0xffd27d, 0.016],
      [45, 0xffe09e, 0.014],
    ] as const) {
      this.stallGlowGfx.circle(418, 578, rad).fill({ color: col, alpha: a });
    }
    this.stallGlowGfx.mask = glowMask;
    this.atmosphereLayer.addChild(this.stallGlowGfx);

    // Subtle crimson-amber charcoal ember flicker directly behind the shawarma meat cone
    this.emberGlowGfx = new Graphics();
    this.emberGlowGfx.blendMode = 'add';
    this.emberGlowGfx.ellipse(244, 650, 32, 68).fill({ color: 0xff5a1f, alpha: 0.18 });
    this.emberGlowGfx.ellipse(244, 656, 18, 42).fill({ color: 0xffb347, alpha: 0.16 });
    this.atmosphereLayer.addChild(this.emberGlowGfx);

    // Multi-lobe organic cotton-wool steam wisps curling gently from the rotating meat spit
    for (let i = 0; i < 8; i++) {
      const cloud = this.createCottonSteamNode();
      this.atmosphereLayer.addChild(cloud);
      this.steamClouds.push({
        node: cloud,
        age: (i / 8) * 3.8,
        lifetime: 3.6 + (i % 3) * 0.45,
        baseX: 294 + (i % 3 - 1) * 12,
        baseY: 562,
        driftX: (i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 4),
        riseSpeed: 28 + (i % 3) * 6,
        baseScale: 0.55 + (i % 3) * 0.18,
        rotSpeed: (i % 2 === 0 ? 1 : -1) * 0.28,
      });
    }

    // 16 slow-drifting golden studio dust motes across the warm tungsten vignette
    for (let i = 0; i < 16; i++) {
      const mote = new Graphics();
      const radius = 1.4 + (i % 4) * 0.55;
      mote.circle(0, 0, radius).fill({ color: 0xfef3c7, alpha: 0.85 });
      this.atmosphereLayer.addChild(mote);
      const bx = 55 + ((i * 197) % 640);
      const by = 110 + ((i * 139) % 820);
      this.dustMotes.push({
        gfx: mote,
        baseX: bx,
        baseY: by,
        ampX: 14 + (i % 4) * 7,
        ampY: 18 + (i % 3) * 9,
        speed: 0.42 + (i % 5) * 0.14,
        phase: i * 1.17,
        baseAlpha: 0.18 + (i % 4) * 0.09,
      });
    }
  }

  private createCottonSteamNode(): Container {
    const c = new Container();
    const g = new Graphics();
    g.circle(0, 0, 15).fill({ color: 0xfaf0df, alpha: 0.22 });
    g.circle(-9, 5, 11).fill({ color: 0xf7e8d0, alpha: 0.18 });
    g.circle(10, -6, 12).fill({ color: 0xfff6e8, alpha: 0.16 });
    g.circle(3, -12, 8).fill({ color: 0xfaf0df, alpha: 0.14 });
    c.addChild(g);
    return c;
  }

  /** Playful stop-motion diorama easter eggs so tapping the Chef, Old Man, Spit, or Signboard feels alive! */
  private buildDioramaEasterEggs(): void {
    const addHotspot = (x: number, y: number, w: number, h: number, onTap: (gx: number, gy: number) => void) => {
      const hit = new Container();
      hit.position.set(x, y);
      hit.hitArea = new Rectangle(0, 0, w, h);
      hit.eventMode = 'static';
      hit.cursor = 'pointer';
      hit.on('pointertap', (ev) => {
        this.audio.unlockOnGesture();
        const local = this.view.toLocal(ev.global);
        onTap(local.x, local.y);
      });
      this.dioramaHitLayer.addChild(hit);
    };

    // 1. Wool Chef inside the glowing stall
    addHotspot(360, 500, 195, 245, (lx, ly) => {
      this.audio.playSfx('SFX_KNIFE_SHAVE');
      this.audio.pulseHaptic('light');
      this.spawnSparkBurst(lx, ly, 10, [0xfef08a, 0xf59e0b, 0xfbf7ee]);
      const line = CHEF_QUIPS[this.chefQuipIdx % CHEF_QUIPS.length]!;
      this.chefQuipIdx += 1;
      this.spawnDioramaQuip(456, 488, line);
    });

    // 2. Red-Fez Wool Old Man holding golden fries
    addHotspot(72, 576, 175, 336, (lx, ly) => {
      this.audio.playSfx('SFX_COIN_SWEEP');
      this.audio.pulseHaptic('light');
      this.spawnSparkBurst(lx, ly, 10, [0xfde047, 0xdc2626, 0xfbf7ee]);
      const line = OLDMAN_QUIPS[this.oldManQuipIdx % OLDMAN_QUIPS.length]!;
      this.oldManQuipIdx += 1;
      this.spawnDioramaQuip(176, 560, line);
    });

    // 3. Rotating Vertical Meat Spit -> sizzle sparks + instant puff of cotton steam!
    addHotspot(225, 535, 102, 200, (lx, ly) => {
      this.audio.playSfx('SFX_KNIFE_SHAVE');
      this.audio.pulseHaptic('light');
      this.spawnSparkBurst(lx, ly, 12, [0xf97316, 0xfef08a, 0xfbf7ee]);
      for (let i = 0; i < 3; i++) {
        const cloud = this.createCottonSteamNode();
        this.atmosphereLayer.addChild(cloud);
        this.steamClouds.push({
          node: cloud,
          age: 0,
          lifetime: 1.9 + i * 0.25,
          baseX: 286 + (i - 1) * 16,
          baseY: 572,
          driftX: (i - 1) * 14,
          riseSpeed: 54 + i * 10,
          baseScale: 0.72,
          rotSpeed: (i % 2 === 0 ? 1 : -1) * 0.5,
        });
      }
    });

    // 4. Stitched Roof Signboard `老板来一卷`
    addHotspot(145, 224, 475, 170, (lx, ly) => {
      this.audio.playSfx('SFX_SERVE_COMBO', 2);
      this.audio.pulseHaptic('light');
      this.spawnSparkBurst(lx, ly, 14, [0xfde047, 0xfbf7ee, 0xba5a3c]);
      this.hangtagVel += 0.35;
    });
  }

  private spawnDioramaQuip(cx: number, cy: number, message: string): void {
    // Keep at most 1 active speech slip so the diorama stays uncluttered
    while (this.quips.length >= 1) {
      const old = this.quips.shift();
      if (old) old.node.destroy({ children: true });
    }

    const node = new Container();
    const safeX = Math.max(132, Math.min(DESIGN_WIDTH - 132, cx));
    node.position.set(safeX, cy);

    const w = Math.min(254, Math.max(176, message.length * 16 + 34));
    const h = 42;
    const sh = new Graphics();
    sh.roundRect(-w / 2 + 2, -h / 2 + 5, w, h, 10).fill({ color: 0x160d08, alpha: 0.4 });
    node.addChild(sh);

    const slice = createCraftNineSlice('ui_btn_linen', w, h, 0.22);
    if (slice) {
      slice.position.set(-w / 2, -h / 2);
      node.addChild(slice);
    } else {
      const bg = new Graphics();
      bg.roundRect(-w / 2, -h / 2, w, h, 10)
        .fill({ color: CRAFT_PALETTE.linenLight })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 1.8 });
      node.addChild(bg);
    }

    // Little speech tail
    const tail = new Graphics();
    tail.poly([-7, h / 2 - 2, 7, h / 2 - 2, 0, h / 2 + 8]).fill({ color: CRAFT_PALETTE.linen });
    node.addChild(tail);

    const txt = new Text({
      text: message,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 15,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    txt.anchor.set(0.5);
    fitTextWidth(txt, w - 24);
    node.addChild(txt);

    node.scale.set(0.7);
    this.fxLayer.addChild(node);
    this.quips.push({ node, startY: cy, age: 0, lifetime: 2.1 });
  }

  private spawnSparkBurst(x: number, y: number, count: number, palette: readonly number[]): void {
    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const col = palette[i % palette.length] ?? 0xfef08a;
      const r = 2.6 + (i % 3) * 1.4;
      if (i % 3 === 0) {
        // Tiny 4-point felt star sparkle
        g.poly([0, -r * 1.6, r * 0.5, -r * 0.5, r * 1.6, 0, r * 0.5, r * 0.5, 0, r * 1.6, -r * 0.5, r * 0.5, -r * 1.6, 0, -r * 0.5, -r * 0.5]).fill({
          color: col,
        });
      } else {
        g.circle(0, 0, r).fill({ color: col });
      }
      g.position.set(x, y);
      this.fxLayer.addChild(g);
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = 75 + Math.random() * 135;
      this.sparks.push({
        gfx: g,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 48,
        gravity: 260,
        age: 0,
        lifetime: 0.45 + Math.random() * 0.25,
        rotSpeed: (Math.random() - 0.5) * 9,
      });
    }
  }

  /**
   * Real physical kraft-paper luggage hangtag pinned by hemp twine to the top-left edge.
   * Gently sways like a damped pendulum and kicks playfully on tap!
   */
  private buildSwayingHangtag(): void {
    const r = HOME_HIT_RECTS.hangtag;

    // Hemp twine anchored to a neat antique brass wall hook inside the frame (`X: 14 -> r.x + 18`, zero x=0 clipping!)
    const twine = new Graphics();
    drawBrassBrad(twine, 14, r.y + 48, 5.5);
    twine
      .moveTo(14, r.y + 48)
      .quadraticCurveTo(26, r.y + 58, r.x + 18, r.y + 56)
      .stroke({ color: 0xb79973, width: 3.2, cap: 'round' });
    twine
      .moveTo(14, r.y + 51)
      .quadraticCurveTo(25, r.y + 50, r.x + 18, r.y + 56)
      .stroke({ color: 0x8f714c, width: 2.0, cap: 'round' });
    this.uiLayer.addChild(twine);

    this.hangtagPivot = new Container();
    this.hangtagPivot.position.set(r.x + 18, r.y + 56);
    this.hangtagPivot.rotation = this.hangtagAngle;

    const tagW = r.w - 14;
    const tagH = r.h - 10;
    const polyPts = [
      -12, -tagH / 2 + 18,
      10, -tagH / 2,
      tagW - 12, -tagH / 2,
      tagW - 12, tagH / 2,
      10, tagH / 2,
      -12, tagH / 2 - 18,
    ];

    // Deep physical drop shadow behind hangtag
    const sh = new Graphics();
    sh.poly(polyPts.map((v, idx) => (idx % 2 === 0 ? v + 4 : v + 8))).fill({
      color: 0x0e0704,
      alpha: 0.46,
    });
    this.hangtagPivot.addChild(sh);

    // Textured chamfered kraft luggage-tag card
    const card = new Graphics();
    card
      .poly(polyPts)
      .fill({ color: 0xcab087 })
      .stroke({ color: 0x8c6d46, width: 2.2 });
    // Subtle warm paper grain highlight & bottom shading
    card
      .poly([12, -tagH / 2 + 4, tagW - 16, -tagH / 2 + 4, tagW - 16, -tagH / 2 + 18, 6, -tagH / 2 + 18])
      .fill({ color: 0xe2cca4, alpha: 0.42 });
    // Inner fine hand-stitched kraft border
    card
      .roundRect(18, -tagH / 2 + 8, tagW - 38, tagH - 16, 6)
      .stroke({ color: 0x7a5c38, width: 1.2, alpha: 0.45 });
    // Brass eyelet grommet at left pivot
    card.circle(2, 0, 8.5).fill({ color: 0x8c6d3f }).stroke({ color: 0x3b2416, width: 1.8 });
    card.circle(2, 0, 4.2).fill({ color: 0x26160c });
    this.hangtagPivot.addChild(card);

    // Row 1: Real antique brass coins icon + tabular gold count
    const coinTex = this.atlases.getCraftSprite('prop_coins');
    if (coinTex) {
      const csp = new Sprite(coinTex);
      csp.anchor.set(0.5);
      csp.width = 34;
      csp.height = 34;
      csp.position.set(42, -20);
      this.hangtagPivot.addChild(csp);
    } else {
      const cg = new Graphics();
      drawCraftIcon(cg, 'coin', 42, -20, 26, CRAFT_PALETTE.espresso);
      this.hangtagPivot.addChild(cg);
    }

    this.goldText = new Text({
      text: '0',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 27,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    this.goldText.anchor.set(0, 0.5);
    this.goldText.position.set(66, -20);
    this.hangtagPivot.addChild(this.goldText);

    // Row 2: Real felt lit star icon + live star total
    const starTex = this.atlases.getCraftSprite('ui_star_lit');
    if (starTex) {
      const ssp = new Sprite(starTex);
      ssp.anchor.set(0.5);
      ssp.width = 30;
      ssp.height = 30;
      ssp.position.set(42, 22);
      this.hangtagPivot.addChild(ssp);
    } else {
      const sg = new Graphics();
      drawCraftIcon(sg, 'star', 42, 22, 24, CRAFT_PALETTE.amberGold);
      this.hangtagPivot.addChild(sg);
    }

    this.starsText = new Text({
      text: '0 / 60',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 23,
        fontWeight: '900',
        fill: 0x5c3a1e,
      },
    });
    this.starsText.anchor.set(0, 0.5);
    this.starsText.position.set(66, 22);
    this.hangtagPivot.addChild(this.starsText);

    this.hangtagPivot.eventMode = 'static';
    this.hangtagPivot.cursor = 'pointer';
    this.hangtagPivot.hitArea = new Rectangle(-16, -tagH / 2 - 4, tagW + 10, tagH + 8);
    this.hangtagPivot.on('pointerdown', () => {
      this.audio.unlockOnGesture();
      this.hangtagVel += 0.95;
      this.audio.playSfx('SFX_COIN_SWEEP');
      this.audio.pulseHaptic('light');
      this.spawnSparkBurst(r.x + 125, r.y + 56, 8, [0xfde047, 0xfef3c7, 0xc98b2c]);
    });

    this.uiLayer.addChild(this.hangtagPivot);
  }

  /** Tactile carved walnut Settings & Instant Audio Mute pills tucked cleanly ABOVE the roof signboard (`Y: 146..192`). */
  private buildTopUtilityPills(): void {
    // 1. Settings Plaque
    this.buildWalnutMiniPill(HOME_HIT_RECTS.settings, '设置', 'gear', () => {
      this.callbacks.onOpenSettings();
    });

    // 2. 1-Tap Sound Mute Quick-Pill
    const mr = HOME_HIT_RECTS.muteToggle;
    const { container, shadow } = this.createSpringContainer(mr.x + mr.w / 2, mr.y + mr.h / 2, 0.04, 0);
    shadow.roundRect(-mr.w / 2 + 2, -mr.h / 2 + 5, mr.w - 4, mr.h - 2, 10).fill({
      color: 0x0e0704,
      alpha: 0.45,
    });

    const plaque = createCraftNineSlice('ui_walnut_plaque', mr.w, mr.h, 0.24);
    if (plaque) {
      plaque.position.set(-mr.w / 2, -mr.h / 2);
      plaque.tint = 0xd8c3ab;
      container.addChild(plaque);
    } else {
      const bg = new Graphics();
      bg.roundRect(-mr.w / 2, -mr.h / 2, mr.w, mr.h, 10)
        .fill({ color: CRAFT_PALETTE.walnutMid })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 1.8 });
      container.addChild(bg);
    }

    this.muteIconGfx = new Graphics();
    container.addChild(this.muteIconGfx);

    this.muteLabelText = new Text({
      text: '音效',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 17,
        fontWeight: '900',
        fill: CRAFT_PALETTE.linenLight,
        stroke: { color: 0x241308, width: 3 },
      },
    });
    this.muteLabelText.anchor.set(0, 0.5);
    this.muteLabelText.position.set(-mr.w / 2 + 50, 0);
    container.addChild(this.muteLabelText);

    this.bindSpringTap(container, mr.w, mr.h, 'light', () => {
      const cur = this.saveStore.getState().settings;
      const isMuted = cur.bgm_volume <= 0.01 && cur.sfx_volume <= 0.01;
      const nextBgm = isMuted ? 0.8 : 0;
      const nextSfx = isMuted ? 1.0 : 0;
      this.saveStore.updateSettings({ bgm_volume: nextBgm, sfx_volume: nextSfx });
      this.syncMuteVisual();
      if (isMuted) this.audio.playSfx('SFX_UI_TOGGLE');
    });
    this.syncMuteVisual();
  }

  private buildWalnutMiniPill(
    rect: SafeAreaRect,
    label: string,
    icon: 'gear',
    onActivate: () => void,
  ): void {
    const { container, shadow } = this.createSpringContainer(
      rect.x + rect.w / 2,
      rect.y + rect.h / 2,
      0.02,
      0,
    );
    shadow.roundRect(-rect.w / 2 + 2, -rect.h / 2 + 5, rect.w - 4, rect.h - 2, 10).fill({
      color: 0x0e0704,
      alpha: 0.45,
    });

    const plaque = createCraftNineSlice('ui_walnut_plaque', rect.w, rect.h, 0.24);
    if (plaque) {
      plaque.position.set(-rect.w / 2, -rect.h / 2);
      plaque.tint = 0xd8c3ab;
      container.addChild(plaque);
    } else {
      const bg = new Graphics();
      bg.roundRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h, 10)
        .fill({ color: CRAFT_PALETTE.walnutMid })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 1.8 });
      container.addChild(bg);
    }

    const iconG = new Graphics();
    drawCraftIcon(iconG, icon, -rect.w / 2 + 27, 0, 20, CRAFT_PALETTE.linenLight);
    container.addChild(iconG);

    const txt = new Text({
      text: label,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 17,
        fontWeight: '900',
        fill: CRAFT_PALETTE.linenLight,
        stroke: { color: 0x241308, width: 3 },
      },
    });
    txt.anchor.set(0, 0.5);
    txt.position.set(-rect.w / 2 + 48, 0);
    container.addChild(txt);

    this.bindSpringTap(container, rect.w, rect.h, 'light', onActivate);
  }

  private syncMuteVisual(): void {
    if (!this.muteIconGfx || !this.muteLabelText) return;
    const s = this.saveStore.getState().settings;
    const muted = s.bgm_volume <= 0.01 && s.sfx_volume <= 0.01;
    this.muteIconGfx.clear();

    const ix = -HOME_HIT_RECTS.muteToggle.w / 2 + 21;
    // Matte speaker body
    this.muteIconGfx
      .poly([ix - 8, -4, ix - 3, -4, ix + 3, -9, ix + 3, 9, ix - 3, 4, ix - 8, 4])
      .fill({ color: muted ? 0xa38c76 : 0xfde047 });
    if (muted) {
      this.muteIconGfx
        .moveTo(ix + 6, -5)
        .lineTo(ix + 13, 5)
        .moveTo(ix + 13, -5)
        .lineTo(ix + 6, 5)
        .stroke({ color: 0xf87171, width: 2.2, cap: 'round' });
      this.muteLabelText.text = '静音';
      this.muteLabelText.style.fill = 0xcbb9a4;
    } else {
      this.muteIconGfx
        .arc(ix + 4, 0, 5.5, -0.75, 0.75)
        .stroke({ color: 0xfde047, width: 2, cap: 'round' });
      this.muteIconGfx
        .arc(ix + 4, 0, 9.5, -0.75, 0.75)
        .stroke({ color: 0xfde047, width: 1.8, cap: 'round', alpha: 0.75 });
      this.muteLabelText.text = '音效';
      this.muteLabelText.style.fill = CRAFT_PALETTE.linenLight;
    }
  }

  /**
   * Hero Primary CTA (`开灶营业 · 1-1` -> dynamically updates with player progress!)
   * Layered 3D balsa-wood bevel backing + real `ui_btn_terracotta` stitched felt + corner brass brads + subtle golden shimmer!
   */
  private buildHeroPlayCta(): void {
    const r = HOME_HIT_RECTS.playCta;
    const { container, shadow } = this.createSpringContainer(
      r.x + r.w / 2,
      r.y + r.h / 2,
      0.06,
      0.011,
    );

    // Rich grounded cast shadow directly on the dark-walnut tabletop
    shadow.roundRect(-r.w / 2 + 6, -r.h / 2 + 12, r.w - 12, r.h - 2, 22).fill({
      color: 0x0a0503,
      alpha: 0.56,
    });

    // Chunky carved balsa-wood backing plaque with warm thickness rim (matches iconic stop-motion silhouette!)
    const baseWood = new Graphics();
    baseWood
      .roundRect(-r.w / 2, -r.h / 2 + 5, r.w, r.h - 2, 20)
      .fill({ color: 0x7d5d3d });
    baseWood
      .roundRect(-r.w / 2, -r.h / 2, r.w, r.h - 4, 20)
      .fill({ color: 0xd9c29f })
      .stroke({ color: 0x5c3e24, width: 2.2 });
    container.addChild(baseWood);

    // Real photographed stitched terracotta felt surface inset cleanly onto the balsa plaque
    const feltW = r.w - 18;
    const feltH = r.h - 20;
    const felt = createCraftNineSlice('ui_btn_terracotta', feltW, feltH, 0.22);
    if (felt) {
      felt.position.set(-feltW / 2, -feltH / 2 - 2);
      container.addChild(felt);
    } else {
      const fb = new Graphics();
      fb.roundRect(-feltW / 2, -feltH / 2 - 2, feltW, feltH, 14).fill({
        color: CRAFT_PALETTE.terracotta,
      });
      container.addChild(fb);
    }

    // Masked warm golden light sheen sweeping gracefully across the terracotta plaque every 4.2s
    const sheenMask = new Graphics();
    sheenMask.roundRect(-feltW / 2 + 6, -feltH / 2 + 4, feltW - 12, feltH - 12, 12).fill({ color: 0xffffff });
    container.addChild(sheenMask);

    this.ctaSheenGfx = new Graphics();
    this.ctaSheenGfx.poly([-42, -70, 18, -70, -18, 70, -78, 70]).fill({ color: 0xfef3c7, alpha: 0.1 });
    this.ctaSheenGfx.blendMode = 'add';
    this.ctaSheenGfx.mask = sheenMask;
    this.ctaSheenGfx.x = -feltW;
    container.addChild(this.ctaSheenGfx);

    // 4 matte antique brass corner brads pinning the terracotta felt onto the balsa board
    const brads = new Graphics();
    drawBrassBrad(brads, -feltW / 2 + 22, -feltH / 2 + 18, 5);
    drawBrassBrad(brads, feltW / 2 - 22, -feltH / 2 + 18, 5);
    drawBrassBrad(brads, -feltW / 2 + 22, feltH / 2 - 20, 5);
    drawBrassBrad(brads, feltW / 2 - 22, feltH / 2 - 20, 5);
    container.addChild(brads);

    // Crisp embossed cream-felt main title (`开灶营业 · 1-1`)
    this.ctaTitleText = new Text({
      text: '开灶营业 · 1-1',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 38,
        fontWeight: '900',
        fill: 0xfdf6e8,
        letterSpacing: 2.5,
        dropShadow: {
          color: 0x3b180b,
          alpha: 0.65,
          blur: 2,
          distance: 3,
          angle: Math.PI / 2,
        },
      },
    });
    this.ctaTitleText.anchor.set(0.5);
    this.ctaTitleText.position.set(0, -14);
    container.addChild(this.ctaTitleText);

    // Warm golden chapter progress subtitle tucked neatly inside stitched terracotta frame
    this.ctaSubText = new Text({
      text: '第一幕 · 街角老店   ·   点击选关开摊',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 16,
        fontWeight: '800',
        fill: 0xfff3d6,
        letterSpacing: 0.8,
        stroke: { color: 0x3b180b, width: 2.4 },
      },
    });
    this.ctaSubText.anchor.set(0.5);
    this.ctaSubText.position.set(0, 22);
    container.addChild(this.ctaSubText);

    this.bindSpringTap(container, r.w, r.h, 'medium', () => this.callbacks.onOpenCampaign(), true);
  }

  /** Three hand-pinned tactile craft cards (`升级工坊`, `2P联机`, `无尽巴扎`) resting cleanly on the bottom dark-walnut table! */
  private buildSecondaryCraftCards(): void {
    // 1. Workshop Card (Stitched Cream Linen + Real Fryer/Spit Prop + Affordable Wax-Seal Badge)
    const wr = HOME_HIT_RECTS.workshop;
    const wCard = this.createSecondaryTileBase(wr, 'ui_btn_linen', 0.12, '升级工坊', '强化厨具', () =>
      this.callbacks.onOpenWorkshop(),
    );
    this.workshopSubText = wCard.subText;

    const wTex =
      this.atlases.getCraftSprite('st_spit_lv2') ??
      this.atlases.getCraftSprite('st_fryer_lv2') ??
      this.atlases.getCraftSprite('st_spit');
    if (wTex) {
      const sp = new Sprite(wTex);
      sp.anchor.set(0.5);
      const targetH = 58;
      sp.height = targetH;
      sp.width = Math.round((targetH * wTex.width) / Math.max(1, wTex.height));
      sp.position.set(0, -22);
      wCard.container.addChild(sp);
    }

    // Crimson Wax-Seal affordable upgrade counter badge at top-right corner
    this.workshopBadge = new Container();
    this.workshopBadge.position.set(wr.w / 2 - 14, -wr.h / 2 + 12);
    const waxTex = this.atlases.getCraftSprite('ui_wax_seal');
    if (waxTex) {
      const wsp = new Sprite(waxTex);
      wsp.anchor.set(0.5);
      wsp.width = 40;
      wsp.height = 40;
      this.workshopBadge.addChild(wsp);
    } else {
      const dot = new Graphics();
      dot.circle(0, 0, 17).fill({ color: 0xb91c1c }).stroke({ color: 0xfef3c7, width: 2.2 });
      this.workshopBadge.addChild(dot);
    }
    this.workshopBadgeText = new Text({
      text: '1',
      style: { fontFamily: CRAFT_FONT, fontSize: 16, fontWeight: '900', fill: 0xfef9c3 },
    });
    this.workshopBadgeText.anchor.set(0.5);
    this.workshopBadge.addChild(this.workshopBadgeText);
    wCard.container.addChild(this.workshopBadge);

    // 2. 2P Online Co-op Card (Unified Stitched Cream Linen + Adorable Twin Wool Chef & Red-Fez Old Man Figurines!)
    const cr = HOME_HIT_RECTS.coop;
    const cCard = this.createSecondaryTileBase(cr, 'ui_btn_linen', 0.18, '2P联机', '双人同屏开灶', () =>
      this.callbacks.onOpenCoop(),
    );
    const chefTex =
      this.atlases.getCraftSprite('portrait_oldman') ?? this.atlases.getCraftSprite('char_oldman_idle');
    const p1Tex =
      this.atlases.getCraftSprite('char_chef_idle') ?? this.atlases.getCraftSprite('char_chef_main');
    if (p1Tex) {
      const sp1 = new Sprite(p1Tex);
      sp1.anchor.set(0.5);
      const h = 48;
      sp1.height = h;
      sp1.width = Math.round((h * p1Tex.width) / Math.max(1, p1Tex.height));
      sp1.position.set(-22, -13);
      cCard.container.addChild(sp1);
    }
    if (chefTex) {
      const sp2 = new Sprite(chefTex);
      sp2.anchor.set(0.5);
      const h = 46;
      sp2.height = h;
      sp2.width = Math.round((h * chefTex.width) / Math.max(1, chefTex.height));
      sp2.position.set(22, -13);
      cCard.container.addChild(sp2);
    }

    // 3. Endless Bazaar Card (Stitched Cream Linen + Real Treasure Chest / Golden Wrap Prop + Live Best Score)
    const er = HOME_HIT_RECTS.endless;
    const eCard = this.createSecondaryTileBase(er, 'ui_btn_linen', 0.24, '无尽巴扎', '五心极限经营', () =>
      this.callbacks.onOpenEndless(),
    );
    this.endlessSubText = eCard.subText;

    const eTex =
      this.atlases.getCraftSprite('ui_chest') ?? this.atlases.getCraftSprite('food_wrap_sleeved');
    if (eTex) {
      const sp = new Sprite(eTex);
      sp.anchor.set(0.5);
      const h = 56;
      sp.height = h;
      sp.width = Math.round((h * eTex.width) / Math.max(1, eTex.height));
      sp.position.set(0, -22);
      eCard.container.addChild(sp);
    }
  }

  private createSecondaryTileBase(
    rect: SafeAreaRect,
    sliceKey: 'ui_btn_linen' | 'ui_btn_cork',
    entranceDelay: number,
    title: string,
    subtitle: string,
    onActivate: () => void,
  ): { container: Container; subText: Text } {
    const { container, shadow } = this.createSpringContainer(
      rect.x + rect.w / 2,
      rect.y + rect.h / 2,
      entranceDelay,
      0,
    );

    // Grounded soft shadow on walnut wood
    shadow.roundRect(-rect.w / 2 + 5, -rect.h / 2 + 10, rect.w - 10, rect.h - 2, 18).fill({
      color: 0x0a0503,
      alpha: 0.52,
    });

    // Subtle 3D cardboard/wood edge thickness under stitched patch
    const backing = new Graphics();
    backing
      .roundRect(-rect.w / 2 + 1, -rect.h / 2 + 5, rect.w - 2, rect.h - 2, 16)
      .fill({ color: sliceKey === 'ui_btn_cork' ? 0x6b4b2a : 0x8a7659 });
    container.addChild(backing);

    const patch = createCraftNineSlice(sliceKey, rect.w, rect.h - 2, 0.2);
    if (patch) {
      patch.position.set(-rect.w / 2, -rect.h / 2);
      container.addChild(patch);
    } else {
      const bg = new Graphics();
      bg.roundRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h - 2, 16)
        .fill({ color: sliceKey === 'ui_btn_cork' ? CRAFT_PALETTE.cork : CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.2 });
      container.addChild(bg);
    }

    // Matte antique brass pin at top-center
    const pinG = new Graphics();
    drawBrassBrad(pinG, 0, -rect.h / 2 + 13, 5);
    container.addChild(pinG);

    const titleTxt = new Text({
      text: title,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 22,
        fontWeight: '900',
        fill: sliceKey === 'ui_btn_cork' ? 0x2a180d : CRAFT_PALETTE.espresso,
        letterSpacing: 1,
      },
    });
    titleTxt.anchor.set(0.5);
    titleTxt.position.set(0, 20);
    fitTextWidth(titleTxt, rect.w - 28);
    container.addChild(titleTxt);

    const subText = new Text({
      text: subtitle,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 14,
        fontWeight: '800',
        fill: sliceKey === 'ui_btn_cork' ? 0x4b2e16 : 0x4a2e19,
      },
    });
    subText.anchor.set(0.5);
    subText.position.set(0, 42);
    fitTextWidth(subText, rect.w - 30);
    container.addChild(subText);

    this.bindSpringTap(container, rect.w, rect.h, 'light', onActivate);
    return { container, subText };
  }

  private createSpringContainer(
    cx: number,
    cy: number,
    entranceDelay: number,
    breatheAmp: number,
  ): { container: Container; shadow: Graphics; spring: SpringControl } {
    const shadow = new Graphics();
    shadow.position.set(cx, cy);
    this.uiLayer.addChild(shadow);

    const container = new Container();
    container.position.set(cx, cy);
    this.uiLayer.addChild(container);

    const spring: SpringControl = {
      node: container,
      shadow,
      baseX: cx,
      baseY: cy,
      scaleX: 1,
      scaleY: 1,
      velScaleX: 0,
      velScaleY: 0,
      targetScaleX: 1,
      targetScaleY: 1,
      offsetY: 0,
      velY: 0,
      targetY: 0,
      entranceDelay,
      entranceElapsed: 0,
      breatheAmp,
      breathePhase: entranceDelay * 10,
    };
    this.springs.push(spring);
    return { container, shadow, spring };
  }

  private bindSpringTap(
    node: Container,
    w: number,
    h: number,
    haptic: 'medium' | 'light',
    onActivate: () => void,
    bigSparkle = false,
  ): void {
    const spring = this.springs.find((s) => s.node === node);
    node.eventMode = 'static';
    node.cursor = 'pointer';
    node.hitArea = new Rectangle(-w / 2, -h / 2, w, h);

    let isDown = false;
    const releaseVisual = (overshoot: boolean) => {
      isDown = false;
      if (!spring) return;
      spring.targetScaleX = 1;
      spring.targetScaleY = 1;
      spring.targetY = 0;
      if (overshoot) {
        spring.velScaleX = 1.9;
        spring.velScaleY = 1.9;
        spring.velY = -120;
      }
    };

    node.on('pointerover', () => {
      if (!isDown && spring) {
        spring.targetScaleX = 1.022;
        spring.targetScaleY = 1.022;
        spring.targetY = -3;
      }
    });
    node.on('pointerout', () => {
      // Never clear an active press on pointerout (prevents button press-shrink from swallowing taps!)
      if (!isDown) releaseVisual(false);
    });
    node.on('pointerdown', (ev) => {
      isDown = true;
      this.audio.unlockOnGesture();
      if (spring) {
        spring.targetScaleX = 0.965;
        spring.targetScaleY = 0.935;
        spring.targetY = 6;
      }
      const local = this.view.toLocal(ev.global);
      this.spawnSparkBurst(
        local.x,
        local.y,
        bigSparkle ? 12 : 7,
        bigSparkle ? [0xfde047, 0xfef9c3, 0xba5a3c] : [0xfef3c7, 0xd9b98b],
      );
    });
    node.on('pointerup', () => {
      if (!isDown) return;
      releaseVisual(true);
      this.audio.playSfx('SFX_UI_PATCH_TAP');
      this.audio.pulseHaptic(haptic);
      onActivate();
    });
    node.on('pointerupoutside', () => releaseVisual(false));
  }

  /** Plays a crisp staggered stop-motion entrance when the Home Screen opens or returns from a stage. */
  public playEntrance(): void {
    this.hangtagAngle = -0.22;
    this.hangtagVel = 1.2;
    for (const s of this.springs) {
      s.entranceElapsed = -s.entranceDelay;
      s.offsetY = 34;
      s.velY = 0;
      s.scaleX = 0.9;
      s.scaleY = 0.9;
      s.velScaleX = 0;
      s.velScaleY = 0;
      s.node.alpha = 0;
      s.shadow.alpha = 0;
    }
  }

  public syncDynamicState(): void {
    const state = this.saveStore.getState();
    this.goldText.text = state.wallet_gold.toLocaleString('en-US');
    fitTextWidth(this.goldText, 134);
    this.starsText.text = `${this.saveStore.getTotalStars()} / ${this.saveStore.getMaxStars()}`;
    fitTextWidth(this.starsText, 134);

    const nextId = this.saveStore.getNextPlayableLevelId();
    const spec = this.catalog.levelById.get(nextId);
    const chLabel = CHAPTER_SHORT[spec?.chapter ?? 1] ?? '第一幕 · 街角老店';
    const isFresh = nextId === '1-1' && this.saveStore.getTotalStars() === 0;
    this.ctaTitleText.text = isFresh ? `开灶营业 · ${nextId}` : `继续营业 · ${nextId}`;
    fitTextWidth(this.ctaTitleText, HOME_HIT_RECTS.playCta.w - 92);

    this.ctaSubText.text = `${chLabel}  ·  点击选关或直接出摊`;
    fitTextWidth(this.ctaSubText, HOME_HIT_RECTS.playCta.w - 80);

    const affordableCount = this.catalog.upgrades.upgrades.filter(
      (u) => this.saveStore.canPurchaseUpgrade(u.id).ok,
    ).length;
    this.workshopBadge.visible = affordableCount > 0;
    this.workshopBadgeText.text = affordableCount > 9 ? '9+' : String(affordableCount);
    this.workshopSubText.text =
      affordableCount > 0
        ? `可升级 ×${affordableCount}`
        : `已升 ${state.owned_upgrades.length}/${this.catalog.upgrades.upgrades.length}`;
    fitTextWidth(this.workshopSubText, HOME_HIT_RECTS.workshop.w - 24);

    const endlessBest = state.endless_record.best_score ?? 0;
    this.endlessSubText.text =
      endlessBest > 0 ? `最高 ${endlessBest.toLocaleString('en-US')} 分` : '五心极限经营';
    fitTextWidth(this.endlessSubText, HOME_HIT_RECTS.endless.w - 24);

    this.syncMuteVisual();
  }

  public update(deltaSec: number): void {
    const dt = Math.min(0.05, Math.max(0.001, deltaSec));
    this.animClock += dt;
    this.sheenClock += dt;

    // 1. Living stall tungsten glow & glowing charcoal spit embers
    const lampPulse = 0.85 + 0.15 * Math.sin(this.animClock * 2.1) + 0.06 * Math.sin(this.animClock * 5.7);
    this.stallGlowGfx.alpha = lampPulse;
    const emberPulse = 0.72 + 0.28 * Math.sin(this.animClock * 6.4) * Math.cos(this.animClock * 2.9);
    this.emberGlowGfx.alpha = emberPulse;

    // 2. Periodic golden sheen sweep across the hero stitched terracotta CTA
    const sheenCycle = this.sheenClock % 4.4;
    if (sheenCycle < 1.1) {
      const p = sheenCycle / 1.1;
      this.ctaSheenGfx.x = -340 + p * 680;
      this.ctaSheenGfx.alpha = Math.sin(p * Math.PI);
    } else {
      this.ctaSheenGfx.alpha = 0;
    }

    // 3. Real damped-pendulum swing physics on top-left Kraft Ledger Hangtag
    const restAngle = -0.052 + Math.sin(this.animClock * 1.35) * 0.016;
    const accel = (restAngle - this.hangtagAngle) * 26 - this.hangtagVel * 4.2;
    this.hangtagVel += accel * dt;
    this.hangtagAngle += this.hangtagVel * dt;
    this.hangtagPivot.rotation = this.hangtagAngle;

    // 4. Subtle wax-seal attention pulse when upgrades are affordable
    if (this.workshopBadge.visible) {
      const bp = 1 + 0.075 * Math.sin(this.animClock * 4.5);
      this.workshopBadge.scale.set(bp);
    }

    // 5. Damped harmonic springs + staggered entrance on all Home Screen craft controls
    for (const s of this.springs) {
      if (s.entranceElapsed < 0) {
        s.entranceElapsed += dt;
        continue;
      }
      const fadeIn = Math.min(1, s.entranceElapsed / 0.16);
      s.entranceElapsed += dt;

      const breathe =
        s.breatheAmp > 0 && s.targetY === 0
          ? 1 + Math.sin(this.animClock * 2.3 + s.breathePhase) * s.breatheAmp
          : 1;
      const goalSX = s.targetScaleX * breathe;
      const goalSY = s.targetScaleY * breathe;

      const stiffness = 240;
      const damping = 18;
      s.velScaleX += ((goalSX - s.scaleX) * stiffness - s.velScaleX * damping) * dt;
      s.velScaleY += ((goalSY - s.scaleY) * stiffness - s.velScaleY * damping) * dt;
      s.scaleX += s.velScaleX * dt;
      s.scaleY += s.velScaleY * dt;

      s.velY += ((s.targetY - s.offsetY) * 260 - s.velY * 20) * dt;
      s.offsetY += s.velY * dt;

      s.node.alpha = fadeIn;
      s.node.position.set(s.baseX, s.baseY + s.offsetY);
      s.node.scale.set(s.scaleX, s.scaleY);

      // Shadow responds organically to press depth
      const pressDepth = Math.max(0, Math.min(1, s.offsetY / 6));
      s.shadow.alpha = fadeIn * (1 - pressDepth * 0.42);
      s.shadow.scale.set(s.scaleX * (1 - pressDepth * 0.03), s.scaleY * (1 - pressDepth * 0.05));
    }

    // 6. Layered curling cotton-wool steam clouds
    for (let i = this.steamClouds.length - 1; i >= 0; i--) {
      const puff = this.steamClouds[i]!;
      puff.age += dt;
      if (puff.age >= puff.lifetime) {
        if (this.steamClouds.length > 8) {
          // Clean up temporary spit-tap burst clouds
          puff.node.destroy({ children: true });
          this.steamClouds.splice(i, 1);
          continue;
        }
        puff.age -= puff.lifetime;
      }
      const t = puff.age / puff.lifetime;
      puff.node.x = puff.baseX + Math.sin(t * Math.PI * 2) * puff.driftX + t * 8;
      puff.node.y = puff.baseY - t * puff.riseSpeed * puff.lifetime;
      puff.node.rotation = t * puff.rotSpeed * 3;
      puff.node.scale.set(puff.baseScale * (0.65 + t * 1.15));
      puff.node.alpha = Math.sin(t * Math.PI) * 0.72;
    }

    // 7. Sunlit studio dust motes
    for (const m of this.dustMotes) {
      const p = this.animClock * m.speed + m.phase;
      m.gfx.x = m.baseX + Math.sin(p) * m.ampX;
      m.gfx.y = m.baseY + Math.cos(p * 0.8) * m.ampY;
      m.gfx.alpha = m.baseAlpha * (0.45 + 0.55 * Math.sin(p * 1.7));
    }

    // 8. Touch & diorama sparkle bursts
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i]!;
      sp.age += dt;
      if (sp.age >= sp.lifetime) {
        sp.gfx.destroy();
        this.sparks.splice(i, 1);
        continue;
      }
      const t = sp.age / sp.lifetime;
      sp.vy += sp.gravity * dt;
      sp.gfx.x += sp.vx * dt;
      sp.gfx.y += sp.vy * dt;
      sp.gfx.rotation += sp.rotSpeed * dt;
      sp.gfx.alpha = 1 - t * t;
      sp.gfx.scale.set(1 - t * 0.55);
    }

    // 9. Floating diorama character speech slips
    for (let i = this.quips.length - 1; i >= 0; i--) {
      const q = this.quips[i]!;
      q.age += dt;
      if (q.age >= q.lifetime) {
        q.node.destroy({ children: true });
        this.quips.splice(i, 1);
        continue;
      }
      const t = q.age / q.lifetime;
      const pop = t < 0.14 ? 0.72 + (t / 0.14) * 0.32 : t < 0.24 ? 1.04 - ((t - 0.14) / 0.1) * 0.04 : 1;
      q.node.scale.set(pop);
      q.node.y = q.startY - t * 18;
      q.node.alpha = t > 0.76 ? Math.max(0, 1 - (t - 0.76) / 0.24) : 1;
    }
  }

  public destroy(): void {
    this.unsubscribeSave?.();
    this.view.destroy({ children: true });
  }
}
