import { getStationAt, tileKey } from './GridNav';
import type {
  ActorState,
  CarryItem,
  SimEvent,
  StageState,
  StationRuntime,
  UpgradeModifiers,
  WorkbenchTrays,
} from './types';

export const TRAY_MAX: Readonly<WorkbenchTrays> = {
  tortilla: 12,
  meat: 10,
  pickle: 12,
  mayo: 15,
  fries: 8,
  tomatoOnion: 8,
  cheese: 8,
  pomegranate: 15,
  harissa: 15,
  orangeJuice: 8,
  cola: 3,
  kibbeh: 6,
  basbousa: 6,
  soup: 2,
};

export const TRAY_SOURCE_STATION: Readonly<Record<keyof WorkbenchTrays, string>> = {
  tortilla: 'CRATE_TORTILLA',
  meat: 'SPIT',
  pickle: 'CRATE_CONDIMENT',
  mayo: 'CRATE_CONDIMENT',
  fries: 'FRYER',
  tomatoOnion: 'CHOP',
  cheese: 'CHOP',
  pomegranate: 'CRATE_CONDIMENT',
  harissa: 'CRATE_CONDIMENT',
  orangeJuice: 'FRIDGE_JUICE',
  cola: 'SODA_MACHINE',
  kibbeh: 'FRYER',
  basbousa: 'WARMER_BASBOUSA',
  soup: 'SOUP_POT',
};

function addTrayStock(
  trays: WorkbenchTrays,
  key: keyof WorkbenchTrays,
  amount: number,
): boolean {
  if (trays[key] >= TRAY_MAX[key]) return false;
  trays[key] = Math.min(TRAY_MAX[key], trays[key] + amount);
  return true;
}

export function depositCarryIntoPass(
  state: StageState,
  item: CarryItem,
  mods: UpgradeModifiers,
  events: SimEvent[],
): boolean {
  const trays = state.workbench.trays;

  switch (item.kind) {
    case 'COOKED_MEAT_PORTION':
      addTrayStock(trays, 'meat', mods.spitPortionsPerShave);
      return true;
    case 'TORTILLA_PACK':
      addTrayStock(trays, 'tortilla', 5);
      return true;
    case 'CONDIMENT_PACK':
      addTrayStock(trays, 'pickle', 6);
      addTrayStock(trays, 'mayo', 8);
      if (mods.pomegranateUnlocked) addTrayStock(trays, 'pomegranate', 8);
      if (state.chapter >= 4) addTrayStock(trays, 'harissa', 8);
      return true;
    case 'COOKED_FRIES':
      addTrayStock(trays, 'fries', 4);
      return true;
    case 'CHOPPED_TOMATO_ONION':
      addTrayStock(trays, 'tomatoOnion', 4);
      return true;
    case 'SLICED_CHEESE':
      addTrayStock(trays, 'cheese', 4);
      return true;
    case 'ORANGE_JUICE_PACK':
      addTrayStock(trays, 'orangeJuice', 4);
      return true;
    case 'COLA_FULL':
      return addTrayStock(trays, 'cola', 1);
    case 'COOKED_KIBBEH':
      addTrayStock(trays, 'kibbeh', 4);
      return true;
    case 'BASBOUSA_TRAY':
      addTrayStock(trays, 'basbousa', 3);
      return true;
    case 'SOUP_BOWL_FULL':
      return addTrayStock(trays, 'soup', 1);
    case 'WRAP_ITEM':
      if (!item.wrap) return false;
      // Place finished/grilled wrap cleanly into free dual staging slot without clobbering activeWrap!
      if (!state.workbench.stagingSlots[0]) {
        state.workbench.stagingSlots[0] = item.wrap;
        events.push({ type: 'SFX', cue: 'SFX_WRAP_ROLL_SWOOSH' });
        return true;
      }
      if (!state.workbench.stagingSlots[1]) {
        state.workbench.stagingSlots[1] = item.wrap;
        events.push({ type: 'SFX', cue: 'SFX_WRAP_ROLL_SWOOSH' });
        return true;
      }
      return false;
    default:
      return false;
  }
}

