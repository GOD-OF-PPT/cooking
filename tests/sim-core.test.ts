import { describe, expect, it } from 'vitest';
import { loadGameCatalog } from '@data/loader';
import { SaveStore } from '@data/saveStore';
import { MemoryPlatformAdapter } from '@platform/WebPlatformAdapter';
import { StageSimulation } from '@sim/StageSimulation';
import {
  addIngredientToWrap,
  createFreshWrap,
  evaluateWrapDelivery,
  isWrapMismatchedForAllCustomers,
  parseHexBitmask,
} from '@sim/WrapAssembly';
import { computeActiveWorkbenchScope } from '@sim/WorkbenchVisibility';
import { WrapBit, type OrderItemSpec } from '@sim/types';

function makeFreshSave(extraUpgrades: string[] = []) {
  const catalog = loadGameCatalog();
  const platform = new MemoryPlatformAdapter();
  const store = new SaveStore(catalog, platform);
  if (extraUpgrades.length > 0) {
    store.addGold(200000);
    // Unlock all 20 levels in test helper if needed
    for (const lvl of catalog.levels.campaign_levels) {
      store.recordStageResult(lvl.id, lvl.stars.star3 + 50, 0);
    }
    for (const u of extraUpgrades) {
      store.purchaseUpgrade(u);
    }
  }
  return { catalog, store };
}

describe('Sim Core — 16-bit Wrap Bitmask & 3-Tier Delivery Evaluator', () => {
  const traditionalOrder: OrderItemSpec = {
    id: 'o1',
    recipeId: 'R02_TRADITIONAL_WRAP',
    kind: 'wrap',
    requiredBitmask: WrapBit.MEAT_1X | WrapBit.PICKLE | WrapBit.MAYO,
    requiresGrill: false,
    modifiers: [],
    basePrice: 32,
    maxSpeedTip: 10,
    fulfilled: false,
  };

  it('evaluates Perfect, Acceptable Partial, and Rejected (anti-empty-wrap, taboo, burned, critic)', () => {
    // 1. Perfect wrap
    const wPerfect = createFreshWrap();
    addIngredientToWrap(wPerfect, WrapBit.MEAT_1X);
    addIngredientToWrap(wPerfect, WrapBit.PICKLE);
    addIngredientToWrap(wPerfect, WrapBit.MAYO);
    wPerfect.rolled = true;
    wPerfect.packaged = true;
    expect(evaluateWrapDelivery(wPerfect, traditionalOrder, false).verdict).toBe('perfect');

    // 2. Missing 1 secondary topping -> acceptable_partial for regular, rejected for strict critic
    const wPartial = createFreshWrap();
    addIngredientToWrap(wPartial, WrapBit.MEAT_1X);
    addIngredientToWrap(wPartial, WrapBit.MAYO);
    wPartial.rolled = true;
    wPartial.packaged = true;
    expect(evaluateWrapDelivery(wPartial, traditionalOrder, false).verdict).toBe('acceptable_partial');
    expect(evaluateWrapDelivery(wPartial, traditionalOrder, true).verdict).toBe('rejected');

    // 3. Empty meat wrap exploit -> always rejected
    const wNoMeat = createFreshWrap();
    addIngredientToWrap(wNoMeat, WrapBit.PICKLE);
    wNoMeat.rolled = true;
    wNoMeat.packaged = true;
    expect(evaluateWrapDelivery(wNoMeat, traditionalOrder, false).verdict).toBe('rejected');

    // 4. Violating NO_PICKLE taboo -> always rejected
    const noPickleOrder: OrderItemSpec = {
      ...traditionalOrder,
      modifiers: ['MOD_NO_PICKLE'],
    };
    expect(evaluateWrapDelivery(wPerfect, noPickleOrder, false).verdict).toBe('rejected');

    // 5. Burned wrap -> always rejected
    wPerfect.burned = true;
    expect(evaluateWrapDelivery(wPerfect, traditionalOrder, false).verdict).toBe('rejected');
  });
});

describe('Sim Core — 1-1 Full Gameplay Loop, Fire/Extinguisher & Anti-Deadlock', () => {
  it('completes wrap assembly -> delivery -> coin swipe -> scoring & settlement on 1-1', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 42,
    });

    // Skip 2s countdown + wait for first customer to arrive
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    const firstCust = sim.state.customers.find((c) => c && c.phase === 'WAITING');
    expect(firstCust).toBeDefined();

    // V5.1: Direct tap on mat lays tortilla -> meat -> 1-step upward swipe rolls AND auto-sleeves -> immediate serve!
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'WB_SWIPE_ROLL' });
    expect(sim.state.workbench.activeWrap?.rolled).toBe(true);
    expect(sim.state.workbench.activeWrap?.packaged).toBe(true);

    sim.dispatch({
      type: 'WB_SERVE_WRAP',
      customerSlot: firstCust!.slotIndex,
      wrapSource: 'active',
    });

    expect(sim.state.servedOrders).toBe(1);
    expect(sim.state.combo).toBe(1);
    expect(sim.state.hearthHeat).toBeGreaterThanOrEqual(18);

    // Wait for customer eating animation (0.5s) -> coin pile drops on counter
    for (let i = 0; i < 10; i++) sim.tick(0.1);
    expect(sim.state.coinPiles.length).toBeGreaterThanOrEqual(1);

    // Swipe counter coins -> collectedGold & score increase!
    sim.dispatch({ type: 'UPPER_SWIPE_COINS' });
    expect(sim.state.coinPiles.length).toBe(0);
    expect(sim.state.collectedGold).toBeGreaterThan(0);
    expect(sim.state.score).toBe(sim.state.collectedGold);
  });

  it('triggers OvercookWarn -> BurnedOnFire -> Extinguisher putout cleanly on 1-2 fryer', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-2',
      seed: 100,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);

    // Station Old Man on Bay 1 Spit so Bay 2 Fryer is unguarded and can genuinely overheat!
    sim.dispatch({ type: 'SET_OLDMAN_DUTY', duty: 'SPIT_POST' });

    // Force fryer into READY state with cooked fries
    let fryerKey = '';
    for (const [k, st] of sim.state.stations) {
      if (st.type === 'FRYER') {
        fryerKey = k;
        st.state = 'READY';
        st.item = { kind: 'COOKED_FRIES' };
        st.overcookTimer = 0;
        break;
      }
    }
    expect(fryerKey).not.toBe('');

    // Tick 4.5s -> enters OVERCOOK_WARN (4.0s grace window)
    for (let i = 0; i < 45; i++) sim.tick(0.1);
    expect(sim.state.stations.get(fryerKey)?.state).toBe('OVERCOOK_WARN');

    // Tick 4.5s more -> BURNED_ON_FIRE!
    for (let i = 0; i < 45; i++) sim.tick(0.1);
    const burning = sim.state.stations.get(fryerKey)!;
    expect(burning.onFire).toBe(true);
    expect(burning.state).toBe('BURNED_ON_FIRE');

    // Hand extinguisher to P1 next to fryer -> tap starts 1.8s continuous foam spray!
    sim.state.actors.P1.holding = { kind: 'EXTINGUISHER' };
    sim.state.actors.P1.x = burning.x;
    sim.state.actors.P1.y = Math.min(sim.state.rows - 1, burning.y + 1);
    sim.dispatch({ type: 'TAP_TILE', x: burning.x, y: burning.y });
    for (let t = 0; t < 20; t++) sim.tick(0.1);
    expect(burning.onFire).toBe(false);
    expect(burning.state).toBe('EXTINGUISHED_CHAR');
  });

  it('trained Old Man AI automatically rescues OvercookWarn fryer before it catches fire', () => {
    const { catalog, store } = makeFreshSave(['UPG_STF_01']);
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-2',
      seed: 102,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);

    let fryerKey = '';
    for (const [k, st] of sim.state.stations) {
      if (st.type === 'FRYER') {
        fryerKey = k;
        st.state = 'OVERCOOK_WARN';
        st.item = { kind: 'COOKED_FRIES' };
        st.overcookTimer = 0;
        break;
      }
    }
    expect(fryerKey).not.toBe('');
    // Place Old Man on the same island and tick 3.5s -> Old Man rescues fries before 4.0s ignition!
    sim.state.actors.AI_OR_P2.x = 3;
    sim.state.actors.AI_OR_P2.y = 2;
    for (let i = 0; i < 35; i++) sim.tick(0.1);
    const rescued = sim.state.stations.get(fryerKey)!;
    expect(rescued.onFire).toBe(false);
    expect(['IDLE', 'PROCESSING', 'READY']).toContain(rescued.state);
  });

  it('respects Lv3 anti-burn upgrade immunity on Fryer & Grill', () => {
    const { catalog, store } = makeFreshSave([
      'UPG_FRY_01',
      'UPG_FRY_02',
      'UPG_FRY_03',
      'UPG_FRY_04',
    ]);
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-2',
      seed: 101,
    });
    expect(sim.mods.fryAntiBurn).toBe(true);
    for (let i = 0; i < 25; i++) sim.tick(0.1);

    for (const st of sim.state.stations.values()) {
      if (st.type === 'FRYER') {
        st.state = 'READY';
        st.item = { kind: 'COOKED_FRIES' };
      }
    }
    // Tick 20 full seconds -> must NEVER burn!
    for (let i = 0; i < 200; i++) sim.tick(0.1);
    for (const st of sim.state.stations.values()) {
      if (st.type === 'FRYER') {
        expect(st.onFire).toBe(false);
      }
    }
  });

  it('runs a headless bot cleanly across ALL 20 campaign levels + Endless + 2P Co-op with zero crashes or NaN', () => {
    const { catalog, store } = makeFreshSave([
      'UPG_MEAT_01',
      'UPG_MEAT_02',
      'UPG_MEAT_03',
      'UPG_WRAP_01',
      'UPG_WRAP_02',
      'UPG_WRAP_03',
      'UPG_GRILL_01',
      'UPG_GRILL_02',
      'UPG_GRILL_03',
      'UPG_FRY_01',
      'UPG_FRY_02',
      'UPG_FRY_03',
      'UPG_FRY_04',
      'UPG_DRK_01',
      'UPG_DRK_02',
      'UPG_DRK_03',
      'UPG_STF_01',
      'UPG_SEC_01',
      'UPG_SEC_02',
    ]);

    const targets: Array<{ mode: 'campaign' | 'endless' | 'coop_2p'; levelId?: string }> = [
      ...catalog.levels.campaign_levels.map((l) => ({ mode: 'campaign' as const, levelId: l.id })),
      { mode: 'endless' },
      { mode: 'coop_2p' },
    ];

    for (const tgt of targets) {
      const sim = new StageSimulation(catalog, store.getState(), {
        mode: tgt.mode,
        levelId: tgt.levelId,
        seed: 777,
      });

      // Simulate 40s of active play (covers full gimmick cycles for truck split, pirate tilt, lava, bridges!)
      for (let step = 0; step < 400; step++) {
        sim.tick(0.1);
        // Bot serves any waiting classic/custom wraps using available trays & wakes sleeping Old Man
        if (step % 10 === 0) {
          if (sim.state.oldManSleeping) {
            sim.dispatch({ type: 'WAKE_OLDMAN' });
          }
          for (const c of sim.state.customers) {
            if (!c || c.phase !== 'WAITING') continue;
            const wrapOrd = c.items.find((it) => it.kind === 'wrap' && !it.fulfilled);
            if (wrapOrd && !wrapOrd.requiresGrill && sim.state.workbench.trays.meat > 0) {
              sim.dispatch({ type: 'WB_TAP_MAT' });
              sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
              if (wrapOrd.modifiers.includes('MOD_DOUBLE_MEAT')) {
                sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
              }
              if ((wrapOrd.requiredBitmask & WrapBit.PICKLE) !== 0 && !wrapOrd.modifiers.includes('MOD_NO_PICKLE')) {
                if (sim.state.workbench.trays.pickle <= 0) {
                  sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
                  sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
                  sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
                }
                sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
              }
              if ((wrapOrd.requiredBitmask & WrapBit.MAYO) !== 0 && !wrapOrd.modifiers.includes('MOD_NO_SAUCE')) {
                sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'mayo' });
              }
              sim.dispatch({ type: 'WB_SWIPE_ROLL' });
              sim.dispatch({ type: 'WB_PACKAGE_WRAP', slotIndex: -1 });
              sim.dispatch({ type: 'WB_SERVE_WRAP', customerSlot: c.slotIndex, wrapSource: 'active' });
              break;
            }
          }
          sim.dispatch({ type: 'UPPER_SWIPE_COINS' });
          if (sim.state.thief.active) sim.dispatch({ type: 'UPPER_WHACK_THIEF' });
        }
      }

      expect(Number.isFinite(sim.state.score), `${tgt.mode}:${tgt.levelId} score finite`).toBe(true);
      expect(Number.isFinite(sim.state.actors.P1.x), `${tgt.mode}:${tgt.levelId} P1.x finite`).toBe(true);
      expect(Number.isFinite(sim.state.actors.P1.y), `${tgt.mode}:${tgt.levelId} P1.y finite`).toBe(true);

      // Workbench Completeness Invariant: EVERY ingredient required by unlocked_recipes MUST be exposed on workbench!
      const scope = computeActiveWorkbenchScope(catalog, sim.unlockedRecipes, sim.mods);
      for (const rId of sim.unlockedRecipes) {
        const rec = catalog.recipeById.get(rId);
        if (!rec) continue;
        if (rec.type === 'wrap') {
          const m = parseHexBitmask(rec.required_bitmask);
          if ((m & WrapBit.PICKLE) !== 0) expect(scope.wrapTrays).toContain('pickle');
          if ((m & WrapBit.MAYO) !== 0) expect(scope.wrapTrays).toContain('mayo');
          if ((m & WrapBit.FRIES) !== 0) expect(scope.wrapTrays).toContain('fries');
          if ((m & WrapBit.TOMATO_ONION) !== 0) expect(scope.wrapTrays).toContain('tomatoOnion');
          if ((m & WrapBit.CHEESE) !== 0) expect(scope.wrapTrays).toContain('cheese');
          if ((m & WrapBit.POMEGRANATE) !== 0) expect(scope.wrapTrays).toContain('pomegranate');
          if ((m & WrapBit.HARISSA) !== 0) expect(scope.wrapTrays).toContain('harissa');
        }
      }
    }
  });
});

