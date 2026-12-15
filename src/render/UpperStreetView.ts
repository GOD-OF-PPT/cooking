import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import type { GameCatalog } from '@data/loader';
import { findMatchingCustomerSlots } from '@sim/WrapAssembly';
import { WrapBit, type CustomerSlotState, type OrderItemSpec, type StageState } from '@sim/types';
import { CRAFT_FONT, CRAFT_PALETTE, drawDashedRect } from '@ui/CraftComponents';
import { drawCraftIcon } from '@ui/CraftIcons';
import type { AtlasRegistry } from './AtlasRegistry';

export const UPPER_TOP_Y = 84;
export const UPPER_HEIGHT = 230;
export const UPPER_BOTTOM_Y = UPPER_TOP_Y + UPPER_HEIGHT; // 314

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
  NPC_BEGGAR: '乞丐',
};

const NPC_PORTRAIT_KEY: Record<string, string> = {
  NPC_CUST_REGULAR: 'portrait_cust_regular',
  NPC_CUST_OFFICE: 'portrait_cust_office',
  NPC_CUST_VIP: 'portrait_cust_sultan',
  NPC_CUST_CRITIC: 'portrait_cust_office',
  NPC_CUST_SULTAN: 'portrait_cust_sultan',
  NPC_BEGGAR: 'portrait_oldman',
};

const MOD_BADGE_COMPACT: Record<string, string> = {
  MOD_NO_PICKLE: '-瓜',
  MOD_NO_SAUCE: '-酱',
  MOD_DOUBLE_MEAT: '×2',
  MOD_EXTRA_CRISPY: '烤',
};

/**
 * Seamless Upper Bazaar Service Window (Y: 84..314):
 * - Directly fused atop the middle kitchen north wall (ZERO dead gap!)
 * - 3–4 WIDE, legible stitched cream-linen customer cards (172–228px wide!)
 * - BIG unmistakable 24–28px clay ingredient icons (read orders in 0.2s!)
 * - Real-time warm golden stitched halo on customers matching the active wrap on your mat!
 * - Full-width balsa sill coin-sweep strip (`Y: 274..314`) + 1-tap Thief & Beggar!
 */
export class UpperStreetView {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly atlases: AtlasRegistry;
  private readonly callbacks: UpperStreetCallbacks;

  private readonly customerLayer = new Container();
  private readonly patienceBarsLayer = new Graphics();
  private readonly matchHaloLayer = new Graphics();
  private readonly magnetOverlay = new Graphics();
  private readonly coinLayer = new Container();
  private readonly thiefContainer = new Container();

  private highlightedSlot: number | null = null;
  private lastRenderDigest = '';
  private lastCustomersSnapshot: Array<CustomerSlotState | null> = [];
  private animClock = 0;

  constructor(
    catalog: GameCatalog,
    atlases: AtlasRegistry,
    callbacks: UpperStreetCallbacks,
  ) {
    this.catalog = catalog;
    this.atlases = atlases;
    this.callbacks = callbacks;

    this.buildStaticBackdrop();
    this.view.addChild(
      this.customerLayer,
      this.patienceBarsLayer,
      this.matchHaloLayer,
      this.magnetOverlay,
      this.coinLayer,
      this.thiefContainer,
    );
    this.buildThiefWidget();
    this.bindPersistentCustomerHitLayer();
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
      bg.rect(0, UPPER_BOTTOM_Y - 40, 750, 40).fill({ color: 0xb78b5e });
      this.view.addChild(bg);
    }

