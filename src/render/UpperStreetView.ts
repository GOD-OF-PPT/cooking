import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import type { GameCatalog } from '@data/loader';
import { findMatchingCustomerSlots, isWrapMismatchedForAllCustomers } from '@sim/WrapAssembly';
import { WrapBit, type CustomerSlotState, type OrderItemSpec, type StageState } from '@sim/types';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftNineSlice,
  fitTextWidth,
} from '@ui/CraftComponents';
import { drawCraftIcon } from '@ui/CraftIcons';
import type { AtlasRegistry } from './AtlasRegistry';

export const UPPER_TOP_Y = 76;
export const UPPER_HEIGHT = 280;
export const UPPER_BOTTOM_Y = UPPER_TOP_Y + UPPER_HEIGHT; // 356

export interface UpperStreetCallbacks {
  onTapCustomerSlot: (slotIndex: number) => void;
  onBonkBeggar: (slotIndex: number) => void;
  onSwipeCoins: (coinId?: number) => void;
  onWhackThief: () => void;
  onCycleOldManDuty?: () => void;
  onTapHallGuardOldMan?: () => void;
}

const NPC_CHAR_KEY: Record<string, string> = {
  NPC_CUST_REGULAR: 'char_cust_regular',
  NPC_CUST_OFFICE: 'char_cust_office',
  NPC_CUST_VIP: 'char_cust_vip_lady',
  NPC_CUST_CRITIC: 'char_cust_critic',
  NPC_CUST_SULTAN: 'char_cust_sultan',
  NPC_CUST_BEGGAR: 'char_beggar',
};

/**
 * V7.2 Option A — Stop-Motion Brick-Framed Serving Window (`Y: 76..356`, 1:1 with `v7_option_a_appliance_bay.jpg`):
 * - Top Red-and-Cream Striped Woven Fabric Awning (`Y: 76..118`) + horizontal wooden clothespin crossbar (`Y: 118..126`)
 * - Row A (`Y: 126..212`): Compact horizontal crinkled kraft order tickets clipped by vertical wooden clothespins
 *   showing pure pictorial food icons + hand-drawn patience bar (ZERO inner white vector boxes!)
 * - Row B (`Y: 200..330`): Large 148px standing half-body needle-felted wool customers behind the thick wooden sill
 *   (ZERO chest nameplates!), plus left brick-pillar peeking Wool Thief (`char_thief`) & right Hall Guard Old Man
 * - Thick 3D wooden counter sill (`Y: 326..356`) with stacked antique brass coins & enlarged 52px swipe strip
 */
export class UpperStreetView {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly atlases: AtlasRegistry;
  private readonly callbacks: UpperStreetCallbacks;

  private readonly customerBodyLayer = new Container();
  private readonly fleeingBeggarBodyLayer = new Container();
  private readonly sillForegroundLayer = new Container();
  private readonly ticketLayer = new Container();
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
  private lastCoinPiles: StageState['coinPiles'] = [];
  private animClock = 0;
  private slotAnims: Array<{
    slotIdx: number;
    customerId: number;
    charSprite: Sprite;
    ticketNode: Container;
    baseX: number;
    baseY: number;
    baseScaleX: number;
    baseScaleY: number;
    fxSprite: Sprite | null;
    fxBaseY: number;
    expression: CustomerSlotState['expression'];
    phase: CustomerSlotState['phase'];
  }> = [];
  private readonly customerArriveAge = new Map<number, number>();

  constructor(
    catalog: GameCatalog,
    atlases: AtlasRegistry,
    callbacks: UpperStreetCallbacks,
  ) {
    this.catalog = catalog;
    this.atlases = atlases;
    this.callbacks = callbacks;
    void this.catalog;

    this.buildStaticBackdrop();
    this.buildSillForeground();
    this.view.addChild(
      this.customerBodyLayer,
      this.fleeingBeggarBodyLayer,
      this.thiefContainer,
      this.sillForegroundLayer,
      this.ticketLayer,
      this.patienceBarsLayer,
      this.matchHaloLayer,
      this.magnetOverlay,
      this.fleeingBeggarLayer,
      this.coinPulseLayer,
      this.thiefLinkLayer,
      this.coinLayer,
    );
    this.buildAwningValance();
    this.buildThiefWidget();
    this.bindPersistentHitLayers();
  }

  private buildStaticBackdrop(): void {
    const bgTex = this.atlases.getCraftBackdrop('bg_upper_street');
    if (bgTex) {
      const sp = new Sprite(bgTex);
      sp.anchor.set(0, 0);
      sp.position.set(0, UPPER_TOP_Y);
      sp.width = 750;
      sp.height = 258;
      this.view.addChild(sp);
    } else {
      const bg = new Graphics();
      bg.rect(0, UPPER_TOP_Y, 750, UPPER_HEIGHT).fill({ color: 0x3b271c });
      this.view.addChild(bg);
    }

    // Clip standing wool customers cleanly behind the wooden window sill (`Y = 328`)
    const bodyMask = new Graphics();
    bodyMask.rect(0, UPPER_TOP_Y, 750, 328 - UPPER_TOP_Y).fill({ color: 0xffffff });
    this.view.addChild(bodyMask);
    this.customerBodyLayer.mask = bodyMask;

    const beggarBodyMask = new Graphics();
    beggarBodyMask.rect(0, UPPER_TOP_Y, 750, 328 - UPPER_TOP_Y).fill({ color: 0xffffff });
    this.view.addChild(beggarBodyMask);
    this.fleeingBeggarBodyLayer.mask = beggarBodyMask;
  }

