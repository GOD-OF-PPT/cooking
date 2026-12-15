import type { LevelGimmickSpec } from '@data/types';
import { canStandOn, getStationAt, tileKey } from './GridNav';
import { depositCarryIntoPass } from './StationFSM';
import type { ActorState, SimEvent, StageState, UpgradeModifiers } from './types';

function findPortalPair(
  asciiMap: readonly string[],
  symbol: 'A' | 'Q',
  fromX: number,
  fromY: number,
): { x: number; y: number } | null {
  for (let y = 0; y < asciiMap.length; y++) {
    const row = asciiMap[y] ?? '';
    for (let x = 0; x < row.length; x++) {
      if (row[x] === symbol && (x !== fromX || y !== fromY)) {
        return { x, y };
      }
    }
  }
  return null;
}

/**
 * Advances all 4 chapters' spatial & environmental gimmicks deterministically:
 * - Ch2: Truck Split, Conveyor Belts (with safe end-tile transfer/stop), Crosswalk Crowd
 * - Ch3: Pirate Ship Tilt sliding '=' rails (pushing actors safely 1 orthogonal cell away),
 *        Ice Slip, Compass Wheel, Rat Hole thieves
 * - Ch4: Flying-Carpet Portals (A<->A, Q<->Q), Lava Grate eruptions, Sinking Basalt Bridge (N)
 */
