import { spawnCoinPile } from './CustomerDirector';
import { computeReachableIsland, findPathToAdjacent, tileKey } from './GridNav';
import { depositCarryIntoPass, interactWithStation, TRAY_MAX } from './StationFSM';
import type {
  ActorState,
  CarryItem,
  SimEvent,
  StageState,
  StationRuntime,
  UpgradeModifiers,
  WorkbenchTrays,
} from './types';

function stationOnIsland(st: StationRuntime, island: ReadonlySet<string>): boolean {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  for (const [dx, dy] of dirs) {
    if (island.has(tileKey(st.x + dx, st.y + dy))) return true;
  }
  return false;
}

const DELIVERABLE_KINDS: ReadonlySet<CarryItem['kind']> = new Set([
  'COOKED_MEAT_PORTION',
  'TORTILLA_PACK',
  'CONDIMENT_PACK',
  'COOKED_FRIES',
  'CHOPPED_TOMATO_ONION',
  'SLICED_CHEESE',
  'ORANGE_JUICE_PACK',
  'COLA_FULL',
  'COOKED_KIBBEH',
  'BASBOUSA_TRAY',
  'SOUP_BOWL_FULL',
]);

function harvestStationGolden(
  state: StageState,
  st: StationRuntime,
  mods: UpgradeModifiers,
  events: SimEvent[],
): boolean {
  if (st.type === 'FRYER' && st.item) {
    const out: CarryItem =
      st.item.kind === 'CHOPPED_POTATO' || st.item.kind === 'COOKED_FRIES'
        ? { kind: 'COOKED_FRIES' }
        : { kind: 'COOKED_KIBBEH' };
    st.item = null;
    st.state = 'IDLE';
    st.progress = 0;
    st.overcookTimer = 0;
    st.startedByBrigade = false;
    return depositCarryIntoPass(state, out, mods, events, st, true);
  }
  if (st.type === 'CHOP' && st.item) {
    const k = st.item.kind;
    if (k === 'CHOPPED_TOMATO_ONION' || k === 'RAW_TOMATO_ONION') {
      st.item = null;
      st.state = 'IDLE';
      st.progress = 0;
      return depositCarryIntoPass(state, { kind: 'CHOPPED_TOMATO_ONION' }, mods, events, st, true);
    }
    if (k === 'SLICED_CHEESE' || k === 'RAW_CHEESE') {
      st.item = null;
      st.state = 'IDLE';
      st.progress = 0;
      return depositCarryIntoPass(state, { kind: 'SLICED_CHEESE' }, mods, events, st, true);
    }
  }
  if (st.type === 'SODA_MACHINE' && st.item) {
    st.item = null;
    st.state = 'IDLE';
    st.progress = 0;
    return depositCarryIntoPass(state, { kind: 'COLA_FULL' }, mods, events, st, true);
  }
  return false;
}

/**
 * V5.1 Order-Aware Autonomous Dual-Chef Brigade:
 * In solo play, BOTH P1 and AI_OR_P2 continuously run the physical prep pipeline without
 * requiring grid-walking taps! Whenever an explicit manual command (`TAP_TILE` / `KITCHEN_SMART_DISPATCH`)
 * is active (`manualControlTimer > 0`), that actor yields immediately to player control.
 */