describe('V6 Mature Dual-Core Gameplay: 3-Tier Bowls, Brass Sear Dial, Old Man Duties & P&L Ledger', () => {
  it('Real 3-Tier Terracotta Bowls deplete to 0, trigger direct Spit-to-Bowl carving refill, and award Golden Freshness payout & patience heal', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 42,
    });
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    const firstCust = sim.state.customers.find((c) => c && c.phase === 'WAITING')!;
    expect(firstCust).toBeDefined();

    // Empty meat bowl (`trays.meat === 0`) blocks free infinite meat and opens direct Spit-to-Bowl carving!
    sim.state.workbench.trays.meat = 0;
    sim.state.workbench.freshTrays.meat = 0;
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    expect(sim.state.workbench.activeWrap).not.toBeNull();
    expect((sim.state.workbench.activeWrap!.bitmask & WrapBit.MEAT_1X) === 0).toBe(true);
    expect(sim.state.activeSpitShave?.directToBowl).toBe(true);

    // Complete 2 downward knife strokes -> meat bowl refills directly with fresh roasted meat!
    sim.dispatch({ type: 'SPIT_SWIPE_STROKE' });
    sim.dispatch({ type: 'SPIT_SWIPE_STROKE' });
    expect(sim.state.activeSpitShave).toBeNull();
    expect(sim.state.workbench.trays.meat).toBeGreaterThan(0);

    // Drain freshTrays only (keep base bowl stock) -> crafts standard wrap with freshCount === 0
    sim.state.workbench.freshTrays.meat = 0;
    const stockBefore = sim.state.workbench.trays.meat;
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    expect((sim.state.workbench.activeWrap!.bitmask & WrapBit.MEAT_1X) !== 0).toBe(true);
    expect(sim.state.workbench.activeWrap!.freshCount).toBe(0);
    expect(sim.state.workbench.trays.meat).toBe(stockBefore - 1);

    sim.dispatch({ type: 'WB_SWIPE_ROLL' });
    sim.dispatch({ type: 'WB_AUTO_SERVE_WRAP', wrapSource: 'active' });
    expect(sim.state.servedOrders).toBe(1);
    const baseGold = firstCust.pendingGold;
    expect(baseGold).toBeGreaterThan(0);

    // Wait for next customer and serve with Golden Fresh charges -> higher payout & patience heal!
    for (let i = 0; i < 200; i++) {
      sim.tick(0.1);
      if (sim.state.customers.some((c) => c && c.phase === 'WAITING')) break;
    }
    const secondCust = sim.state.customers.find((c) => c && c.phase === 'WAITING')!;
    expect(secondCust).toBeDefined();
    secondCust.patience = secondCust.maxPatience * 0.6;
    const patBefore = secondCust.patience;

    sim.state.workbench.trays.meat = 6;
    sim.state.workbench.trays.pickle = 6;
    sim.state.workbench.trays.mayo = 6;
    sim.state.workbench.freshTrays.meat = 4;
    sim.state.workbench.freshTrays.pickle = 4;
    sim.state.workbench.freshTrays.mayo = 4;
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    const reqMask = secondCust.items[0]?.requiredBitmask ?? WrapBit.MEAT_1X;
    if ((reqMask & WrapBit.PICKLE) !== 0) sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
    if ((reqMask & WrapBit.MAYO) !== 0) sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'mayo' });
    expect(sim.state.workbench.activeWrap!.freshCount).toBeGreaterThanOrEqual(1);
    expect(sim.state.workbench.freshTrays.meat).toBe(3);

    sim.dispatch({ type: 'WB_SWIPE_ROLL' });
    sim.dispatch({ type: 'WB_SERVE_WRAP', customerSlot: secondCust.slotIndex, wrapSource: 'active' });
    expect(secondCust.patience).toBeGreaterThan(patBefore);
    expect(secondCust.pendingGold).toBeGreaterThan(baseGold);
  });

  it('Autonomous Dual-Chef Brigade spawns BOTH P1 and Red-Fez Old Man from 1-1 and restocks with ZERO kitchen clicks', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 42,
    });
    expect(sim.state.actors.AI_OR_P2.x).toBeGreaterThanOrEqual(0);
    expect(sim.state.actors.AI_OR_P2.y).toBeGreaterThanOrEqual(0);

    // Drain meat freshTrays to 0 and tick 14s with ZERO kitchen taps -> stationed SPIT_POST Old Man restocks!
    expect(sim.state.oldManDuty).toBe('SPIT_POST');
    sim.state.workbench.freshTrays.meat = 0;
    sim.state.workbench.trays.meat = 0;
    for (let i = 0; i < 140; i++) sim.tick(0.1);
    expect(sim.state.workbench.freshTrays.meat).toBeGreaterThan(0);

    // V7 Single-Bay Guard: switching Old Man away from Spit to HALL_GUARD stops silent background meat auto-fill!
    sim.dispatch({ type: 'SET_OLDMAN_DUTY', duty: 'HALL_GUARD' });
    sim.state.workbench.trays.meat = 0;
    sim.state.workbench.freshTrays.meat = 0;
    for (let i = 0; i < 80; i++) sim.tick(0.1);
    expect(sim.state.workbench.trays.meat).toBe(0);
  });

  it('Near-Thumb Unified Boost Pill executes GOLDEN_SIZZLE (0s walk +4 fresh), AERIAL_RELAY & EXTINGUISH', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-2',
      seed: 99,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);

    // 1. GOLDEN_SIZZLE on ready FRYER -> instant +4 freshTrays.fries & +22 hearthHeat!
    const fryer = Array.from(sim.state.stations.values()).find((s) => s.type === 'FRYER')!;
    fryer.state = 'READY';
    fryer.item = { kind: 'COOKED_FRIES' };
    fryer.overcookTimer = 0.2;
    sim.state.workbench.freshTrays.fries = 0;
    sim.state.hearthHeat = 0;
    sim.tick(0.05);
    expect(sim.state.nearThumbPrompt?.kind).toBe('GOLDEN_SIZZLE');

    sim.drainEvents();
    sim.dispatch({ type: 'TRIGGER_NEAR_THUMB_BOOST' });
    const evs = sim.drainEvents();
    expect(sim.state.workbench.freshTrays.fries).toBe(4);
    expect(sim.state.hearthHeat).toBe(22);
    expect(evs.some((e) => e.type === 'FLY_RESTOCK' && e.tray === 'fries' && e.isGolden === true)).toBe(true);

    // 2. AERIAL_RELAY when P1 holds CHOPPED_POTATO >= 1.8 tiles from idle FRYER -> instant projectile!
    sim.state.actors.P1.x = Math.min(sim.state.cols - 2, fryer.x + 3);
    sim.state.actors.P1.y = fryer.y;
    sim.state.actors.P1.holding = { kind: 'CHOPPED_POTATO' };
    sim.state.actors.P1.manualControlTimer = 5.0;
    sim.tick(0.05);
    expect(sim.state.nearThumbPrompt?.kind).toBe('AERIAL_RELAY');

    sim.dispatch({ type: 'TRIGGER_NEAR_THUMB_BOOST' });
    expect(sim.state.projectiles.length).toBeGreaterThanOrEqual(1);
    expect(sim.state.hearthHeat).toBe(44);

    // 3. EXTINGUISH priority when fryer is OVERCOOK_WARN -> immediate rescue!
    fryer.state = 'OVERCOOK_WARN';
    fryer.item = { kind: 'COOKED_FRIES' };
    sim.tick(0.05);
    expect(sim.state.nearThumbPrompt?.kind).toBe('EXTINGUISH');
    sim.dispatch({ type: 'TRIGGER_NEAR_THUMB_BOOST' });
    expect(fryer.state).toBe('IDLE');
  });

  it('Hearth Fever (100% -> 10s auto-tortilla + x1.5 + auto-coin magnet) & Old Man 10s whirlwind auto-crit', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-2',
      seed: 105,
    });
    for (let i = 0; i < 35; i++) sim.tick(0.1);

    // Feed mistake wrap to peeking Old Man -> 12.0s whirlwind!
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'WB_FEED_WRAP_TO_OLDMAN', slotIndex: -1 });
    expect(sim.state.workbench.activeWrap).toBeNull();
    expect(sim.state.actors.AI_OR_P2.speedBuffTimer).toBe(12.0);

    // Trigger 100% Hearth Fever via Golden Sizzle boost at hearthHeat = 85 -> 10s Fever + auto-tortilla + coin auto-sweep!
    const fryer = Array.from(sim.state.stations.values()).find((s) => s.type === 'FRYER')!;
    fryer.state = 'READY';
    fryer.item = { kind: 'COOKED_FRIES' };
    sim.state.hearthHeat = 85;
    sim.state.actors.AI_OR_P2.speedBuffTimer = 0;
    sim.tick(0.05);
    sim.dispatch({ type: 'TRIGGER_NEAR_THUMB_BOOST' });
    expect(sim.state.hearthFeverTimer).toBe(10.0);
    expect(sim.state.workbench.activeWrap).not.toBeNull(); // auto-laid flatbread!

    // Coin pile dropped during Fever auto-sweeps with +25% bonus after 0.3s!
    sim.state.coinPiles.push({ id: 888, slotIndex: 0, amount: 40, xRatio: 0.2, age: 0.35 });
    const goldBefore = sim.state.collectedGold;
    sim.tick(0.1);
    expect(sim.state.coinPiles.length).toBe(0);
    expect(sim.state.collectedGold).toBe(goldBefore + 50); // 40 * 1.25 = 50!
  });

  it('Brass Sear Dial on [压烤铁板槽] holds in Golden Sear Window, pulls goldenCrisp (+35%) on WB_PULL_GRILL, and penalizes burn waste', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-4',
      seed: 14,
    });
    for (let i = 0; i < 30; i++) sim.tick(0.1);

    // 1. Open wrap with meat -> send to Cast-Iron Panini Press
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'WB_SEND_WRAP_TO_GRILL', slotIndex: -1 });
    expect(sim.state.workbench.activeWrap).toBeNull();

    // Tick into Golden Sear Window (`state === 'READY'`) -> press holds awaiting golden pull!
    const grill = Array.from(sim.state.stations.values()).find((s) => s.type === 'GRILL')!;
    for (let i = 0; i < 28; i++) {
      sim.tick(0.1);
      if (grill.state === 'READY') break;
    }
    expect(grill.state).toBe('READY');

    // Pull during Golden Sear Window -> goldenCrisp === true, grilled === true, packaged === true!
    sim.dispatch({ type: 'WB_PULL_GRILL' });
    const returned = sim.state.workbench.stagingSlots[0];
    expect(returned).not.toBeNull();
    expect(returned?.grilled).toBe(true);
    expect(returned?.goldenCrisp).toBe(true);
    expect(returned?.packaged).toBe(true);

    // 2. Move Old Man off Bay 3 Grill (`SPIT_POST`), then neglecting a grilled wrap past OVERCOOK_WARN triggers burn fire & -12 gold waste ledger penalty!
    sim.dispatch({ type: 'SET_OLDMAN_DUTY', duty: 'SPIT_POST' });
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'WB_SEND_WRAP_TO_GRILL', slotIndex: -1 });
    for (let i = 0; i < 95; i++) {
      sim.tick(0.1);
      if (grill.state === 'BURNED_ON_FIRE') break;
    }
    expect(grill.state).toBe('BURNED_ON_FIRE');
    expect(sim.state.wasteCount).toBeGreaterThanOrEqual(1);
    expect(sim.state.wastePenaltyGold).toBeGreaterThanOrEqual(12);

    // 3. Serving a customer automatically sweeps existing coin pile at that slot!
    const waiting = sim.state.customers.find((c) => c && c.phase === 'WAITING');
    if (waiting) {
      sim.state.coinPiles.push({ id: 777, slotIndex: waiting.slotIndex, amount: 30, xRatio: 0.2, age: 0.1 });
      const goldBefore = sim.state.collectedGold;
      sim.dispatch({ type: 'WB_TAP_MAT' });
      sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
      sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
      sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'mayo' });
      sim.dispatch({ type: 'WB_SWIPE_ROLL' });
      sim.dispatch({ type: 'WB_SERVE_WRAP', customerSlot: waiting.slotIndex, wrapSource: 'active' });
      if (sim.state.servedOrders > 0) {
        expect(sim.state.collectedGold).toBeGreaterThanOrEqual(goldBefore + 30);
      }
    }
  });

  it('Red-Fez Old Man HALL_GUARD duty auto-whacks Thief, sweeps aged coins, and tracks V6 itemized P&L ledger', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-5',
      seed: 15,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);

    sim.dispatch({ type: 'SET_OLDMAN_DUTY', duty: 'HALL_GUARD' });
    expect(sim.state.oldManDuty).toBe('HALL_GUARD');

    // Spawn an active thief and an aged coin pile -> HALL_GUARD auto-defends & collects!
    sim.state.coinPiles.push({ id: 501, slotIndex: 0, amount: 35, xRatio: 0.3, age: 2.2 });
    sim.state.thief = { active: true, hp: 2, maxHp: 3, stealTimer: 4.5, targetCoinId: 501, stunTimer: 0 };
    const goldBefore = sim.state.collectedGold;

    for (let i = 0; i < 35; i++) sim.tick(0.1);
    expect(sim.state.thief.active).toBe(false);
    expect(sim.state.bountyGold).toBeGreaterThan(0);
    expect(sim.state.collectedGold).toBeGreaterThanOrEqual(goldBefore + 35);

    // Feeding mistake wrap logs -6 waste penalty into P&L ledger
    const wasteBefore = sim.state.wastePenaltyGold;
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'WB_FEED_WRAP_TO_OLDMAN', slotIndex: -1 });
    expect(sim.state.wastePenaltyGold).toBe(wasteBefore + 6);
  });

  it('executes authentic Spit downward knife-shaving strokes -> Pass P delivery & J raw meat reload', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-4',
      seed: 42,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);
    sim.drainEvents();

    const spit = Array.from(sim.state.stations.values()).find((s) => s.type === 'SPIT')!;
    const pass = Array.from(sim.state.stations.values()).find((s) => s.type === 'PASS')!;
    const meatCrate = Array.from(sim.state.stations.values()).find((s) => s.type === 'CRATE_MEAT')!;
    expect(spit && pass && meatCrate).toBeTruthy();

    // Tap SPIT -> chef walks over and opens activeSpitShave (2 downward strokes at Lv0!)
    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: spit.x, y: spit.y });
    for (let i = 0; i < 30; i++) sim.tick(0.1);
    expect(sim.state.activeSpitShave).not.toBeNull();
    expect(sim.state.activeSpitShave?.strokesNeeded).toBe(2);

    sim.dispatch({ type: 'SPIT_SWIPE_STROKE' });
    expect(sim.state.actors.P1.holding).toBeNull();
    sim.dispatch({ type: 'SPIT_SWIPE_STROKE' });
    expect(sim.state.activeSpitShave).toBeNull();
    expect(sim.state.actors.P1.holding?.kind).toBe('COOKED_MEAT_PORTION');

    // Deliver meat to Pass P -> tray increases & FLY_RESTOCK emitted!
    sim.state.workbench.trays.meat = 0;
    sim.drainEvents();
    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: pass.x, y: pass.y });
    for (let i = 0; i < 30; i++) sim.tick(0.1);
    const events = sim.drainEvents();
    expect(sim.state.workbench.trays.meat).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'FLY_RESTOCK' && e.tray === 'meat')).toBe(true);

    // Empty spit requires carrying RAW_MEAT_CONE from CRATE_MEAT (J)!
    spit.spitPortions = 0;
    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: spit.x, y: spit.y });
    for (let i = 0; i < 25; i++) sim.tick(0.1);
    expect(spit.spitPortions).toBe(0);

    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: meatCrate.x, y: meatCrate.y });
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    expect(sim.state.actors.P1.holding?.kind).toBe('RAW_MEAT_CONE');

    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: spit.x, y: spit.y });
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    expect(spit.spitPortions).toBe(spit.spitMaxPortions);
  });

  it('executes authentic Overcooked O -> C (1.8s continuous chop) -> F (4.5s parallel fry) -> P fries loop', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-2',
      seed: 99,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);
    sim.state.actors.AI_OR_P2.manualControlTimer = 99;

    const crateO = Array.from(sim.state.stations.values()).find((s) => s.type === 'CRATE_POTATO')!;
    const chopC = Array.from(sim.state.stations.values()).find((s) => s.type === 'CHOP')!;
    const fryerF = Array.from(sim.state.stations.values()).find((s) => s.type === 'FRYER')!;
    const passP = Array.from(sim.state.stations.values()).find((s) => s.type === 'PASS')!;

    sim.state.workbench.trays.fries = 0;

    // Step 1: Pick RAW_POTATO from O
    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: crateO.x, y: crateO.y });
    for (let i = 0; i < 30; i++) sim.tick(0.1);
    expect(sim.state.actors.P1.holding?.kind).toBe('RAW_POTATO');

    // Step 2: Drop on C -> continuous 1.8s chop -> auto-picks up CHOPPED_POTATO!
    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: chopC.x, y: chopC.y });
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    expect(sim.state.actors.P1.holding?.kind).toBe('CHOPPED_POTATO');

    // Step 3: Drop into F -> hands free for 4.5s parallel fry!
    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: fryerF.x, y: fryerF.y });
    for (let i = 0; i < 20; i++) sim.tick(0.1);
    expect(sim.state.actors.P1.holding).toBeNull();
    expect(fryerF.state).toBe('PROCESSING');

    // Tick 4.6s -> READY!
    for (let i = 0; i < 46; i++) sim.tick(0.1);
    expect(fryerF.state).toBe('READY');
    expect(fryerF.item?.kind).toBe('COOKED_FRIES');

    // Step 4: Scoop fries & walk to P -> fries tray increments!
    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: fryerF.x, y: fryerF.y });
    for (let i = 0; i < 20; i++) sim.tick(0.1);
    expect(sim.state.actors.P1.holding?.kind).toBe('COOKED_FRIES');

    sim.drainEvents();
    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: passP.x, y: passP.y });
    for (let i = 0; i < 30; i++) sim.tick(0.1);
    expect(sim.state.workbench.trays.fries).toBe(4);
    expect(sim.drainEvents().some((e) => e.type === 'FLY_RESTOCK' && e.tray === 'fries')).toBe(true);
  });

  it('supports cross-gap slingshot THROW_RAW for CHOPPED_POTATO -> FRYER and DIRTY_BOWL -> SINK / shatter', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '3-4',
      seed: 123,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);

    const sink = Array.from(sim.state.stations.values()).find((s) => s.type === 'SINK')!;
    expect(sink).toBeDefined();

    // 1. Throw DIRTY_BOWL cleanly into SINK
    const beforeDirty = sink.dirtyBowlsWaiting;
    sim.state.actors.P1.holding = { kind: 'DIRTY_BOWL' };
    sim.dispatch({ type: 'THROW_RAW', targetX: sink.x, targetY: sink.y });
    for (let i = 0; i < 10; i++) sim.tick(0.1);
    expect(sink.dirtyBowlsWaiting).toBe(beforeDirty + 1);

    // 2. Throw DIRTY_BOWL onto empty floor (keep partner clear of 1.35-tile catch radius) -> shatters (-15 score) and respawns in 3.0s
    sim.state.score = 100;
    sim.state.actors.AI_OR_P2.x = 7;
    sim.state.actors.AI_OR_P2.y = 5;
    sim.state.actors.AI_OR_P2.path = [];
    sim.state.actors.AI_OR_P2.manualControlTimer = 5;
    sim.state.actors.P1.holding = { kind: 'DIRTY_BOWL' };
    sim.dispatch({ type: 'THROW_RAW', targetX: 3, targetY: 3 });
    for (let i = 0; i < 10; i++) sim.tick(0.1);
    expect(sim.state.score).toBe(85);
    expect(sim.state.pendingBowlRespawns.length).toBeGreaterThanOrEqual(1);

    // 3. Throw CHOPPED_POTATO directly across split food-truck gap into idle FRYER on 2-1!
    const sim21 = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '2-1',
      seed: 21,
    });
    for (let i = 0; i < 25; i++) sim21.tick(0.1);
    const fryer21 = Array.from(sim21.state.stations.values()).find((s) => s.type === 'FRYER')!;
    expect(fryer21).toBeDefined();
    sim21.state.actors.P1.holding = { kind: 'CHOPPED_POTATO' };
    sim21.dispatch({ type: 'THROW_RAW', targetX: fryer21.x, targetY: fryer21.y });
    for (let i = 0; i < 10; i++) sim21.tick(0.1);
    expect(fryer21.state).toBe('PROCESSING');
    expect(fryer21.item?.kind).toBe('CHOPPED_POTATO');
  });

  it('1-tap KITCHEN_SMART_DISPATCH on a burning fryer fetches E, sprays 1.8s continuously, clears char & returns E', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-2',
      seed: 100,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);

    let fryer: { x: number; y: number } | null = null;
    for (const st of sim.state.stations.values()) {
      if (st.type === 'FRYER') {
        st.onFire = true;
        st.state = 'BURNED_ON_FIRE';
        st.item = { kind: 'COOKED_FRIES' };
        fryer = { x: st.x, y: st.y };
        break;
      }
    }
    expect(fryer).not.toBeNull();

    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: fryer!.x, y: fryer!.y });
    expect(sim.state.actors.P1.taskQueue[0]?.kind).toBe('AUTO_EXTINGUISH');

    // Run 7 seconds (real travel to E + travel to fryer + real 1.8s spray + return E!)
    for (let i = 0; i < 70; i++) sim.tick(0.1);

    const resolved = sim.state.stations.get(`${fryer!.x},${fryer!.y}`)!;
    expect(resolved.onFire).toBe(false);
    expect(['IDLE', 'PROCESSING', 'READY']).toContain(resolved.state);
  });

  it('enforces V8 Lv0 active flatbread slap gate, Z-sauce drizzle, 1-step roll+sleeve & Old Man 12s whirlwind buff', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 42,
    });
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    sim.drainEvents();

    // V8 L1.1 Active Flatbread Slap Gate: at Lv0 (!autoTortilla), tapping meat bowl on an empty mat does NOT auto-lay!
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    expect(sim.state.workbench.activeWrap).toBeNull();

    // Tapping mat slaps flatbread -> tapping meat bowl adds meat cleanly!
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    expect(sim.state.workbench.activeWrap).not.toBeNull();
    expect(sim.state.workbench.activeWrap!.tortillaLaid).toBe(true);
    expect((sim.state.workbench.activeWrap!.bitmask & WrapBit.MEAT_1X) !== 0).toBe(true);

    // Z-drizzle mayo -> feed mistake wrap to Old Man -> 12.0s whirlwind!
    sim.dispatch({ type: 'WB_DRIZZLE_SAUCE', tray: 'mayo' });
    expect((sim.state.workbench.activeWrap!.bitmask & WrapBit.MAYO) !== 0).toBe(true);

    sim.dispatch({ type: 'WB_FEED_WRAP_TO_OLDMAN', slotIndex: -1 });
    expect(sim.state.workbench.activeWrap).toBeNull();
    expect(sim.state.actors.AI_OR_P2.speedBuffTimer).toBe(12.0);

    // Now make classic wrap -> 1-step upward swipe rolls & sleeves -> 1-tap auto-serve!
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'WB_SWIPE_ROLL' });
    expect(sim.state.workbench.activeWrap?.packaged).toBe(true);

    sim.dispatch({ type: 'WB_AUTO_SERVE_WRAP', wrapSource: 'active' });
    const events = sim.drainEvents();
    expect(sim.state.servedOrders).toBe(1);
    expect(events.some((e) => e.type === 'FLY_SERVE' && e.spriteKey === 'food_wrap_sleeved')).toBe(true);
  });

  it('triggers NPC_CUST_BEGGAR lateral dine-and-dash bonk, NPC_HAZARD_THIEF whack & Basbousa +45% patience freeze', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-5',
      seed: 15,
    });
    for (let i = 0; i < 30; i++) sim.tick(0.1);

    // Inject NPC_CUST_BEGGAR into slot 0 finishing eating -> enters BEGGAR_FLEEING & moves laterally!
    sim.state.customers[0] = {
      slotIndex: 0,
      customerId: 901,
      npcId: 'NPC_CUST_BEGGAR',
      nameCn: '逃单街头乞丐',
      role: 'customer_beggar',
      strictAccuracy: false,
      tipMultiplier: 1,
      phase: 'EATING',
      phaseTimer: 0.1,
      patience: 30,
      maxPatience: 35,
      expression: 'CHEW',
      items: [],
      pendingGold: 42,
      bonksNeeded: 2,
      bonksDone: 0,
      isSultan: false,
      lateralX: 0.125,
      exitX: 0.05,
      basbousaFed: false,
      patienceFreezeTimer: 0,
    };
    sim.tick(0.15);
    expect(sim.state.customers[0]?.phase).toBe('BEGGAR_FLEEING');
    const x0 = sim.state.customers[0]!.lateralX;
    sim.tick(0.8);
    expect(sim.state.customers[0]!.lateralX).not.toBe(x0);

    // 2 head bonks recover 42 + 10 = 52 gold onto the wooden sill!
    sim.dispatch({ type: 'UPPER_BONK_BEGGAR', customerSlot: 0 });
    expect(sim.state.customers[0]).not.toBeNull();
    sim.dispatch({ type: 'UPPER_BONK_BEGGAR', customerSlot: 0 });
    expect(sim.state.customers[0]).toBeNull();
    expect(sim.state.coinPiles.some((p) => p.amount === 52)).toBe(true);

    // Basbousa rescue heals +45% patience, locks for 6.0s, and enforces max 1 per customer
    sim.state.workbench.trays.basbousa = 2;
    sim.state.customers[1] = {
      slotIndex: 1,
      customerId: 902,
      npcId: 'NPC_CUST_OFFICE',
      nameCn: '上班族',
      role: 'customer_impatient',
      strictAccuracy: false,
      tipMultiplier: 1.25,
      phase: 'WAITING',
      phaseTimer: 0,
      patience: 10,
      maxPatience: 40,
      expression: 'ANGRY',
      items: [],
      pendingGold: 0,
      bonksNeeded: 0,
      bonksDone: 0,
      isSultan: false,
      lateralX: 0.375,
      exitX: 0.05,
      basbousaFed: false,
      patienceFreezeTimer: 0,
    };
    sim.dispatch({ type: 'UPPER_FEED_BASBOUSA', customerSlot: 1 });
    expect(sim.state.customers[1]!.patience).toBeCloseTo(28, 1);
    expect(sim.state.customers[1]!.patienceFreezeTimer).toBe(6.0);
    expect(sim.state.workbench.trays.basbousa).toBe(1);
    // Second feed blocked!
    sim.dispatch({ type: 'UPPER_FEED_BASBOUSA', customerSlot: 1 });
    expect(sim.state.workbench.trays.basbousa).toBe(1);

    // Thief whack 3 times knocks out for +15 gold bounty!
    sim.state.thief = { active: true, hp: 3, maxHp: 3, stealTimer: 2.8, targetCoinId: null, stunTimer: 0 };
    const goldBefore = sim.state.collectedGold;
    sim.dispatch({ type: 'UPPER_WHACK_THIEF' });
    sim.dispatch({ type: 'UPPER_WHACK_THIEF' });
    sim.dispatch({ type: 'UPPER_WHACK_THIEF' });
    expect(sim.state.thief.active).toBe(false);
    expect(sim.state.collectedGold).toBe(goldBefore + 15);
  });

  it('1-3 exposes BOTH fries & orange_juice (R11_BOXED_ORANGE_JUICE) on workbench and fulfills orange_juice orders cleanly', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-3',
      seed: 130,
    });

    const scope = computeActiveWorkbenchScope(catalog, sim.unlockedRecipes, sim.mods);
    expect(scope.sideTrays).toContain('fries');
    expect(scope.sideTrays).toContain('orange_juice');
    expect(sim.state.workbench.trays.fries).toBe(3);
    expect(sim.state.workbench.trays.orangeJuice).toBe(3);

    // Run until a customer orders R11_BOXED_ORANGE_JUICE -> verify kind is 'orange_juice' (NEVER 'wrap'!)
    let juiceCustomerSlot: number | null = null;
    for (let step = 0; step < 300; step++) {
      sim.tick(0.1);
      for (const c of sim.state.customers) {
        if (!c || c.phase !== 'WAITING') continue;
        const ojItem = c.items.find((it) => it.recipeId === 'R11_BOXED_ORANGE_JUICE');
        if (ojItem) {
          expect(ojItem.kind).toBe('orange_juice');
          juiceCustomerSlot = c.slotIndex;
          break;
        }
      }
      if (juiceCustomerSlot !== null) break;
      // Clear first customer if needed to cycle new spawns
      if (step % 40 === 35) {
        for (let i = 0; i < sim.state.customers.length; i++) {
          const c = sim.state.customers[i];
          if (c && !c.items.some((it) => it.recipeId === 'R11_BOXED_ORANGE_JUICE')) {
            sim.state.customers[i] = null;
          }
        }
      }
    }

    expect(juiceCustomerSlot).not.toBeNull();
    const ojBefore = sim.state.workbench.trays.orangeJuice;
    sim.dispatch({ type: 'WB_AUTO_SERVE_SIDE', side: 'orange_juice' });
    expect(sim.state.workbench.trays.orangeJuice).toBe(ojBefore - 1);
    const ojOrder = sim.state.customers[juiceCustomerSlot!]!.items.find(
      (it) => it.recipeId === 'R11_BOXED_ORANGE_JUICE',
    );
    expect(ojOrder?.fulfilled).toBe(true);
  });

  it('1-3 V7 single-bay FRY_PREP guard auto-restocks fries without fire, while player taps Bay 4 for orange juice', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-3',
      seed: 131,
    });
    // Skip 2s countdown
    for (let i = 0; i < 25; i++) sim.tick(0.1);
    expect(sim.state.oldManDuty).toBe('FRY_PREP');

    // Drain fries & orange juice to 0 with 0 upgrades purchased
    sim.state.workbench.trays.fries = 0;
    sim.state.workbench.freshTrays.fries = 0;
    sim.state.workbench.trays.orangeJuice = 0;

    // Tap empty fries side card -> drops fryer basket & focuses fries cleanly
    sim.dispatch({ type: 'WB_AUTO_SERVE_SIDE', side: 'fries' });
    expect(sim.state.priorityRestockTray).toBe('fries');

    const om = sim.state.actors.AI_OR_P2;
    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: Math.round(om.x), y: Math.round(om.y) });
    // Tapping Old Man in solo mode must NEVER lock P1 into manualControlTimer!
    expect(sim.state.actors.P1.manualControlTimer).toBe(0);

    // Tick 12 seconds -> FRY_PREP Old Man lifts & restocks fries with ZERO fire, while unassigned Bay 4 orange juice stays 0!
    for (let i = 0; i < 120; i++) sim.tick(0.1);

    expect(sim.state.workbench.trays.fries).toBeGreaterThanOrEqual(4);
    expect(sim.state.workbench.trays.orangeJuice).toBe(0);
    const fryer = Array.from(sim.state.stations.values()).find((s) => s.type === 'FRYER')!;
    expect(fryer.onFire).toBe(false);

    // Direct 1-tap on Bay 4 (or empty orange_juice side card) pours & refills orangeJuice (+3 cups)!
    sim.dispatch({ type: 'BAY_TAP_DRINK_SOUP' });
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    expect(sim.state.workbench.trays.orangeJuice).toBeGreaterThanOrEqual(3);
  });

  it('SaveStore.mergeExternalSave monotonically merges cloud/IDB saves without ever regressing progress', () => {
    const { store: localStore } = makeFreshSave();
    const { store: cloudStore } = makeFreshSave();

    // Local has cleared 1-1 with 2 stars; cloud has cleared 1-1 (3 stars) + 1-2 (2 stars) + owns UPG_MEAT_01
    localStore.recordStageResult('1-1', 430, 120);
    cloudStore.recordStageResult('1-1', 560, 180);
    cloudStore.recordStageResult('1-2', 750, 220);
    cloudStore.addGold(500);
    cloudStore.purchaseUpgrade('UPG_MEAT_01');

    // Merge richer cloud save into local
    const changed = localStore.mergeExternalSave(cloudStore.getState());
    expect(changed).toBe(true);
    expect(localStore.getState().campaign_records['1-1']?.stars).toBe(3);
    expect(localStore.getState().campaign_records['1-1']?.best_score).toBe(560);
    expect(localStore.getState().campaign_records['1-2']?.stars).toBe(2);
    expect(localStore.getState().owned_upgrades).toContain('UPG_MEAT_01');

    // Merging an empty default save must NEVER wipe progress!
    const { store: emptyStore } = makeFreshSave();
    const regressed = localStore.mergeExternalSave(emptyStore.getState());
    expect(regressed).toBe(false);
    expect(localStore.getTotalStars()).toBe(5);
    expect(localStore.getState().owned_upgrades).toContain('UPG_MEAT_01');
  });

  it('CustomerDirector Zero Empty-Window Dead Air brings next customer within 1.8s when counter clears', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 53,
    });
    // Skip countdown + wait for first customer
    for (let i = 0; i < 35; i++) sim.tick(0.1);
    const firstCust = sim.state.customers.find((c) => c && c.phase === 'WAITING');
    expect(firstCust).toBeDefined();

    // Serve first customer & clear window immediately
    sim.state.customers[firstCust!.slotIndex] = null;
    sim.state.spawnHoldTimer = 11.0; // simulate long wave gap

    // Tick just 2.0s -> Zero Empty-Window Dead Air MUST clamp wait <= 1.0s and walk in next customer!
    for (let i = 0; i < 20; i++) sim.tick(0.1);
    const nextCust = sim.state.customers.find((c) => c !== null);
    expect(nextCust).toBeDefined();
  });

  it('Thief only spawns on aged coins (>= 2.6s), activates WHACK_THIEF Near-Thumb prompt + tutorial in all modes, and is foiled by coin sweep', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'endless',
      seed: 5401,
    });
    // Skip countdown
    for (let i = 0; i < 22; i++) sim.tick(0.1);

    // 1. Fresh coin pile (age 0..2.0s) must NEVER trigger the Thief!
    sim.state.coinPiles = [{ id: 501, slotIndex: 0, amount: 45, xRatio: 0.3, age: 0 }];
    for (let i = 0; i < 20; i++) {
      sim.tick(0.1);
      expect(sim.state.thief.active).toBe(false);
    }

    // 2. Once coins sit >= 2.6s, Thief eventually spawns with generous 5.2s timer
    sim.state.coinPiles[0]!.age = 3.0;
    let spawned = false;
    for (let i = 0; i < 600; i++) {
      sim.state.endlessHearts = 5;
      sim.tick(0.1);
      if (sim.state.thief.active) {
        spawned = true;
        break;
      }
    }
    expect(spawned).toBe(true);
    expect(sim.state.thief.stealTimer).toBeGreaterThan(4.5);
    expect(sim.state.nearThumbPrompt?.kind).toBe('WHACK_THIEF');
    expect(sim.state.activeTutorial?.id).toBe('tut_thief');

    // 3. Tapping Near-Thumb boost button 3 times knocks Thief out for +15 gold bounty & hearth heat!
    const goldBefore = sim.state.collectedGold;
    const heatBefore = sim.state.hearthHeat;
    sim.dispatch({ type: 'TRIGGER_NEAR_THUMB_BOOST' });
    expect(sim.state.thief.active).toBe(true);
    expect(sim.state.thief.hp).toBe(2);
    sim.dispatch({ type: 'TRIGGER_NEAR_THUMB_BOOST' });
    sim.dispatch({ type: 'TRIGGER_NEAR_THUMB_BOOST' });
    expect(sim.state.thief.active).toBe(false);
    expect(sim.state.collectedGold).toBe(goldBefore + 15);
    expect(sim.state.hearthHeat).toBeGreaterThan(heatBefore);

    // 4. Sweeping all counter coins while Thief is active foils Thief immediately!
    sim.state.thief = {
      active: true,
      hp: 3,
      maxHp: 3,
      stealTimer: 4.5,
      targetCoinId: 501,
      stunTimer: 0,
    };
    sim.state.coinPiles = [{ id: 501, slotIndex: 0, amount: 45, xRatio: 0.3, age: 4.0 }];
    sim.dispatch({ type: 'UPPER_SWIPE_COINS' });
    expect(sim.state.coinPiles.length).toBe(0);
    expect(sim.state.thief.active).toBe(false);
    expect(sim.state.thief.stunTimer).toBe(9.0);
  });

  it('V7 Option A First-Person Appliance Bay handles all 6 direct bay commands (Spit, Fryer, Grill, Drink/Soup, Extinguish, Hazard) & 4 Old Man guard posts', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '4-5',
      seed: 707,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);

    // Station Old Man on HALL_GUARD so all 4 cooking bays are manually exercised!
    sim.dispatch({ type: 'SET_OLDMAN_DUTY', duty: 'HALL_GUARD' });
    expect(sim.state.oldManDuty).toBe('HALL_GUARD');

    // 1. Bay 1 Spit: carve meat directly into meat bowl & reload empty skewer in 1 tap
    sim.state.workbench.trays.meat = 0;
    sim.state.workbench.freshTrays.meat = 0;
    sim.dispatch({ type: 'BAY_CARVE_SPIT', strokes: 2 });
    expect(sim.state.workbench.trays.meat).toBeGreaterThanOrEqual(3);
    expect(sim.state.workbench.freshTrays.meat).toBeGreaterThanOrEqual(3);
    const spit = Array.from(sim.state.stations.values()).find((s) => s.type === 'SPIT')!;
    spit.spitPortions = 0;
    sim.dispatch({ type: 'BAY_CARVE_SPIT', strokes: 1 });
    expect(spit.spitPortions).toBe(spit.spitMaxPortions);

    // 2. Bay 2 Fryer: drop fries -> golden lift -> burn fire -> BAY_EXTINGUISH_ALL!
    const fryer = Array.from(sim.state.stations.values()).find((s) => s.type === 'FRYER')!;
    const fryerKey = fryer.key;
    fryer.state = 'IDLE';
    fryer.item = null;
    sim.state.workbench.trays.fries = 0;
    sim.dispatch({ type: 'BAY_TAP_FRYER', preferKibbeh: false });
    expect(sim.state.stations.get(fryerKey)?.state).toBe('PROCESSING');
    for (let i = 0; i < 48; i++) {
      sim.tick(0.1);
      if (sim.state.stations.get(fryerKey)?.state === 'READY') break;
    }
    expect(sim.state.stations.get(fryerKey)?.state).toBe('READY');
    sim.dispatch({ type: 'BAY_TAP_FRYER', preferKibbeh: false });
    expect(sim.state.workbench.trays.fries).toBeGreaterThanOrEqual(4);

    // Test BAY_EXTINGUISH_ALL putting out burning fryer in 1 tap
    fryer.state = 'BURNED_ON_FIRE';
    fryer.onFire = true;
    sim.dispatch({ type: 'BAY_EXTINGUISH_ALL' });
    expect(sim.state.stations.get(fryerKey)?.onFire).toBe(false);
    expect(sim.state.stations.get(fryerKey)?.state).toBe('IDLE');

    // 3. Bay 3 Panini Press: slap pita + add meat -> tapping Bay 3 auto-rolls, loads press, then golden pops +35%!
    const grill = Array.from(sim.state.stations.values()).find((s) => s.type === 'GRILL')!;
    const grillKey = grill.key;
    grill.state = 'IDLE';
    grill.item = null;
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'BAY_TAP_GRILL' });
    expect(sim.state.workbench.activeWrap).toBeNull();
    expect(sim.state.stations.get(grillKey)?.state).toBe('PROCESSING');
    for (let i = 0; i < 32; i++) {
      sim.tick(0.1);
      if (sim.state.stations.get(grillKey)?.state === 'READY') break;
    }
    expect(sim.state.stations.get(grillKey)?.state).toBe('READY');
    sim.dispatch({ type: 'BAY_TAP_GRILL' });
    expect(sim.state.workbench.stagingSlots[0]?.goldenCrisp).toBe(true);

    // 4. Bay 4 Drink/Soup: direct tap pours drinks / ladles soup!
    sim.state.workbench.trays.orangeJuice = 0;
    sim.state.workbench.trays.cola = 0;
    sim.state.workbench.trays.soup = 0;
    sim.dispatch({ type: 'BAY_TAP_DRINK_SOUP' });
    for (let i = 0; i < 45; i++) sim.tick(0.1);
    expect(
      sim.state.workbench.trays.orangeJuice +
        sim.state.workbench.trays.cola +
        sim.state.workbench.trays.soup,
    ).toBeGreaterThan(0);

    // 5. Bay Hazard (Ch4 Volcano Spark): 2 taps clear hazard and award +12 hearthHeat
    sim.state.bayHazard = {
      kind: 'VOLCANO_SPARK',
      bayIndex: 2,
      tapsLeft: 2,
      timer: 8,
      maxTimer: 10,
    };
    const heatBeforeHazard = sim.state.hearthHeat;
    sim.dispatch({ type: 'BAY_CLEAR_HAZARD' });
    expect(sim.state.bayHazard?.tapsLeft).toBe(1);
    sim.dispatch({ type: 'BAY_CLEAR_HAZARD' });
    expect(sim.state.bayHazard).toBeNull();
    expect(sim.state.hearthHeat).toBeGreaterThan(heatBeforeHazard);

    // 6. All 4 Old Man guard posts selectable cleanly
    for (const post of ['SPIT_POST', 'FRY_PREP', 'GRILL_DRINK', 'HALL_GUARD'] as const) {
      sim.dispatch({ type: 'SET_OLDMAN_DUTY', duty: post });
      expect(sim.state.oldManDuty).toBe(post);
    }
  });

  it('V7.6/V8: flags mismatched wraps immediately for Old Man disposal and requires 2-pump refill on empty sauce at Lv0', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 11,
    });
    sim.state.countdownTimer = 0;
    for (let i = 0; i < 35; i++) sim.tick(0.1);

    // 1-1 first waiting customer orders Classic Meat Wrap (Meat only, no pickle, no mayo)
    const waitingWrapCusts = sim.state.customers.filter(
      (c) => c && c.phase === 'WAITING' && c.items.some((it) => it.kind === 'wrap' && !it.fulfilled),
    );
    expect(waitingWrapCusts.length).toBeGreaterThan(0);

    // Force all active waiting customers to Classic Meat Wrap so mismatch test is deterministic
    for (const cust of waitingWrapCusts) {
      if (!cust) continue;
      for (const it of cust.items) {
        if (it.kind === 'wrap') {
          it.requiredBitmask = WrapBit.MEAT_1X;
          it.modifiers = [];
          it.requiresGrill = false;
        }
      }
    }

    // Slap flatbread + add meat -> valid exact match (NOT mismatched)
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    expect(isWrapMismatchedForAllCustomers(sim.state.customers, sim.state.workbench.activeWrap)).toBe(
      false,
    );

    // V8.2 L1.3 Empty mayo bottle (`trays.mayo = 0`) refills (+10 -> 9) AND drizzles mayo in 1 tap!
    sim.state.workbench.trays.mayo = 0;
    sim.dispatch({ type: 'WB_DRIZZLE_SAUCE', tray: 'mayo' });
    expect(sim.state.workbench.trays.mayo).toBe(9);
    expect((sim.state.workbench.activeWrap!.bitmask & WrapBit.MAYO) !== 0).toBe(true);

    // Because Classic Meat Wrap wants meat only, adding mayo immediately flags wrap as mismatched BEFORE rolling...
    expect(isWrapMismatchedForAllCustomers(sim.state.customers, sim.state.workbench.activeWrap)).toBe(
      true,
    );
    // ...and stays flagged AFTER rolling so Old Man tap-feed / 1-tap mat button stays lit!
    sim.dispatch({ type: 'WB_SWIPE_ROLL' });
    expect(isWrapMismatchedForAllCustomers(sim.state.customers, sim.state.workbench.activeWrap)).toBe(
      true,
    );

    // Feeding mismatched wrap to Old Man clears activeWrap & grants 12s whirlwind speed buff!
    sim.dispatch({ type: 'WB_FEED_WRAP_TO_OLDMAN', slotIndex: -1 });
    expect(sim.state.workbench.activeWrap).toBeNull();
    expect(sim.state.actors.AI_OR_P2.speedBuffTimer).toBe(12.0);
  });
});

