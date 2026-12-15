import { describe, expect, it } from 'vitest';
import { loadGameCatalog } from '@data/loader';
import { SaveStore } from '@data/saveStore';
import { MemoryPlatformAdapter } from '@platform/WebPlatformAdapter';
import { StageSimulation } from '@sim/StageSimulation';
import {
  addIngredientToWrap,
  createFreshWrap,
  evaluateWrapDelivery,
  findMatchingCustomerSlots,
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

    // Lay tortilla, add meat, roll, serve to first customer (1-1 first 2 orders are forced R01 classic!)
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'tortilla' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'WB_SWIPE_ROLL' });
    sim.dispatch({
      type: 'WB_SERVE_WRAP',
      customerSlot: firstCust!.slotIndex,
      wrapSource: 'active',
    });

    expect(sim.state.servedOrders).toBe(1);
    expect(sim.state.combo).toBe(1);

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

    // Tick 4s -> enters OVERCOOK_WARN
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    expect(sim.state.stations.get(fryerKey)?.state).toBe('OVERCOOK_WARN');

    // Tick 4.5s more -> BURNED_ON_FIRE!
    for (let i = 0; i < 45; i++) sim.tick(0.1);
    const burning = sim.state.stations.get(fryerKey)!;
    expect(burning.onFire).toBe(true);
    expect(burning.state).toBe('BURNED_ON_FIRE');

    // Hand extinguisher directly to P1 next to fryer and put out fire
    sim.state.actors.P1.holding = { kind: 'EXTINGUISHER' };
    sim.state.actors.P1.x = burning.x;
    sim.state.actors.P1.y = Math.min(sim.state.rows - 1, burning.y + 1);
    for (let t = 0; t < 4; t++) {
      sim.dispatch({ type: 'TAP_TILE', x: burning.x, y: burning.y });
    }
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
    expect(rescued.state).toBe('IDLE');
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
        // Bot serves any waiting classic/custom wraps using available trays
        if (step % 10 === 0) {
          for (const c of sim.state.customers) {
            if (!c || c.phase !== 'WAITING') continue;
            const wrapOrd = c.items.find((it) => it.kind === 'wrap' && !it.fulfilled);
            if (wrapOrd && !wrapOrd.requiresGrill && sim.state.workbench.trays.meat > 0) {
              sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'tortilla' });
              sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
              if ((wrapOrd.requiredBitmask & WrapBit.PICKLE) !== 0 && !wrapOrd.modifiers.includes('MOD_NO_PICKLE')) {
                sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
              }
              if ((wrapOrd.requiredBitmask & WrapBit.MAYO) !== 0 && !wrapOrd.modifiers.includes('MOD_NO_SAUCE')) {
                sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'mayo' });
              }
              sim.dispatch({ type: 'WB_SWIPE_ROLL' });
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

describe('Unified Core Interaction Redesign — Smart Dispatch, Auto-Refill, 1-Tap Extinguish & Auto-Serve', () => {
  it('tapping an empty 0-stock meat bowl automatically dispatches P1 to Spit and flies meat back into bowl', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 42,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);
    sim.drainEvents();

    // Drain meat bowl completely to 0 and tap it!
    sim.state.workbench.trays.meat = 0;
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    expect(sim.state.actors.P1.taskQueue.length).toBeGreaterThanOrEqual(1);

    let sawFlyRestock = false;
    for (let i = 0; i < 40; i++) {
      sim.tick(0.1);
      for (const ev of sim.drainEvents()) {
        if (ev.type === 'FLY_RESTOCK' && ev.tray === 'meat') sawFlyRestock = true;
      }
    }
    expect(sim.state.workbench.trays.meat).toBeGreaterThan(0);
    expect(sawFlyRestock).toBe(true);
  });

  it('1-tap KITCHEN_SMART_DISPATCH on a burning fryer auto-fetches extinguisher, puts out fire & clears char', () => {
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

    // Single tap directly on the burning fryer!
    sim.dispatch({ type: 'KITCHEN_SMART_DISPATCH', x: fryer!.x, y: fryer!.y });
    expect(sim.state.actors.P1.taskQueue[0]?.kind).toBe('AUTO_EXTINGUISH');

    // Run 5 seconds -> P1 walks to Extinguisher, sprints to Fryer, puts out fire, and returns extinguisher!
    for (let i = 0; i < 50; i++) sim.tick(0.1);

    const resolved = sim.state.stations.get(`${fryer!.x},${fryer!.y}`)!;
    expect(resolved.onFire).toBe(false);
    expect(resolved.state).toBe('IDLE');
  });

  it('computes live golden customer match preview and launches parabolic WB_AUTO_SERVE_WRAP + WB_AUTO_SERVE_SIDE', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 42,
    });
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    sim.drainEvents();

    // 1-1 guarantees 3 spacious customer slots
    expect(sim.state.customers.length).toBe(3);

    // Tap meat directly (auto-lays pita!), check golden match preview, roll & flick auto-serve!
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    const match = findMatchingCustomerSlots(sim.state.customers, sim.state.workbench.activeWrap);
    expect(match.exactSlots.length).toBeGreaterThanOrEqual(1);
    expect(match.bestServeSlot).not.toBeNull();

    sim.dispatch({ type: 'WB_SWIPE_ROLL' });
    sim.dispatch({ type: 'WB_AUTO_SERVE_WRAP', wrapSource: 'active' });
    const events = sim.drainEvents();
    expect(sim.state.servedOrders).toBe(1);
    expect(events.some((e) => e.type === 'FLY_SERVE' && e.spriteKey === 'food_wrap_sleeved')).toBe(true);
  });
});