  /** Thick 3D wooden window sill ledge (`Y: 326..356`) tucked cleanly in front of customer waists */
  private buildSillForeground(): void {
    const g = new Graphics();
    // Subtle dark shadow cast under customer torsos onto top sill
    g.rect(0, 324, 750, 4).fill({ color: 0x160d08, alpha: 0.32 });
    // Top warm oak window sill plane catching golden tungsten light (`Y: 326..340`)
    g.rect(0, 326, 750, 14).fill({ color: 0xbd8d5a });
    g.rect(0, 327, 750, 3).fill({ color: 0xe3be91, alpha: 0.52 });
    // Thick dark-walnut front wood lip (`Y: 340..356`)
    g.rect(0, 340, 750, 16).fill({ color: 0x7b4f2b });
    for (let x = 22; x < 750; x += 34) {
      g.moveTo(x, 340).lineTo(x, 356).stroke({ color: 0x4b2f1c, width: 1.4, alpha: 0.48 });
    }
    g.moveTo(0, 340).lineTo(750, 340).stroke({ color: 0x4b2f1c, width: 1.6 });
    g.moveTo(0, 355).lineTo(750, 355).stroke({ color: 0x1f1108, width: 2.2 });
    this.sillForegroundLayer.addChild(g);
  }

  /** Red-and-Cream Striped Woven Fabric Awning (`Y: 76..118`) + horizontal wooden clothespin crossbar (`Y: 118..126`) */
  private buildAwningValance(): void {
    const awningLayer = new Container();
    const sh = new Graphics();
    sh.rect(0, UPPER_TOP_Y + 38, 750, 10).fill({ color: 0x160d08, alpha: 0.3 });
    awningLayer.addChild(sh);

    const awningTex =
      this.atlases.getCraftSprite('ui_awning_seamless') ??
      this.atlases.getCraftSprite('ui_awning_trim');
    if (awningTex) {
      const tileW = 150;
      for (let x = 0; x < 750; x += tileW) {
        const sp = new Sprite(awningTex);
        sp.anchor.set(0, 0);
        sp.position.set(x, UPPER_TOP_Y - 2);
        sp.width = tileW + 1;
        sp.height = 44;
        awningLayer.addChild(sp);
      }
    } else {
      const strip = new Graphics();
      const sw = 30;
      for (let i = 0; i < 25; i++) {
        strip.rect(i * sw, UPPER_TOP_Y, sw, 38).fill({ color: i % 2 === 0 ? 0xb5483a : 0xf4ece0 });
      }
      awningLayer.addChild(strip);
    }

    // Horizontal dark-walnut clothespin crossbar (`Y: 118..126`) spanning between the terracotta brick pillars
    const rail = new Graphics();
    rail.rect(42, UPPER_TOP_Y + 42, 666, 8).fill({ color: 0x4a2e1a }).stroke({ color: 0x211209, width: 1.4 });
    rail.rect(44, UPPER_TOP_Y + 43, 662, 2.2).fill({ color: 0x9c6e42, alpha: 0.65 });
    awningLayer.addChild(rail);

    const idx = this.view.getChildIndex(this.ticketLayer);
    this.view.addChildAt(awningLayer, idx);
  }

