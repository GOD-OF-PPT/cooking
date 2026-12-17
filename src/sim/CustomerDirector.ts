import type { GameCatalog } from '@data/loader';
import type { CampaignLevelSpec, RecipeSpec } from '@data/types';
import { parseHexBitmask } from './WrapAssembly';
import type {
  OrderItemSpec,
  SimEvent,
  StageState,
  UpgradeModifiers,
  WrapModifierId,
} from './types';

let nextCustomerUid = 1;
let nextCoinUid = 1;

/** Seeded deterministic PRNG (Mulberry32) so tests & replays are 100% reproducible! */
export class DeterministicRng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  public next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  public pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)]!;
  }
}

export function getComboMultiplier(combo: number): number {
  if (combo <= 1) return 1.0;
  if (combo === 2) return 1.15;
  if (combo === 3) return 1.35;
  if (combo === 4) return 1.6;
  return 2.0;
}

function recipeToOrderKind(recipe: RecipeSpec): OrderItemSpec['kind'] {
  if (recipe.id === 'R10_FRENCH_FRIES') return 'fries';
  if (recipe.id === 'R11_BOXED_ORANGE_JUICE' || recipe.id === 'R11_ORANGE_JUICE') return 'orange_juice';
  if (recipe.id === 'R12_FOUNTAIN_COLA') return 'cola';
  if (recipe.id === 'R13_CRISPY_KIBBEH') return 'kibbeh';
  if (recipe.id === 'R14_SWEET_BASBOUSA') return 'basbousa';
  if (recipe.id === 'R15_LENTIL_SOUP') return 'soup';
  return 'wrap';
}

function buildOrderForCustomer(
  catalog: GameCatalog,
  state: StageState,
  unlockedRecipeIds: readonly string[],
  mods: UpgradeModifiers,
  rng: DeterministicRng,
  forceClassicFirst: boolean,
): OrderItemSpec[] {
  const wraps: RecipeSpec[] = [];
  const sides: RecipeSpec[] = [];
  let hasCustomMod = mods.customModifiersUnlocked;

  for (const rId of unlockedRecipeIds) {
    const r = catalog.recipeById.get(rId);
    if (!r) continue;
    if (r.type === 'modifier_module') {
      hasCustomMod = true;
      continue;
    }
    if (r.type === 'wrap') wraps.push(r);
    else sides.push(r);
  }

  // Fallback to R01 if somehow empty
  const primaryRecipe = forceClassicFirst
    ? (catalog.recipeById.get('R01_CLASSIC_WRAP') ?? wraps[0]!)
    : (wraps.length > 0 ? rng.pick(wraps) : catalog.recipeById.get('R01_CLASSIC_WRAP')!);

  const modifiers: WrapModifierId[] = [];
  let priceMult = 1.0;
  const allowEarlyMods = state.mode !== 'campaign' || state.levelId !== '1-1';
  const modChance = hasCustomMod
    ? 0.38
    : allowEarlyMods
      ? state.chapter === 1
        ? 0.26
        : 0.34
      : 0;
  if (!forceClassicFirst && modChance > 0 && rng.next() < modChance) {
    const candidateMods: WrapModifierId[] = ['MOD_DOUBLE_MEAT'];
    const mask = parseHexBitmask(primaryRecipe.required_bitmask);
    if ((mask & 0x0004) !== 0) candidateMods.push('MOD_NO_PICKLE');
    if ((mask & 0x0008) !== 0) candidateMods.push('MOD_NO_SAUCE');
    const hasGrillOnMap = Array.from(state.stations.values()).some((s) => s.type === 'GRILL');
    if (hasGrillOnMap) candidateMods.push('MOD_EXTRA_CRISPY');
    modifiers.push(rng.pick(candidateMods));
    priceMult = hasCustomMod ? 1.45 : 1.3;
  }

  const items: OrderItemSpec[] = [
    {
      id: `ord_${nextCustomerUid}_0`,
      recipeId: primaryRecipe.id,
      kind: 'wrap',
      requiredBitmask: parseHexBitmask(primaryRecipe.required_bitmask),
      requiresGrill: Boolean(primaryRecipe.requires_grill),
      modifiers,
      basePrice: Math.round(primaryRecipe.base_price * priceMult),
      maxSpeedTip: primaryRecipe.max_speed_tip,
      fulfilled: false,
    },
  ];

  // Add 1 side/drink/soup item on ~45% of orders when sides are unlocked
  if (!forceClassicFirst && sides.length > 0 && rng.next() < 0.48) {
    const side = rng.pick(sides);
    items.push({
      id: `ord_${nextCustomerUid}_1`,
      recipeId: side.id,
      kind: recipeToOrderKind(side),
      requiredBitmask: 0,
      requiresGrill: false,
      modifiers: [],
      basePrice: side.base_price,
      maxSpeedTip: side.max_speed_tip,
      fulfilled: false,
    });
  }

  return items;
}