/**
 * Places a freshly grilled wrap from the Grill back onto the workbench staging slots
 * automatically so the player's main mat stays free for the next wrap!
 */
export function returnGrilledWrapToWorkbench(
  state: StageState,
  wrap: NonNullable<CarryItem['wrap']>,
  autoPackage: boolean,
  events: SimEvent[],
): boolean {
  wrap.grilled = true;
  if (autoPackage) wrap.packaged = true;
  if (!state.workbench.stagingSlots[0]) {
    state.workbench.stagingSlots[0] = wrap;
    events.push({
      type: 'FLOATING_TEXT',
      zone: 'lower',
      x: 560,
      y: 1120,
      text: '压烤完成！入暂存槽',
      color: 0xfde047,
    });
    return true;
  }
  if (!state.workbench.stagingSlots[1]) {
    state.workbench.stagingSlots[1] = wrap;
    events.push({
      type: 'FLOATING_TEXT',
      zone: 'lower',
      x: 640,
      y: 1120,
      text: '压烤完成！入暂存槽',
      color: 0xfde047,
    });
    return true;
  }
  return false;
}

/**
 * Deterministic 1-tap interaction matrix covering all 20 station types (02-interaction-and-controls.md §2.2).
 */
export function interactWithStation(
  state: StageState,
  actor: ActorState,
  st: StationRuntime,
  mods: UpgradeModifiers,
  events: SimEvent[],
): boolean {
  // 1. Extinguisher priority: putting out fires or clearing char!
  if (actor.holding?.kind === 'EXTINGUISHER') {
    if (st.onFire || st.state === 'BURNED_ON_FIRE') {
      // Instant tap starts/advances extinguishing smoothly (1.8s handled continuously or via repeated ticks)
      st.extinguishProgress += 0.65;
      events.push({ type: 'SFX', cue: 'SFX_FOAM_EXTINGUISH' });
      events.push({ type: 'HAPTIC', kind: 'medium' });
      if (st.extinguishProgress >= 1.8) {
        st.onFire = false;
        st.extinguishProgress = 0;
        st.fireSpreadTimer = 0;
        st.state = st.item ? 'EXTINGUISHED_CHAR' : 'IDLE';
        st.charClearProgress = 0;
        events.push({
          type: 'FLOATING_TEXT',
          zone: 'middle',
          x: st.x,
          y: st.y,
          text: '灭火成功！',
          color: 0x86efac,
        });
      }
      return true;
    }
    // Returning extinguisher to rack E or counter #
    if (st.type === 'EXTINGUISHER' && !st.hasExtinguisher) {
      st.hasExtinguisher = true;
      actor.holding = null;
      events.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return true;
    }
    if (st.type === 'COUNTER' && !st.item && !st.onFire) {
      st.item = actor.holding;
      actor.holding = null;
      events.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return true;
    }
    return false;
  }

  // Cannot use burning station without extinguisher
  if (st.onFire || st.state === 'BURNED_ON_FIRE') {
    events.push({
      type: 'FLOATING_TEXT',
      zone: 'middle',
      x: st.x,
      y: st.y,
      text: '着火了！快拿灭火器 E',
      color: 0xfca5a5,
    });
    return false;
  }

  // Clear extinguished char (0.6s -> single tap or short clear)
  if (st.state === 'EXTINGUISHED_CHAR') {
    st.state = 'IDLE';
    st.item = null;
    st.progress = 0;
    st.overcookTimer = 0;
    st.charClearProgress = 0;
    events.push({ type: 'SFX', cue: 'SFX_CHOP_WOOD' });
    return true;
  }

  // 2. Extinguisher rack E
  if (st.type === 'EXTINGUISHER') {
    if (!actor.holding && st.hasExtinguisher) {
      st.hasExtinguisher = false;
      actor.holding = { kind: 'EXTINGUISHER' };
      events.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return true;
    }
    return false;
  }

  // 3. Trash / Old Man snack chute X
  if (st.type === 'TRASH') {
    if (actor.holding) {
      // Anti-deadlock: throwing away a soup bowl respawns a dirty bowl at sink in 3.0s
      if (
        actor.holding.kind === 'CLEAN_BOWL' ||
        actor.holding.kind === 'DIRTY_BOWL' ||
        actor.holding.kind === 'SOUP_BOWL_FULL'
      ) {
        state.pendingBowlRespawns.push(3.0);
      }
      actor.holding = null;
      events.push({ type: 'SFX', cue: 'SFX_OLDMAN_MUNCH' });
      return true;
    }
    return false;
  }

  // 4. Pass Hatch P (delivers cooked/ready goods directly to foreground workbench trays!)
  if (st.type === 'PASS') {
    if (actor.holding && depositCarryIntoPass(state, actor.holding, mods, events)) {
      actor.holding = null;
      events.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP' });
      events.push({ type: 'HAPTIC', kind: 'light' });
      return true;
    }
    return false;
  }

  // 5. Ingredient Crates (deterministic 1-output crates)
  const crateMap: Record<string, CarryItem['kind']> = {
    CRATE_MEAT: 'RAW_MEAT_CONE',
    CRATE_TORTILLA: 'TORTILLA_PACK',
    CRATE_CONDIMENT: 'CONDIMENT_PACK',
    CRATE_POTATO: 'RAW_POTATO',
    CRATE_VEG: 'RAW_TOMATO_ONION',
    CRATE_CHEESE: 'RAW_CHEESE',
    FRIDGE_JUICE: 'ORANGE_JUICE_PACK',
    CRATE_KIBBEH: 'RAW_KIBBEH',
    CRATE_LENTIL: 'LENTIL_PACK',
  };
  const crateOut = crateMap[st.type];
  if (crateOut) {
    if (!actor.holding) {
      actor.holding = { kind: crateOut };
      events.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return true;
    }
    return false;
  }

  // 6. Rotating Shawarma Spit S
  if (st.type === 'SPIT') {
    if (st.spitPortions <= 0) {
      if (actor.holding?.kind === 'RAW_MEAT_CONE') {
        actor.holding = null;
        st.spitPortions = st.spitMaxPortions;
        st.spitShaveTaps = 0;
        events.push({ type: 'SFX', cue: 'SFX_GRILL_PRESS' });
        events.push({
          type: 'FLOATING_TEXT',
          zone: 'middle',
          x: st.x,
          y: st.y,
          text: '新烤肉柱上架！',
          color: 0xfde047,
        });
        return true;
      }
      events.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: st.x,
        y: st.y,
        text: '肉柱空了！去冷冻箱 J 取生肉',
        color: 0xfca5a5,
      });
      return false;
    }

    if (!actor.holding) {
      st.spitShaveTaps += 1;
      events.push({ type: 'SFX', cue: 'SFX_KNIFE_SHAVE' });
      if (st.spitShaveTaps >= mods.spitShaveTaps || mods.spitAutoLv2) {
        st.spitShaveTaps = 0;
        const taken = Math.min(st.spitPortions, mods.spitPortionsPerShave);
        st.spitPortions = Math.max(0, st.spitPortions - taken);
        actor.holding = { kind: 'COOKED_MEAT_PORTION' };
        events.push({ type: 'HAPTIC', kind: 'light' });
      }
      return true;
    }
    return false;
  }

  // 7. Chopping Board C
  if (st.type === 'CHOP') {
    if (st.state === 'READY' && st.item && !actor.holding) {
      actor.holding = st.item;
      st.item = null;
      st.state = 'IDLE';
      st.progress = 0;
      events.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return true;
    }
    if (st.state === 'IDLE' && !st.item && actor.holding) {
      const k = actor.holding.kind;
      if (k === 'RAW_POTATO' || k === 'RAW_TOMATO_ONION' || k === 'RAW_CHEESE') {
        st.item = actor.holding;
        actor.holding = null;
        st.state = 'PROCESSING';
        st.progress = 0;
        st.cookDuration =
          k === 'RAW_CHEESE'
            ? Math.min(1.8, mods.chopDuration)
            : k === 'RAW_TOMATO_ONION'
              ? Math.min(2.2, mods.chopDuration)
              : mods.chopDuration;
        events.push({ type: 'SFX', cue: 'SFX_CHOP_WOOD' });
        return true;
      }
    }
    // Tap while processing gives manual chop speed boost!
    if (st.state === 'PROCESSING') {
      st.progress = Math.min(1, st.progress + 0.35);
      events.push({ type: 'SFX', cue: 'SFX_CHOP_WOOD' });
      return true;
    }
    return false;
  }

  // 8. Deep Fryer F (fries + kibbeh)
  if (st.type === 'FRYER') {
    if ((st.state === 'READY' || st.state === 'OVERCOOK_WARN') && st.item && !actor.holding) {
      actor.holding = st.item;
      st.item = null;
      st.state = 'IDLE';
      st.progress = 0;
      st.overcookTimer = 0;
      events.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return true;
    }
    if (st.state === 'IDLE' && !st.item && actor.holding) {
      const k = actor.holding.kind;
      if (k === 'CHOPPED_POTATO' || k === 'RAW_KIBBEH') {
        st.item = actor.holding;
        actor.holding = null;
        st.state = 'PROCESSING';
        st.progress = 0;
        st.overcookTimer = 0;
        st.cookDuration = k === 'RAW_KIBBEH' ? Math.max(2.2, mods.fryDuration * 0.7) : mods.fryDuration;
        events.push({ type: 'SFX', cue: 'SFX_FRY_SIZZLE' });
        return true;
      }
    }
    return false;
  }

  // 9. Panini Grill G
  if (st.type === 'GRILL') {
    if ((st.state === 'READY' || st.state === 'OVERCOOK_WARN') && st.item?.wrap) {
      if (returnGrilledWrapToWorkbench(state, st.item.wrap, mods.wrapAutoPackage, events)) {
        st.item = null;
        st.state = 'IDLE';
        st.progress = 0;
        st.overcookTimer = 0;
        events.push({ type: 'SFX', cue: 'SFX_GRILL_PRESS' });
        return true;
      }
      if (!actor.holding) {
        st.item.wrap.grilled = true;
        actor.holding = st.item;
        st.item = null;
        st.state = 'IDLE';
        st.progress = 0;
        st.overcookTimer = 0;
        return true;
      }
    }
    if (st.state === 'IDLE' && !st.item && actor.holding?.kind === 'WRAP_ITEM' && actor.holding.wrap) {
      st.item = actor.holding;
      actor.holding = null;
      st.state = 'PROCESSING';
      st.progress = 0;
      st.overcookTimer = 0;
      st.cookDuration = mods.grillDuration;
      events.push({ type: 'SFX', cue: 'SFX_GRILL_PRESS' });
      return true;
    }
    return false;
  }

  // 10. Fountain Soda Machine D (1-tap auto-cup -> fill -> collect full cola!)
  if (st.type === 'SODA_MACHINE') {
    if (st.state === 'READY' && st.item && !actor.holding) {
      actor.holding = st.item;
      st.item = null;
      st.state = 'IDLE';
      st.progress = 0;
      events.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return true;
    }
    if (st.state === 'IDLE' && !actor.holding) {
      st.state = 'PROCESSING';
      st.progress = 0;
      st.cookDuration = mods.colaDuration;
      st.item = { kind: 'COLA_FULL' };
      events.push({ type: 'SFX', cue: 'SFX_SAUCE_SQUIRT' });
      return true;
    }
    return false;
  }

  // 11. Basbousa Warmer B
  if (st.type === 'WARMER_BASBOUSA') {
    if (!actor.holding && st.basbousaReadyCount > 0) {
      st.basbousaReadyCount = 0;
      st.basbousaWarmTimer = 0;
      actor.holding = { kind: 'BASBOUSA_TRAY' };
      events.push({ type: 'SFX', cue: 'SFX_BASBOUSA_HEAL' });
      return true;
    }
    return false;
  }

  // 12. Lentil Soup Pot U (2-ingredient: LENTIL_PACK + CHOPPED_TOMATO_ONION -> 3 bowls!)
  if (st.type === 'SOUP_POT') {
    if ((st.state === 'READY' || st.state === 'OVERCOOK_WARN') && st.soupServingsLeft > 0) {
      if (actor.holding?.kind === 'CLEAN_BOWL') {
        actor.holding = { kind: 'SOUP_BOWL_FULL' };
        st.soupServingsLeft -= 1;
        st.overcookTimer = 0;
        if (st.soupServingsLeft <= 0) {
          st.state = 'IDLE';
          st.soupHasLentil = false;
          st.soupHasVeg = false;
          st.progress = 0;
        }
        events.push({ type: 'SFX', cue: 'SFX_SAUCE_SQUIRT' });
        return true;
      }
      events.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: st.x,
        y: st.y,
        text: '请先去水槽 W 取干净汤碗！',
        color: 0xbae6fd,
      });
      return false;
    }
    if (st.state === 'IDLE' && actor.holding) {
      if (actor.holding.kind === 'LENTIL_PACK' && !st.soupHasLentil) {
        st.soupHasLentil = true;
        actor.holding = null;
        events.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP' });
      } else if (actor.holding.kind === 'CHOPPED_TOMATO_ONION' && !st.soupHasVeg) {
        st.soupHasVeg = true;
        actor.holding = null;
        events.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP' });
      } else {
        return false;
      }
      if (st.soupHasLentil && st.soupHasVeg) {
        st.state = 'PROCESSING';
        st.progress = 0;
        st.overcookTimer = 0;
        st.cookDuration = 8.0;
        st.soupServingsLeft = 3;
      }
      return true;
    }
    return false;
  }

  // 13. Dish Sink W (3-bowl constant pool)
  if (st.type === 'SINK') {
    if (actor.holding?.kind === 'DIRTY_BOWL') {
      actor.holding = null;
      st.dirtyBowlsWaiting += 1;
      events.push({ type: 'SFX', cue: 'SFX_SINK_WASH' });
      return true;
    }
    if (!actor.holding && st.cleanBowlsReady > 0) {
      st.cleanBowlsReady -= 1;
      actor.holding = { kind: 'CLEAN_BOWL' };
      events.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return true;
    }
    if (!actor.holding && st.dirtyBowlsWaiting > 0) {
      st.washProgress += 0.65;
      events.push({ type: 'SFX', cue: 'SFX_SINK_WASH' });
      if (st.washProgress >= 1.8) {
        st.washProgress = 0;
        st.dirtyBowlsWaiting -= 1;
        st.cleanBowlsReady += 1;
      }
      return true;
    }
    return false;
  }

  // 14. Standard Counter # / Conveyor tile item pickup & drop
  if (st.type === 'COUNTER' || st.type.startsWith('CONVEYOR')) {
    if (actor.holding && !st.item) {
      st.item = actor.holding;
      actor.holding = null;
      events.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return true;
    }
    if (!actor.holding && st.item) {
      actor.holding = st.item;
      st.item = null;
      events.push({ type: 'SFX', cue: 'SFX_UI_PATCH_TAP' });
      return true;
    }
  }

  return false;
}

