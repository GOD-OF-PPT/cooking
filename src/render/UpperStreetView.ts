import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import type { GameCatalog } from '@data/loader';
import { WrapBit, type CustomerSlotState, type OrderItemSpec, type StageState } from '@sim/types';
import { CRAFT_FONT, CRAFT_PALETTE, drawDashedRect } from '@ui/CraftComponents';
import { drawCraftIcon } from '@ui/CraftIcons';
import type { AtlasRegistry } from './AtlasRegistry';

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

const MOD_BADGE: Record<string, string> = {
  MOD_NO_PICKLE: '去黄瓜',
  MOD_NO_SAUCE: '免白酱',
  MOD_DOUBLE_MEAT: '双倍肉',
  MOD_EXTRA_CRISPY: '焦香压烤',
};

const MOD_BADGE_COMPACT: Record<string, string> = {
  MOD_NO_PICKLE: '-瓜',
  MOD_NO_SAUCE: '-酱',
  MOD_DOUBLE_MEAT: '×2',
  MOD_EXTRA_CRISPY: '烤',
};

/**
 * L05 Upper Street Bazaar Window (Y: 110..360):
 * - Real stop-motion macro studio photo backdrop (`bg_upper_street.webp`)
 * - Real needle-felted wool customer portraits (`portrait_*`) standing behind the balsa ledge
 * - Stitched cream-linen order cards with real clay food icons + explicit mini ingredient dots
 * - Real antique hand-stamped brass coin stacks (`prop_coins`) swipeable along the ledge
 * - Real needle-felted wool Coin Thief (`char_thief`) peeking at the corner
 * - ZERO OS emojis, ZERO blank peach circles!
 */
export class UpperStreetView {
  public readonly view = new Container();

  private readonly catalog: GameCatalog;
  private readonly atlases: AtlasRegistry;
  private readonly callbacks: UpperStreetCallbacks;

  private readonly customerLayer = new Container();
  private readonly patienceBarsLayer = new Graphics();
  private readonly coinLayer = new Container();
  private readonly thiefContainer = new Container();
  private readonly magnetOverlay = new Graphics();

