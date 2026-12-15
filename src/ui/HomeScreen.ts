import { Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import type { AudioManager } from '@audio/AudioManager';
import type { GameCatalog } from '@data/loader';
import type { SaveStore } from '@data/saveStore';
import type { SafeAreaRect } from '@platform/PlatformAdapter';
import type { AtlasRegistry } from '@render/AtlasRegistry';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '@render/ViewportScaler';
import { CRAFT_FONT, CRAFT_PALETTE, drawDashedRect } from './CraftComponents';
import { drawCraftIcon } from './CraftIcons';

/**
 * Exact 750×1334 (@2x) interactive hit regions measured directly against
 * docs/art/main-ui-final-boss-one-wrap.jpg so every clickable patch aligns pixel-perfectly
 * and leaves WeChat top-right capsule (554..734, 16..84) and bottom 34px 100% clear.
 */
export const HOME_HIT_RECTS = {
  hangtag: { x: 20, y: 38, w: 222, h: 161 } as SafeAreaRect,
  settings: { x: 22, y: 210, w: 112, h: 48 } as SafeAreaRect,
  playCta: { x: 120, y: 985, w: 500, h: 136 } as SafeAreaRect,
  workshop: { x: 39, y: 1149, w: 205, h: 149 } as SafeAreaRect,
  coop: { x: 272, y: 1144, w: 204, h: 152 } as SafeAreaRect,
  endless: { x: 505, y: 1154, w: 204, h: 144 } as SafeAreaRect,
} as const;

export interface HomeScreenCallbacks {
  onOpenCampaign: () => void;
  onOpenWorkshop: () => void;
  onOpenCoop: () => void;
  onOpenEndless: () => void;
  onOpenSettings: () => void;
}

interface SteamPuff {
  sprite: Graphics;
  age: number;
  lifetime: number;
  baseX: number;
  baseY: number;
  driftX: number;
  riseSpeed: number;
  baseScale: number;
}

/**
 * Locked-in 《老板来一卷》 Stop-Motion Wool & Clay Miniature Home Screen.
 * Uses real cropped texture slices from main-ui-final-boss-one-wrap.jpg so each
 * stitched fabric/cork patch physically compresses on press with zero plastic sheen.
 */
export class HomeScreen {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly saveStore: SaveStore;
  private readonly audio: AudioManager;
  private readonly callbacks: HomeScreenCallbacks;

  private goldText!: Text;
  private starsText!: Text;
  private progressPill!: Container;
  private progressPillText!: Text;
  private workshopBadge!: Container;
  private readonly steamPuffs: SteamPuff[] = [];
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
    this.audio = audio;
    this.callbacks = callbacks;

    this.buildScene(atlases.getHeroTexture());
    this.syncDynamicState();
    this.unsubscribeSave = this.saveStore.subscribe(() => this.syncDynamicState());
  }

  private buildScene(heroTex: Texture): void {
    // 1. Full-bleed locked-in macro diorama background
    const bg = new Sprite(heroTex);
    bg.width = DESIGN_WIDTH;
    bg.height = DESIGN_HEIGHT;
    this.view.addChild(bg);

    // 2. Subtle matte wool/cotton steam wisps rising gently from the shawarma spit
    const steamLayer = new Container();
    this.view.addChild(steamLayer);
    for (let i = 0; i < 6; i++) {
      const puff = new Graphics();
      puff.circle(0, 0, 14).fill({ color: 0xf7eee0, alpha: 0.24 });
      puff.circle(10, -8, 10).fill({ color: 0xf7eee0, alpha: 0.18 });
      steamLayer.addChild(puff);
      this.steamPuffs.push({
        sprite: puff,
        age: (i / 6) * 3.4,
        lifetime: 3.4,
        baseX: 282 + (i % 3) * 14,
        baseY: 575,
        driftX: (i % 2 === 0 ? 1 : -1) * (12 + i * 3),
        riseSpeed: 32 + (i % 3) * 7,
        baseScale: 0.65 + (i % 3) * 0.2,
      });
    }

    // 3. Live dynamic kraft-paper hangtag overlay (preserves hand-drawn coin/star icons!)
    this.buildLiveHangtag(heroTex);

    // 4. Tactile matte settings patch cleanly placed below top-left hangtag (never top-right!)
    this.buildSettingsPatch();

    // 5. Real cropped-texture interactive patches (zero plastic overlays — the real stitched craft moves!)
    const sx = heroTex.width / DESIGN_WIDTH;
    const sy = heroTex.height / DESIGN_HEIGHT;

    const addCroppedPatch = (
      rect: SafeAreaRect,
      haptic: 'medium' | 'light',
      onActivate: () => void,
    ): Container => {
      // Dark matte walnut recess underneath so pressing reveals natural depth
      const recess = new Graphics();
      recess
        .roundRect(rect.x + 2, rect.y + 4, rect.w - 4, rect.h - 4, 18)
        .fill({ color: CRAFT_PALETTE.walnutDeep, alpha: 0.72 });
      this.view.addChild(recess);

      const frame = new Rectangle(
        Math.round(rect.x * sx),
        Math.round(rect.y * sy),
        Math.round(rect.w * sx),
        Math.round(rect.h * sy),
      );
      const sliceTex = new Texture({ source: heroTex.source, frame });

      const wrapper = new Container();
      wrapper.position.set(rect.x + rect.w / 2, rect.y + rect.h / 2);

      const sprite = new Sprite(sliceTex);
      sprite.anchor.set(0.5);
      sprite.width = rect.w;
      sprite.height = rect.h;
      wrapper.addChild(sprite);

      wrapper.eventMode = 'static';
      wrapper.cursor = 'pointer';

      let isDown = false;
      const reset = () => {
        isDown = false;
        wrapper.scale.set(1);
        wrapper.y = rect.y + rect.h / 2;
      };

      wrapper.on('pointerover', () => {
        if (!isDown) wrapper.y = rect.y + rect.h / 2 - 2;
      });
      wrapper.on('pointerout', reset);
      wrapper.on('pointerdown', () => {
        isDown = true;
        wrapper.scale.set(0.982);
        wrapper.y = rect.y + rect.h / 2 + 4;
        this.audio.unlockOnGesture();
      });
      wrapper.on('pointerup', () => {
        if (!isDown) return;
        reset();
        this.audio.playSfx('SFX_UI_PATCH_TAP');
        this.audio.pulseHaptic(haptic);
        onActivate();
      });
      wrapper.on('pointerupoutside', reset);

      this.view.addChild(wrapper);
      return wrapper;
    };

    const ctaWrapper = addCroppedPatch(HOME_HIT_RECTS.playCta, 'medium', () =>
      this.callbacks.onOpenCampaign(),
    );

    // Dynamic next-stage linen ribbon tag when player progresses beyond 1-1
    this.progressPill = new Container();
    this.progressPill.position.set(164, -56);
    const pillBg = new Graphics();
    pillBg
      .roundRect(-62, -16, 124, 32, 8)
      .fill({ color: CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2 });
    this.progressPill.addChild(pillBg);
    this.progressPillText = new Text({
      text: '下一关 1-1',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 16,
        fontWeight: '800',
        fill: CRAFT_PALETTE.terracottaDark,
      },
    });
    this.progressPillText.anchor.set(0.5);
    this.progressPill.addChild(this.progressPillText);
    ctaWrapper.addChild(this.progressPill);

    const workshopWrapper = addCroppedPatch(HOME_HIT_RECTS.workshop, 'light', () =>
      this.callbacks.onOpenWorkshop(),
    );
    // Subtle matte terracotta notification dot if any upgrade is currently affordable
    this.workshopBadge = new Container();
    this.workshopBadge.position.set(78, -56);
    const badgeDot = new Graphics();
    badgeDot
      .circle(0, 0, 15)
      .fill({ color: CRAFT_PALETTE.terracotta })
      .stroke({ color: CRAFT_PALETTE.linenLight, width: 2.5 });
    const badgeTxt = new Text({
      text: '!',
      style: { fontFamily: CRAFT_FONT, fontSize: 18, fontWeight: '900', fill: CRAFT_PALETTE.linenLight },
    });
    badgeTxt.anchor.set(0.5);
    this.workshopBadge.addChild(badgeDot, badgeTxt);
    workshopWrapper.addChild(this.workshopBadge);

    addCroppedPatch(HOME_HIT_RECTS.coop, 'light', () => this.callbacks.onOpenCoop());
    addCroppedPatch(HOME_HIT_RECTS.endless, 'light', () => this.callbacks.onOpenEndless());
  }

  private buildLiveHangtag(heroTex: Texture): void {
    const sx = heroTex.width / DESIGN_WIDTH;
    const sy = heroTex.height / DESIGN_HEIGHT;

    const tag = new Container();
    tag.position.set(113, 107);
    tag.rotation = -0.095;

    // Sample a clean real kraft-paper patch from the blank bottom-right area of the hangtag
    // so only the digits are replaced while preserving the original hand-drawn coin & star icons!
    const kraftPatchTex = new Texture({
      source: heroTex.source,
      frame: new Rectangle(
        Math.round(176 * sx),
        Math.round(112 * sy),
        Math.round(42 * sx),
        Math.round(32 * sy),
      ),
    });

    const maskSprite = new Sprite(kraftPatchTex);
    maskSprite.position.set(0, -45);
    maskSprite.width = 116;
    maskSprite.height = 90;
    tag.addChild(maskSprite);

    this.goldText = new Text({
      text: '0',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 32,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    this.goldText.position.set(4, -40);
    tag.addChild(this.goldText);

    this.starsText = new Text({
      text: '0/60',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 29,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    this.starsText.position.set(4, 6);
    tag.addChild(this.starsText);

    tag.eventMode = 'static';
    tag.cursor = 'pointer';
    tag.on('pointertap', () => {
      this.audio.unlockOnGesture();
      this.audio.playSfx('SFX_COIN_SWEEP');
      this.audio.pulseHaptic('light');
    });

    this.view.addChild(tag);
  }

  private buildSettingsPatch(): void {
    const r = HOME_HIT_RECTS.settings;
    const btn = new Container();
    btn.position.set(r.x, r.y);

    const shadow = new Graphics();
    shadow.roundRect(0, 4, r.w, r.h, 10).fill({ color: CRAFT_PALETTE.shadow, alpha: 0.45 });
    btn.addChild(shadow);

    const body = new Container();
    const bg = new Graphics();
    bg.roundRect(0, 0, r.w, r.h, 10)
      .fill({ color: CRAFT_PALETTE.walnutMid, alpha: 0.94 })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2 });
    drawDashedRect(bg, 6, 6, r.w - 12, r.h - 12, CRAFT_PALETTE.kraft, 5, 4, 1.3);
    body.addChild(bg);

    const gearG = new Graphics();
    drawCraftIcon(gearG, 'gear', 28, r.h / 2, 22, CRAFT_PALETTE.linen);
    body.addChild(gearG);

    const label = new Text({
      text: '设置',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 20,
        fontWeight: '800',
        fill: CRAFT_PALETTE.linen,
      },
    });
    label.anchor.set(0, 0.5);
    label.position.set(46, r.h / 2);
    body.addChild(label);
    btn.addChild(body);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.on('pointerdown', () => {
      body.y = 2;
      this.audio.unlockOnGesture();
    });
    btn.on('pointerup', () => {
      body.y = 0;
      this.audio.playSfx('SFX_UI_PATCH_TAP');
      this.audio.pulseHaptic('light');
      this.callbacks.onOpenSettings();
    });
    btn.on('pointerupoutside', () => {
      body.y = 0;
    });

    this.view.addChild(btn);
  }

  public syncDynamicState(): void {
    const state = this.saveStore.getState();
    this.goldText.text = state.wallet_gold.toLocaleString('en-US');
    this.starsText.text = `${this.saveStore.getTotalStars()}/${this.saveStore.getMaxStars()}`;

    const nextId = this.saveStore.getNextPlayableLevelId();
    this.progressPill.visible = nextId !== '1-1';
    this.progressPillText.text = `继续 ${nextId}`;

    const hasAffordableUpgrade = this.catalog.upgrades.upgrades.some(
      (u) => this.saveStore.canPurchaseUpgrade(u.id).ok,
    );
    this.workshopBadge.visible = hasAffordableUpgrade;
  }

  public update(deltaSec: number): void {
    for (const puff of this.steamPuffs) {
      puff.age += deltaSec;
      if (puff.age >= puff.lifetime) {
        puff.age -= puff.lifetime;
      }
      const t = puff.age / puff.lifetime;
      puff.sprite.x = puff.baseX + Math.sin(t * Math.PI * 2) * puff.driftX;
      puff.sprite.y = puff.baseY - t * puff.riseSpeed * puff.lifetime;
      puff.sprite.scale.set(puff.baseScale * (0.7 + t * 0.9));
      puff.sprite.alpha = Math.sin(t * Math.PI) * 0.65;
    }
  }

  public destroy(): void {
    this.unsubscribeSave?.();
    this.view.destroy({ children: true });
  }
}
