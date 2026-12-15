import { WrapBit, type OrderItemSpec, type WrapState } from './types';

let nextWrapId = 1;

export function createFreshWrap(): WrapState {
  return {
    id: nextWrapId++,
    tortillaLaid: true,
    bitmask: 0,
    rolled: false,
    rollAnimTimer: 0,
    grilled: false,
    burned: false,
    packaged: false,
  };
}

export function parseHexBitmask(hexStr?: string): number {
  if (!hexStr) return 0;
  const parsed = Number.parseInt(hexStr, 16);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function addIngredientToWrap(
  wrap: WrapState,
  bit: WrapBit,
): { changed: boolean; isDoubleMeatUpgrade?: boolean } {
  if (!wrap.tortillaLaid || wrap.rolled) return { changed: false };

  if (bit === WrapBit.MEAT_1X) {
    if ((wrap.bitmask & WrapBit.MEAT_1X) === 0) {
      wrap.bitmask |= WrapBit.MEAT_1X;
      return { changed: true };
    }
    if ((wrap.bitmask & WrapBit.DOUBLE_MEAT) === 0) {
      wrap.bitmask |= WrapBit.DOUBLE_MEAT;
      return { changed: true, isDoubleMeatUpgrade: true };
    }
    return { changed: false };
  }

  if ((wrap.bitmask & bit) !== 0) return { changed: false };
  wrap.bitmask |= bit;
  return { changed: true };
}

export type DeliveryVerdict = 'perfect' | 'acceptable_partial' | 'rejected';

export interface DeliveryEvaluation {
  verdict: DeliveryVerdict;
  reason?: string;
}

function countBits(n: number): number {
  let x = n >>> 0;
  let c = 0;
  while (x > 0) {
    c += x & 1;
    x >>>= 1;
  }
  return c;
}

/**
 * Implements exact 3-tier Wrap Delivery Evaluation from 02-interaction-and-controls.md §4.3:
 * - Perfect: 100% match on bitmask, modifiers (NO_PICKLE, NO_SAUCE, DOUBLE_MEAT) and grill state.
 * - Acceptable Partial: tortilla + base meat present, zero forbidden taboo violations, grill matches,
 *   at most 1 secondary topping missing, and customer is NOT strict (Critic / Sultan).
 * - Rejected: burned, missing meat, unrolled/unpackaged, violated NO_X taboo, missing required grill,
 *   or >= 2 ingredients missing.
 */
export function evaluateWrapDelivery(
  wrap: WrapState,
  order: OrderItemSpec,
  strictCustomer: boolean,
): DeliveryEvaluation {
  if (order.kind !== 'wrap') {
    return { verdict: 'rejected', reason: '客人点的不是卷饼' };
  }
  if (!wrap.rolled || !wrap.packaged) {
    return { verdict: 'rejected', reason: '请先卷起并套入纸袋' };
  }
  if (wrap.burned) {
    return { verdict: 'rejected', reason: '卷饼烤糊了！喂给老头清理吧' };
  }

  // Base meat is always mandatory (prevents empty-tortilla exploit)
  if ((wrap.bitmask & WrapBit.MEAT_1X) === 0) {
    return { verdict: 'rejected', reason: '忘了加沙威玛烤肉！' };
  }

  // Check explicit customer taboos (NO_PICKLE / NO_SAUCE)
  if (
    order.modifiers.includes('MOD_NO_PICKLE') &&
    (wrap.bitmask & WrapBit.PICKLE) !== 0
  ) {
    return { verdict: 'rejected', reason: '客人忌口：不要酸黄瓜！' };
  }
  if (
    order.modifiers.includes('MOD_NO_SAUCE') &&
    (wrap.bitmask & WrapBit.MAYO) !== 0
  ) {
    return { verdict: 'rejected', reason: '客人忌口：不要蒜香白酱！' };
  }

  // Check grill requirement
  const wantsGrill =
    order.requiresGrill || order.modifiers.includes('MOD_EXTRA_CRISPY');
  if (wantsGrill && !wrap.grilled) {
    return { verdict: 'rejected', reason: '这单需要压烤出焦纹！' };
  }

  // Compute expected bitmask adjusted for modifiers
  let expected = order.requiredBitmask;
  if (order.modifiers.includes('MOD_NO_PICKLE')) {
    expected &= ~WrapBit.PICKLE;
  }
  if (order.modifiers.includes('MOD_NO_SAUCE')) {
    expected &= ~WrapBit.MAYO;
  }
  if (order.modifiers.includes('MOD_DOUBLE_MEAT')) {
    expected |= WrapBit.MEAT_1X | WrapBit.DOUBLE_MEAT;
  }

  const missingMask = expected & ~wrap.bitmask;
  const extraMask = wrap.bitmask & ~expected;

  if (missingMask === 0 && extraMask === 0) {
    return { verdict: 'perfect' };
  }

  // Missing double meat counts as strict failure for double-meat orders if strict, else 1 secondary miss
  const missingCount = countBits(missingMask);
  const extraCount = countBits(extraMask);

  if (!strictCustomer && missingCount + extraCount <= 1) {
    return { verdict: 'acceptable_partial', reason: '轻微配料偏差（仅收 55% 餐费且断连击）' };
  }

  return {
    verdict: 'rejected',
    reason: strictCustomer ? '美食评委/特使只接受 100% 精准出品！' : '配料与订单不符！',
  };
}
