import { computeReachableIsland, findPathToAdjacent, tileKey } from './GridNav';
import { interactWithStation, TRAY_MAX } from './StationFSM';
import type { ActorState, SimEvent, StageState, StationRuntime, UpgradeModifiers } from './types';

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

/**
 * Island-scoped Old Man Helper AI implementing exact P0-P4 priority tree:
 * - P0: Rescue OvercookWarn appliances on current connected island
 * - P1: Fetch extinguisher & put out fires on current island
 * - P2: Deposit carried finished item into reachable Pass Hatch P
 * - P3: Refill low meat/condiments/tortillas on current island
 * - P4: Assist dishwashing / fries / basbousa / soda when trained
 * Strictly respects computeReachableIsland() so he NEVER walks into truck splits or sunken bridges!
 */
export function tickOldManAI(
  state: StageState,
  asciiMap: readonly string[],
  hasTruckSplit: boolean,
  mods: UpgradeModifiers,
  dt: number,
  events: SimEvent[],
): void {
  const ai = state.actors.AI_OR_P2;
  if (ai.isControlledByPlayer || ai.respawnTimer > 0) return;
  // On 1-1 before Old Man spawns, keep inactive if spawn is off-grid
  if (ai.x < 0 || ai.y < 0) return;

  if (ai.speedBuffTimer > 0) {
    ai.speedBuffTimer = Math.max(0, ai.speedBuffTimer - dt);
  }

  // If moving along a path, actively working at chop/sink/extinguisher, or executing a player-dispatched kitchen queue, wait!
  if (ai.path.length > 0 || ai.taskQueue.length > 0 || ai.workingStationKey !== null) return;

  // If arrived at pending target, execute interaction
  if (ai.pendingInteractTarget) {
    const tgt = ai.pendingInteractTarget;
    ai.pendingInteractTarget = null;
    for (const st of state.stations.values()) {
      if (st.x === tgt.x && st.y === tgt.y) {
        interactWithStation(state, ai, st, mods, events);
        break;
      }
    }
    return;
  }

  const island = computeReachableIsland(state, asciiMap, hasTruckSplit, ai.x, ai.y);

  const sendToStation = (st: StationRuntime): boolean => {
    const path = findPathToAdjacent(state, asciiMap, hasTruckSplit, ai.x, ai.y, st.x, st.y);
    if (!path) return false;
    ai.path = path;
    ai.pendingInteractTarget = { x: st.x, y: st.y };
    if (path.length === 0) {
      // Already standing adjacent: interact immediately
      ai.pendingInteractTarget = null;
      interactWithStation(state, ai, st, mods, events);
    }
    return true;
  };

  // Helper lookups on current reachable island
  const findIslandStation = (pred: (s: StationRuntime) => boolean): StationRuntime | undefined => {
    for (const st of state.stations.values()) {
      if (pred(st) && stationOnIsland(st, island)) return st;
    }
    return undefined;
  };

  // P1a: If already holding extinguisher, rush to nearest burning station or return it
  if (ai.holding?.kind === 'EXTINGUISHER') {
    const burning = findIslandStation((s) => s.onFire || s.state === 'BURNED_ON_FIRE');
    if (burning && sendToStation(burning)) return;
    const rack = findIslandStation((s) => s.type === 'EXTINGUISHER' && !s.hasExtinguisher);
    if (rack && sendToStation(rack)) return;
    return;
  }

  // P2: If holding a deliverable finished item, take straight to Pass Hatch P!
  if (ai.holding) {
    const deliverable = new Set([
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
    if (deliverable.has(ai.holding.kind)) {
      const pass = findIslandStation((s) => s.type === 'PASS');
      if (pass && sendToStation(pass)) return;
    }
    if (ai.holding.kind === 'RAW_POTATO' || ai.holding.kind === 'RAW_TOMATO_ONION' || ai.holding.kind === 'RAW_CHEESE') {
      const chop = findIslandStation((s) => s.type === 'CHOP' && s.state === 'IDLE' && !s.item);
      if (chop && sendToStation(chop)) return;
    }
    if (ai.holding.kind === 'CHOPPED_POTATO' || ai.holding.kind === 'RAW_KIBBEH') {
      const fryer = findIslandStation((s) => s.type === 'FRYER' && s.state === 'IDLE' && !s.item);
      if (fryer && sendToStation(fryer)) return;
    }
    if (ai.holding.kind === 'RAW_MEAT_CONE') {
      const spit = findIslandStation((s) => s.type === 'SPIT' && s.spitPortions <= 0);
      if (spit && sendToStation(spit)) return;
    }
    if (ai.holding.kind === 'BURNED_WASTE') {
      const trash = findIslandStation((s) => s.type === 'TRASH');
      if (trash && sendToStation(trash)) return;
    }
    return;
  }

  // P0: Rescue overcooking appliances immediately (requires Old Man training or snack speed buff!)
  if (mods.oldManTrained || ai.speedBuffTimer > 0) {
    const overcook = findIslandStation(
      (s) => s.state === 'OVERCOOK_WARN' && (s.type === 'FRYER' || s.type === 'GRILL'),
    );
    if (overcook && sendToStation(overcook)) return;
  }

  // P1: Grab extinguisher if anything on current island is on fire (trained or snack-buffed)
  if (mods.oldManTrained || ai.speedBuffTimer > 0) {
    const anyFire = findIslandStation((s) => s.onFire || s.state === 'BURNED_ON_FIRE');
    if (anyFire) {
      const rack = findIslandStation((s) => s.type === 'EXTINGUISHER' && s.hasExtinguisher);
      if (rack && sendToStation(rack)) return;
    }
  }

  // P3: Emergency refills on current island (low condiments, tortillas, meat)
  const trays = state.workbench.trays;
  if (trays.pickle <= 3 || trays.mayo <= 3) {
    const cond = findIslandStation((s) => s.type === 'CRATE_CONDIMENT');
    if (cond && sendToStation(cond)) return;
  }
  if (trays.tortilla <= 3) {
    const tort = findIslandStation((s) => s.type === 'CRATE_TORTILLA');
    if (tort && sendToStation(tort)) return;
  }
  if (trays.meat <= 3) {
    const spit = findIslandStation((s) => s.type === 'SPIT' && s.spitPortions > 0);
    if (spit && sendToStation(spit)) return;
  }

  // P4: Trained Old Man proactively fetches fries / juice / basbousa / washes dirty bowls
  if (mods.oldManTrained || ai.speedBuffTimer > 0) {
    const readyStation = findIslandStation(
      (s) =>
        s.state === 'READY' &&
        (s.type === 'FRYER' || s.type === 'CHOP' || s.type === 'SODA_MACHINE'),
    );
    if (readyStation && sendToStation(readyStation)) return;

    if (trays.orangeJuice < 4) {
      const juice = findIslandStation((s) => s.type === 'FRIDGE_JUICE');
      if (juice && sendToStation(juice)) return;
    }
    if (trays.basbousa < 3) {
      const basb = findIslandStation((s) => s.type === 'WARMER_BASBOUSA' && s.basbousaReadyCount > 0);
      if (basb && sendToStation(basb)) return;
    }
    const dirtySink = findIslandStation((s) => s.type === 'SINK' && s.dirtyBowlsWaiting > 0);
    if (dirtySink && sendToStation(dirtySink)) return;
  }

  void TRAY_MAX;
}

export function grantOldManSnackBuff(ai: ActorState, events: SimEvent[]): void {
  ai.speedBuffTimer = 8.0;
  events.push({ type: 'SFX', cue: 'SFX_OLDMAN_MUNCH' });
  events.push({
    type: 'FLOATING_TEXT',
    zone: 'middle',
    x: Math.max(1, ai.x),
    y: Math.max(1, ai.y),
    text: '老头吃饱啦！移速+30% (8s)',
    color: 0x86efac,
  });
}