  private bindPersistentHitLayers(): void {
    // 1. Customer window hit layer (Fleeing Beggar first, then customer/ticket slot)
    const hit = new Container();
    const hitFill = new Graphics();
    hitFill.rect(0, UPPER_TOP_Y + 24, 750, 224).fill({ color: 0xffffff, alpha: 0.001 });
    hit.addChild(hitFill);
    hit.hitArea = new Rectangle(0, UPPER_TOP_Y + 24, 750, 224);
    hit.eventMode = 'static';
    hit.cursor = 'pointer';
    hit.on('pointerdown', (ev) => {
      const local = this.view.toLocal(ev.global);
      for (let i = 0; i < this.lastCustomersSnapshot.length; i++) {
        const cust = this.lastCustomersSnapshot[i];
        if (!cust || cust.phase !== 'BEGGAR_FLEEING') continue;
        const bx = Math.round(54 + cust.lateralX * 642);
        if (Math.abs(local.x - bx) <= 72 && local.y >= UPPER_TOP_Y + 40 && local.y <= 336) {
          this.callbacks.onBonkBeggar(i);
          return;
        }
      }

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

    // 2. Unified Full-Width Wooden Sill Coin Tap + Horizontal Sweep Recognizer (`Y: 296..362`)
    // Single tap on/near any coin stack reliably collects that stack (100% hit!); horizontal drag >= 22px sweeps ALL stacks for combo!
    this.coinLayer.eventMode = 'none';
    const swipeHit = new Container();
    const swipeFill = new Graphics();
    swipeFill.rect(0, 296, 750, 66).fill({ color: 0xffffff, alpha: 0.001 });
    swipeHit.addChild(swipeFill);
    swipeHit.hitArea = new Rectangle(0, 296, 750, 66);
    swipeHit.eventMode = 'static';
    swipeHit.cursor = 'pointer';
    let sillDownLocal: { x: number; y: number } | null = null;
    let sillSwept = false;
    swipeHit.on('pointerdown', (ev) => {
      if (this.lastCoinPiles.length === 0) return;
      sillDownLocal = this.view.toLocal(ev.global);
      sillSwept = false;
    });
    swipeHit.on('pointermove', (ev) => {
      if (this.lastCoinPiles.length === 0) return;
      if (sillDownLocal !== null && !sillSwept) {
        const local = this.view.toLocal(ev.global);
        if (Math.abs(local.x - sillDownLocal.x) >= 22) {
          sillSwept = true;
          this.callbacks.onSwipeCoins();
        }
      } else if (sillDownLocal === null && ev.buttons > 0) {
        this.callbacks.onSwipeCoins();
      }
    });
    const finishSillTap = () => {
      if (!sillSwept && sillDownLocal !== null && this.lastCoinPiles.length > 0) {
        // Tapping the combo-sweep ribbon on the bottom front lip (`Y >= 338`) sweeps all piles!
        if (this.lastCoinPiles.length >= 2 && sillDownLocal.y >= 338 && Math.abs(sillDownLocal.x - 375) <= 110) {
          this.callbacks.onSwipeCoins();
        } else {
          let nearestId: number | undefined;
          let nearestDist = 96;
          for (const pile of this.lastCoinPiles) {
            const cx = Math.round(92 + pile.xRatio * 566);
            const dist = Math.abs(sillDownLocal.x - cx);
            if (dist < nearestDist) {
              nearestDist = dist;
              nearestId = pile.id;
            }
          }
          this.callbacks.onSwipeCoins(nearestId);
        }
      }
      sillDownLocal = null;
      sillSwept = false;
    };
    swipeHit.on('pointerup', finishSillTap);
    swipeHit.on('pointerupoutside', finishSillTap);
    // Place ABOVE coinLayer so zero child sprites swallow or fight sill taps/swipes!
    this.view.addChild(swipeHit);
  }

  /**
   * Left Brick-Pillar Peeking Wool Thief (`char_thief`) — matching `v7_option_a_appliance_bay.jpg` 1:1!
   * Zero bulky white UI card: the actual needle-felted striped burglar leans out from the brick pillar toward the coins!
   */
  private buildThiefWidget(): void {
    this.thiefContainer.position.set(86, 336);
    this.thiefContainer.visible = false;
    this.thiefContainer.eventMode = 'static';
    this.thiefContainer.cursor = 'pointer';
    this.thiefContainer.hitArea = new Rectangle(-60, -148, 128, 152);
    this.thiefContainer.on('pointerdown', (ev) => {
      ev.stopPropagation();
      this.callbacks.onWhackThief();
    });

    const thiefTex =
      this.atlases.getCraftSprite('char_thief') ?? this.atlases.getCraftSprite('portrait_thief');
    if (thiefTex) {
      const sp = new Sprite(thiefTex);
      sp.anchor.set(0.5, 0.88);
      const ratio = thiefTex.width / Math.max(1, thiefTex.height);
      sp.height = 140;
      sp.width = Math.round(140 * ratio);
      sp.position.set(0, 4);
      this.thiefContainer.addChild(sp);
    }

    // Compact tilted kraft hangtag above thief's black knit beanie (`拍小偷 ×3`)
    const tagBox = new Container();
    tagBox.position.set(6, -130);
    tagBox.rotation = -0.06;
    const tagTex = this.atlases.getCraftSprite('ui_tag_refill');
    if (tagTex) {
      const tsp = new Sprite(tagTex);
      tsp.anchor.set(0.5);
      tsp.width = 96;
      tsp.height = 40;
      tagBox.addChild(tsp);
    } else {
      const bg = new Graphics();
      bg.roundRect(-44, -16, 88, 32, 6).fill({ color: CRAFT_PALETTE.kraft }).stroke({ color: 0xb91c1c, width: 2 });
      tagBox.addChild(bg);
    }
    this.thiefHpText = new Text({
      text: '拍小偷 ×3',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 13,
        fontWeight: '900',
        fill: 0x991b1b,
      },
    });
    this.thiefHpText.anchor.set(0.5);
    this.thiefHpText.position.set(4, 0);
    fitTextWidth(this.thiefHpText, 76);
    tagBox.addChild(this.thiefHpText);
    this.thiefContainer.addChild(tagBox, this.thiefRing);
  }

  public getCustomerSlotBounds(
    slotCount: number,
    slotIndex: number,
  ): { x: number; y: number; w: number; h: number } {
    const count = Math.max(1, slotCount);
    const padX = 52;
    const gap = 10;
    const cardW = Math.floor((750 - padX * 2 - gap * (count - 1)) / count);
    const x = padX + slotIndex * (cardW + gap);
    return { x, y: 124, w: cardW, h: 204 };
  }

  public getCustomerCardCenter(slotCount: number, slotIndex: number): { x: number; y: number } {
    const b = this.getCustomerSlotBounds(slotCount, slotIndex);
    return { x: b.x + b.w / 2, y: 244 };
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
      .roundRect(b.x, b.y, b.w, b.h, 14)
      .fill({ color: 0xfde047, alpha: 0.14 })
      .stroke({ color: 0xfde047, width: 3.5 });
  }

  public sync(state: StageState, dt = 0.016): void {
    this.animClock += dt;
    this.lastCustomersSnapshot = state.customers;
    this.lastCoinPiles = state.coinPiles;

    // 1. Left-Pillar Peeking Wool Thief + animated dashed steal-reach line to sill coins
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
      this.thiefContainer.x = 84 + Math.sin(this.animClock * 7) * 5 + recoilX;
      this.thiefContainer.y = 336 + Math.sin(this.animClock * 11) * 2 + recoilY;
      this.thiefContainer.rotation = this.thiefShakeTimer > 0 ? Math.sin(this.animClock * 70) * 0.14 : 0;

      this.thiefHpText.text = `拍小偷 ×${state.thief.hp}`;
      fitTextWidth(this.thiefHpText, 76);

      this.thiefRing.clear();
      const ratio = Math.max(0, Math.min(1, state.thief.stealTimer / 5.2));
      this.thiefRing.roundRect(-36, -106, 72, 7, 3.5).fill({ color: 0x2b1708, alpha: 0.8 });
      this.thiefRing
        .roundRect(-35, -105, Math.max(4, 70 * ratio), 5, 2.5)
        .fill({ color: ratio > 0.35 ? 0xf59e0b : 0xef4444 });

      const targetPile =
        state.coinPiles.find((p) => p.id === state.thief.targetCoinId) ?? state.coinPiles[0];
      if (targetPile) {
        const sx = this.thiefContainer.x + 38;
        const sy = 312;
        const tx = Math.round(92 + targetPile.xRatio * 566);
        const ty = 332;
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
          this.thiefLinkLayer.moveTo(x1, y1).lineTo(x2, y2).stroke({ color: 0xb91c1c, width: 4.5, alpha: 0.9 });
          this.thiefLinkLayer.moveTo(x1, y1).lineTo(x2, y2).stroke({ color: 0xfde047, width: 2, alpha: 0.95 });
        }
        const dangerPulse = 0.45 + 0.55 * Math.abs(Math.sin(this.animClock * 11));
        this.thiefLinkLayer
          .circle(tx, ty, 28 + dangerPulse * 6)
          .fill({ color: 0xb91c1c, alpha: 0.2 * dangerPulse })
          .stroke({ color: 0xef4444, width: 3, alpha: dangerPulse });
      }
    } else {
      this.thiefLastHp = -1;
      this.thiefShakeTimer = 0;
      this.thiefContainer.rotation = 0;
    }

