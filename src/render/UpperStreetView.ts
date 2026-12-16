import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import type { GameCatalog } from '@data/loader';
import { findMatchingCustomerSlots } from '@sim/WrapAssembly';
import { WrapBit, type CustomerSlotState, type OrderItemSpec, type StageState } from '@sim/types';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftNineSlice,
  drawDashedRect,
  fitTextWidth,
} from '@ui/CraftComponents';
import { drawCraftIcon } from '@ui/CraftIcons';
import type { AtlasRegistry } from './AtlasRegistry';

export const UPPER_TOP_Y = 76;
export const UPPER_HEIGHT = 230;
export const UPPER_BOTTOM_Y = UPPER_TOP_Y + UPPER_HEIGHT; // 306

export interface UpperStreetCallbacks {
  onTapCustomerSlot: (slotIndex: number) => void;
  onBonkBeggar: (slotIndex: number) => void;
  onSwipeCoins: (coinId?: number) => void;
  onWhackThief: () => void;
}

const NPC_SHORT_NAME: Record<string, string> = {
  NPC_CUST_REGULAR: '街坊',
  NPC_CUST_OFFICE: '上班族',
  NPC_CUST_VIP: '贵宾',
  NPC_CUST_CRITIC: '评委',
  NPC_CUST_SULTAN: '苏丹',
  NPC_CUST_BEGGAR: '乞丐',
};

const NPC_CHAR_KEY: Record<string, string> = {
  NPC_CUST_REGULAR: 'char_cust_regular',
  NPC_CUST_OFFICE: 'char_cust_office',
  NPC_CUST_VIP: 'char_cust_vip_lady',
  NPC_CUST_CRITIC: 'char_cust_critic',
  NPC_CUST_SULTAN: 'char_cust_sultan',
  NPC_CUST_BEGGAR: 'char_beggar',
};

const MOD_BADGE_COMPACT: Record<string, string> = {
  MOD_NO_PICKLE: '-瓜',
  MOD_NO_SAUCE: '-酱',
  MOD_DOUBLE_MEAT: '×2',
  MOD_EXTRA_CRISPY: '烤',
};

/**
 * V4 Home-Screen-Matching Street Brick & Balsa-Wood Serving Window (Y: 78..308):
 * - Top Red-and-Cream Striped Woven Fabric Awning (Y: 78..116, anchor(0,0) tiled cleanly!)
 * - Standing half-body needle-felted wool customers behind the wooden sill with compact stitched cream-linen speech bubbles!
 * - Roaming lateral dine-and-dash Beggar scurrying along the sill (`BEGGAR_FLEEING`) with live moving head-bonk hit zone!
 * - Left brick-pillar creeping Corner Thief reaching toward sill coins (`2.8s` countdown ring)!
 * - Full-width vertical-plank balsa-wood counter sill (`Y: 270..308`) with scattered brass coins, horizontal swipe & <=10s closing pulse!
 */
export class UpperStreetView {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly atlases: AtlasRegistry;
  private readonly callbacks: UpperStreetCallbacks;

  private readonly customerBodyLayer = new Container();
  private readonly fleeingBeggarBodyLayer = new Container();
  private readonly sillForegroundLayer = new Container();
  private readonly bubbleLayer = new Container();
  private readonly patienceBarsLayer = new Graphics();
  private readonly matchHaloLayer = new Graphics();
  private readonly magnetOverlay = new Graphics();
  private readonly fleeingBeggarLayer = new Container();
  private readonly coinPulseLayer = new Graphics();
  private readonly thiefLinkLayer = new Graphics();
  private readonly coinLayer = new Container();
  private readonly thiefContainer = new Container();
  private readonly thiefRing = new Graphics();
  private thiefHpText!: Text;
  private thiefLastHp = -1;
  private thiefShakeTimer = 0;

  private highlightedSlot: number | null = null;
  private lastRenderDigest = '';
  private lastCustomersSnapshot: Array<CustomerSlotState | null> = [];
  private animClock = 0;
  private slotAnims: Array<{
    slotIdx: number;
    charSprite: Sprite;
    baseX: number;
    baseY: number;
    baseScaleX: number;
    baseScaleY: number;
    fxSprite: Sprite | null;
    fxBaseY: number;
    expression: CustomerSlotState['expression'];
    phase: CustomerSlotState['phase'];
  }> = [];

  constructor(
    catalog: GameCatalog,
    atlases: AtlasRegistry,
    callbacks: UpperStreetCallbacks,
  ) {
    this.catalog = catalog;
    this.atlases = atlases;
    this.callbacks = callbacks;

    this.buildStaticBackdrop();
    this.buildSillForeground();
    this.view.addChild(
      this.customerBodyLayer,
      this.fleeingBeggarBodyLayer,
      this.sillForegroundLayer,
      this.bubbleLayer,
      this.patienceBarsLayer,
      this.matchHaloLayer,
      this.magnetOverlay,
      this.fleeingBeggarLayer,
      this.coinPulseLayer,
      this.thiefLinkLayer,
      this.coinLayer,
      this.thiefContainer,
    );
    this.buildAwningValance();
    this.buildThiefWidget();
    this.bindPersistentHitLayers();
  }