describe('V8 Five-Layer Gameplay Architecture (L1 Craft, L2 Drowsy Old Man, L3 Triage/Gambit, L4 3-Act Rush & Coop Sync)', () => {
  it('L1.1 Active Flatbread Gate, 8-stack paddle replenishment, and UPG_WRAP_01 auto-tortilla restoration', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 801,
    });
    sim.state.countdownTimer = 0;
    expect(sim.state.workbench.trays.tortilla).toBe(8);

    // Lv0 blocks auto-lay when tapping filled bowl on empty mat
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    expect(sim.state.workbench.activeWrap).toBeNull();

    // Drain 8-stack to 0 then tap mat -> refills +8 and consumes 1 -> 7 left + activeWrap laid!
    sim.state.workbench.trays.tortilla = 0;
    sim.dispatch({ type: 'WB_TAP_MAT' });
    expect(sim.state.workbench.trays.tortilla).toBe(7);
    expect(sim.state.workbench.activeWrap).not.toBeNull();

    // With UPG_WRAP_01 (autoTortilla), tapping meat bowl on an empty mat DOES auto-lay flatbread!
    const { catalog: cat2, store: store2 } = makeFreshSave(['UPG_WRAP_01']);
    const simAuto = new StageSimulation(cat2, store2.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 802,
    });
    expect(simAuto.mods.autoTortilla).toBe(true);
    simAuto.state.workbench.activeWrap = null;
    simAuto.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    expect(simAuto.state.workbench.activeWrap).not.toBeNull();
    expect((simAuto.state.workbench.activeWrap!.bitmask & WrapBit.MEAT_1X) !== 0).toBe(true);
  });

  it('L1.2 Charcoal Spit Golden Sear window awards fresh golden meat, then resets to pale meat until re-seared', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 803,
    });
    sim.state.countdownTimer = 0;
    const spit = Array.from(sim.state.stations.values()).find((s) => s.type === 'SPIT')!;
    expect(spit.spitSearProgress).toBeGreaterThanOrEqual(0.45);

    // 1. Pre-heated Golden Sear carve -> yields golden fresh meat (`freshTrays.meat > 0`) & resets sear to 0.05!
    sim.state.workbench.trays.meat = 0;
    sim.state.workbench.freshTrays.meat = 0;
    sim.dispatch({ type: 'BAY_CARVE_SPIT', strokes: 2 });
    expect(sim.state.workbench.trays.meat).toBeGreaterThanOrEqual(3);
    expect(sim.state.workbench.freshTrays.meat).toBeGreaterThanOrEqual(3);
    expect(spit.spitSearProgress).toBeCloseTo(0.05, 2);

    // 2. Carving immediately again while pale (< 0.45) -> yields standard meat (`freshTrays.meat === 0`)!
    sim.state.workbench.trays.meat = 0;
    sim.state.workbench.freshTrays.meat = 0;
    sim.dispatch({ type: 'BAY_CARVE_SPIT', strokes: 2 });
    expect(sim.state.workbench.trays.meat).toBeGreaterThanOrEqual(3);
    expect(sim.state.workbench.freshTrays.meat).toBe(0);

    // 3. Wait 3.0s for charcoal sear to reach Golden Window (>= 0.45) -> carving awards Golden Fresh meat again!
    sim.state.oldManSleeping = true; // isolate player carve from Old Man
    for (let i = 0; i < 30; i++) sim.tick(0.1);
    expect(spit.spitSearProgress!).toBeGreaterThanOrEqual(0.45);
    sim.state.workbench.trays.meat = 0;
    sim.state.workbench.freshTrays.meat = 0;
    sim.dispatch({ type: 'BAY_CARVE_SPIT', strokes: 2 });
    expect(sim.state.workbench.freshTrays.meat).toBeGreaterThanOrEqual(3);
  });

  it('L1.3 V8.2 tactile prep (2-tap empty bowl, 1-tap Bay 2 cutting board) & UPG_TOP_01 / UPG_TOP_02 reduction ladder', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 804,
    });
    sim.state.countdownTimer = 0;
    sim.state.workbench.trays.pickle = 0;
    sim.state.workbench.freshTrays.pickle = 0;

    // Lv0 empty bowl (`WB_TAP_TRAY`) refills +6 (4 fresh) in 2 quick taps
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
    expect(sim.state.prepChopCount).toBe(1);
    expect(sim.state.workbench.trays.pickle).toBe(0);
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
    expect(sim.state.prepChopCount).toBe(0);
    expect(sim.state.workbench.trays.pickle).toBe(6);
    expect(sim.state.workbench.freshTrays.pickle).toBe(4);

    // Bay 2 Cutting Board (`BAY_CHOP_PREP`) chops +6 fresh pickles in 1 tap!
    sim.state.workbench.trays.pickle = 0;
    sim.state.workbench.freshTrays.pickle = 0;
    sim.dispatch({ type: 'BAY_CHOP_PREP', tray: 'pickle' });
    expect(sim.state.prepChopCount).toBe(0);
    expect(sim.state.workbench.trays.pickle).toBe(6);
    expect(sim.state.workbench.freshTrays.pickle).toBe(4);

    // UPG_TOP_01 & UPG_TOP_02 reduce empty-bowl refill taps to 1!
    const { catalog: c1, store: s1 } = makeFreshSave(['UPG_TOP_01']);
    const simLv1 = new StageSimulation(c1, s1.getState(), { mode: 'campaign', levelId: '1-1', seed: 805 });
    expect(simLv1.mods.toppingTapsNeeded).toBe(1);

    const { catalog: c2, store: s2 } = makeFreshSave(['UPG_TOP_01', 'UPG_TOP_02']);
    const simLv2 = new StageSimulation(c2, s2.getState(), { mode: 'campaign', levelId: '1-1', seed: 806 });
    expect(simLv2.mods.toppingTapsNeeded).toBe(1);
    simLv2.state.workbench.trays.pickle = 0;
    simLv2.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
    expect(simLv2.state.workbench.trays.pickle).toBe(6);
  });

  it('L2 Drowsy Red-Fez Old Man falls asleep after 22s, pauses auto-work, wakes on WAKE_OLDMAN or snack feed', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 807,
    });
    sim.state.countdownTimer = 0;
    expect(sim.state.oldManAwakeTimer).toBe(22.0);
    expect(sim.state.oldManSleeping).toBe(false);

    // Tick 22.5s -> Old Man nods off Zzz!
    for (let i = 0; i < 225; i++) sim.tick(0.1);
    expect(sim.state.oldManSleeping).toBe(true);

    // While sleeping, draining meat bowl & ticking 6s produces ZERO auto-shave!
    sim.state.workbench.trays.meat = 0;
    sim.state.workbench.freshTrays.meat = 0;
    for (let i = 0; i < 60; i++) sim.tick(0.1);
    expect(sim.state.workbench.trays.meat).toBe(0);

    // WAKE_OLDMAN immediately wakes him & restores 22s stamina -> resumes carving!
    sim.dispatch({ type: 'WAKE_OLDMAN' });
    expect(sim.state.oldManSleeping).toBe(false);
    expect(sim.state.oldManAwakeTimer).toBe(22.0);
    for (let i = 0; i < 30; i++) sim.tick(0.1);
    expect(sim.state.workbench.trays.meat).toBeGreaterThan(0);

    // Feeding a wrap while sleeping ALSO wakes him + grants 12s whirlwind immunity to napping!
    sim.state.oldManSleeping = true;
    sim.state.oldManAwakeTimer = 0;
    sim.dispatch({ type: 'WB_TAP_MAT' });
    sim.dispatch({ type: 'WB_FEED_WRAP_TO_OLDMAN', slotIndex: -1 });
    expect(sim.state.oldManSleeping).toBe(false);
    expect(sim.state.actors.AI_OR_P2.speedBuffTimer).toBe(12.0);
  });

  it('L3 Early 1-2 custom modifiers, Green-Bar +35% Commuter tip, Combo Coin-Sweep (+10%/+25%) & Thief acceleration', () => {
    // 1. Level 1-2 generates early micro-modifiers (never MOD_EXTRA_CRISPY since 1-2 has no GRILL!)
    const { catalog, store } = makeFreshSave();
    const sim12 = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-2',
      seed: 808,
    });
    sim12.state.countdownTimer = 0;
    let sawMod = false;
    let sawInvalidGrillMod = false;
    for (let cycle = 0; cycle < 35; cycle++) {
      for (let i = 0; i < sim12.state.customers.length; i++) sim12.state.customers[i] = null;
      sim12.state.spawnHoldTimer = 0.05;
      for (let t = 0; t < 8; t++) sim12.tick(0.1);
      for (const c of sim12.state.customers) {
        if (!c) continue;
        for (const it of c.items) {
          if (it.modifiers.length > 0) sawMod = true;
          if (it.modifiers.includes('MOD_EXTRA_CRISPY')) sawInvalidGrillMod = true;
        }
      }
    }
    expect(sawMod).toBe(true);
    expect(sawInvalidGrillMod).toBe(false);

    // 2. Commuter NPC_CUST_OFFICE Green-Bar (>= 60% patience) pays significantly more than yellow-bar (< 50%)!
    const simTip = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-2',
      seed: 809,
    });
    simTip.state.countdownTimer = 0;
    const makeOffice = (slotIndex: number, patienceRatio: number) => ({
      slotIndex,
      customerId: 950 + slotIndex,
      npcId: 'NPC_CUST_OFFICE',
      nameCn: '赶时间上班族',
      role: 'customer_impatient',
      strictAccuracy: false,
      tipMultiplier: 1.25,
      phase: 'WAITING' as const,
      phaseTimer: 0,
      patience: 30 * patienceRatio,
      maxPatience: 30,
      expression: 'CALM' as const,
      items: [
        {
          id: `o_${slotIndex}`,
          recipeId: 'R01_CLASSIC_WRAP',
          kind: 'wrap' as const,
          requiredBitmask: WrapBit.MEAT_1X,
          requiresGrill: false,
          modifiers: [],
          basePrice: 30,
          maxSpeedTip: 10,
          fulfilled: false,
        },
      ],
      pendingGold: 0,
      bonksNeeded: 0,
      bonksDone: 0,
      isSultan: false,
      lateralX: 0.2,
      exitX: 0.05,
      basbousaFed: false,
      patienceFreezeTimer: 0,
    });
    simTip.state.workbench.trays.meat = 6;
    simTip.state.workbench.freshTrays.meat = 0;
    simTip.state.customers[0] = makeOffice(0, 0.85); // green bar
    simTip.dispatch({ type: 'WB_TAP_MAT' });
    simTip.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    simTip.dispatch({ type: 'WB_SWIPE_ROLL' });
    simTip.dispatch({ type: 'WB_SERVE_WRAP', customerSlot: 0, wrapSource: 'active' });
    const greenGold = simTip.state.customers[0]!.pendingGold;

    simTip.state.combo = 0;
    simTip.state.customers[1] = makeOffice(1, 0.35); // yellow bar
    simTip.dispatch({ type: 'WB_TAP_MAT' });
    simTip.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    simTip.dispatch({ type: 'WB_SWIPE_ROLL' });
    simTip.dispatch({ type: 'WB_SERVE_WRAP', customerSlot: 1, wrapSource: 'active' });
    const yellowGold = simTip.state.customers[1]!.pendingGold;
    expect(greenGold).toBeGreaterThan(yellowGold);

    // 3. Combo Coin-Sweep: 2 piles = +10%, 3 piles = +25% + hearth heat!
    simTip.state.collectedGold = 0;
    simTip.state.score = 0;
    simTip.state.coinPiles = [
      { id: 10, slotIndex: 0, amount: 50, xRatio: 0.2, age: 0.5 },
      { id: 11, slotIndex: 1, amount: 50, xRatio: 0.5, age: 0.5 },
    ];
    simTip.dispatch({ type: 'UPPER_SWIPE_COINS' });
    expect(simTip.state.collectedGold).toBe(110); // 100 + 10% = 110!

    simTip.state.collectedGold = 0;
    simTip.state.score = 0;
    simTip.state.hearthHeat = 0;
    simTip.state.coinPiles = [
      { id: 20, slotIndex: 0, amount: 40, xRatio: 0.2, age: 0.5 },
      { id: 21, slotIndex: 1, amount: 40, xRatio: 0.5, age: 0.5 },
      { id: 22, slotIndex: 2, amount: 40, xRatio: 0.8, age: 0.5 },
    ];
    simTip.dispatch({ type: 'UPPER_SWIPE_COINS' });
    expect(simTip.state.collectedGold).toBe(150); // 120 + 25% = 150!
    expect(simTip.state.hearthHeat).toBe(12);
  });

  it('L4 Act III Rush Hour activates at >= 75% progress (1.4x heat) and V8 fields round-trip cleanly in 2P Coop snapshots', () => {
    const { catalog, store } = makeFreshSave();
    const host = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 810,
    });
    host.state.countdownTimer = 0;
    const dur = host.levelSpec!.duration_sec;
    expect(host.state.rushHourActive).toBe(false);

    // Jump into Act III (>= 75% elapsed) and tick once -> rushHourActive triggers!
    host.state.elapsedSec = dur * 0.76;
    host.state.remainingSec = dur * 0.24;
    host.tick(0.1);
    expect(host.state.rushHourActive).toBe(true);

    // Wake Old Man during rush hour -> +6 * 1.4 = +8 hearthHeat (vs +6 normally)!
    host.state.hearthHeat = 0;
    host.state.oldManSleeping = true;
    host.dispatch({ type: 'WAKE_OLDMAN' });
    expect(host.state.hearthHeat).toBe(8);

    // 2P Coop snapshot round-trip preserves all V8 fields!
    host.state.oldManSleeping = true;
    host.state.prepChopCount = 2;
    host.state.prepTargetTray = 'pickle';
    host.state.saucePumpCount = 1;
    host.state.saucePumpTarget = 'mayo';
    const spit = Array.from(host.state.stations.values()).find((s) => s.type === 'SPIT')!;
    spit.spitSearProgress = 0.82;

    const snap = host.exportCoopFullSnapshot();
    const guest = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 811,
    });
    guest.applyCoopFullSnapshot(snap);
    expect(guest.state.oldManSleeping).toBe(true);
    expect(guest.state.prepChopCount).toBe(2);
    expect(guest.state.prepTargetTray).toBe('pickle');
    expect(guest.state.saucePumpCount).toBe(1);
    expect(guest.state.saucePumpTarget).toBe('mayo');
    expect(guest.state.rushHourActive).toBe(true);
    const guestSpit = Array.from(guest.state.stations.values()).find((s) => s.type === 'SPIT')!;
    expect(guestSpit.spitSearProgress).toBeCloseTo(0.82, 2);
  });
});