    const slotCount = state.customers.length;

    // 2. Subtle warm golden glow on matching hanging kraft order tickets when ready wrap is held
    const activeWrap =
      state.workbench.activeWrap ??
      state.workbench.stagingSlots[0] ??
      state.workbench.stagingSlots[1];
    const match = findMatchingCustomerSlots(state.customers, activeWrap);

    this.matchHaloLayer.clear();
    if (activeWrap && activeWrap.rolled && !activeWrap.burned) {
      const pulse = 0.6 + 0.4 * Math.sin(this.animClock * 8);
      for (const sIdx of match.exactSlots) {
        const cust = state.customers[sIdx];
        if (!cust || cust.phase !== 'WAITING') continue;
        const b = this.getCustomerSlotBounds(slotCount, sIdx);
        const ticketW = Math.min(176, b.w - 8);
        const ticketX = b.x + Math.round((b.w - ticketW) / 2);
        const isPrimary = sIdx === match.bestServeSlot;
        this.matchHaloLayer
          .roundRect(ticketX - 3, 117, ticketW + 6, 84, 8)
          .stroke({
            color: 0xf5c542,
            width: isPrimary ? 3.8 : 2.5,
            alpha: isPrimary ? pulse : 0.55,
          });
      }
    }

    // 3. Hand-drawn espresso-outlined patience bars cleanly INSET inside each hanging kraft slip (`9px` above paper bottom!)
    this.patienceBarsLayer.clear();
    for (let i = 0; i < slotCount; i++) {
      const cust = state.customers[i];
      if (!cust || cust.phase === 'BEGGAR_FLEEING') continue;
      const b = this.getCustomerSlotBounds(slotCount, i);
      const ticketW = Math.min(176, b.w - 8);
      const ticketX = b.x + Math.round((b.w - ticketW) / 2);
      const barX = ticketX + 12;
      const barY = 188;
      const barW = ticketW - 24;
      const ratio = Math.max(0, Math.min(1, cust.patience / Math.max(1, cust.maxPatience)));
      const barColor =
        cust.patienceFreezeTimer > 0
          ? 0xec4899
          : ratio > 0.5
            ? 0x5d7a4f
            : ratio > 0.2
              ? 0xc98b2c
              : 0xb91c1c;

      this.patienceBarsLayer
        .roundRect(barX, barY, barW, 8, 4)
        .fill({ color: 0xf7ecd7, alpha: 0.94 })
        .stroke({ color: 0x4b2f1c, width: 1.4 });
      this.patienceBarsLayer
        .roundRect(barX + 1.5, barY + 1.5, Math.max(4, (barW - 3) * ratio), 5, 2.5)
        .fill({ color: barColor });
      // V8 L3.2: Subtle 60% Green-Bar Speed Tip threshold tick (with gleaming star pip for NPC_CUST_OFFICE in green zone!)
      const tickX = barX + Math.round(barW * 0.6);
      this.patienceBarsLayer
        .moveTo(tickX, barY + 0.5)
        .lineTo(tickX, barY + 7.5)
        .stroke({ color: 0x4b2f1c, width: 1.2, alpha: 0.72 });
      if (cust.npcId === 'NPC_CUST_OFFICE' && ratio >= 0.6) {
        this.patienceBarsLayer
          .circle(barX + barW - 4, barY + 4, 3.2)
          .fill({ color: 0xfde047 })
          .stroke({ color: 0x4b2f1c, width: 0.9 });
      }
    }

    // 4. Live 60FPS wool customer spring arrival, gentle breathing & subtle hanging ticket breeze sway!
    for (const anim of this.slotAnims) {
      if (anim.charSprite.destroyed) continue;
      const t = this.animClock;
      const prevAge = this.customerArriveAge.get(anim.customerId) ?? 0;
      const arriveAge = Math.min(1, prevAge + dt);
      this.customerArriveAge.set(anim.customerId, arriveAge);

      let arriveDropY = 0;
      let arriveScale = 1;
      if (arriveAge < 0.3) {
        const p = arriveAge / 0.3;
        const c1 = 1.6;
        const easeBack = 1 + (c1 + 1) * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
        arriveDropY = (1 - easeBack) * 58;
        arriveScale = 0.88 + 0.12 * Math.min(1.06, easeBack);
      }

      if (anim.expression === 'ANGRY') {
        anim.charSprite.x = anim.baseX + Math.sin(t * 28 + anim.slotIdx) * 2.4;
        anim.charSprite.y = anim.baseY + arriveDropY - Math.abs(Math.sin(t * 14)) * 4;
        anim.charSprite.scale.set(anim.baseScaleX * arriveScale, anim.baseScaleY * arriveScale);
      } else if (anim.expression === 'HEART_EYES' || anim.expression === 'CHEW') {
        const bounce = Math.abs(Math.sin(t * 9 + anim.slotIdx)) * 6;
        anim.charSprite.x = anim.baseX;
        anim.charSprite.y = anim.baseY + arriveDropY - bounce;
        anim.charSprite.scale.set(anim.baseScaleX * 1.03 * arriveScale, anim.baseScaleY * 1.03 * arriveScale);
      } else {
        const breath = Math.sin(t * 3.0 + anim.slotIdx * 1.7);
        anim.charSprite.x = anim.baseX;
        anim.charSprite.y = anim.baseY + arriveDropY - breath * 1.6;
        anim.charSprite.scale.set(
          anim.baseScaleX * (1 - breath * 0.014) * arriveScale,
          anim.baseScaleY * (1 + breath * 0.018) * arriveScale,
        );
      }
      if (!anim.ticketNode.destroyed) {
        const swayBase = (anim.slotIdx % 2 === 0 ? -1 : 1) * 0.014;
        const swayArrive = arriveAge < 0.45 ? Math.sin(arriveAge * 16) * 0.06 * (1 - arriveAge / 0.45) : 0;
        anim.ticketNode.rotation = swayBase + Math.sin(t * 1.8 + anim.slotIdx * 1.3) * 0.012 + swayArrive;
      }
      if (anim.fxSprite && !anim.fxSprite.destroyed) {
        anim.fxSprite.y = anim.fxBaseY + arriveDropY - Math.sin(t * 7 + anim.slotIdx) * 4;
        anim.fxSprite.rotation = Math.sin(t * 6 + anim.slotIdx) * 0.1;
      }
    }