  private buildStaticBackdrop(): void {
    const bgTex = this.atlases.getCraftBackdrop('bg_upper_street');
    if (bgTex) {
      const sp = new Sprite(bgTex);
      sp.position.set(0, UPPER_TOP_Y);
      sp.width = 750;
      sp.height = UPPER_HEIGHT;
      this.view.addChild(sp);
    } else {
      const bg = new Graphics();
      bg.rect(0, UPPER_TOP_Y, 750, UPPER_HEIGHT).fill({ color: 0x3b271c });
      this.view.addChild(bg);
    }

    // Clip standing wool customers cleanly behind the wooden window sill (zero feet poking below Y=274!)
    const bodyMask = new Graphics();
    bodyMask.rect(0, UPPER_TOP_Y, 750, 274 - UPPER_TOP_Y).fill({ color: 0xffffff });
    this.view.addChild(bodyMask);
    this.customerBodyLayer.mask = bodyMask;

    const beggarBodyMask = new Graphics();
    beggarBodyMask.rect(0, UPPER_TOP_Y, 750, 274 - UPPER_TOP_Y).fill({ color: 0xffffff });
    this.view.addChild(beggarBodyMask);
    this.fleeingBeggarBodyLayer.mask = beggarBodyMask;
  }

  /** Foreground wooden window sill ledge (Y: 270..308) tucked cleanly in front of customer lower bodies */
  private buildSillForeground(): void {
    const g = new Graphics();
    // Top sill horizontal wood ledge catching warm light
    g.rect(0, 270, 750, 12).fill({ color: 0xc29563 }).stroke({ color: 0x4b2f1c, width: 1.8 });
    // Vertical-plank wooden front fascia (matching Home Screen counter!)
    g.rect(0, 282, 750, 26).fill({ color: 0x8f6239 });
    for (let x = 24; x < 750; x += 28) {
      g.moveTo(x, 282).lineTo(x, 308).stroke({ color: 0x5c3b20, width: 1.5, alpha: 0.55 });
    }
    g.moveTo(0, 307).lineTo(750, 307).stroke({ color: CRAFT_PALETTE.espresso, width: 2 });
    this.sillForegroundLayer.addChild(g);
  }

  /** Signature Home-Screen Red-and-Cream Striped Woven Fabric Awning along Y: 78..116 */
  private buildAwningValance(): void {
    const awningLayer = new Container();
    // Subtle awning drop shadow onto brick alley behind
    const sh = new Graphics();
    sh.rect(0, UPPER_TOP_Y + 34, 750, 10).fill({ color: 0x160d08, alpha: 0.34 });
    awningLayer.addChild(sh);

    const awningTex = this.atlases.getCraftSprite('ui_awning_trim');
    if (awningTex) {
      const tileW = 150;
      for (let x = 0; x < 750; x += tileW) {
        const sp = new Sprite(awningTex);
        sp.anchor.set(0, 0);
        sp.position.set(x, UPPER_TOP_Y - 4);
        sp.width = tileW;
        sp.height = 46;
        awningLayer.addChild(sp);
      }
    } else {
      const strip = new Graphics();
      const sw = 30;
      for (let i = 0; i < 25; i++) {
        strip.rect(i * sw, UPPER_TOP_Y, sw, 36).fill({ color: i % 2 === 0 ? 0xb5483a : 0xf4ece0 });
      }
      awningLayer.addChild(strip);
    }

    // Dark-walnut horizontal ticket rail right below awning where wooden clothespins clip!
    const rail = new Graphics();
    rail.rect(0, UPPER_TOP_Y + 34, 750, 7).fill({ color: 0x3b2416 }).stroke({ color: 0x1e1109, width: 1.2 });
    rail.rect(0, UPPER_TOP_Y + 35, 750, 2).fill({ color: 0x8f6239, alpha: 0.6 });
    awningLayer.addChild(rail);

    const idx = this.view.getChildIndex(this.bubbleLayer);
    this.view.addChildAt(awningLayer, idx);
  }

  private bindPersistentHitLayers(): void {
    // 1. Customer window hit layer (checks fleeing Beggar dynamic X FIRST, then customer slot)
    const hit = new Container();
    const hitFill = new Graphics();
    hitFill.rect(0, UPPER_TOP_Y + 14, 750, 180).fill({ color: 0xffffff, alpha: 0.001 });
    hit.addChild(hitFill);
    hit.hitArea = new Rectangle(0, UPPER_TOP_Y + 14, 750, 180);
    hit.eventMode = 'static';
    hit.cursor = 'pointer';
    hit.on('pointerdown', (ev) => {
      const local = this.view.toLocal(ev.global);
      // Priority 1: Check ANY roaming fleeing Beggar along the sill!
      for (let i = 0; i < this.lastCustomersSnapshot.length; i++) {
        const cust = this.lastCustomersSnapshot[i];
        if (!cust || cust.phase !== 'BEGGAR_FLEEING') continue;
        const bx = Math.round(48 + cust.lateralX * 654);
        if (Math.abs(local.x - bx) <= 68 && local.y >= UPPER_TOP_Y + 20 && local.y <= 284) {
          this.callbacks.onBonkBeggar(i);
          return;
        }
      }

      // Priority 2: Standard customer slot quick-serve tap
      const count = this.lastCustomersSnapshot.length;
      if (count <= 0) return;
      const slotIdx = this.findSlotAtScreenPos(count, local.x, local.y);
      if (slotIdx === null) return;
      const cust = this.lastCustomersSnapshot[slotIdx];
      if (!cust) return;
      if (cust.phase === 'BEGGAR_FLEEING') {
        this.callbacks.onBonkBeggar(slotIdx);
      } else {
        this.callbacks.onTapCustomerSlot(slotIdx);
      }
    });
    const insertIdx = this.view.getChildIndex(this.fleeingBeggarLayer);
    this.view.addChildAt(hit, insertIdx);

    // 2. Full-width wooden sill horizontal coin-sweep strip (`Y: 262..314`, enlarged 52px mobile thumb strip!)
    const swipeHit = new Container();
    const swipeFill = new Graphics();
    swipeFill.rect(0, 262, 750, 52).fill({ color: 0xffffff, alpha: 0.001 });
    swipeHit.addChild(swipeFill);
    swipeHit.hitArea = new Rectangle(0, 262, 750, 52);
    swipeHit.eventMode = 'static';
    swipeHit.cursor = 'pointer';
    swipeHit.on('pointerdown', () => this.callbacks.onSwipeCoins());
    swipeHit.on('pointermove', (ev) => {
      if (ev.buttons > 0) this.callbacks.onSwipeCoins();
    });
    const coinIdx = this.view.getChildIndex(this.coinLayer);
    this.view.addChildAt(swipeHit, coinIdx);
  }