export function tickAutonomousBrigade(
  state: StageState,
  asciiMap: readonly string[],
  hasTruckSplit: boolean,
  mods: UpgradeModifiers,
  dt: number,
  events: SimEvent[],
): void {
  if (state.mode === 'coop_2p' && !state.coopPartnerDisconnected) return;

  const oldMan = state.actors.AI_OR_P2;
  if (oldMan.speedBuffTimer > 0) {
    oldMan.speedBuffTimer = Math.max(0, oldMan.speedBuffTimer - dt);
  }

  // Track stations currently claimed by either chef so they never crowd the same station!
  const claimedKeys = new Set<string>();
  for (const act of [state.actors.P1, state.actors.AI_OR_P2]) {
    if (act.workingStationKey) claimedKeys.add(act.workingStationKey);
    if (act.pendingInteractTarget) {
      claimedKeys.add(tileKey(act.pendingInteractTarget.x, act.pendingInteractTarget.y));
    }
  }

  // Old Man 10s Whirlwind Frenzy: auto-harvests any golden-ready station on his island!
  if (oldMan.x >= 0 && oldMan.y >= 0 && oldMan.speedBuffTimer > 0) {
    const omIsland = computeReachableIsland(state, asciiMap, hasTruckSplit, oldMan.x, oldMan.y);
    for (const st of state.stations.values()) {
      if (!stationOnIsland(st, omIsland) || st.onFire) continue;
      if (
        (st.type === 'FRYER' || st.type === 'SODA_MACHINE') &&
        (st.state === 'READY' || (st.state === 'PROCESSING' && st.progress >= 0.78))
      ) {
        if (harvestStationGolden(state, st, mods, events)) {
          events.push({
            type: 'FLOATING_TEXT',
            zone: 'middle',
            x: st.x,
            y: st.y,
            text: '旋风自动收鲜料!',
            color: 0xfde047,
          });
          break;
        }
      }
    }
  }

  // Collect urgent unfulfilled customer side orders so brigade prioritizes what customers actually ordered!
  const neededSides = new Set<keyof WorkbenchTrays>();
  for (const c of state.customers) {
    if (!c || c.phase !== 'WAITING') continue;
    for (const it of c.items) {
      if (it.fulfilled) continue;
      if (it.kind === 'fries') neededSides.add('fries');
      else if (it.kind === 'orange_juice') neededSides.add('orangeJuice');
      else if (it.kind === 'cola') neededSides.add('cola');
      else if (it.kind === 'kibbeh') neededSides.add('kibbeh');
      else if (it.kind === 'basbousa') neededSides.add('basbousa');
      else if (it.kind === 'soup') neededSides.add('soup');
    }
  }

  // V6 Hall Guard Post (`大堂防盗岗`): Old Man patrols the counter window, auto-whacks Thief,
  // auto-bonks fleeing Beggar, and sweeps aged counter coins!
  if (state.oldManDuty === 'HALL_GUARD' && oldMan.x >= 0 && oldMan.respawnTimer <= 0) {
    const guardInterval = oldMan.speedBuffTimer > 0 ? 0.55 : mods.oldManTrained ? 0.85 : 1.1;
    const prevTick = Math.floor(state.elapsedSec / guardInterval);
    const nextTick = Math.floor((state.elapsedSec + dt) / guardInterval);
    if (nextTick > prevTick) {
      if (state.thief.active) {
        state.thief.hp -= 1;
        events.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
        if (state.thief.hp <= 0) {
          state.thief.active = false;
          state.thief.targetCoinId = null;
          state.thief.stunTimer = 12.0;
          state.collectedGold += 15;
          state.score += 15;
          state.bountyGold += 15;
          events.push({
            type: 'FLOATING_TEXT',
            zone: 'upper',
            x: 170,
            y: 215,
            text: '老头巡逻击飞小偷！赏金 +15',
            color: 0x86efac,
          });
        } else {
          events.push({
            type: 'FLOATING_TEXT',
            zone: 'upper',
            x: 155,
            y: 205,
            text: `老头巡逻拍贼! (剩${state.thief.hp}下)`,
            color: 0xfde047,
          });
        }
      } else {
        const fleeing = state.customers.find((c) => c && c.phase === 'BEGGAR_FLEEING');
        if (fleeing) {
          fleeing.bonksDone += 1;
          fleeing.expression = 'DIZZY';
          events.push({ type: 'SFX', cue: 'SFX_BONK_COMIC' });
          if (fleeing.bonksDone >= fleeing.bonksNeeded) {
            const recovery = fleeing.pendingGold + 10;
            state.bountyGold += 10;
            spawnCoinPile(state, fleeing.slotIndex, recovery, mods, events);
            state.customers[fleeing.slotIndex] = null;
            events.push({
              type: 'FLOATING_TEXT',
              zone: 'upper',
              x: Math.round(48 + fleeing.lateralX * 654),
              y: 205,
              text: `老头敲停逃单！追回 ${recovery} 币`,
              color: 0xfde047,
            });
          }
        }
      }
    }

    // Whenever no active thief is blocking the sill, sweep any aged counter coins (`>= 1.8s`)!
    if (!state.thief.active && state.coinPiles.length > 0) {
      let swept = 0;
      for (let i = state.coinPiles.length - 1; i >= 0; i--) {
        if (state.coinPiles[i]!.age >= 1.8) {
          swept += state.coinPiles[i]!.amount;
          state.coinPiles.splice(i, 1);
        }
      }
      if (swept > 0) {
        state.collectedGold += swept;
        state.score += swept;
        events.push({ type: 'SFX', cue: 'SFX_COIN_SWEEP' });
        events.push({
          type: 'FLOATING_TEXT',
          zone: 'upper',
          x: 375,
          y: 280,
          text: `老头巡逻收银 +${swept}`,
          color: 0xfde047,
        });
      }
    }
  }

  const brigadeActors =
    state.mode === 'coop_2p' && state.coopPartnerDisconnected
      ? [state.actors.AI_OR_P2]
      : [state.actors.AI_OR_P2, state.actors.P1];

  for (const actor of brigadeActors) {
    if (actor.x < 0 || actor.y < 0 || actor.respawnTimer > 0) continue;
    // Respect explicit manual control / tests / active spit shave / active path!
    if (actor.manualControlTimer > 0) continue;
    if (actor.taskQueue.length > 0 || actor.path.length > 0 || actor.workingStationKey !== null) {
      continue;
    }
    if (state.activeSpitShave?.actorId === actor.id) continue;

    // Execute arrival interaction if pending
    if (actor.pendingInteractTarget) {
      const tgt = actor.pendingInteractTarget;
      actor.pendingInteractTarget = null;
      for (const st of state.stations.values()) {
        if (st.x === tgt.x && st.y === tgt.y) {
          const wasIdle = st.state === 'IDLE';
          interactWithStation(state, actor, st, mods, events);
          if (wasIdle && st.state === 'PROCESSING' && (st.type === 'FRYER' || st.type === 'SOUP_POT')) {
            st.startedByBrigade = true;
          }
          break;
        }
      }
      continue;
    }

    const island = computeReachableIsland(state, asciiMap, hasTruckSplit, actor.x, actor.y);

    const findIslandStation = (pred: (s: StationRuntime) => boolean): StationRuntime | undefined => {
      for (const st of state.stations.values()) {
        if (!claimedKeys.has(st.key) && pred(st) && stationOnIsland(st, island)) return st;
      }
      return undefined;
    };

    const sendToStation = (st: StationRuntime): boolean => {
      const path = findPathToAdjacent(state, asciiMap, hasTruckSplit, actor.x, actor.y, st.x, st.y);
      if (!path) return false;
      claimedKeys.add(st.key);
      actor.path = path;
      actor.pendingInteractTarget = { x: st.x, y: st.y };
      if (path.length === 0) {
        actor.pendingInteractTarget = null;
        const wasIdle = st.state === 'IDLE';
        interactWithStation(state, actor, st, mods, events);
        if (wasIdle && st.state === 'PROCESSING' && (st.type === 'FRYER' || st.type === 'SOUP_POT')) {
          st.startedByBrigade = true;
        }
      }
      return true;
    };

    // P0a: Already holding extinguisher -> put out fire or return it
    if (actor.holding?.kind === 'EXTINGUISHER') {
      const burning = findIslandStation((s) => s.onFire || s.state === 'BURNED_ON_FIRE');
      if (burning && sendToStation(burning)) continue;
      const rack = findIslandStation((s) => s.type === 'EXTINGUISHER' && !s.hasExtinguisher);
      if (rack && sendToStation(rack)) continue;
      continue;
    }

    // P1: Advance or deliver currently held item
    if (actor.holding) {
      const hk = actor.holding.kind;
      if (DELIVERABLE_KINDS.has(hk)) {
        const pass = findIslandStation((s) => s.type === 'PASS');
        if (pass && sendToStation(pass)) continue;
      }
      if (hk === 'RAW_POTATO' || hk === 'RAW_TOMATO_ONION' || hk === 'RAW_CHEESE') {
        const chop = findIslandStation((s) => s.type === 'CHOP' && s.state === 'IDLE' && !s.item && !s.onFire);
        if (chop && sendToStation(chop)) continue;
      }
      if (hk === 'CHOPPED_POTATO' || hk === 'RAW_KIBBEH') {
        const fryer = findIslandStation((s) => s.type === 'FRYER' && s.state === 'IDLE' && !s.item && !s.onFire);
        if (fryer && sendToStation(fryer)) continue;
      }
      if (hk === 'LENTIL_PACK') {
        const pot = findIslandStation((s) => s.type === 'SOUP_POT' && !s.soupHasLentil && !s.onFire);
        if (pot && sendToStation(pot)) continue;
      }
      if (hk === 'CLEAN_BOWL') {
        const pot = findIslandStation((s) => s.type === 'SOUP_POT' && s.soupServingsLeft > 0 && !s.onFire);
        if (pot && sendToStation(pot)) continue;
      }
      if (hk === 'DIRTY_BOWL') {
        const sink = findIslandStation((s) => s.type === 'SINK' && !s.onFire);
        if (sink && sendToStation(sink)) continue;
      }
      if (hk === 'RAW_MEAT_CONE') {
        const spit = findIslandStation((s) => s.type === 'SPIT' && s.spitPortions <= 0 && !s.onFire);
        if (spit && sendToStation(spit)) continue;
      }
      if (hk === 'BURNED_WASTE') {
        const trash = findIslandStation((s) => s.type === 'TRASH');
        if (trash && sendToStation(trash)) continue;
      }
      continue;
    }

    // P0b: Rescue overcooking appliances when brigade-started, trained, whirlwind-buffed, or during Hearth Fever
    const rescueOvercook = findIslandStation(
      (s) =>
        s.state === 'OVERCOOK_WARN' &&
        ((s.type === 'FRYER' &&
          (Boolean(s.startedByBrigade) ||
            mods.oldManTrained ||
            actor.speedBuffTimer > 0 ||
            state.hearthFeverTimer > 0)) ||
          (s.type === 'GRILL' &&
            (mods.oldManTrained || actor.speedBuffTimer > 0 || state.hearthFeverTimer > 0))),
    );
    if (rescueOvercook && sendToStation(rescueOvercook)) continue;

    if (mods.oldManTrained || actor.speedBuffTimer > 0 || state.hearthFeverTimer > 0) {
      const anyFire = findIslandStation((s) => s.onFire || s.state === 'BURNED_ON_FIRE');
      if (anyFire) {
        const rack = findIslandStation((s) => s.type === 'EXTINGUISHER' && s.hasExtinguisher);
        if (rack && sendToStation(rack)) continue;
      }
    }

    // P2: Calmly scoop brigade-started READY stations AFTER giving the player a crisp Golden Window!
    const trays = state.workbench.trays;
    const fresh = state.workbench.freshTrays;
    const friesUrgent = trays.fries <= 1 || state.priorityRestockTray === 'fries';
    const readyBrigade = findIslandStation(
      (s) =>
        s.state === 'READY' &&
        !s.onFire &&
        ((s.type === 'SODA_MACHINE' || s.type === 'CHOP') ||
          (s.type === 'FRYER' &&
            Boolean(s.startedByBrigade) &&
            s.overcookTimer >= (friesUrgent ? 0.35 : 1.8))),
    );
    if (readyBrigade && sendToStation(readyBrigade)) continue;

    // P2b: Recover any unattended mid-chop board or stranded deliverable on a counter (zero deadlocks!)
    const unattendedChop = findIslandStation(
      (s) => s.type === 'CHOP' && s.state === 'PROCESSING' && Boolean(s.item) && !s.onFire,
    );
    if (unattendedChop && sendToStation(unattendedChop)) continue;

    const strandedDeliverable = findIslandStation(
      (s) =>
        (s.type === 'COUNTER' || s.type.startsWith('CONVEYOR')) &&
        Boolean(s.item) &&
        DELIVERABLE_KINDS.has(s.item!.kind) &&
        !s.onFire,
    );
    if (strandedDeliverable && sendToStation(strandedDeliverable)) continue;

    const tryDispatchTrayPrep = (trayKey: keyof WorkbenchTrays): boolean => {
      switch (trayKey) {
        case 'fries': {
          const idleChop = findIslandStation((s) => s.type === 'CHOP' && s.state === 'IDLE' && !s.item && !s.onFire);
          const idleFry = findIslandStation((s) => s.type === 'FRYER' && s.state === 'IDLE' && !s.item && !s.onFire);
          if (idleChop && idleFry) {
            const potato = findIslandStation((s) => s.type === 'CRATE_POTATO');
            if (potato) return sendToStation(potato);
          }
          return false;
        }
        case 'orangeJuice': {
          const juice = findIslandStation((s) => s.type === 'FRIDGE_JUICE');
          return juice ? sendToStation(juice) : false;
        }
        case 'cola': {
          const soda = findIslandStation((s) => s.type === 'SODA_MACHINE' && s.state === 'IDLE' && !s.onFire);
          return soda ? sendToStation(soda) : false;
        }
        case 'basbousa': {
          const basb = findIslandStation((s) => s.type === 'WARMER_BASBOUSA' && s.basbousaReadyCount > 0);
          return basb ? sendToStation(basb) : false;
        }
        case 'kibbeh': {
          const idleFry = findIslandStation((s) => s.type === 'FRYER' && s.state === 'IDLE' && !s.item && !s.onFire);
          const kibCrate = idleFry ? findIslandStation((s) => s.type === 'CRATE_KIBBEH') : undefined;
          return kibCrate ? sendToStation(kibCrate) : false;
        }
        case 'soup': {
          const readyPot = findIslandStation((s) => s.type === 'SOUP_POT' && s.soupServingsLeft > 0);
          if (readyPot) {
            const sinkWithClean = findIslandStation((s) => s.type === 'SINK' && s.cleanBowlsReady > 0);
            if (sinkWithClean && sendToStation(sinkWithClean)) return true;
          }
          const dirtySink = findIslandStation((s) => s.type === 'SINK' && s.dirtyBowlsWaiting > 0);
          if (dirtySink && sendToStation(dirtySink)) return true;
          const needLentilPot = findIslandStation((s) => s.type === 'SOUP_POT' && !s.soupHasLentil && !s.onFire);
          if (needLentilPot) {
            const lentil = findIslandStation((s) => s.type === 'CRATE_LENTIL');
            if (lentil && sendToStation(lentil)) return true;
          }
          return false;
        }
        case 'meat': {
          const spit = findIslandStation((s) => s.type === 'SPIT' && s.spitPortions > 0 && !s.onFire);
          return spit ? sendToStation(spit) : false;
        }
        case 'tomatoOnion': {
          const idleChop = findIslandStation((s) => s.type === 'CHOP' && s.state === 'IDLE' && !s.item && !s.onFire);
          const veg = idleChop ? findIslandStation((s) => s.type === 'CRATE_VEG') : undefined;
          return veg ? sendToStation(veg) : false;
        }
        case 'cheese': {
          const idleChop = findIslandStation((s) => s.type === 'CHOP' && s.state === 'IDLE' && !s.item && !s.onFire);
          const chz = idleChop ? findIslandStation((s) => s.type === 'CRATE_CHEESE') : undefined;
          return chz ? sendToStation(chz) : false;
        }
        case 'pickle':
        case 'mayo':
        case 'pomegranate':
        case 'harissa': {
          const cond = findIslandStation((s) => s.type === 'CRATE_CONDIMENT');
          return cond ? sendToStation(cond) : false;
        }
        default:
          return false;
      }
    };

    // V6 Intentional Player Control for P1:
    // White-Hat Main Chef (P1) does NOT run mindless full-screen autopilot when idle!
    // P1 assists only when: finishing a held item, rescuing overcook/fire, executing explicit player priorityRestockTray, or completing an unattended chop!
    const isPlayerChef = actor.id === 'P1';
    if (isPlayerChef) {
      if (
        state.priorityRestockTray &&
        state.priorityRestockTimer > 0 &&
        trays[state.priorityRestockTray] < TRAY_MAX[state.priorityRestockTray]
      ) {
        if (tryDispatchTrayPrep(state.priorityRestockTray)) continue;
      }
      continue;
    }

    // P3: Old Man (`AI_OR_P2`) Duty-Specialized Prep (`FRY_PREP` / `SPIT_SOUP` / `HALL_GUARD`)
    const duty = state.oldManDuty;
    const crossCover = mods.oldManTrained || actor.speedBuffTimer > 0 || state.hearthFeverTimer > 0;

    // 3a. Empty SPIT reload (always top priority on SPIT_SOUP or when cross-covering)
    if (duty === 'SPIT_SOUP' || crossCover || state.priorityRestockTray === 'meat') {
      const emptySpit = findIslandStation((s) => s.type === 'SPIT' && s.spitPortions <= 0);
      if (emptySpit) {
        const meatCrate = findIslandStation((s) => s.type === 'CRATE_MEAT');
        if (meatCrate && sendToStation(meatCrate)) continue;
      }
    }

    // 3a-priority. Player-requested priority restock (tapping Old Man or an empty bowl/side card!)
    if (
      state.priorityRestockTray &&
      state.priorityRestockTimer > 0 &&
      trays[state.priorityRestockTray] < TRAY_MAX[state.priorityRestockTray]
    ) {
      if (tryDispatchTrayPrep(state.priorityRestockTray)) continue;
    }

    const runFryPrepPost = (): boolean => {
      if ((neededSides.has('fries') && trays.fries < 3) || trays.fries <= 2) {
        if (tryDispatchTrayPrep('fries')) return true;
      }
      if ((neededSides.has('kibbeh') && trays.kibbeh < 2) || trays.kibbeh <= 1) {
        if (tryDispatchTrayPrep('kibbeh')) return true;
      }
      if ((fresh.fries < 4 || trays.fries < 4) && tryDispatchTrayPrep('fries')) return true;
      if ((trays.tomatoOnion < 4 || fresh.tomatoOnion < 3) && tryDispatchTrayPrep('tomatoOnion')) return true;
      if ((trays.cheese < 4 || fresh.cheese < 3) && tryDispatchTrayPrep('cheese')) return true;
      return false;
    };

    const runSpitSoupPost = (): boolean => {
      if ((neededSides.has('orangeJuice') && trays.orangeJuice < 3) || trays.orangeJuice <= 1) {
        if (tryDispatchTrayPrep('orangeJuice')) return true;
      }
      if ((neededSides.has('cola') && trays.cola < 2) || trays.cola < 1) {
        if (tryDispatchTrayPrep('cola')) return true;
      }
      if ((neededSides.has('basbousa') && trays.basbousa < 2) || trays.basbousa < 1) {
        if (tryDispatchTrayPrep('basbousa')) return true;
      }
      if (trays.soup < 1 && tryDispatchTrayPrep('soup')) return true;
      if ((trays.meat < 5 || fresh.meat < 4) && tryDispatchTrayPrep('meat')) return true;
      if ((trays.pickle < 4 || trays.mayo < 4) && tryDispatchTrayPrep('pickle')) return true;
      const dirtySink = findIslandStation((s) => s.type === 'SINK' && s.dirtyBowlsWaiting > 0);
      if (dirtySink && sendToStation(dirtySink)) return true;
      if (trays.orangeJuice < 3 && tryDispatchTrayPrep('orangeJuice')) return true;
      if (trays.basbousa < 3 && tryDispatchTrayPrep('basbousa')) return true;
      if (trays.cola < 2 && tryDispatchTrayPrep('cola')) return true;
      return false;
    };

    const runCriticalEmptyFallback = (): boolean => {
      if (trays.orangeJuice <= 0 && tryDispatchTrayPrep('orangeJuice')) return true;
      if (trays.cola <= 0 && tryDispatchTrayPrep('cola')) return true;
      if (trays.basbousa <= 0 && tryDispatchTrayPrep('basbousa')) return true;
      if (trays.fries <= 0 && tryDispatchTrayPrep('fries')) return true;
      return false;
    };

    if (duty === 'FRY_PREP') {
      if (runFryPrepPost()) continue;
      if (crossCover && runSpitSoupPost()) continue;
      if (runCriticalEmptyFallback()) continue;
    } else if (duty === 'SPIT_SOUP') {
      if (runSpitSoupPost()) continue;
      if (crossCover && runFryPrepPost()) continue;
      if (runCriticalEmptyFallback()) continue;
    } else {
      // HALL_GUARD: assist kitchen lightly only when hall is calm and trained/buffed
      const dirtySink = findIslandStation((s) => s.type === 'SINK' && s.dirtyBowlsWaiting > 0);
      if (dirtySink && sendToStation(dirtySink)) continue;
      if (crossCover && (runSpitSoupPost() || runFryPrepPost())) continue;
    }
  }
}

/** Backwards-compatible export alias */
export const tickOldManAI = tickAutonomousBrigade;

export function grantOldManSnackBuff(ai: ActorState, events: SimEvent[]): void {
  ai.speedBuffTimer = 10.0;
  events.push({ type: 'SFX', cue: 'SFX_OLDMAN_MUNCH' });
  events.push({
    type: 'FLOATING_TEXT',
    zone: 'middle',
    x: Math.max(1, ai.x),
    y: Math.max(1, ai.y),
    text: '老头10s旋风狂暴！自动收鲜料!',
    color: 0xfde047,
  });
}