    // Persistent balsa sill coin-sweep strip (Y: 274..316) with transparent hit fill
    const swipeHit = new Container();
    const swipeFill = new Graphics();
    swipeFill.rect(0, 274, 750, 42).fill({ color: 0xffffff, alpha: 0.001 });
    swipeHit.addChild(swipeFill);
    swipeHit.hitArea = new Rectangle(0, 274, 750, 42);
    swipeHit.eventMode = 'static';
    swipeHit.cursor = 'pointer';
    swipeHit.on('pointerdown', () => this.callbacks.onSwipeCoins());
    swipeHit.on('pointermove', (ev) => {
      if (ev.buttons > 0) this.callbacks.onSwipeCoins();
    });
    this.view.addChild(swipeHit);
  }

  private bindPersistentCustomerHitLayer(): void {
    // Above customerLayer & patienceBarsLayer, below coinLayer & thiefContainer
    const hit = new Container();
    const hitFill = new Graphics();
    hitFill.rect(0, 88, 750, 186).fill({ color: 0xffffff, alpha: 0.001 });
    hit.addChild(hitFill);
    hit.hitArea = new Rectangle(0, 88, 750, 186);
    hit.eventMode = 'static';
    hit.cursor = 'pointer';
    hit.on('pointerdown', (ev) => {
      const local = this.view.toLocal(ev.global);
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
    const insertIdx = this.view.getChildIndex(this.magnetOverlay);
    this.view.addChildAt(hit, insertIdx);
  }

  private buildThiefWidget(): void {
    this.thiefContainer.position.set(674, 214);
    this.thiefContainer.visible = false;
    this.thiefContainer.eventMode = 'static';
    this.thiefContainer.cursor = 'pointer';
    this.thiefContainer.on('pointerdown', () => this.callbacks.onWhackThief());

    const badge = new Graphics();
    badge
      .roundRect(-58, -60, 116, 120, 14)
      .fill({ color: CRAFT_PALETTE.linen })
      .stroke({ color: 0xb91c1c, width: 3.5 });
    drawDashedRect(badge, -52, -54, 104, 108, 0xb91c1c, 6, 4, 1.4);
    this.thiefContainer.addChild(badge);

    const thiefTex = this.atlases.getCraftSprite('portrait_thief');
    if (thiefTex) {
      const sp = new Sprite(thiefTex);
      sp.anchor.set(0.5);
      sp.position.set(0, -12);
      sp.width = 74;
      sp.height = 74;
      this.thiefContainer.addChild(sp);
    }

    const lbl = new Text({
      text: '点打小偷!',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 16,
        fontWeight: '900',
        fill: 0xb91c1c,
      },
    });
    lbl.anchor.set(0.5);
    lbl.position.set(0, 40);
    this.thiefContainer.addChild(lbl);
  }

  public getCustomerSlotBounds(
    slotCount: number,
    slotIndex: number,
  ): { x: number; y: number; w: number; h: number } {
    const count = Math.max(1, slotCount);
    const padX = 14;
    const gap = 10;
    const cardW = Math.floor((750 - padX * 2 - gap * (count - 1)) / count);
    const x = padX + slotIndex * (cardW + gap);
    return { x, y: 98, w: cardW, h: 174 };
  }

  public getCustomerCardCenter(slotCount: number, slotIndex: number): { x: number; y: number } {
    const b = this.getCustomerSlotBounds(slotCount, slotIndex);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  }

  public findSlotAtScreenPos(slotCount: number, sx: number, sy: number): number | null {
    if (sy < 84 || sy > 320) return null;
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

    this.thiefContainer.visible = state.thief.active;
    if (state.thief.active) {
      this.thiefContainer.y = 214 + Math.sin(state.elapsedSec * 14) * 5;
    }

    const slotCount = state.customers.length;

    // 1. Live golden stitched target glow for customers matching the active wrap (or staging wrap!)
    const activeWrap =
      state.workbench.activeWrap ??
      state.workbench.stagingSlots[0] ??
      state.workbench.stagingSlots[1];
    const match = findMatchingCustomerSlots(state.customers, activeWrap);

    this.matchHaloLayer.clear();
    const pulse = 0.65 + 0.35 * Math.sin(this.animClock * 8);
    for (const sIdx of match.exactSlots) {
      const b = this.getCustomerSlotBounds(slotCount, sIdx);
      const isPrimary = sIdx === match.bestServeSlot;
      this.matchHaloLayer
        .roundRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10, 15)
        .stroke({
          color: 0xf5c542,
          width: isPrimary ? 5 : 3.5,
          alpha: isPrimary ? pulse : 0.6,
        });
    }
    for (const sIdx of match.inProgressSlots) {
      if (match.exactSlots.includes(sIdx)) continue;
      const b = this.getCustomerSlotBounds(slotCount, sIdx);
      this.matchHaloLayer
        .roundRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6, 14)
        .stroke({ color: 0xf4e3b2, width: 2.5, alpha: 0.55 });
    }

    // 2. Smooth patience bars drawn in-place
    this.patienceBarsLayer.clear();
    for (let i = 0; i < slotCount; i++) {
      const cust = state.customers[i];
      if (!cust) continue;
      const b = this.getCustomerSlotBounds(slotCount, i);
      const ratio = Math.max(0, Math.min(1, cust.patience / Math.max(1, cust.maxPatience)));
      const barW = b.w - 72;
      const barColor = ratio > 0.5 ? 0x5d7a4f : ratio > 0.2 ? 0xc98b2c : 0xb91c1c;
      this.patienceBarsLayer.roundRect(b.x + 62, b.y + 34, barW, 10, 5).fill({ color: 0xd4c7af });
      this.patienceBarsLayer
        .roundRect(b.x + 62, b.y + 34, Math.max(4, barW * ratio), 10, 5)
        .fill({ color: barColor });
    }

    const digest =
      state.customers
        .map((c) =>
          c
            ? `${c.customerId}:${c.phase}:${c.expression}:${c.bonksDone}:${c.items
                .map((it) => (it.fulfilled ? '1' : '0'))
                .join('')}`
            : '_',
        )
        .join('|') +
      `#${state.coinPiles.map((p) => `${p.id}:${p.amount}`).join(',')}` +
      `@${match.bestServeSlot ?? -1}:${activeWrap?.rolled ? 1 : 0}`;

    if (digest === this.lastRenderDigest) return;
    this.lastRenderDigest = digest;

    this.customerLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    this.coinLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));

    for (let i = 0; i < slotCount; i++) {
      const cust = state.customers[i];
      if (!cust) continue;
      const isGoldenTarget =
        match.bestServeSlot === i && Boolean(activeWrap && activeWrap.rolled && !activeWrap.burned);
      this.renderCustomerCard(cust, slotCount, isGoldenTarget);
    }

    // 3. Real antique hand-stamped brass coin stacks (`prop_coins`) sitting on the balsa sill (Y: 292)
    const coinTex = this.atlases.getCraftSprite('prop_coins');
    for (const pile of state.coinPiles) {
      const cx = Math.round(74 + pile.xRatio * 602);
      const cy = 290;
      const pNode = new Container();
      pNode.position.set(cx, cy);
      pNode.eventMode = 'static';
      pNode.cursor = 'pointer';
      pNode.on('pointerdown', () => this.callbacks.onSwipeCoins(pile.id));

      if (coinTex) {
        const sp = new Sprite(coinTex);
        sp.anchor.set(0.5);
        sp.width = 52;
        sp.height = 52;
        pNode.addChild(sp);
      }

      const tag = new Graphics();
      tag
        .roundRect(-24, -2, 48, 22, 6)
        .fill({ color: CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 1.8 });
      pNode.addChild(tag);

      const amt = new Text({
        text: `+${pile.amount}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 14,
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
        return 'st_soup_pot';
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

  private renderCustomerCard(
    cust: CustomerSlotState,
    slotCount: number,
    isGoldenTarget: boolean,
  ): void {
    const b = this.getCustomerSlotBounds(slotCount, cust.slotIndex);
    const card = new Container();
    card.position.set(b.x, b.y);

    const isBeggarFlee = cust.phase === 'BEGGAR_FLEEING';
    const bgColor = isBeggarFlee
      ? 0xf6e3a8
      : isGoldenTarget
        ? 0xfcf2d6
        : cust.isSultan
          ? 0xf4e6c4
          : CRAFT_PALETTE.linen;

    const shadow = new Graphics();
    shadow.roundRect(2, 5, b.w, b.h, 12).fill({ color: 0x160d08, alpha: 0.42 });
    card.addChild(shadow);

    const frame = new Graphics();
    frame
      .roundRect(0, 0, b.w, b.h, 12)
      .fill({ color: bgColor })
      .stroke({
        color: isBeggarFlee
          ? 0xb45309
          : isGoldenTarget
            ? 0xd49622
            : cust.isSultan
              ? 0x8b4513
              : CRAFT_PALETTE.kraftEdge,
        width: isBeggarFlee || isGoldenTarget ? 3 : 2.2,
      });
    drawDashedRect(frame, 5, 5, b.w - 10, b.h - 10, CRAFT_PALETTE.stitchRed, 6, 4, 1.2);
    card.addChild(frame);

    // Needle-felted wool customer portrait
    const portraitKey = NPC_PORTRAIT_KEY[cust.npcId] ?? 'portrait_cust_regular';
    const pTex = this.atlases.getCraftSprite(portraitKey);
    if (pTex) {
      const sp = new Sprite(pTex);
      sp.anchor.set(0.5);
      sp.position.set(32, 31);
      sp.width = 50;
      sp.height = 50;
      card.addChild(sp);
    }

    const shortName = NPC_SHORT_NAME[cust.npcId] ?? cust.nameCn.slice(0, 3);
    const moodTag =
      cust.expression === 'ANGRY'
        ? ' 急!'
        : cust.expression === 'SWEAT'
          ? ' 催'
          : cust.expression === 'HEART_EYES'
            ? ' 赞'
            : isGoldenTarget
              ? ' 匹配!'
              : '';

    const nameTxt = new Text({
      text: `${shortName}${moodTag}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 15,
        fontWeight: '900',
        fill:
          cust.expression === 'ANGRY'
            ? 0xb91c1c
            : isGoldenTarget
              ? 0xb45309
              : CRAFT_PALETTE.espresso,
      },
    });
    nameTxt.position.set(62, 10);
    const maxNameW = Math.max(50, b.w - 70);
    if (nameTxt.width > maxNameW) nameTxt.scale.set(maxNameW / nameTxt.width);
    card.addChild(nameTxt);

    if (isBeggarFlee) {
      const bonkTxt = new Text({
        text: `逃单中！点敲头\n(${cust.bonksDone}/${cust.bonksNeeded})`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 16,
          fontWeight: '900',
          fill: 0xb91c1c,
          align: 'center',
        },
      });
      bonkTxt.anchor.set(0.5);
      bonkTxt.position.set(b.w / 2, 114);
      card.addChild(bonkTxt);
      this.customerLayer.addChild(card);
      return;
    }

    // Order rows: LARGE unmistakable 24-28px clay ingredient icons so player reads recipes in 0.2s!
    const singleOrder = cust.items.length === 1;
    cust.items.forEach((it, idx) => {
      const rowH = singleOrder ? 104 : 52;
      const y = singleOrder ? 56 : 54 + idx * 56;
      const rowBg = new Graphics();
      rowBg
        .roundRect(9, y, b.w - 18, rowH, 9)
        .fill({ color: it.fulfilled ? 0xdfe9d7 : CRAFT_PALETTE.linenLight })
        .stroke({ color: it.fulfilled ? CRAFT_PALETTE.sage : CRAFT_PALETTE.kraft, width: 1.5 });
      card.addChild(rowBg);

      const mainTex = this.atlases.getCraftSprite(this.getOrderSpriteKey(it));
      if (mainTex) {
        const sp = new Sprite(mainTex);
        sp.anchor.set(0.5);
        const mainDim = singleOrder ? 42 : 34;
        sp.position.set(singleOrder ? 32 : 28, singleOrder ? y + 28 : y + rowH / 2);
        sp.width = mainDim;
        sp.height = mainDim;
        card.addChild(sp);
      }

      if (it.fulfilled) {
        const chk = new Graphics();
        drawCraftIcon(chk, 'check', b.w - 26, y + rowH / 2, 20, CRAFT_PALETTE.sage);
        card.addChild(chk);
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
        .replace('黄金脆薯条', '薯条盒')
        .replace('冰镇盒装橙汁', '橙汁')
        .replace('现打冰爽可乐', '冰可乐')
        .replace('香脆中东炸克比', '炸克比')
        .replace('蜜糖巴斯布萨甜点', '巴斯布萨')
        .replace('香料扁豆热汤', '扁豆热汤');

      const ingIcons = this.getWrapIngredientIcons(it);
      const modTokens = [
        it.requiresGrill && !it.modifiers.includes('MOD_EXTRA_CRISPY') ? '烤' : '',
        ...it.modifiers.map((m) => MOD_BADGE_COMPACT[m] ?? ''),
      ].filter(Boolean);
      const modStr = Array.from(new Set(modTokens)).join('');

      const itemTxt = new Text({
        text: modStr ? `${cleanName}(${modStr})` : cleanName,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: singleOrder ? 15 : 13,
          fontWeight: '900',
          fill: it.fulfilled ? CRAFT_PALETTE.sage : CRAFT_PALETTE.espresso,
        },
      });
      const textX = singleOrder ? 56 : 48;
      itemTxt.position.set(
        textX,
        singleOrder ? y + 16 : ingIcons.length > 0 ? y + 4 : y + 16,
      );
      const maxLabelW = Math.max(54, b.w - textX - (it.fulfilled ? 34 : 16));
      if (itemTxt.width > maxLabelW) {
        itemTxt.scale.set(maxLabelW / itemTxt.width);
      }
      card.addChild(itemTxt);

      // BIG crystal-clear clay ingredient icons (28-32px on single orders, 22-24px on dual orders!)
      if (ingIcons.length > 0) {
        const shown = ingIcons.slice(0, 5);
        if (singleOrder) {
          const availW = b.w - 30;
          const iconStep = Math.min(36, Math.floor(availW / Math.max(1, shown.length)));
          const iconSize = Math.max(24, iconStep - 4);
          const totalW = shown.length * iconStep - (iconStep - iconSize);
          const startX = Math.round((b.w - totalW) / 2 + iconSize / 2);
          shown.forEach((iconKey, kIdx) => {
            const iTex = this.atlases.getCraftSprite(iconKey);
            if (!iTex) return;
            const dotBg = new Graphics();
            dotBg
              .circle(startX + kIdx * iconStep, y + 74, iconSize / 2 + 3)
              .fill({ color: CRAFT_PALETTE.linen })
              .stroke({ color: CRAFT_PALETTE.kraft, width: 1.2 });
            card.addChild(dotBg);
            const isp = new Sprite(iTex);
            isp.anchor.set(0.5);
            isp.position.set(startX + kIdx * iconStep, y + 74);
            isp.width = iconSize;
            isp.height = iconSize;
            card.addChild(isp);
          });
        } else {
          const availW = Math.max(58, b.w - (it.fulfilled ? 78 : 60));
          const iconStep = Math.min(25, Math.floor(availW / Math.max(1, shown.length)));
          const iconSize = Math.max(18, iconStep - 2);
          shown.forEach((iconKey, kIdx) => {
            const iTex = this.atlases.getCraftSprite(iconKey);
            if (!iTex) return;
            const isp = new Sprite(iTex);
            isp.anchor.set(0.5);
            isp.position.set(48 + iconSize / 2 + kIdx * iconStep, y + 36);
            isp.width = iconSize;
            isp.height = iconSize;
            card.addChild(isp);
          });
        }
      }
    });

    this.customerLayer.addChild(card);
  }
}
