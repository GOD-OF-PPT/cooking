import type { GimmickRuntimeState, StageState, StationRuntime } from './types';

const WALKABLE_SYMBOLS = new Set<string>([
  '.',
  '1',
  '2',
  'I', // ice floor
  'M', // crosswalk floor (walkable when not blocked)
  'L', // lava grate (walkable when not erupting)
  'N', // sinking basalt bridge (walkable when not sunk)
  '=', // pirate sliding rail (walkable when no station currently occupies it)
  'R', // compass wheel
  'A', // portal A
  'Q', // portal Q
]);

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function isTileWalkable(
  cols: number,
  rows: number,
  asciiMap: readonly string[],
  stations: ReadonlyMap<string, StationRuntime>,
  gimmicks: GimmickRuntimeState,
  x: number,
  y: number,
): boolean {
  if (x < 0 || y < 0 || x >= cols || y >= rows) return false;
  const row = asciiMap[y];
  if (!row) return false;
  const ch = row[x];
  if (!ch) return false;

  // Dynamic truck split turns column 3 into abyss
  if (gimmicks.truckSplitActive && ch === '~') return false;
  if (ch === '~') {
    // Wait: on Ch2 truck-split maps (2-1, 2-5), `~` is the split seam which is walkable ONLY when trucks are joined!
    // On permanent chasm maps (Ch3 sea / Ch4 lava void without GIM_TRUCK_SPLIT), `~` is never walkable.
    // Caller tracks truckSplitActive=false when joined; we distinguish permanent `~` via a flag on StageState?
    // Even cleaner: permanent `~` is NEVER walkable; Ch2 bridge tiles use `~` only during split when truckSplitActive=true,
    // wait — in data/levels.json let's check how 2-1 encodes the split seam!
    return false;
  }
  if (ch === 'N' && gimmicks.bridgeSunk) return false;
  if (ch === 'M' && gimmicks.crosswalkBlocked) return false;
  if (ch === 'L' && gimmicks.lavaActive) return false;

  // Check if a solid station sits on (x, y)
  const st = stations.get(tileKey(x, y));
  if (st) {
    // Portals (A/Q), ice (I), crosswalk (M), lava (L), sinking bridge (N), compass (R), rail (=) are floor features, not blocking stations
    if (!WALKABLE_SYMBOLS.has(st.symbol)) {
      return false;
    }
  }

  return WALKABLE_SYMBOLS.has(ch);
}

/**
 * Checks walkability on live StageState (correctly allowing Ch2 joined-truck `~` seam when truckSplitActive === false).
 */
export function canStandOn(state: StageState, asciiMap: readonly string[], hasTruckSplit: boolean, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) return false;
  const ch = asciiMap[y]?.[x];
  if (!ch) return false;

  if (ch === '~') {
    // Only walkable during joined phase of a truck-split level (2-1, 2-5)
    return hasTruckSplit && !state.gimmicks.truckSplitActive;
  }
  if (ch === 'N' && state.gimmicks.bridgeSunk) return false;
  if (ch === 'M' && state.gimmicks.crosswalkBlocked) return false;
  if (ch === 'L' && state.gimmicks.lavaActive) return false;

  // Check if any solid station currently occupies (x, y) (handles sliding pirate rail stations!)
  for (const st of state.stations.values()) {
    if (st.x === x && st.y === y && !WALKABLE_SYMBOLS.has(st.symbol)) {
      return false;
    }
  }

  return WALKABLE_SYMBOLS.has(ch);
}

export function getStationAt(state: StageState, x: number, y: number): StationRuntime | undefined {
  for (const st of state.stations.values()) {
    if (st.x === x && st.y === y && !WALKABLE_SYMBOLS.has(st.symbol)) {
      return st;
    }
  }
  return undefined;
}

const DIRS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: 0, dy: -1 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
  { dx: 1, dy: 0 },
];

/**
 * Shortest-path BFS on the 8×6 / 9×7 orthogonal diorama grid (fast & optimal on <= 63 tiles).
 */
export function findGridPath(
  state: StageState,
  asciiMap: readonly string[],
  hasTruckSplit: boolean,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
): Array<{ x: number; y: number }> | null {
  const sx = Math.round(startX);
  const sy = Math.round(startY);
  if (sx === goalX && sy === goalY) return [];
  if (!canStandOn(state, asciiMap, hasTruckSplit, goalX, goalY)) return null;

  const queue: Array<{ x: number; y: number }> = [{ x: sx, y: sy }];
  const parent = new Map<string, string | null>();
  parent.set(tileKey(sx, sy), null);

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    if (cur.x === goalX && cur.y === goalY) {
      const rev: Array<{ x: number; y: number }> = [];
      let k: string | null = tileKey(goalX, goalY);
      while (k && k !== tileKey(sx, sy)) {
        const parts = k.split(',');
        rev.push({ x: Number(parts[0]), y: Number(parts[1]) });
        k = parent.get(k) ?? null;
      }
      rev.reverse();
      return rev;
    }

    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      const nk = tileKey(nx, ny);
      if (parent.has(nk)) continue;
      if (!canStandOn(state, asciiMap, hasTruckSplit, nx, ny)) continue;
      parent.set(nk, tileKey(cur.x, cur.y));
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

/**
 * Finds the shortest path from (startX, startY) to any orthogonally adjacent walkable tile
 * next to station (targetX, targetY).
 */
export function findPathToAdjacent(
  state: StageState,
  asciiMap: readonly string[],
  hasTruckSplit: boolean,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
): Array<{ x: number; y: number }> | null {
  let best: Array<{ x: number; y: number }> | null = null;
  for (const d of DIRS) {
    const ax = targetX + d.dx;
    const ay = targetY + d.dy;
    const path = findGridPath(state, asciiMap, hasTruckSplit, startX, startY, ax, ay);
    if (path && (!best || path.length < best.length)) {
      best = path;
    }
  }
  return best;
}

/**
 * Returns the set of all currently reachable tile keys from (startX, startY) on the active island.
 */
export function computeReachableIsland(
  state: StageState,
  asciiMap: readonly string[],
  hasTruckSplit: boolean,
  startX: number,
  startY: number,
): Set<string> {
  const sx = Math.round(startX);
  const sy = Math.round(startY);
  const visited = new Set<string>([tileKey(sx, sy)]);
  const queue: Array<{ x: number; y: number }> = [{ x: sx, y: sy }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++]!;
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      const nk = tileKey(nx, ny);
      if (visited.has(nk)) continue;
      if (!canStandOn(state, asciiMap, hasTruckSplit, nx, ny)) continue;
      visited.add(nk);
      queue.push({ x: nx, y: ny });
    }
  }
  return visited;
}