export function tickGimmicks(
  state: StageState,
  asciiMap: readonly string[],
  gimmickSpecs: readonly LevelGimmickSpec[],
  mods: UpgradeModifiers,
  dt: number,
  events: SimEvent[],
): void {
  const g = state.gimmicks;
  const specIds = new Set(gimmickSpecs.map((s) => s.id));
  const hasTruckSplit = specIds.has('GIM_TRUCK_SPLIT');

  // 1. Ch2 Truck Split (14s joined, 3s telegraph, 8s split)
  if (hasTruckSplit) {
    g.truckTimer = (g.truckTimer + dt) % 22;
    const prevSplit = g.truckSplitActive;
    g.truckSplitTelegraph = g.truckTimer >= 11 && g.truckTimer < 14;
    g.truckSplitActive = g.truckTimer >= 14;

    const targetOff = g.truckSplitActive ? 1 : 0;
    g.truckSplitOffset += (targetOff - g.truckSplitOffset) * Math.min(1, dt * 6);

    if (!prevSplit && g.truckSplitActive) {
      events.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });
      // Safely nudge any actor standing on seam '~' onto nearest adjacent solid tile
      for (const actor of Object.values(state.actors)) {
        const gx = Math.round(actor.x);
        const gy = Math.round(actor.y);
        if (asciiMap[gy]?.[gx] === '~') {
          if (canStandOn(state, asciiMap, hasTruckSplit, gx - 1, gy)) actor.x = gx - 1;
          else if (canStandOn(state, asciiMap, hasTruckSplit, gx + 1, gy)) actor.x = gx + 1;
          actor.path = [];
        }
      }
    }
  }

  // 2. Ch2 Conveyor Belts ('>' / '<' / '^' / 'v') with safe end-tile stop or handoff
  if (
    specIds.has('GIM_CONVEYOR_FLOW') ||
    specIds.has('GIM_CONVEYOR_REVERSE') ||
    state.mode === 'coop_2p'
  ) {
    if (specIds.has('GIM_CONVEYOR_REVERSE')) {
      g.conveyorTimer += dt;
      if (g.conveyorTimer >= 15) {
        g.conveyorTimer = 0;
        g.conveyorReversed = !g.conveyorReversed;
        events.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });
      }
    }

    g.conveyorStepTimer += dt;
    if (g.conveyorStepTimer >= 1.2) {
      g.conveyorStepTimer = 0;
      const moves: Array<{ fromKey: string; toX: number; toY: number }> = [];
      for (const st of state.stations.values()) {
        if (!st.item || !st.type.startsWith('CONVEYOR')) continue;
        let dx = 0;
        let dy = 0;
        if (st.symbol === '>') dx = 1;
        else if (st.symbol === '<') dx = -1;
        else if (st.symbol === '^') dy = -1;
        else if (st.symbol === 'v') dy = 1;
        if (g.conveyorReversed) {
          dx = -dx;
          dy = -dy;
        }
        moves.push({ fromKey: st.key, toX: st.x + dx, toY: st.y + dy });
      }

      for (const mv of moves) {
        const from = state.stations.get(mv.fromKey);
        if (!from?.item) continue;
        const dest = getStationAt(state, mv.toX, mv.toY);
        if (!dest) continue; // Safe end-tile stop: never swallow items into void!
        if (dest.type === 'PASS') {
          if (depositCarryIntoPass(state, from.item, mods, events)) {
            from.item = null;
          }
        } else if (
          (dest.type === 'COUNTER' || dest.type.startsWith('CONVEYOR')) &&
          !dest.item &&
          !dest.onFire
        ) {
          dest.item = from.item;
          from.item = null;
        }
      }
    }
  }

  // 3. Ch2 Crosswalk Pedestrians ('M' blocked 5s every 16s)
  if (specIds.has('GIM_CROSSWALK_CROWD')) {
    g.crosswalkTimer = (g.crosswalkTimer + dt) % 16;
    const prev = g.crosswalkBlocked;
    g.crosswalkBlocked = g.crosswalkTimer >= 11;
    if (!prev && g.crosswalkBlocked) {
      events.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });
    }
  }

  // 4. Ch3 Pirate Ship Tilt (slides stations seated on '=' rail tiles safely without trapping chefs!)
  if (specIds.has('GIM_PIRATE_TILT')) {
    g.pirateTimer = (g.pirateTimer + dt) % 18;
    g.pirateTiltTelegraph = g.pirateTimer >= 15;
    const targetDir: -1 | 1 = g.pirateTimer < 9 ? -1 : 1;

    if (g.pirateTiltDir !== targetDir) {
      g.pirateTiltDir = targetDir;
      events.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });

      for (const st of state.stations.values()) {
        // Check if this station sits on or next to a '=' rail track
        if (asciiMap[st.baseY]?.[st.baseX] === '=' || asciiMap[st.y]?.[st.x + targetDir] === '=') {
          const nx = st.x + targetDir;
          if (
            nx >= 0 &&
            nx < state.cols &&
            asciiMap[st.y]?.[nx] === '=' &&
            !getStationAt(state, nx, st.y)
          ) {
            // Safely push any actor standing on target rail cell 1 orthogonal cell away
            for (const actor of Object.values(state.actors)) {
              if (Math.round(actor.x) === nx && Math.round(actor.y) === st.y) {
                const pushDirs = [
                  [0, -1],
                  [0, 1],
                  [targetDir, 0],
                  [-targetDir, 0],
                ] as const;
                for (const [px, py] of pushDirs) {
                  if (canStandOn(state, asciiMap, hasTruckSplit, nx + px, st.y + py)) {
                    actor.x = nx + px;
                    actor.y = st.y + py;
                    actor.path = [];
                    break;
                  }
                }
              }
            }
            st.x = nx;
          }
        }
      }
    }
  }

  // 5. Ch3 Compass Wheel rotation visual timer
  if (specIds.has('GIM_COMPASS_ROTATE')) {
    g.compassTimer += dt;
    if (g.compassTimer >= 8) {
      g.compassTimer = 0;
      g.compassAngleIndex = ((g.compassAngleIndex + 1) % 4) as 0 | 1 | 2 | 3;
    }
  }

  // 6. Ch3 Rat Hole spawning & stealing raw counter items
  if (specIds.has('GIM_RAT_HOLE')) {
    g.ratTimer += dt;
    if (g.ratTimer >= 14 && g.rats.length < 2) {
      g.ratTimer = 0;
      for (const st of state.stations.values()) {
        if (st.type === 'RAT_HOLE') {
          g.rats.push({
            id: Math.floor(state.elapsedSec * 100) + g.rats.length + 1,
            x: st.x,
            y: st.y,
            targetX: st.x,
            targetY: st.y,
            stolenItem: null,
            fleeing: false,
            homeX: st.x,
            homeY: st.y,
          });
          break;
        }
      }
    }

    for (let i = g.rats.length - 1; i >= 0; i--) {
      const rat = g.rats[i]!;
      if (!rat.fleeing) {
        // Seek nearest counter with an item
        let found: { x: number; y: number; stKey: string } | null = null;
        for (const st of state.stations.values()) {
          if (st.type === 'COUNTER' && st.item) {
            found = { x: st.x, y: st.y, stKey: st.key };
            break;
          }
        }
        if (found) {
          rat.targetX = found.x;
          rat.targetY = found.y;
          const dist = Math.hypot(rat.targetX - rat.x, rat.targetY - rat.y);
          if (dist < 0.35) {
            const st = state.stations.get(found.stKey);
            if (st?.item) {
              rat.stolenItem = st.item;
              st.item = null;
            }
            rat.fleeing = true;
          }
        } else {
          rat.fleeing = true;
        }
      } else {
        rat.targetX = rat.homeX;
        rat.targetY = rat.homeY;
        if (Math.hypot(rat.homeX - rat.x, rat.homeY - rat.y) < 0.25) {
          g.rats.splice(i, 1);
          continue;
        }
      }

      const dx = rat.targetX - rat.x;
      const dy = rat.targetY - rat.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01) {
        const step = Math.min(d, 2.2 * dt);
        rat.x += (dx / d) * step;
        rat.y += (dy / d) * step;
      }
    }
  }

  // 7. Ch4 Lava Grate periodic eruption ('L')
  if (specIds.has('GIM_LAVA_GRATE')) {
    g.lavaTimer = (g.lavaTimer + dt) % 14;
    const prev = g.lavaActive;
    g.lavaTelegraph = g.lavaTimer >= 8 && g.lavaTimer < 10;
    g.lavaActive = g.lavaTimer >= 10;
    if (!prev && g.lavaActive) {
      events.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });
    }
  }

  // 8. Ch4 Sinking Basalt Bridge ('N')
  if (specIds.has('GIM_SINKING_BRIDGE') || state.mode === 'coop_2p') {
    g.bridgeTimer = (g.bridgeTimer + dt) % 18;
    const prev = g.bridgeSunk;
    g.bridgeTelegraph = g.bridgeTimer >= 10 && g.bridgeTimer < 12;
    g.bridgeSunk = g.bridgeTimer >= 12;
    if (!prev && g.bridgeSunk) {
      events.push({ type: 'SFX', cue: 'SFX_GIMMICK_WARN' });
      // Any actor standing on 'N' when it sinks safely hops to nearest solid tile or respawns
      for (const actor of Object.values(state.actors)) {
        const gx = Math.round(actor.x);
        const gy = Math.round(actor.y);
        if (asciiMap[gy]?.[gx] === 'N') {
          let rescued = false;
          for (const [dx, dy] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ] as const) {
            if (canStandOn(state, asciiMap, hasTruckSplit, gx + dx, gy + dy)) {
              actor.x = gx + dx;
              actor.y = gy + dy;
              actor.path = [];
              rescued = true;
              break;
            }
          }
          if (!rescued) {
            actor.respawnTimer = 2.0;
          }
        }
      }
    }
  }

  void tileKey;
}

/**
 * Checks if an actor stepped onto a Ch4 Flying-Carpet Portal ('A' or 'Q') and warps to its twin!
 */
export function tryPortalWarp(
  actor: ActorState,
  asciiMap: readonly string[],
  events: SimEvent[],
): boolean {
  const gx = Math.round(actor.x);
  const gy = Math.round(actor.y);
  const ch = asciiMap[gy]?.[gx];
  if (ch !== 'A' && ch !== 'Q') return false;
  if (actor.path.length > 0) return false; // only warp upon arriving onto portal tile

  const twin = findPortalPair(asciiMap, ch, gx, gy);
  if (!twin) return false;

  actor.x = twin.x;
  actor.y = twin.y;
  events.push({ type: 'SFX', cue: 'SFX_DASH_ZIP' });
  return true;
}