  /** Left Brick-Pillar Creeping Corner Thief Wanted Plaque (`X: 74, Y: 214`, compact `136×124` so Slot 0 customer face stays clear) */
  private buildThiefWidget(): void {
    this.thiefContainer.position.set(74, 214);
    this.thiefContainer.visible = false;
    this.thiefContainer.eventMode = 'static';
    this.thiefContainer.cursor = 'pointer';
    this.thiefContainer.hitArea = new Rectangle(-68, -62, 136, 124);
    this.thiefContainer.on('pointerdown', (ev) => {
      ev.stopPropagation();
      this.callbacks.onWhackThief();
    });

    const shadow = new Graphics();
    shadow.roundRect(-66, -58, 136, 124, 14).fill({ color: 0x160d08, alpha: 0.48 });
    this.thiefContainer.addChild(shadow);

    const slice = createCraftNineSlice('ui_btn_linen', 136, 124, 0.2);
    if (slice) {
      slice.position.set(-68, -62);
      this.thiefContainer.addChild(slice);
      const border = new Graphics();
      border.roundRect(-68, -62, 136, 124, 14).stroke({ color: 0xb91c1c, width: 3.2 });
      this.thiefContainer.addChild(border);
    } else {
      const badge = new Graphics();
      badge
        .roundRect(-68, -62, 136, 124, 14)
        .fill({ color: CRAFT_PALETTE.linen, alpha: 0.98 })
        .stroke({ color: 0xb91c1c, width: 3.4 });
      drawDashedRect(badge, -62, -56, 124, 112, 0xd97706, 5, 4, 1.4);
      this.thiefContainer.addChild(badge);
    }

    // Top crimson Wanted banner
    const topTag = new Graphics();
    topTag
      .roundRect(-58, -56, 116, 21, 6)
      .fill({ color: 0xb91c1c })
      .stroke({ color: 0xfef08a, width: 1.4 });
    this.thiefContainer.addChild(topTag);

    const topTxt = new Text({
      text: '摸金贼偷钱中!',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 12,
        fontWeight: '900',
        fill: 0xfef9c3,
      },
    });
    topTxt.anchor.set(0.5);
    topTxt.position.set(0, -45.5);
    fitTextWidth(topTxt, 108);
    this.thiefContainer.addChild(topTxt);

    const thiefTex =
      this.atlases.getCraftSprite('char_thief') ?? this.atlases.getCraftSprite('portrait_thief');
    if (thiefTex) {
      const sp = new Sprite(thiefTex);
      sp.anchor.set(0.5);
      sp.position.set(0, -6);
      sp.width = 56;
      sp.height = 60;
      this.thiefContainer.addChild(sp);
    }

    this.thiefContainer.addChild(this.thiefRing);

    // Bottom bold crimson action pill
    const actPill = new Graphics();
    actPill
      .roundRect(-58, 35, 116, 22, 7)
      .fill({ color: 0xb91c1c })
      .stroke({ color: 0xfef08a, width: 1.6 });
    this.thiefContainer.addChild(actPill);