  private highlightedSlot: number | null = null;
  private lastRenderDigest = '';
  private lastCustomersSnapshot: Array<CustomerSlotState | null> = [];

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
      sp.position.set(0, 110);
      sp.width = 750;
      sp.height = 250;
      this.view.addChild(sp);
    } else {
      const bg = new Graphics();
      bg.rect(0, 110, 750, 250).fill({ color: 0x3b271c });
      bg.rect(0, 312, 750, 48).fill({ color: 0xb78b5e });
      this.view.addChild(bg);
    }

    // Persistent coin-sweep strip along the balsa counter ledge (Y: 315..363)
    const swipeHit = new Container();
    const swipeFill = new Graphics();
    swipeFill.rect(0, 315, 750, 48).fill({ color: 0xffffff, alpha: 0.001 });
    swipeHit.addChild(swipeFill);
    swipeHit.hitArea = new Rectangle(0, 315, 750, 48);
    swipeHit.eventMode = 'static';
    swipeHit.cursor = 'pointer';
    swipeHit.on('pointerdown', () => this.callbacks.onSwipeCoins());
    swipeHit.on('pointermove', (ev) => {
      if (ev.buttons > 0) this.callbacks.onSwipeCoins();
    });
    this.view.addChild(swipeHit);
  }

  private bindPersistentCustomerHitLayer(): void {
    // Placed ABOVE customerLayer & patienceBarsLayer (so taps always hit) and BELOW coinLayer & thiefContainer
    const hit = new Container();
    const hitFill = new Graphics();
    hitFill.rect(0, 125, 750, 190).fill({ color: 0xffffff, alpha: 0.001 });
    hit.addChild(hitFill);
    hit.hitArea = new Rectangle(0, 125, 750, 190);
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
    this.thiefContainer.position.set(674, 252);
    this.thiefContainer.visible = false;
    this.thiefContainer.eventMode = 'static';
    this.thiefContainer.cursor = 'pointer';
    this.thiefContainer.on('pointerdown', () => this.callbacks.onWhackThief());

    const badge = new Graphics();
    badge
      .roundRect(-58, -62, 116, 124, 14)
      .fill({ color: CRAFT_PALETTE.linen })
      .stroke({ color: 0xb91c1c, width: 3.5 });
    drawDashedRect(badge, -52, -56, 104, 112, 0xb91c1c, 6, 4, 1.4);
    this.thiefContainer.addChild(badge);

    const thiefTex = this.atlases.getCraftSprite('portrait_thief');
    if (thiefTex) {
      const sp = new Sprite(thiefTex);
      sp.anchor.set(0.5);
      sp.position.set(0, -12);
      sp.width = 76;
      sp.height = 76;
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
    lbl.position.set(0, 42);
    this.thiefContainer.addChild(lbl);
  }

  public getCustomerSlotBounds(slotCount: number, slotIndex: number): { x: number; y: number; w: number; h: number } {
    const w = Math.floor(710 / Math.max(1, slotCount));
    const x = 20 + slotIndex * w;
    return { x, y: 142, w: w - 10, h: 168 };
  }

  public findSlotAtScreenPos(slotCount: number, sx: number, sy: number): number | null {
    if (sy < 110 || sy > 370) return null;
    for (let i = 0; i < slotCount; i++) {
      const b = this.getCustomerSlotBounds(slotCount, i);
      if (sx >= b.x - 14 && sx <= b.x + b.w + 14) return i;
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

  public sync(state: StageState): void {
    this.lastCustomersSnapshot = state.customers;

    this.thiefContainer.visible = state.thief.active;
    if (state.thief.active) {
      this.thiefContainer.y = 252 + Math.sin(state.elapsedSec * 14) * 5;
    }

    // Smooth patience bars drawn in-place without rebuilding customer cards
    this.patienceBarsLayer.clear();
    const slotCount = state.customers.length;
    for (let i = 0; i < slotCount; i++) {
      const cust = state.customers[i];
      if (!cust) continue;
      const b = this.getCustomerSlotBounds(slotCount, i);
      const ratio = Math.max(0, Math.min(1, cust.patience / Math.max(1, cust.maxPatience)));
      const barW = b.w - 76;
      const barColor = ratio > 0.5 ? 0x5d7a4f : ratio > 0.2 ? 0xc98b2c : 0xb91c1c;
      this.patienceBarsLayer.roundRect(b.x + 66, b.y + 34, barW, 10, 5).fill({ color: 0xd4c7af });
      this.patienceBarsLayer
        .roundRect(b.x + 66, b.y + 34, Math.max(4, barW * ratio), 10, 5)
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
      `#${state.coinPiles.map((p) => `${p.id}:${p.amount}`).join(',')}`;

    if (digest === this.lastRenderDigest) return;
    this.lastRenderDigest = digest;

    this.customerLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    this.coinLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));

    for (let i = 0; i < slotCount; i++) {
      const cust = state.customers[i];
      if (!cust) continue;
      this.renderCustomerCard(cust, slotCount);
    }

    // Render real antique hand-stamped brass coin stacks (`prop_coins`) on the balsa wood counter ledge!
    const coinTex = this.atlases.getCraftSprite('prop_coins');
    for (const pile of state.coinPiles) {
      const cx = Math.round(74 + pile.xRatio * 602);
      const cy = 326;
      const pNode = new Container();
      pNode.position.set(cx, cy);
      pNode.eventMode = 'static';
      pNode.cursor = 'pointer';
      pNode.on('pointerdown', () => this.callbacks.onSwipeCoins(pile.id));

      if (coinTex) {
        const sp = new Sprite(coinTex);
        sp.anchor.set(0.5);
        sp.width = 56;
        sp.height = 56;
        pNode.addChild(sp);
      }

      const tag = new Graphics();
      tag
        .roundRect(-24, -4, 48, 22, 6)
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
      amt.position.set(0, 7);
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

  private renderCustomerCard(cust: CustomerSlotState, slotCount: number): void {
    const b = this.getCustomerSlotBounds(slotCount, cust.slotIndex);
    const card = new Container();
    card.position.set(b.x, b.y);

    const isBeggarFlee = cust.phase === 'BEGGAR_FLEEING';
    const bgColor = isBeggarFlee
      ? 0xf6e3a8
      : cust.isSultan
        ? 0xf4e6c4
        : CRAFT_PALETTE.linen;

    // Warm stitched kraft & linen order card
    const shadow = new Graphics();
    shadow.roundRect(2, 5, b.w, b.h, 12).fill({ color: 0x160d08, alpha: 0.42 });
    card.addChild(shadow);

    const frame = new Graphics();
    frame
      .roundRect(0, 0, b.w, b.h, 12)
      .fill({ color: bgColor })
      .stroke({
        color: isBeggarFlee ? 0xb45309 : cust.isSultan ? 0x8b4513 : CRAFT_PALETTE.kraftEdge,
        width: isBeggarFlee ? 3 : 2.2,
      });
    drawDashedRect(frame, 5, 5, b.w - 10, b.h - 10, CRAFT_PALETTE.stitchRed, 6, 4, 1.2);
    card.addChild(frame);

    // Real Needle-Felted Wool Character Bust Portrait!
    const portraitKey = NPC_PORTRAIT_KEY[cust.npcId] ?? 'portrait_cust_regular';
    const pTex = this.atlases.getCraftSprite(portraitKey);
    if (pTex) {
      const sp = new Sprite(pTex);
      sp.anchor.set(0.5);
      sp.position.set(34, 32);
      sp.width = 52;
      sp.height = 52;
      card.addChild(sp);
    }

    // Crisp full non-truncated Chinese customer label (ZERO emoji)
    const shortName = NPC_SHORT_NAME[cust.npcId] ?? cust.nameCn.slice(0, 3);
    const moodTag =
      cust.expression === 'ANGRY'
        ? ' 急!'
        : cust.expression === 'SWEAT'
          ? ' 催'
          : cust.expression === 'HEART_EYES'
            ? ' 赞'
            : '';

    const nameTxt = new Text({
      text: `${shortName}${moodTag}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: slotCount >= 5 ? 14 : 15,
        fontWeight: '900',
        fill: cust.expression === 'ANGRY' ? 0xb91c1c : CRAFT_PALETTE.espresso,
      },
    });
    nameTxt.position.set(66, 11);
    const maxNameW = Math.max(46, b.w - 74);
    if (nameTxt.width > maxNameW) {
      nameTxt.scale.set(maxNameW / nameTxt.width);
    }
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
      bonkTxt.position.set(b.w / 2, 110);
      card.addChild(bonkTxt);
      this.customerLayer.addChild(card);
      return;
    }

    // Order rows: real clay dish sprite + mini clay ingredient recipe dots so player knows EXACTLY what to add!
    cust.items.forEach((it, idx) => {
      const y = 56 + idx * 52;
      const rowBg = new Graphics();
      rowBg
        .roundRect(9, y, b.w - 18, 46, 8)
        .fill({ color: it.fulfilled ? 0xdfe9d7 : CRAFT_PALETTE.linenLight })
        .stroke({ color: it.fulfilled ? CRAFT_PALETTE.sage : CRAFT_PALETTE.kraft, width: 1.5 });
      card.addChild(rowBg);

      const mainTex = this.atlases.getCraftSprite(this.getOrderSpriteKey(it));
      if (mainTex) {
        const sp = new Sprite(mainTex);
        sp.anchor.set(0.5);
        sp.position.set(27, y + 23);
        sp.width = 34;
        sp.height = 34;
        card.addChild(sp);
      }

      if (it.fulfilled) {
        const chk = new Graphics();
        drawCraftIcon(chk, 'check', b.w - 28, y + 23, 20, CRAFT_PALETTE.sage);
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
      const modMap = slotCount >= 5 ? MOD_BADGE_COMPACT : MOD_BADGE;
      const modTokens = [
        it.requiresGrill && !it.modifiers.includes('MOD_EXTRA_CRISPY')
          ? slotCount >= 5
            ? '烤'
            : '需压烤'
          : '',
        ...it.modifiers.map((m) => modMap[m] ?? ''),
      ].filter(Boolean);
      const modStr = Array.from(new Set(modTokens)).join(slotCount >= 5 ? '' : '·');

      const itemTxt = new Text({
        text: modStr ? `${cleanName}(${modStr})` : cleanName,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: slotCount >= 5 ? 11 : 13,
          fontWeight: '800',
          fill: it.fulfilled ? CRAFT_PALETTE.sage : CRAFT_PALETTE.espresso,
        },
      });
      itemTxt.position.set(46, ingIcons.length > 0 ? y + 4 : y + 14);
      const maxLabelW = Math.max(52, b.w - (it.fulfilled ? 72 : 56));
      if (itemTxt.width > maxLabelW) {
        itemTxt.scale.set(maxLabelW / itemTxt.width);
      }
      card.addChild(itemTxt);

      // Mini clay ingredient dots right beneath wrap name so recipe is 100% self-explanatory!
      if (ingIcons.length > 0) {
        const shown = ingIcons.slice(0, 6);
        const availIconW = Math.max(52, b.w - (it.fulfilled ? 74 : 58));
        const iconStep = Math.min(slotCount >= 5 ? 16 : 21, Math.floor(availIconW / Math.max(1, shown.length)));
        const iconSize = Math.max(13, iconStep - 2);
        shown.forEach((iconKey, kIdx) => {
          const iTex = this.atlases.getCraftSprite(iconKey);
          if (!iTex) return;
          const isp = new Sprite(iTex);
          isp.anchor.set(0.5);
          isp.position.set(46 + iconSize / 2 + kIdx * iconStep, y + 32);
          isp.width = iconSize;
          isp.height = iconSize;
          card.addChild(isp);
        });
      }
    });

    this.customerLayer.addChild(card);
  }
}