    // 5. Roaming lateral dine-and-dash Beggar
    this.renderFleeingBeggars(state);

    // 6. Gentle golden breathing rings under uncollected sill coins (stronger urgency pulse at closing <= 10s!)
    this.coinPulseLayer.clear();
    if (state.coinPiles.length > 0) {
      const isUrgent = state.remainingSec <= 10 && state.mode !== 'endless';
      const pulse = 0.4 + 0.6 * Math.abs(Math.sin(this.animClock * (isUrgent ? 12 : 4.5)));
      for (const pile of state.coinPiles) {
        const cx = Math.round(92 + pile.xRatio * 566);
        this.coinPulseLayer
          .circle(cx, 330, (isUrgent ? 28 : 24) + pulse * (isUrgent ? 5 : 3))
          .fill({ color: 0xfde047, alpha: (isUrgent ? 0.24 : 0.14) * pulse })
          .stroke({ color: 0xf59e0b, width: isUrgent ? 2.8 : 1.8, alpha: (isUrgent ? 1 : 0.72) * pulse });
      }
    }

    const wantsHallGuardSnack =
      state.oldManDuty === 'HALL_GUARD' &&
      (Boolean(
        state.workbench.activeWrap &&
          isWrapMismatchedForAllCustomers(state.customers, state.workbench.activeWrap),
      ) ||
        Boolean(state.workbench.stagingSlots.some((s) => s?.burned)));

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
      `#${state.coinPiles.map((p) => `${p.id}:${p.amount}`).join(',')}:${state.collectedGold > 0 ? 1 : 0}` +
      `@${match.bestServeSlot ?? -1}:${activeWrap?.packaged ? 1 : 0}:${activeWrap?.freshCount ?? 0}` +
      `&guard:${state.oldManDuty === 'HALL_GUARD' ? 1 : 0}:${wantsHallGuardSnack ? 1 : 0}:${state.oldManSleeping ? 1 : 0}`;

    if (digest === this.lastRenderDigest) return;
    this.lastRenderDigest = digest;

    this.customerBodyLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    this.ticketLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    this.coinLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    this.slotAnims = [];