    this.thiefHpText = new Text({
      text: '点我拍飞 (3/3)',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 12,
        fontWeight: '900',
        fill: 0xfef9c3,
      },
    });
    this.thiefHpText.anchor.set(0.5);
    this.thiefHpText.position.set(0, 46);
    fitTextWidth(this.thiefHpText, 108);
    this.thiefContainer.addChild(this.thiefHpText);
  }

  public getCustomerSlotBounds(
    slotCount: number,
    slotIndex: number,
  ): { x: number; y: number; w: number; h: number } {
    const count = Math.max(1, slotCount);
    const padX = 24;
    const gap = 12;
    const cardW = Math.floor((750 - padX * 2 - gap * (count - 1)) / count);
    const x = padX + slotIndex * (cardW + gap);
    return { x, y: 112, w: cardW, h: 158 };
  }

  public getCustomerCardCenter(slotCount: number, slotIndex: number): { x: number; y: number } {
    const b = this.getCustomerSlotBounds(slotCount, slotIndex);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  }

  public findSlotAtScreenPos(slotCount: number, sx: number, sy: number): number | null {
    if (sy < UPPER_TOP_Y || sy > UPPER_BOTTOM_Y + 14) return null;
    for (let i = 0; i < slotCount; i++) {
      const b = this.getCustomerSlotBounds(slotCount, i);
      if (sx >= b.x - 10 && sx <= b.x + b.w + 10) return i;
    }
    return null;
  }

  public setMagnetHighlight(slotIndex: number | null, slotCount: number): void {
    if (this.highlightedSlot === slotIndex) return;
    this.highlightedSlot = slotIndex;
    this.magnetOverlay.clear();
    if (slotIndex === null) return;
    const b = this.getCustomerSlotBounds(slotCount, slotIndex);
    this.magnetOverlay
      .roundRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8, 14)
      .fill({ color: 0xfde047, alpha: 0.16 })
      .stroke({ color: 0xfde047, width: 4 });
  }

  public sync(state: StageState, dt = 0.016): void {
    this.animClock += dt;
    this.lastCustomersSnapshot = state.customers;

    // 1. Left-Pillar Creeping Thief Wanted plaque, hit-recoil shake, 5.2s steal bar & animated dashed line to target coins!
    this.thiefLinkLayer.clear();
    this.thiefContainer.visible = state.thief.active;
    if (state.thief.active) {
      if (this.thiefLastHp > 0 && state.thief.hp < this.thiefLastHp) {
        this.thiefShakeTimer = 0.22;
      }
      this.thiefLastHp = state.thief.hp;
      if (this.thiefShakeTimer > 0) {
        this.thiefShakeTimer = Math.max(0, this.thiefShakeTimer - dt);
      }

      const recoilX = this.thiefShakeTimer > 0 ? Math.sin(this.animClock * 90) * 10 : 0;
      const recoilY = this.thiefShakeTimer > 0 ? Math.cos(this.animClock * 75) * 6 : 0;
      this.thiefContainer.x = 74 + Math.sin(this.animClock * 9) * 4 + recoilX;
      this.thiefContainer.y = 214 + Math.sin(this.animClock * 13) * 2.5 + recoilY;
      this.thiefContainer.rotation = this.thiefShakeTimer > 0 ? Math.sin(this.animClock * 70) * 0.14 : 0;

      this.thiefHpText.text = `点我拍飞 (${state.thief.hp}/${state.thief.maxHp})`;
      fitTextWidth(this.thiefHpText, 108);
      this.thiefRing.clear();
      const ratio = Math.max(0, Math.min(1, state.thief.stealTimer / 5.2));
      this.thiefRing.roundRect(-54, 24, 108, 8, 4).fill({ color: 0xd4c7af });
      this.thiefRing
        .roundRect(-54, 24, Math.max(5, 108 * ratio), 8, 4)
        .fill({ color: ratio > 0.35 ? 0xd97706 : 0xb91c1c });

      // Animated dashed crimson-and-yellow steal-reach line pointing from Thief to targeted coin pile!
      const targetPile =
        state.coinPiles.find((p) => p.id === state.thief.targetCoinId) ?? state.coinPiles[0];
      if (targetPile) {
        const sx = this.thiefContainer.x + 56;
        const sy = this.thiefContainer.y + 18;
        const tx = Math.round(76 + targetPile.xRatio * 598);
        const ty = 286;
        const dx = tx - sx;
        const dy = ty - sy;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const dashStep = 18;
        const shift = (this.animClock * 84) % dashStep;
        for (let d = shift; d < dist - 8; d += dashStep) {
          const dEnd = Math.min(dist - 4, d + 10);
          const x1 = sx + (dx * d) / dist;
          const y1 = sy + (dy * d) / dist;
          const x2 = sx + (dx * dEnd) / dist;
          const y2 = sy + (dy * dEnd) / dist;
          this.thiefLinkLayer.moveTo(x1, y1).lineTo(x2, y2).stroke({ color: 0xb91c1c, width: 5, alpha: 0.92 });
          this.thiefLinkLayer.moveTo(x1, y1).lineTo(x2, y2).stroke({ color: 0xfde047, width: 2.2, alpha: 0.95 });
        }
        const dangerPulse = 0.45 + 0.55 * Math.abs(Math.sin(this.animClock * 11));
        this.thiefLinkLayer
          .circle(tx, ty, 30 + dangerPulse * 7)
          .fill({ color: 0xb91c1c, alpha: 0.22 * dangerPulse })
          .stroke({ color: 0xef4444, width: 3.4, alpha: dangerPulse });
      }
    } else {
      this.thiefLastHp = -1;
      this.thiefShakeTimer = 0;
      this.thiefContainer.rotation = 0;
    }

    const slotCount = state.customers.length;

    // 2. Live golden target glow for customers matching the packaged/active wrap
    const activeWrap =
      state.workbench.activeWrap ??
      state.workbench.stagingSlots[0] ??
      state.workbench.stagingSlots[1];
    const match = findMatchingCustomerSlots(state.customers, activeWrap);

    this.matchHaloLayer.clear();
    const pulse = 0.65 + 0.35 * Math.sin(this.animClock * 8);
    for (const sIdx of match.exactSlots) {
      const cust = state.customers[sIdx];
      if (!cust || cust.phase !== 'WAITING') continue;
      const b = this.getCustomerSlotBounds(slotCount, sIdx);
      const isPrimary = sIdx === match.bestServeSlot;
      this.matchHaloLayer
        .roundRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8, 15)
        .stroke({
          color: 0xf5c542,
          width: isPrimary ? 4.5 : 3,
          alpha: isPrimary ? pulse : 0.6,
        });
    }

    // 3. Smooth patience bars drawn neatly along the bottom stitched seam of each clothespin kraft ticket
    this.patienceBarsLayer.clear();
    for (let i = 0; i < slotCount; i++) {
      const cust = state.customers[i];
      if (!cust || cust.phase === 'BEGGAR_FLEEING') continue;
      const b = this.getCustomerSlotBounds(slotCount, i);
      const ratio = Math.max(0, Math.min(1, cust.patience / Math.max(1, cust.maxPatience)));
      const bubbleX = b.x + 56;
      const bubbleW = Math.max(88, b.w - 60);
      const barW = bubbleW - 18;
      const barY = b.y + 136;
      const barColor =
        cust.patienceFreezeTimer > 0
          ? 0xec4899
          : ratio > 0.5
            ? 0x5d7a4f
            : ratio > 0.2
              ? 0xc98b2c
              : 0xb91c1c;
      this.patienceBarsLayer
        .roundRect(bubbleX + 9, barY, barW, 8, 4)
        .fill({ color: 0x4b2f1c, alpha: 0.72 });
      this.patienceBarsLayer
        .roundRect(bubbleX + 9, barY, Math.max(4, barW * ratio), 8, 4)
        .fill({ color: barColor });
    }

    // 3b. Live 60FPS wool customer breathing, tremble & felted mood VFX bobbing!
    for (const anim of this.slotAnims) {
      if (anim.charSprite.destroyed) continue;
      const t = this.animClock;
      if (anim.expression === 'ANGRY') {
        anim.charSprite.x = anim.baseX + Math.sin(t * 28 + anim.slotIdx) * 2.4;
        anim.charSprite.y = anim.baseY - Math.abs(Math.sin(t * 14)) * 4;
        anim.charSprite.scale.set(anim.baseScaleX, anim.baseScaleY);
      } else if (anim.expression === 'HEART_EYES' || anim.expression === 'CHEW') {
        const bounce = Math.abs(Math.sin(t * 9 + anim.slotIdx)) * 6;
        anim.charSprite.x = anim.baseX;
        anim.charSprite.y = anim.baseY - bounce;
        anim.charSprite.scale.set(anim.baseScaleX * 1.03, anim.baseScaleY * 1.03);
      } else {
        const breath = Math.sin(t * 3.2 + anim.slotIdx * 1.7);
        anim.charSprite.x = anim.baseX;
        anim.charSprite.y = anim.baseY - breath * 1.5;
        anim.charSprite.scale.set(anim.baseScaleX * (1 - breath * 0.015), anim.baseScaleY * (1 + breath * 0.02));
      }
      if (anim.fxSprite && !anim.fxSprite.destroyed) {
        anim.fxSprite.y = anim.fxBaseY - Math.sin(t * 7 + anim.slotIdx) * 4;
        anim.fxSprite.rotation = Math.sin(t * 6 + anim.slotIdx) * 0.1;
      }
    }

    // 4. Roaming Lateral Dine-and-Dash Beggar rendered smoothly every frame!
    this.renderFleeingBeggars(state);

    // 5. Closing <= 10s coin shimmer warning rings on wooden sill!
    this.coinPulseLayer.clear();
    if (state.remainingSec <= 10 && state.mode !== 'endless' && state.coinPiles.length > 0) {
      const warnPulse = 0.4 + 0.6 * Math.abs(Math.sin(this.animClock * 12));
      for (const pile of state.coinPiles) {
        const cx = Math.round(76 + pile.xRatio * 598);
        this.coinPulseLayer
          .circle(cx, 286, 30 + warnPulse * 6)
          .fill({ color: 0xfde047, alpha: 0.22 * warnPulse })
          .stroke({ color: 0xf59e0b, width: 3, alpha: warnPulse });
      }
    }

    const digest =
      state.customers
        .map((c) =>
          c
            ? `${c.customerId}:${c.phase}:${c.expression}:${c.bonksDone}:${c.patienceFreezeTimer > 0 ? 1 : 0}:${c.items
                .map((it) => (it.fulfilled ? '1' : '0'))
                .join('')}`
            : '_',
        )
        .join('|') +
      `#${state.coinPiles.map((p) => `${p.id}:${p.amount}`).join(',')}` +
      `@${match.bestServeSlot ?? -1}:${activeWrap?.packaged ? 1 : 0}:${activeWrap?.freshCount ?? 0}` +
      `&guard:${state.oldManDuty === 'HALL_GUARD' ? 1 : 0}`;

    if (digest === this.lastRenderDigest) return;
    this.lastRenderDigest = digest;

    this.customerBodyLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    this.bubbleLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    this.coinLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    this.slotAnims = [];

    // V7 Hall Guard visual presence: Red-Fez Old Man stands guard at the right corner of the counter sill!
    if (state.oldManDuty === 'HALL_GUARD') {
      const omTex =
        this.atlases.getCraftSprite('char_oldman_idle') ?? this.atlases.getCraftSprite('char_oldman');
      if (omTex) {
        const gsp = new Sprite(omTex);
        gsp.anchor.set(0.5, 0.85);
        gsp.height = 108;
        gsp.width = Math.round((108 * omTex.width) / Math.max(1, omTex.height));
        gsp.position.set(708, 286);
        this.customerBodyLayer.addChild(gsp);
      }
      const badge = new Graphics();
      badge
        .roundRect(668, 242, 74, 24, 6)
        .fill({ color: 0xfacc15 })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.6 });
      const bTxt = new Text({
        text: '驻守防盗',
        style: { fontFamily: CRAFT_FONT, fontSize: 12, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
      });
      bTxt.anchor.set(0.5);
      bTxt.position.set(705, 254);
      this.bubbleLayer.addChild(badge, bTxt);
    }

    for (let i = 0; i < slotCount; i++) {
      const cust = state.customers[i];
      if (!cust || cust.phase === 'BEGGAR_FLEEING') continue;
      const isGoldenTarget =
        match.bestServeSlot === i && Boolean(activeWrap && activeWrap.rolled && !activeWrap.burned);
      const freshBonusPct =
        isGoldenTarget && activeWrap && activeWrap.freshCount > 0
          ? activeWrap.freshCount >= 3
            ? 65
            : activeWrap.freshCount === 2
              ? 45
              : 25
          : 0;
      this.renderStandingCustomerAndBubble(cust, slotCount, isGoldenTarget, freshBonusPct);
    }

    // 6. Antique hand-stamped brass coin stacks (`prop_coins`) physically scattered on wooden sill (`Y: 286`)
    const coinTex = this.atlases.getCraftSprite('prop_coins');
    for (const pile of state.coinPiles) {
      const cx = Math.round(76 + pile.xRatio * 598);
      const cy = 286;
      const pNode = new Container();
      pNode.position.set(cx, cy);
      pNode.eventMode = 'static';
      pNode.cursor = 'pointer';
      pNode.on('pointerdown', (ev) => {
        ev.stopPropagation();
        this.callbacks.onSwipeCoins(pile.id);
      });

      if (coinTex) {
        const sp = new Sprite(coinTex);
        sp.anchor.set(0.5);
        sp.width = 48;
        sp.height = 48;
        pNode.addChild(sp);
      }

      const tag = new Graphics();
      tag
        .roundRect(-24, -1, 48, 20, 6)
        .fill({ color: CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.6 });
      pNode.addChild(tag);

      const amt = new Text({
        text: `+${pile.amount}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 13,
          fontWeight: '900',
          fill: CRAFT_PALETTE.espresso,
        },
      });
      amt.anchor.set(0.5);
      amt.position.set(0, 9);
      pNode.addChild(amt);
      this.coinLayer.addChild(pNode);
    }
  }

  /** Step 22: Renders roaming dine-and-dash Beggar scurrying horizontally behind the wooden sill */
  private renderFleeingBeggars(state: StageState): void {
    this.fleeingBeggarBodyLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.fleeingBeggarLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    for (const cust of state.customers) {
      if (!cust || cust.phase !== 'BEGGAR_FLEEING') continue;
      const bx = Math.round(48 + cust.lateralX * 654);
      const hop = Math.abs(Math.sin(this.animClock * 18)) * 9;
      const goingLeft = cust.exitX < 0.5;

      // Body rendered behind the wooden sill (masked cleanly at Y=274)
      const bTex = this.atlases.getCraftSprite('char_beggar') ?? this.atlases.getCraftSprite('char_oldman');
      if (bTex) {
        const sp = new Sprite(bTex);
        sp.anchor.set(0.5, 0.85);
        const ratio = bTex.width / Math.max(1, bTex.height);
        sp.height = 124;
        sp.width = Math.round(124 * ratio);
        if (goingLeft) sp.scale.x *= -1;
        sp.position.set(bx, 292 - hop);
        this.fleeingBeggarBodyLayer.addChild(sp);
      }

      // Comic tap-bonk pill floating crisply above fleeing beggar's head
      const node = new Container();
      node.position.set(bx, 156 - hop);

      const pill = new Graphics();
      pill
        .roundRect(-54, -17, 108, 34, 9)
        .fill({ color: 0xfacc15 })
        .stroke({ color: 0xb91c1c, width: 2.6 });
      node.addChild(pill);

      const txt = new Text({
        text: `敲头! ${cust.bonksDone}/${cust.bonksNeeded}`,
        style: { fontFamily: CRAFT_FONT, fontSize: 15, fontWeight: '900', fill: 0x991b1b },
      });
      txt.anchor.set(0.5);
      txt.position.set(0, 0);
      node.addChild(txt);

      this.fleeingBeggarLayer.addChild(node);
    }
  }

  private getOrderSpriteKey(item: OrderItemSpec): string {
    switch (item.kind) {
      case 'fries':
        return 'food_fries';
      case 'orange_juice':
        return 'food_orange_juice';
      case 'cola':
        return 'food_cola';
      case 'kibbeh':
        return 'food_kibbeh';
      case 'basbousa':
        return 'food_basbousa';
      case 'soup':
        return 'food_soup_bowl';
      default:
        return 'food_wrap_sleeved';
    }
  }

  private getWrapIngredientIcons(item: OrderItemSpec): string[] {
    if (item.kind !== 'wrap') return [];
    const mask = item.requiredBitmask;
    const out: string[] = [];
    if ((mask & WrapBit.MEAT_1X) !== 0) out.push('food_meat');
    if ((mask & WrapBit.PICKLE) !== 0 && !item.modifiers.includes('MOD_NO_PICKLE')) {
      out.push('food_pickle');
    }
    if ((mask & WrapBit.MAYO) !== 0 && !item.modifiers.includes('MOD_NO_SAUCE')) {
      out.push('food_mayo');
    }
    if ((mask & WrapBit.FRIES) !== 0) out.push('food_fries');
    if ((mask & WrapBit.TOMATO_ONION) !== 0) out.push('food_tomato_onion');
    if ((mask & WrapBit.CHEESE) !== 0) out.push('food_cheese');
    if ((mask & WrapBit.POMEGRANATE) !== 0) out.push('food_pomegranate');
    if ((mask & WrapBit.HARISSA) !== 0) out.push('food_harissa');
    return out;
  }

  /** Standing half-body wool customer behind wooden sill + stitched cream-linen pictorial speech bubble */
  private renderStandingCustomerAndBubble(
    cust: CustomerSlotState,
    slotCount: number,
    isGoldenTarget: boolean,
    freshBonusPct = 0,
  ): void {
    const b = this.getCustomerSlotBounds(slotCount, cust.slotIndex);

    // 1. Standing Needle-Felted Wool Character (lower body sits naturally BEHIND the wooden sill!)
    const charKey = NPC_CHAR_KEY[cust.npcId] ?? 'char_cust_regular';
    const cTex = this.atlases.getCraftSprite(charKey);
    let charSp: Sprite | null = null;
    if (cTex) {
      const sp = new Sprite(cTex);
      sp.anchor.set(0.5, 0.85);
      const ratio = cTex.width / Math.max(1, cTex.height);
      sp.height = 132;
      sp.width = Math.round(132 * ratio);
      sp.position.set(b.x + 31, 294);
      this.customerBodyLayer.addChild(sp);
      charSp = sp;
    }

    // Needle-felted Mood VFX floating above the wool customer's head!
    let fxSprite: Sprite | null = null;
    const fxKey =
      cust.expression === 'ANGRY'
        ? 'fx_wool_angry_puff'
        : cust.expression === 'SWEAT'
          ? 'fx_wool_sweat'
          : cust.patienceFreezeTimer > 0 || cust.expression === 'HEART_EYES' || cust.expression === 'CHEW'
            ? 'fx_felt_star_burst'
            : null;
    if (fxKey) {
      const fTex = this.atlases.getCraftSprite(fxKey);
      if (fTex) {
        const fsp = new Sprite(fTex);
        fsp.anchor.set(0.5);
        const fDim = fxKey === 'fx_felt_star_burst' ? 38 : 34;
        const fr = fTex.width / Math.max(1, fTex.height);
        fsp.height = fDim;
        fsp.width = Math.round(fDim * fr);
        fsp.position.set(b.x + 28, 146);
        this.bubbleLayer.addChild(fsp);
        fxSprite = fsp;
      }
    }
    if (charSp) {
      this.slotAnims.push({
        slotIdx: cust.slotIndex,
        charSprite: charSp,
        baseX: charSp.x,
        baseY: charSp.y,
        baseScaleX: charSp.scale.x,
        baseScaleY: charSp.scale.y,
        fxSprite,
        fxBaseY: 146,
        expression: cust.expression,
        phase: cust.phase,
      });
    }

    // Expressive small stitched nameplate tucked beside wool chest
    const shortName = NPC_SHORT_NAME[cust.npcId] ?? cust.nameCn.slice(0, 3);
    const moodTag =
      cust.patienceFreezeTimer > 0
        ? ' ♥'
        : cust.expression === 'ANGRY'
          ? ' 急!'
          : cust.expression === 'SWEAT'
            ? ' 催'
            : isGoldenTarget
              ? ' ✓'
              : '';
    const nameBadge = new Container();
    nameBadge.position.set(b.x + 1, 246);
    const nbBg = new Graphics();
    nbBg
      .roundRect(0, 0, 58, 22, 6)
      .fill({ color: cust.expression === 'ANGRY' ? 0xfee2e2 : CRAFT_PALETTE.linen, alpha: 0.96 })
      .stroke({ color: cust.expression === 'ANGRY' ? 0xb91c1c : CRAFT_PALETTE.espresso, width: 1.5 });
    const nbTxt = new Text({
      text: `${shortName}${moodTag}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 11,
        fontWeight: '900',
        fill: cust.expression === 'ANGRY' ? 0xb91c1c : CRAFT_PALETTE.espresso,
      },
    });
    nbTxt.anchor.set(0.5);
    nbTxt.position.set(29, 11);
    if (nbTxt.width > 54) nbTxt.scale.set(54 / nbTxt.width);
    nameBadge.addChild(nbBg, nbTxt);
    this.bubbleLayer.addChild(nameBadge);

    // 2. V6 Real Clothespin Crinkled Kraft Order Ticket clipped onto the awning wooden rail!
    const bubbleX = b.x + 56;
    const bubbleY = b.y;
    const bubbleW = Math.max(88, b.w - 60);
    const bubbleH = 148;

    const bubble = new Container();
    bubble.position.set(bubbleX, bubbleY);

    const ticketTex = this.atlases.getCraftSprite('ui_order_ticket');
    if (ticketTex) {
      const sh = new Graphics();
      sh.roundRect(4, 14, bubbleW - 2, bubbleH - 10, 8).fill({ color: 0x160d08, alpha: 0.32 });
      bubble.addChild(sh);

      const tsp = new Sprite(ticketTex);
      tsp.anchor.set(0, 0);
      // Pin head reaches up to rail (y = -11), kraft sheet fills cleanly down to y = bubbleH
      tsp.position.set(-2, -12);
      tsp.width = bubbleW + 4;
      tsp.height = bubbleH + 14;
      if (isGoldenTarget) tsp.tint = 0xfff4cf;
      else if (cust.expression === 'ANGRY') tsp.tint = 0xffdfd8;
      else if (cust.isSultan) tsp.tint = 0xffeec2;
      bubble.addChild(tsp);

      if (isGoldenTarget || cust.expression === 'ANGRY') {
        const ring = new Graphics();
        ring
          .roundRect(1, 10, bubbleW - 2, bubbleH - 10, 7)
          .stroke({ color: isGoldenTarget ? 0xf5c542 : 0xb91c1c, width: 2.8 });
        bubble.addChild(ring);
      }
    } else {
      const frame = new Graphics();
      frame
        .roundRect(0, 0, bubbleW, bubbleH, 12)
        .fill({ color: isGoldenTarget ? 0xfcf2d6 : cust.isSultan ? 0xf4e6c4 : CRAFT_PALETTE.linen, alpha: 0.96 })
        .stroke({
          color: isGoldenTarget ? 0xd49622 : cust.isSultan ? 0x8b4513 : CRAFT_PALETTE.kraftEdge,
          width: isGoldenTarget ? 3 : 2,
        });
      drawDashedRect(frame, 4, 4, bubbleW - 8, bubbleH - 8, CRAFT_PALETTE.stitchRed, 5, 4, 1.1);
      bubble.addChild(frame);
    }

    const singleOrder = cust.items.length === 1;
    cust.items.forEach((it, idx) => {
      const rowH = singleOrder ? 106 : 51;
      const y = singleOrder ? 24 : 24 + idx * 55;
      const rowBg = new Graphics();
      rowBg
        .roundRect(7, y, bubbleW - 14, rowH, 7)
        .fill({ color: it.fulfilled ? 0xdfe9d7 : 0xfbf5e6, alpha: 0.72 })
        .stroke({ color: it.fulfilled ? CRAFT_PALETTE.sage : 0x9c7e54, width: 1.2, alpha: 0.7 });
      bubble.addChild(rowBg);

      const mainTex = this.atlases.getCraftSprite(this.getOrderSpriteKey(it));
      if (mainTex) {
        const sp = new Sprite(mainTex);
        sp.anchor.set(0.5);
        const dim = singleOrder ? 38 : 30;
        sp.position.set(singleOrder ? 28 : 24, singleOrder ? y + 26 : y + rowH / 2);
        sp.width = dim;
        sp.height = dim;
        bubble.addChild(sp);
      }

      if (it.fulfilled) {
        const chk = new Graphics();
        drawCraftIcon(chk, 'check', bubbleW - 22, y + rowH / 2, 18, CRAFT_PALETTE.sage);
        bubble.addChild(chk);
      }

      const recipe = this.catalog.recipeById.get(it.recipeId);
      const cleanName = (recipe?.name_cn ?? it.kind)
        .replace('沙威玛', '卷')
        .replace('经典纯肉卷', '纯肉卷')
        .replace('传统黄瓜白酱卷', '黄瓜白酱')
        .replace('薯条满载卷', '薯条卷')
        .replace('石榴糖浆风味卷', '石榴卷')
        .replace('焦香压烤卷', '压烤卷')
        .replace('鲜切番茄洋葱融合卷', '鲜蔬卷')
        .replace('熔岩拉丝芝士豪华卷', '芝士卷')
        .replace('火山哈里萨爆辣卷', '火山辣卷')
        .replace('黄金脆薯条盒', '薯条盒')
        .replace('黄金脆薯条', '薯条盒')
        .replace('冰镇盒装橙汁', '橙汁')
        .replace('现打冰爽可乐', '冰可乐')
        .replace('香脆中东炸克比', '炸克比')
        .replace('蜜糖巴斯布萨甜点', '巴斯布萨')
        .replace('香料扁豆热汤', '扁豆汤');

      const modTokens = [
        it.requiresGrill && !it.modifiers.includes('MOD_EXTRA_CRISPY') ? '烤' : '',
        ...it.modifiers.map((m) => MOD_BADGE_COMPACT[m] ?? ''),
      ].filter(Boolean);
      const modStr = Array.from(new Set(modTokens)).join('');

      const itemTxt = new Text({
        text: modStr ? `${cleanName}(${modStr})` : cleanName,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: singleOrder ? 14 : 12,
          fontWeight: '900',
          fill: it.fulfilled ? CRAFT_PALETTE.sage : CRAFT_PALETTE.espresso,
        },
      });
      const textX = singleOrder ? 50 : 42;
      itemTxt.position.set(textX, singleOrder ? y + 16 : y + 5);
      const maxLabelW = Math.max(40, bubbleW - textX - (it.fulfilled ? 28 : 12));
      if (itemTxt.width > maxLabelW) itemTxt.scale.set(maxLabelW / itemTxt.width);
      bubble.addChild(itemTxt);

      const ingIcons = this.getWrapIngredientIcons(it);
      if (ingIcons.length > 0) {
        const shown = ingIcons.slice(0, 5);
        if (singleOrder) {
          const availW = bubbleW - 22;
          const step = Math.min(30, Math.floor(availW / Math.max(1, shown.length)));
          const iconSize = Math.max(20, step - 3);
          const totalW = shown.length * step - (step - iconSize);
          const startX = Math.round((bubbleW - totalW) / 2 + iconSize / 2);
          shown.forEach((iconKey, kIdx) => {
            const iTex = this.atlases.getCraftSprite(iconKey);
            if (!iTex) return;
            const dotBg = new Graphics();
            dotBg
              .circle(startX + kIdx * step, y + 80, iconSize / 2 + 2)
              .fill({ color: CRAFT_PALETTE.linen })
              .stroke({ color: CRAFT_PALETTE.kraft, width: 1.1 });
            bubble.addChild(dotBg);
            const isp = new Sprite(iTex);
            isp.anchor.set(0.5);
            isp.position.set(startX + kIdx * step, y + 80);
            isp.width = iconSize;
            isp.height = iconSize;
            bubble.addChild(isp);
          });
        } else {
          const availW = Math.max(46, bubbleW - 50);
          const step = Math.min(22, Math.floor(availW / Math.max(1, shown.length)));
          const iconSize = Math.max(16, step - 2);
          shown.forEach((iconKey, kIdx) => {
            const iTex = this.atlases.getCraftSprite(iconKey);
            if (!iTex) return;
            const isp = new Sprite(iTex);
            isp.anchor.set(0.5);
            isp.position.set(42 + iconSize / 2 + kIdx * step, y + 38);
            isp.width = iconSize;
            isp.height = iconSize;
            bubble.addChild(isp);
          });
        }
      }
    });

    this.bubbleLayer.addChild(bubble);

    // V5.1 Golden Freshness Wax Seal badge tucked cleanly at bottom-right of matched bubble (zero patience-bar overlap!)
    if (freshBonusPct > 0) {
      const seal = new Container();
      seal.position.set(bubbleX + bubbleW - 22, bubbleY + bubbleH - 20);
      const sg = new Graphics();
      sg.circle(0, 0, 21).fill({ color: 0xb91c1c }).stroke({ color: 0xfde047, width: 2.5 });
      const stxt = new Text({
        text: `+${freshBonusPct}%`,
        style: { fontFamily: CRAFT_FONT, fontSize: 11, fontWeight: '900', fill: 0xfef08a },
      });
      stxt.anchor.set(0.5);
      seal.addChild(sg, stxt);
      this.bubbleLayer.addChild(seal);
    }
  }
}