/**
 * Advances all station timers, Lv2/Lv3 auto-equipment, fire spread, and bowl respawns.
 */
export function tickStations(
  state: StageState,
  mods: UpgradeModifiers,
  dt: number,
  events: SimEvent[],
): boolean {
  let anyAlert = false;

  // Respawn any dropped/trashed soup bowls into the sink after 3.0s (anti-deadlock invariant!)
  for (let i = state.pendingBowlRespawns.length - 1; i >= 0; i--) {
    const next = (state.pendingBowlRespawns[i] ?? 0) - dt;
    if (next <= 0) {
      state.pendingBowlRespawns.splice(i, 1);
      for (const st of state.stations.values()) {
        if (st.type === 'SINK') {
          st.dirtyBowlsWaiting += 1;
          break;
        }
      }
    } else {
      state.pendingBowlRespawns[i] = next;
    }
  }

  for (const st of state.stations.values()) {
    // 1. Auto-Spit Lv3 (auto-shave when meat tray < 4 & auto-reload empty spit in 2.0s)
    if (st.type === 'SPIT' && mods.spitAutoLv3) {
      if (st.spitPortions <= 0) {
        st.spitReloadTimer += dt;
        if (st.spitReloadTimer >= 2.0) {
          st.spitReloadTimer = 0;
          st.spitPortions = st.spitMaxPortions;
        }
      } else if (state.workbench.trays.meat < 4) {
        st.progress += dt / 1.4;
        if (st.progress >= 1) {
          st.progress = 0;
          const taken = Math.min(st.spitPortions, mods.spitPortionsPerShave);
          st.spitPortions -= taken;
          addTrayStock(state.workbench.trays, 'meat', taken);
        }
      }
    }

    // 2. Auto-Tortilla Lv1
    if (st.type === 'CRATE_TORTILLA' && mods.autoTortilla) {
      if (state.workbench.trays.tortilla < 4) {
        st.progress += dt / 2.2;
        if (st.progress >= 1) {
          st.progress = 0;
          addTrayStock(state.workbench.trays, 'tortilla', 3);
        }
      }
    }

    // 3. Auto-Cola Lv3
    if (st.type === 'SODA_MACHINE' && mods.colaAutoCup) {
      if (st.state === 'IDLE' && state.workbench.trays.cola < TRAY_MAX.cola) {
        st.state = 'PROCESSING';
        st.progress = 0;
        st.cookDuration = mods.colaDuration;
        st.item = { kind: 'COLA_FULL' };
      }
    }

    // 4. Basbousa Warmer auto-heats 3 pieces every 8s (5s with upgrade)
    if (st.type === 'WARMER_BASBOUSA' && st.basbousaReadyCount < 3) {
      const dur = mods.basbousaUnlocked ? 5.0 : 8.0;
      st.basbousaWarmTimer += dt;
      if (st.basbousaWarmTimer >= dur) {
        st.basbousaWarmTimer = 0;
        st.basbousaReadyCount = 3;
      }
    }

    // 5. Processing stations
    if (st.state === 'PROCESSING') {
      const rate = st.type === 'CHOP' ? 0.5 : 1.0; // Chop board progresses passively slower unless tapped/upgraded
      st.progress += (dt * rate) / Math.max(0.4, st.cookDuration);
      if (st.progress >= 1) {
        st.progress = 1;
        st.state = 'READY';
        st.overcookTimer = 0;

        if (st.type === 'CHOP' && st.item) {
          if (st.item.kind === 'RAW_POTATO') st.item = { kind: 'CHOPPED_POTATO' };
          else if (st.item.kind === 'RAW_TOMATO_ONION') st.item = { kind: 'CHOPPED_TOMATO_ONION' };
          else if (st.item.kind === 'RAW_CHEESE') st.item = { kind: 'SLICED_CHEESE' };
        } else if (st.type === 'FRYER' && st.item) {
          if (st.item.kind === 'CHOPPED_POTATO') st.item = { kind: 'COOKED_FRIES' };
          else if (st.item.kind === 'RAW_KIBBEH') st.item = { kind: 'COOKED_KIBBEH' };
          // Lv3 auto-pop to workbench if anti-burn unlocked
          if (mods.fryAntiBurn && depositCarryIntoPass(state, st.item, mods, events)) {
            st.item = null;
            st.state = 'IDLE';
            st.progress = 0;
          }
        } else if (st.type === 'GRILL' && st.item?.wrap) {
          st.item.wrap.grilled = true;
          // Auto-eject into workbench dual staging slot if free!
          if (
            (mods.grillAntiBurn || state.workbench.stagingSlots[0] === null || state.workbench.stagingSlots[1] === null) &&
            returnGrilledWrapToWorkbench(state, st.item.wrap, mods.wrapAutoPackage, events)
          ) {
            st.item = null;
            st.state = 'IDLE';
            st.progress = 0;
          }
        } else if (st.type === 'SODA_MACHINE' && mods.colaAutoCup && st.item) {
          if (depositCarryIntoPass(state, st.item, mods, events)) {
            st.item = null;
            st.state = 'IDLE';
            st.progress = 0;
          }
        }
      }
    }

    // 6. Ready -> OvercookWarn -> BurnedOnFire for heat appliances (F, G, U)
    const canBurn =
      (st.type === 'FRYER' && !mods.fryAntiBurn) ||
      (st.type === 'GRILL' && !mods.grillAntiBurn) ||
      st.type === 'SOUP_POT';

    if (canBurn && st.state === 'READY') {
      st.overcookTimer += dt;
      // 3.5s grace window in Ready before OvercookWarn
      if (st.overcookTimer >= 3.5) {
        st.state = 'OVERCOOK_WARN';
        st.overcookTimer = 0;
        events.push({ type: 'SFX', cue: 'SFX_OVERCOOK_BEEP' });
      }
    } else if (canBurn && st.state === 'OVERCOOK_WARN') {
      anyAlert = true;
      st.overcookTimer += dt;
      if (st.overcookTimer >= 4.0) {
        st.state = 'BURNED_ON_FIRE';
        st.onFire = true;
        st.overcookTimer = 0;
        st.fireSpreadTimer = 0;
        if (st.item?.wrap) st.item.wrap.burned = true;
        else if (st.item) st.item = { kind: 'BURNED_WASTE' };
        events.push({ type: 'SFX', cue: 'SFX_FIRE_ROAR' });
        events.push({ type: 'HAPTIC', kind: 'heavy' });
        events.push({
          type: 'FLOATING_TEXT',
          zone: 'middle',
          x: st.x,
          y: st.y,
          text: '🔥 起火了！',
          color: 0xef4444,
        });
      }
    }

    // 7. Fire spreading every 6.0s to orthogonally adjacent wooden counters/appliances (never Extinguisher E!)
    if (st.onFire || st.state === 'BURNED_ON_FIRE') {
      anyAlert = true;
      st.fireSpreadTimer += dt;
      if (st.fireSpreadTimer >= 6.0) {
        st.fireSpreadTimer = 0;
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const;
        for (const [dx, dy] of dirs) {
          const nb = getStationAt(state, st.x + dx, st.y + dy);
          if (
            nb &&
            !nb.onFire &&
            nb.type !== 'EXTINGUISHER' &&
            nb.type !== 'PASS' &&
            nb.type !== 'TRASH'
          ) {
            nb.onFire = true;
            nb.fireSpreadTimer = 0;
            events.push({ type: 'SFX', cue: 'SFX_FIRE_ROAR' });
            break;
          }
        }
      }
    }
  }

  // Ensure extinguisher never gets permanently destroyed (if somehow lost, respawn on rack)
  let extinguisherExists = false;
  if (
    state.actors.P1.holding?.kind === 'EXTINGUISHER' ||
    state.actors.AI_OR_P2.holding?.kind === 'EXTINGUISHER'
  ) {
    extinguisherExists = true;
  } else {
    for (const st of state.stations.values()) {
      if (st.hasExtinguisher || st.item?.kind === 'EXTINGUISHER') {
        extinguisherExists = true;
        break;
      }
    }
  }
  if (!extinguisherExists) {
    for (const st of state.stations.values()) {
      if (st.type === 'EXTINGUISHER') {
        st.hasExtinguisher = true;
        break;
      }
    }
  }

  void tileKey;
  return anyAlert;
}
