import { describe, expect, it } from 'vitest';
import { loadGameCatalog } from '@data/loader';
import { SaveStore } from '@data/saveStore';
import { MemoryPlatformAdapter } from '@platform/WebPlatformAdapter';
import { StageSimulation } from '@sim/StageSimulation';
import {
  addIngredientToWrap,
  createFreshWrap,
  evaluateWrapDelivery,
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

    // Lay tortilla, add meat, roll, sleeve in red-white paper bag, serve to first customer!
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'tortilla' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'WB_SWIPE_ROLL' });
    // Bare rolled wrap must NOT be accepted before red-white paper sleeve!
    sim.dispatch({
      type: 'WB_SERVE_WRAP',
      customerSlot: firstCust!.slotIndex,
      wrapSource: 'active',
    });
    expect(sim.state.servedOrders).toBe(0);

    sim.dispatch({ type: 'WB_PACKAGE_WRAP', slotIndex: -1 });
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

describe('V4 Authentic Dual-Core Gameplay — Zero Teleport, Real Overcooked Pipeline, 6-Step Shawarma & Street NPCs', () => {
  it('tapping an empty 0-stock bowl ONLY emits EMPTY_TRAY_HINT and NEVER teleports or conjures stock', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 42,
    });
    for (let i = 0; i < 25; i++) sim.tick(0.1);
    sim.drainEvents();

    sim.state.workbench.trays.meat = 0;
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    const events = sim.drainEvents();
    expect(events.some((e) => e.type === 'EMPTY_TRAY_HINT' && e.tray === 'meat' && e.sourceType === 'SPIT')).toBe(true);
    expect(sim.state.actors.P1.taskQueue).toHaveLength(0);

    // Tick 4s without walking -> meat must remain strictly 0!
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    expect(sim.state.workbench.trays.meat).toBe(0);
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

    // 2. Throw DIRTY_BOWL onto floor -> shatters (-15 score) and respawns in 3.0s
    sim.state.score = 100;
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
    expect(resolved.state).toBe('IDLE');
  });

  it('enforces explicit flatbread slap, Z-sauce drizzle, mandatory paper sleeve & Old Man 8s waste buff', () => {
    const { catalog, store } = makeFreshSave();
    const sim = new StageSimulation(catalog, store.getState(), {
      mode: 'campaign',
      levelId: '1-1',
      seed: 42,
    });
    for (let i = 0; i < 40; i++) sim.tick(0.1);
    sim.drainEvents();

    // Tapping meat before laying flatbread must NOT auto-lay pita at Lv0!
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    expect(sim.state.workbench.activeWrap).toBeNull();

    // Lay flatbread -> add meat -> Z-drizzle mayo -> roll -> try auto-serve (blocked until sleeved!)
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'tortilla' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'WB_DRIZZLE_SAUCE', tray: 'mayo' });
    expect((sim.state.workbench.activeWrap!.bitmask & WrapBit.MAYO) !== 0).toBe(true);

    // Feed mistake wrap to peeking Old Man -> clears mat & grants 8.0s speed buff!
    sim.dispatch({ type: 'WB_FEED_WRAP_TO_OLDMAN', slotIndex: -1 });
    expect(sim.state.workbench.activeWrap).toBeNull();
    expect(sim.state.actors.AI_OR_P2.speedBuffTimer).toBe(8.0);

    // Now make exact classic wrap -> roll -> sleeve -> auto-serve!
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'tortilla' });
    sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    sim.dispatch({ type: 'WB_SWIPE_ROLL' });
    sim.dispatch({ type: 'WB_AUTO_SERVE_WRAP', wrapSource: 'active' });
    expect(sim.state.servedOrders).toBe(0); // Must sleeve first!

    sim.dispatch({ type: 'WB_PACKAGE_WRAP', slotIndex: -1 });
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
});