    // Hall Guard Old Man peeking at right sill corner (`state.oldManDuty === 'HALL_GUARD'`) — tap to cycle post!
    if (state.oldManDuty === 'HALL_GUARD') {
      const guardWrap = new Container();
      guardWrap.position.set(688, 344);
      guardWrap.eventMode = 'static';
      guardWrap.cursor = 'pointer';
      guardWrap.hitArea = new Rectangle(-56, -138, 112, 140);
      guardWrap.on('pointerdown', (ev) => {
        ev.stopPropagation();
        (this.callbacks.onTapHallGuardOldMan ?? this.callbacks.onCycleOldManDuty)?.();
      });
      const omTex =
        this.atlases.getCraftSprite('char_oldman_idle') ?? this.atlases.getCraftSprite('char_oldman');
      if (omTex) {
        const gsp = new Sprite(omTex);
        gsp.anchor.set(0.5, 0.86);
        gsp.height = 132;
        gsp.width = Math.round((132 * omTex.width) / Math.max(1, omTex.height));
        if (state.oldManSleeping) {
          gsp.rotation = -0.11;
          gsp.tint = 0xe8d9c8;
        }
        guardWrap.addChild(gsp);
      }
      this.customerBodyLayer.addChild(guardWrap);

      // Stitched cream-linen `驻守防盗` / `睡着·拍醒!` / `喂我吃!` plaque pinned right above Old Man's shoulder
      const guardSleeping = state.oldManSleeping;
      const pinW = guardSleeping || wantsHallGuardSnack ? 88 : 78;
      const pin = new Container();
      pin.position.set(750 - pinW - 14, 224);
      pin.eventMode = 'static';
      pin.cursor = 'pointer';
      pin.on('pointerdown', (ev) => {
        ev.stopPropagation();
        (this.callbacks.onTapHallGuardOldMan ?? this.callbacks.onCycleOldManDuty)?.();
      });
      const slice = createCraftNineSlice('ui_btn_linen', pinW, 30, 0.24);
      if (slice) {
        if (wantsHallGuardSnack) slice.tint = 0xffd996;
        else if (guardSleeping) slice.tint = 0xffc8bd;
        pin.addChild(slice);
      } else {
        const bg = new Graphics();
        bg.roundRect(0, 0, pinW, 30, 7)
          .fill({ color: wantsHallGuardSnack ? 0xffd996 : guardSleeping ? 0xfecaca : CRAFT_PALETTE.linen })
          .stroke({ color: guardSleeping ? 0x991b1b : CRAFT_PALETTE.espresso, width: 1.6 });
        pin.addChild(bg);
      }
      const bTxt = new Text({
        text:
          wantsHallGuardSnack && guardSleeping
            ? '喂饼惊醒!'
            : wantsHallGuardSnack
              ? '喂我吃!'
              : guardSleeping
                ? '睡着·拍醒!'
                : '驻守防盗',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 12,
          fontWeight: '900',
          fill: wantsHallGuardSnack || guardSleeping ? 0x8b1e16 : CRAFT_PALETTE.espresso,
        },
      });
      bTxt.anchor.set(0.5);
      bTxt.position.set(pinW / 2, 15);
      fitTextWidth(bTxt, pinW - 12);
      pin.addChild(bTxt);
      this.ticketLayer.addChild(pin);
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
      this.renderCustomerAndClothespinTicket(cust, slotCount, isGoldenTarget, freshBonusPct);
    }

    // Stacked brass coins (`prop_coins`) resting physically on the top wooden sill (`Y: 330`)
    // Pure visual layer — ALL sill taps & horizontal combo sweeps are cleanly handled by unified `swipeHit` above!
    const coinTex = this.atlases.getCraftSprite('prop_coins');
    state.coinPiles.forEach((pile, pIdx) => {
      const cx = Math.round(92 + pile.xRatio * 566);
      const cy = 330;
      const pNode = new Container();
      pNode.position.set(cx, cy);
      pNode.eventMode = 'none';

      const sh = new Graphics();
      sh.ellipse(0, 8, 22, 6).fill({ color: 0x160d08, alpha: 0.36 });
      pNode.addChild(sh);

      if (coinTex) {
        const sp = new Sprite(coinTex);
        sp.anchor.set(0.5);
        sp.width = 48;
        sp.height = 48;
        sp.position.set(0, -5);
        pNode.addChild(sp);
      }

      const amt = new Text({
        text: `+${pile.amount}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 13,
          fontWeight: '900',
          fill: 0xfef3c7,
          stroke: { color: 0x2b1708, width: 3.2 },
        },
      });
      amt.anchor.set(0.5);
      amt.position.set(0, -25);
      pNode.addChild(amt);

      // Gentle first-time cue above the first uncollected coin pile until the player collects their first gold!
      if (state.collectedGold === 0 && pIdx === 0) {
        const cueBg = new Graphics();
        cueBg
          .roundRect(-38, -56, 76, 22, 6)
          .fill({ color: 0xfae7b8 })
          .stroke({ color: 0x8f5b28, width: 1.4 });
        const cueTxt = new Text({
          text: '点收金币!',
          style: { fontFamily: CRAFT_FONT, fontSize: 12, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
        });
        cueTxt.anchor.set(0.5);
        cueTxt.position.set(0, -45);
        pNode.addChild(cueBg, cueTxt);
      }
      this.coinLayer.addChild(pNode);
    });

    // V8.2 Combo Coin-Sweep Ribbon nested cleanly on the LOWER front walnut sill lip (`Y = 348`) so it NEVER blocks `+54` above coins!
    if (state.coinPiles.length >= 2) {
      const n = state.coinPiles.length;
      const isCrit = n >= 3;
      const badge = new Container();
      badge.position.set(375, 348);
      badge.eventMode = 'none';
      const bw = isCrit ? 174 : 146;
      const bg = new Graphics();
      bg.roundRect(-bw / 2, -11, bw, 22, 7)
        .fill({ color: isCrit ? 0xb45309 : 0xfae7b8, alpha: 0.96 })
        .stroke({ color: isCrit ? 0xfde047 : 0x5c3a1e, width: 1.6 });
      const bTxt = new Text({
        text: isCrit ? `横划连收×${n} 暴击+25%!` : `横划连收×${n} +10%!`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 12,
          fontWeight: '900',
          fill: isCrit ? 0xfef9c3 : CRAFT_PALETTE.espresso,
        },
      });
      bTxt.anchor.set(0.5);
      fitTextWidth(bTxt, bw - 12);
      badge.addChild(bg, bTxt);
      this.coinLayer.addChild(badge);
    }
  }

  private renderFleeingBeggars(state: StageState): void {
    this.fleeingBeggarBodyLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.fleeingBeggarLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    for (const cust of state.customers) {
      if (!cust || cust.phase !== 'BEGGAR_FLEEING') continue;
      const bx = Math.round(54 + cust.lateralX * 642);
      const hop = Math.abs(Math.sin(this.animClock * 18)) * 9;
      const goingLeft = cust.exitX < 0.5;

      const bTex = this.atlases.getCraftSprite('char_beggar') ?? this.atlases.getCraftSprite('char_oldman');
      if (bTex) {
        const sp = new Sprite(bTex);
        sp.anchor.set(0.5, 0.85);
        const ratio = bTex.width / Math.max(1, bTex.height);
        sp.height = 142;
        sp.width = Math.round(142 * ratio);
        if (goingLeft) sp.scale.x *= -1;
        sp.position.set(bx, 344 - hop);
        this.fleeingBeggarBodyLayer.addChild(sp);
      }

      // Compact tilted kraft tag above fleeing beggar
      const node = new Container();
      node.position.set(bx, 188 - hop);
      const tagTex = this.atlases.getCraftSprite('ui_tag_refill');
      if (tagTex) {
        const tsp = new Sprite(tagTex);
        tsp.anchor.set(0.5);
        tsp.width = 104;
        tsp.height = 40;
        node.addChild(tsp);
      } else {
        const pill = new Graphics();
        pill.roundRect(-48, -16, 96, 32, 7).fill({ color: 0xfacc15 }).stroke({ color: 0xb91c1c, width: 2 });
        node.addChild(pill);
      }

      const txt = new Text({
        text: `敲头 ${cust.bonksDone}/${cust.bonksNeeded}`,
        style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '900', fill: 0x991b1b },
      });
      txt.anchor.set(0.5);
      txt.position.set(4, 0);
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
      default: {
        const hasVegOrFries =
          (item.requiredBitmask & (WrapBit.PICKLE | WrapBit.TOMATO_ONION | WrapBit.FRIES)) !== 0;
        return hasVegOrFries ? 'food_wrap_sleeved' : 'food_wrap_meat_sleeved';
      }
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

  /**
   * 1:1 with `v7_option_a_appliance_bay.jpg`:
   * - Top (`Y: 128..214`): Horizontal crinkled kraft paper slip clipped to the wooden rod by a balsa clothespin,
   *   displaying pure pictorial order icons & hand-drawn patience bar (ZERO inner white boxes!)
   * - Bottom (`Y: 204..328`): Large 148px needle-felted wool customer standing behind the wooden sill (ZERO chest nameplate!)
   */
  private renderCustomerAndClothespinTicket(
    cust: CustomerSlotState,
    slotCount: number,
    isGoldenTarget: boolean,
    freshBonusPct = 0,
  ): void {
    const b = this.getCustomerSlotBounds(slotCount, cust.slotIndex);
    const centerX = Math.round(b.x + b.w / 2);

    // 1. Standing Half-Body Needle-Felted Wool Character — guarantee distinct characters across left/center/right slots (ZERO 3-clone windows!)
    const regularPool = ['char_cust_regular', 'char_cust_office', 'char_cust_vip_lady'] as const;
    const charKey =
      cust.npcId === 'NPC_CUST_REGULAR'
        ? regularPool[(cust.slotIndex + Math.floor(cust.customerId / 3)) % regularPool.length]!
        : (NPC_CHAR_KEY[cust.npcId] ?? 'char_cust_regular');
    const cTex = this.atlases.getCraftSprite(charKey);
    let charSp: Sprite | null = null;
    if (cTex) {
      const sp = new Sprite(cTex);
      sp.anchor.set(0.5, 0.85);
      const ratio = cTex.width / Math.max(1, cTex.height);
      sp.height = 144;
      sp.width = Math.round(144 * ratio);
      sp.position.set(centerX, 350);
      this.customerBodyLayer.addChild(sp);
      charSp = sp;
    }

    // Needle-felted Mood VFX floating cleanly beside the customer's cheek (`Y=256`, 100% below order ticket!)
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
        const fDim = fxKey === 'fx_felt_star_burst' ? 36 : 32;
        const fr = fTex.width / Math.max(1, fTex.height);
        fsp.height = fDim;
        fsp.width = Math.round(fDim * fr);
        fsp.position.set(centerX + 48, 256);
        this.ticketLayer.addChild(fsp);
        fxSprite = fsp;
      }
    }
    // 2. Authentic Hand-Cut Crinkled Kraft Order Paper Slip clipped to the wooden rod (`Y: 118..200`, 18px above hair!)
    const ticketW = Math.min(176, b.w - 8);
    const ticketH = 82;
    const ticketY = 118;

    // Pivot right at top-center clothespin grip so the paper slip gently swings in the breeze!
    const ticket = new Container();
    ticket.position.set(centerX, ticketY);

    const sh = new Graphics();
    sh.roundRect(-ticketW / 2 + 3, 5, ticketW, ticketH, 4).fill({ color: 0x160d08, alpha: 0.34 });
    ticket.addChild(sh);

    const paperFill = isGoldenTarget
      ? 0xf7e6be
      : cust.expression === 'ANGRY'
        ? 0xf5d4c9
        : cust.isSultan
          ? 0xf7e2ae
          : 0xe6cea4;
    const kBg = new Graphics();
    kBg
      .roundRect(-ticketW / 2, 0, ticketW, ticketH, 4)
      .fill({ color: paperFill })
      .stroke({ color: 0x8f6b43, width: 1.5 });
    // Subtle warm kraft paper fold/crease texture bands (handcrafted paper, zero pill oval!)
    kBg.rect(-ticketW / 2 + 3, 3, ticketW - 6, 14).fill({ color: 0xf7e7c8, alpha: 0.42 });
    kBg
      .moveTo(-ticketW / 2 + 6, 26)
      .lineTo(ticketW / 2 - 6, 22)
      .stroke({ color: 0xb69568, width: 1, alpha: 0.35 });
    kBg
      .moveTo(-ticketW / 2 + 8, 66)
      .lineTo(ticketW / 2 - 8, 68)
      .stroke({ color: 0xb69568, width: 1, alpha: 0.3 });
    ticket.addChild(kBg);

    // Tactile vertical balsa-wood clothespin with brass wire spring clipped across the wooden rod (`Y: -12..14`)
    const pin = new Graphics();
    pin.roundRect(-6, -12, 12, 27, 2.5)
      .fill({ color: 0xd6ab76 })
      .stroke({ color: 0x5c3a1e, width: 1.3 });
    pin.moveTo(-5, 1).lineTo(5, 1).stroke({ color: 0x5c3a1e, width: 1.4 });
    pin.rect(-1.2, -10, 2.4, 23).fill({ color: 0x9c6e3c, alpha: 0.45 });
    ticket.addChild(pin);

    // 3. Balanced Centered Pictorial Order Layout (ZERO 70%-blank dead space!)
    const items = cust.items;
    if (items.length === 1) {
      const it = items[0]!;
      const ingIcons = this.getWrapIngredientIcons(it);
      if (it.kind === 'wrap' && ingIcons.length > 0) {
        const recipe = this.catalog.recipeById.get(it.recipeId);
        const shortName = (recipe?.name_cn ?? '烤肉卷')
          .replace('经典纯肉沙威玛', '纯肉卷')
          .replace('传统黄瓜白酱沙威玛', '黄瓜白酱')
          .replace('薯条满载沙威玛', '薯条卷')
          .replace('石榴糖浆风味卷', '石榴卷')
          .replace('焦香压烤卷', '压烤卷')
          .replace('鲜切番茄洋葱融合卷', '鲜蔬卷')
          .replace('熔岩拉丝芝士豪华卷', '芝士卷')
          .replace('火山哈里萨爆辣卷', '火山辣卷');

        const wTex =
          this.atlases.getCraftSprite(this.getOrderSpriteKey(it)) ??
          this.atlases.getCraftSprite('food_wrap_sleeved');
        if (wTex) {
          const wsp = new Sprite(wTex);
          wsp.anchor.set(0.5);
          wsp.width = 46;
          wsp.height = 46;
          wsp.position.set(-ticketW / 2 + 34, 37);
          if (it.fulfilled) wsp.alpha = 0.45;
          ticket.addChild(wsp);
        }
        this.drawWrapModifierStamp(ticket, it, -ticketW / 2 + 34, 37);

        // Crisp hand-inked dish title on top-right + centered row of filling icons right underneath!
        const rightAreaLeft = -ticketW / 2 + 62;
        const rightAreaW = ticketW - 72;
        const rightCenterX = rightAreaLeft + rightAreaW / 2;

        const nameTxt = new Text({
          text: shortName,
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: 13.5,
            fontWeight: '900',
            fill: it.fulfilled ? CRAFT_PALETTE.sage : CRAFT_PALETTE.espresso,
          },
        });
        nameTxt.anchor.set(0.5);
        nameTxt.position.set(rightCenterX, 20);
        fitTextWidth(nameTxt, rightAreaW - 4);
        ticket.addChild(nameTxt);

        const shown = ingIcons.slice(0, 4);
        const step = Math.min(28, Math.floor(rightAreaW / Math.max(1, shown.length)));
        const iDim = Math.max(22, Math.min(27, step + 2));
        const totalRowW = (shown.length - 1) * step;
        const rowStartX = rightCenterX - totalRowW / 2;
        shown.forEach((ik, idx) => {
          const iTex = this.atlases.getCraftSprite(ik);
          if (!iTex) return;
          const isp = new Sprite(iTex);
          isp.anchor.set(0.5);
          isp.width = iDim;
          isp.height = iDim;
          isp.position.set(rowStartX + idx * step, 45);
          if (it.fulfilled) isp.alpha = 0.45;
          ticket.addChild(isp);
        });
      } else {
        const tex =
          this.atlases.getCraftSprite(this.getOrderSpriteKey(it)) ??
          this.atlases.getCraftSprite('food_wrap_sleeved');
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5);
          sp.width = 50;
          sp.height = 50;
          sp.position.set(0, 40);
          if (it.fulfilled) sp.alpha = 0.45;
          ticket.addChild(sp);
        }
      }
      if (it.fulfilled) {
        const chk = new Graphics();
        drawCraftIcon(chk, 'check', ticketW / 2 - 20, 38, 20, CRAFT_PALETTE.sage);
        ticket.addChild(chk);
      }
    } else {
      const shownItems = items.slice(0, 3);
      const pad = 12;
      const cellW = Math.floor((ticketW - pad * 2) / shownItems.length);
      const iconDim = shownItems.length >= 3 ? 38 : 46;

      shownItems.forEach((it, idx) => {
        const ix = -ticketW / 2 + pad + idx * cellW + Math.round(cellW / 2);
        const iy = 38;
        const tex =
          this.atlases.getCraftSprite(this.getOrderSpriteKey(it)) ??
          this.atlases.getCraftSprite('food_wrap_sleeved');
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5);
          sp.width = iconDim;
          sp.height = iconDim;
          sp.position.set(ix, iy);
          if (it.fulfilled) sp.alpha = 0.4;
          ticket.addChild(sp);
        }
        if (it.kind === 'wrap') {
          this.drawWrapModifierStamp(ticket, it, ix, iy);
          const ings = this.getWrapIngredientIcons(it).filter((k) => k !== 'food_meat').slice(0, 3);
          ings.forEach((ik, kIdx) => {
            const iTex = this.atlases.getCraftSprite(ik);
            if (!iTex) return;
            const isp = new Sprite(iTex);
            isp.anchor.set(0.5);
            isp.width = 16;
            isp.height = 16;
            isp.position.set(ix - 14 + kIdx * 14, iy + 22);
            if (it.fulfilled) isp.alpha = 0.4;
            ticket.addChild(isp);
          });
        }
        if (it.fulfilled) {
          const chk = new Graphics();
          drawCraftIcon(chk, 'check', ix + 12, iy - 10, 16, CRAFT_PALETTE.sage);
          ticket.addChild(chk);
        }
      });
    }

    this.ticketLayer.addChild(ticket);

    if (charSp) {
      this.slotAnims.push({
        slotIdx: cust.slotIndex,
        customerId: cust.customerId,
        charSprite: charSp,
        ticketNode: ticket,
        baseX: charSp.x,
        baseY: charSp.y,
        baseScaleX: charSp.scale.x,
        baseScaleY: charSp.scale.y,
        fxSprite,
        fxBaseY: 256,
        expression: cust.expression,
        phase: cust.phase,
      });
    }

    if (freshBonusPct > 0) {
      const seal = new Container();
      // Place top-left above wrap icon so it NEVER overlaps the dish title on the right!
      seal.position.set(centerX - ticketW / 2 + 12, ticketY + 11);
      const sg = new Graphics();
      sg.circle(0, 0, 14).fill({ color: 0xb91c1c }).stroke({ color: 0xfde047, width: 1.8 });
      const stxt = new Text({
        text: `+${freshBonusPct}%`,
        style: { fontFamily: CRAFT_FONT, fontSize: 9.5, fontWeight: '900', fill: 0xfef08a },
      });
      stxt.anchor.set(0.5);
      seal.addChild(sg, stxt);
      this.ticketLayer.addChild(seal);
    }
  }

  /** Compact stamped modifier pip (`烤`, `×2肉`, `-瓜`, `-酱`) directly on the wrap icon inside the kraft ticket */
  private drawWrapModifierStamp(parent: Container, item: OrderItemSpec, cx: number, cy: number): void {
    const tags: string[] = [];
    if (item.requiresGrill || item.modifiers.includes('MOD_EXTRA_CRISPY')) tags.push('烤');
    if (item.modifiers.includes('MOD_DOUBLE_MEAT')) tags.push('×2肉');
    if (item.modifiers.includes('MOD_NO_PICKLE')) tags.push('-瓜');
    if (item.modifiers.includes('MOD_NO_SAUCE')) tags.push('-酱');
    if (tags.length === 0) return;

    const label = tags.join('');
    const w = Math.max(26, label.length * 11.5 + 10);
    const bg = new Graphics();
    bg.roundRect(cx - w / 2, cy - 27, w, 18, 4)
      .fill({ color: item.requiresGrill || item.modifiers.includes('MOD_EXTRA_CRISPY') ? 0xb45309 : 0x991b1b })
      .stroke({ color: 0xfef3c7, width: 1.2 });
    const txt = new Text({
      text: label,
      style: { fontFamily: CRAFT_FONT, fontSize: 11, fontWeight: '900', fill: 0xfef9c3 },
    });
    txt.anchor.set(0.5);
    txt.position.set(cx, cy - 18);
    fitTextWidth(txt, w - 6);
    parent.addChild(bg, txt);
  }
}