export function spawnCoinPile(
  state: StageState,
  slotIndex: number,
  amount: number,
  mods: UpgradeModifiers,
  events: SimEvent[],
): void {
  if (amount <= 0) return;

  // Security Lv2 auto-sweeps coins straight to wallet!
  if (mods.securityAutoSweepLv2) {
    state.collectedGold += amount;
    state.score += amount;
    events.push({ type: 'SFX', cue: 'SFX_COIN_SWEEP' });
    events.push({
      type: 'FLOATING_TEXT',
      zone: 'upper',
      x: 110 + slotIndex * 175,
      y: 310,
      text: `自动收币 +${amount}`,
      color: 0xfde047,
    });
    return;
  }

  const slotCount = state.customers.length;
  state.coinPiles.push({
    id: nextCoinUid++,
    slotIndex,
    amount,
    xRatio: (slotIndex + 0.5) / Math.max(1, slotCount),
    age: 0,
  });
}

export function tickCustomersAndThief(
  state: StageState,
  catalog: GameCatalog,
  levelSpec: CampaignLevelSpec | null,
  unlockedRecipes: readonly string[],
  activeNpcIds: readonly string[],
  mods: UpgradeModifiers,
  rng: DeterministicRng,
  dt: number,
  events: SimEvent[],
): void {
  // Sultan 6s fever timer
  if (state.feverTimer > 0) {
    state.feverTimer = Math.max(0, state.feverTimer - dt);
  }

  // Determine current wave arrival interval & max concurrent customers
  let intervalSec = 10;
  let maxConcurrent = state.customers.length;

  if (state.mode === 'endless') {
    state.endlessWaveTimer += dt;
    if (state.endlessWaveTimer >= 60) {
      state.endlessWaveTimer = 0;
      state.endlessWave += 1;
      events.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 375,
        y: 160,
        text: `第 ${state.endlessWave} 波客流来袭！`,
        color: 0xfde047,
      });
    }
    intervalSec = Math.max(3.8, 10.5 - 0.55 * state.endlessWave);
    maxConcurrent = state.customers.length;
  } else if (levelSpec && levelSpec.waves.length > 0) {
    const progressRatio = state.elapsedSec / Math.max(1, levelSpec.duration_sec);
    const waveIdx = Math.min(
      levelSpec.waves.length - 1,
      Math.floor(progressRatio * levelSpec.waves.length),
    );
    const w = levelSpec.waves[waveIdx]!;
    // V8 3-Act Wave Director: Act I Opening (0..25%) -> Act II Multi-Tasking (25..75%) -> Act III Peak Rush (75..100%)!
    if (progressRatio < 0.25) {
      intervalSec = Math.max(3.6, w.interval_sec * 0.92);
      maxConcurrent = Math.min(state.customers.length, w.max_concurrent);
    } else if (progressRatio < 0.75) {
      intervalSec = Math.max(3.0, w.interval_sec * 0.72);
      maxConcurrent = Math.min(state.customers.length, w.max_concurrent);
    } else {
      if (!state.rushHourActive) {
        state.rushHourActive = true;
        events.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });
        events.push({
          type: 'FLOATING_TEXT',
          zone: 'upper',
          x: 375,
          y: 256,
          text: '收摊高峰狂潮！客流提速 · 炉火热度+40%!',
          color: 0xfde047,
        });
      }
      intervalSec = Math.max(2.5, w.interval_sec * 0.58);
      maxConcurrent = state.customers.length;
    }
  } else if (state.mode === 'coop_2p' && state.remainingSec <= 45) {
    if (!state.rushHourActive) {
      state.rushHourActive = true;
      events.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });
      events.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 375,
        y: 256,
        text: '双人收摊高峰狂潮！全速冲刺!',
        color: 0xfde047,
      });
    }
    intervalSec = 4.2;
    maxConcurrent = state.customers.length;
  }

  // Count occupied slots and active window customers
  const occupied = state.customers.filter((c) => c !== null).length;
  const activeWindowCustomers = state.customers.filter(
    (c) => c !== null && (c.phase === 'SPAWNING' || c.phase === 'WAITING'),
  ).length;
  const freeSlotIdx = state.customers.findIndex((c) => c === null);

  // V5.3 Zero Empty-Window Dead Air: whenever the counter is empty, next customer walks up within 1.0s!
  if (activeWindowCustomers === 0 && freeSlotIdx !== -1 && state.elapsedSec > 0.4) {
    state.spawnHoldTimer = Math.min(state.spawnHoldTimer, 1.0);
  }

  // Queue Hold Rule (02-interaction-and-controls.md §4.4):
  // If slots are full or at maxConcurrent, freeze timer at 0.5s ready — NEVER drain patience offscreen!
  if (freeSlotIdx === -1 || occupied >= maxConcurrent) {
    state.spawnHoldTimer = Math.min(state.spawnHoldTimer, 0.5);
  } else {
    state.spawnHoldTimer -= dt;
    if (state.spawnHoldTimer <= 0) {
      state.spawnHoldTimer = intervalSec;

      // Filter customer-slot NPCs (exclude corner thief & kitchen rat — matches data/npcs.json IDs!)
      const customerPool = activeNpcIds.filter(
        (id) =>
          id !== 'NPC_HAZARD_THIEF' &&
          id !== 'NPC_HAZARD_RAT' &&
          id !== 'NPC_THIEF' &&
          id !== 'NPC_RAT' &&
          catalog.npcById.has(id),
      );
      const npcId =
        customerPool.length > 0 ? rng.pick(customerPool) : 'NPC_CUST_REGULAR';
      const npc = catalog.npcById.get(npcId) ?? catalog.npcById.get('NPC_CUST_REGULAR')!;

      const isBeggar = npc.id === 'NPC_CUST_BEGGAR';
      const isSultan = npc.id === 'NPC_CUST_SULTAN';
      const basePatience = (typeof npc.patience_sec === 'number' ? npc.patience_sec : 42) * mods.shopPatienceMult;
      const forceClassic =
        state.levelId === '1-1' && state.servedOrders + occupied < 2;

      const items = buildOrderForCustomer(
        catalog,
        state,
        unlockedRecipes,
        mods,
        rng,
        forceClassic,
      );

      const slotCount = Math.max(1, state.customers.length);
      const homeLateralX = (freeSlotIdx + 0.5) / slotCount;
      const exitEdgeX = freeSlotIdx < slotCount / 2 ? 0.05 : 0.95;

      state.customers[freeSlotIdx] = {
        slotIndex: freeSlotIdx,
        customerId: nextCustomerUid++,
        npcId: npc.id,
        nameCn: npc.name_cn,
        role: npc.role,
        strictAccuracy: Boolean(npc.strict_accuracy),
        tipMultiplier: typeof npc.tip_multiplier === 'number' ? npc.tip_multiplier : 1.0,
        phase: 'SPAWNING',
        phaseTimer: 0.5,
        patience: basePatience,
        maxPatience: basePatience,
        expression: 'CALM',
        items,
        pendingGold: 0,
        bonksNeeded: isBeggar ? (mods.securityKnockLv1 ? 1 : 2) : 0,
        bonksDone: 0,
        isSultan,
        lateralX: homeLateralX,
        exitX: exitEdgeX,
        basbousaFed: false,
        patienceFreezeTimer: 0,
      };
    }
  }

  // Update each customer slot
  for (let i = 0; i < state.customers.length; i++) {
    const c = state.customers[i];
    if (!c) continue;

    if (c.phase === 'SPAWNING') {
      c.phaseTimer -= dt;
      if (c.phaseTimer <= 0) c.phase = 'WAITING';
      continue;
    }

    if (c.phase === 'WAITING') {
      if (c.patienceFreezeTimer > 0) {
        c.patienceFreezeTimer = Math.max(0, c.patienceFreezeTimer - dt);
      }
      // Freeze patience during Sultan Fever or Basbousa 6s sweetness freeze!
      if (state.feverTimer <= 0 && c.patienceFreezeTimer <= 0) {
        c.patience -= dt;
      }
      const ratio = c.patience / Math.max(1, c.maxPatience);
      if (c.patienceFreezeTimer > 0) c.expression = 'HEART_EYES';
      else if (ratio > 0.5) c.expression = 'CALM';
      else if (ratio > 0.2) c.expression = 'SWEAT';
      else c.expression = 'ANGRY';

      if (c.patience <= 0) {
        c.phase = 'LEAVING_ANGRY';
        c.phaseTimer = 0.7;
        c.expression = 'ANGRY';
        state.combo = 0;
        if (state.mode === 'endless') {
          state.endlessHearts = Math.max(0, state.endlessHearts - 1);
        }
        events.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
        events.push({
          type: 'FLOATING_TEXT',
          zone: 'upper',
          x: 110 + i * 175,
          y: 220,
          text: '等太久怒走啦！连击清零',
          color: 0xef4444,
        });
      }
      continue;
    }

    if (c.phase === 'EATING') {
      c.phaseTimer -= dt;
      if (c.phaseTimer <= 0) {
        if (c.npcId === 'NPC_CUST_BEGGAR') {
          c.phase = 'BEGGAR_FLEEING';
          c.phaseTimer = 3.2;
          c.expression = 'SWEAT';
          events.push({
            type: 'FLOATING_TEXT',
            zone: 'upper',
            x: 110 + i * 175,
            y: 205,
            text: '乞丐要逃单！快追着敲头！',
            color: 0xfacc15,
          });
        } else {
          spawnCoinPile(state, i, c.pendingGold, mods, events);
          if (c.isSultan) {
            state.feverTimer = 6.0;
            events.push({
              type: 'FLOATING_TEXT',
              zone: 'upper',
              x: 375,
              y: 150,
              text: '苏丹狂热！6秒冻结耐心+双倍金币！',
              color: 0xfde047,
            });
          }
          c.phase = 'LEAVING_HAPPY';
          c.phaseTimer = 0.55;
        }
      }
      continue;
    }

    if (c.phase === 'BEGGAR_FLEEING') {
      c.phaseTimer -= dt;
      const slotCount = Math.max(1, state.customers.length);
      const startX = (i + 0.5) / slotCount;
      const t = Math.max(0, Math.min(1, 1 - c.phaseTimer / 3.2));
      c.lateralX = startX + (c.exitX - startX) * t;
      if (c.phaseTimer <= 0) {
        // Escaped without paying (does NOT break combo per spec!)
        events.push({
          type: 'FLOATING_TEXT',
          zone: 'upper',
          x: Math.round(48 + c.exitX * 654),
          y: 215,
          text: '乞丐溜走啦…',
          color: 0xfca5a5,
        });
        state.customers[i] = null;
      }
      continue;
    }

    if (c.phase === 'LEAVING_HAPPY' || c.phase === 'LEAVING_ANGRY') {
      c.phaseTimer -= dt;
      if (c.phaseTimer <= 0) {
        state.customers[i] = null;
      }
    }
  }

  // Update counter coins age
  for (const pile of state.coinPiles) {
    pile.age += dt;
  }

  // Corner Thief logic (isolated in left brick window corner — never steals a customer slot!)
  const thiefEnabled =
    activeNpcIds.includes('NPC_HAZARD_THIEF') ||
    activeNpcIds.includes('NPC_THIEF') ||
    state.mode === 'endless';
  if (thiefEnabled) {
    const th = state.thief;
    if (th.stunTimer > 0) {
      th.stunTimer = Math.max(0, th.stunTimer - dt);
    } else if (!th.active) {
      // V8 Risk-Reward Coin Gambit: hoarding 2+ coin piles on the sill shortens thief patience & boosts spawn +35%/pile!
      const extraPiles = Math.max(0, state.coinPiles.length - 1);
      const minAge = Math.max(1.2, 2.6 - 0.5 * extraPiles);
      const thiefRate = 0.14 * (1 + 0.35 * extraPiles);
      const eligiblePiles = state.coinPiles.filter((p) => p.age >= minAge);
      if (eligiblePiles.length > 0 && rng.next() < dt * thiefRate) {
        if (mods.securityAutoSweepLv2) {
          // Lv2 laser security auto-zaps thief & awards +15 bounty!
          state.collectedGold += 15;
          state.score += 15;
          th.stunTimer = 14.0;
          events.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
          events.push({
            type: 'FLOATING_TEXT',
            zone: 'upper',
            x: 120,
            y: 220,
            text: '激光击退小偷 +15',
            color: 0x86efac,
          });
        } else {
          th.active = true;
          th.hp = mods.securityKnockLv1 ? 1 : 3;
          th.maxHp = th.hp;
          th.stealTimer = 5.2;
          th.targetCoinId = eligiblePiles[0]!.id;
          events.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });
          events.push({
            type: 'FLOATING_TEXT',
            zone: 'upper',
            x: 250,
            y: 215,
            text: '小偷盯上柜台金币！快点【拍飞摸金贼】或划收金币!',
            color: 0xfca5a5,
          });
        }
      }
    } else if (state.coinPiles.length === 0) {
      // Counter coins were all swept -> Thief is foiled immediately!
      th.active = false;
      th.targetCoinId = null;
      th.stunTimer = 9.0;
      events.push({ type: 'SFX', cue: 'SFX_COIN_SWEEP' });
      events.push({
        type: 'FLOATING_TEXT',
        zone: 'upper',
        x: 190,
        y: 220,
        text: '金币已收光！小偷扑空溜走!',
        color: 0x86efac,
      });
    } else {
      if (!state.coinPiles.some((p) => p.id === th.targetCoinId)) {
        th.targetCoinId = state.coinPiles[0]!.id;
      }
      th.stealTimer -= dt;
      if (th.stealTimer <= 0) {
        // Steals up to 60 gold from target coin pile if still present!
        const idx = state.coinPiles.findIndex((p) => p.id === th.targetCoinId);
        const stealIdx = idx !== -1 ? idx : 0;
        const stolen = state.coinPiles[stealIdx];
        if (stolen) {
          const taken = Math.min(60, stolen.amount);
          stolen.amount -= taken;
          if (stolen.amount <= 0) state.coinPiles.splice(stealIdx, 1);
          events.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
          events.push({
            type: 'FLOATING_TEXT',
            zone: 'upper',
            x: 240,
            y: 255,
            text: `被小偷顺走 ${taken} 币！点【拍飞摸金贼】或及时收币防盗`,
            color: 0xef4444,
          });
        }
        th.active = false;
        th.targetCoinId = null;
        th.stunTimer = 10.0;
      }
    }
  }
}
