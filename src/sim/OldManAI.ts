import { spawnCoinPile } from './CustomerDirector';
import { returnGrilledWrapToWorkbench, TRAY_MAX } from './StationFSM';
import type {
  ActorState,
  SimEvent,
  StageState,
  StationRuntime,
  UpgradeModifiers,
  WorkbenchTrays,
} from './types';

function addRestock(
  state: StageState,
  tray: keyof WorkbenchTrays,
  amount: number,
  freshAmount: number,
  spriteKey: string,
  fromScreenX: number,
  fromScreenY: number,
  events: SimEvent[],
  isGolden = false,
): boolean {
  const before = state.workbench.trays[tray];
  const next = Math.min(TRAY_MAX[tray], before + amount);
  state.workbench.trays[tray] = next;
  if (freshAmount > 0) {
    state.workbench.freshTrays[tray] = Math.min(
      TRAY_MAX[tray],
      state.workbench.freshTrays[tray] + freshAmount,
    );
  }
  if (next > before) {
    events.push({
      type: 'FLY_RESTOCK',
      spriteKey,
      fromGridX: 0,
      fromGridY: 0,
      fromScreenX,
      fromScreenY,
      tray,
      isGolden,
    });
    return true;
  }
  return false;
}

function findStation(state: StageState, pred: (s: StationRuntime) => boolean): StationRuntime | undefined {
  for (const st of state.stations.values()) {
    if (pred(st)) return st;
  }
  return undefined;
}

/**
 * V7 Option A Single-Bay Red-Fez Old Man Station Assistant (`驻守`):
 * - Ends secret full-kitchen autopilot (P1 NEVER runs autopilot!).
 * - Red-Fez Old Man (`AI_OR_P2`) stands behind and automates STRICTLY his 1 assigned bay:
 *     1. `SPIT_POST` (Bay 1): carves roasted meat into the meat bowl & reloads empty skewer cones.
 *     2. `FRY_PREP`  (Bay 2): drops & golden-lifts fryer baskets and chops depleted pickles/veg/cheese.
 *     3. `GRILL_DRINK` / `SPIT_SOUP` (Bay 3/4): pops grilled wraps in Golden Sear Window & pours drinks/soup.
 *     4. `HALL_GUARD` (Upper Window): whacks Thief, bonks fleeing Beggar, and sweeps aged counter coins.
 * - Upgrade `UPG_STF_01` (`oldManTrained`), 10s Whirlwind (`speedBuffTimer > 0`), or Hearth Fever
 *   also empowers Old Man to rescue any `OVERCOOK_WARN` fryer/grill across the counter before fire!
 */
export function tickAutonomousBrigade(
  state: StageState,
  _asciiMap: readonly string[],
  _hasTruckSplit: boolean,
  mods: UpgradeModifiers,
  dt: number,
  events: SimEvent[],
): void {
  if (state.mode === 'coop_2p' && !state.coopPartnerDisconnected) return;

  const oldMan = state.actors.AI_OR_P2;
  if (oldMan.speedBuffTimer > 0) {
    oldMan.speedBuffTimer = Math.max(0, oldMan.speedBuffTimer - dt);
  }
  if (oldMan.manualControlTimer > 0 || oldMan.respawnTimer > 0) return;

  const isWhirlwind = oldMan.speedBuffTimer > 0;
  const isTrainedOrFever = mods.oldManTrained || isWhirlwind || state.hearthFeverTimer > 0;
  const duty = state.oldManDuty === 'SPIT_SOUP' ? 'GRILL_DRINK' : state.oldManDuty;

  // V8 Drowsy Old Man Loop: works 14s (26s trained) then nods off Zzz until patted awake or fed a wrap!
  if (!isWhirlwind && state.hearthFeverTimer <= 0 && !mods.spitAutoLv3) {
    if (!state.oldManSleeping) {
      state.oldManAwakeTimer = Math.max(0, state.oldManAwakeTimer - dt);
      if (state.oldManAwakeTimer <= 0) {
        state.oldManSleeping = true;
        events.push({ type: 'SFX', cue: 'SFX_UI_LOCKED' });
        events.push({
          type: 'FLOATING_TEXT',
          zone: 'middle',
          x: duty === 'HALL_GUARD' ? 620 : duty === 'SPIT_POST' ? 120 : duty === 'FRY_PREP' ? 282 : 466,
          y: duty === 'HALL_GUARD' ? 240 : 410,
          text: '老头打瞌睡啦 Zzz… 快拍红帽叫醒!',
          color: 0xfde047,
        });
      }
    }
    if (state.oldManSleeping) {
      return;
    }
  }

  // 1. Emergency Overcook Rescue (for UPG_STF_01 trained Old Man, 10s Whirlwind, or Hearth Fever)
  if (isTrainedOrFever) {
    const hotFryer = findStation(
      state,
      (s) => s.type === 'FRYER' && s.state === 'OVERCOOK_WARN' && !s.onFire,
    );
    if (hotFryer && hotFryer.item) {
      const isKib = hotFryer.item.kind === 'RAW_KIBBEH' || hotFryer.item.kind === 'COOKED_KIBBEH';
      hotFryer.item = null;
      hotFryer.state = 'IDLE';
      hotFryer.progress = 0;
      hotFryer.overcookTimer = 0;
      hotFryer.startedByBrigade = false;
      addRestock(
        state,
        isKib ? 'kibbeh' : 'fries',
        4,
        3,
        isKib ? 'food_kibbeh' : 'food_fries',
        282,
        495,
        events,
        true,
      );
      events.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 282,
        y: 420,
        text: '老头抢救炸篮防烧焦!',
        color: 0xfde047,
      });
    }

    const hotGrill = findStation(
      state,
      (s) => s.type === 'GRILL' && s.state === 'OVERCOOK_WARN' && Boolean(s.item?.wrap) && !s.onFire,
    );
    if (hotGrill && hotGrill.item?.wrap) {
      const w = hotGrill.item.wrap;
      w.grilled = true;
      w.goldenCrisp = isWhirlwind;
      if (returnGrilledWrapToWorkbench(state, w, mods.wrapAutoPackage, events)) {
        hotGrill.item = null;
        hotGrill.state = 'IDLE';
        hotGrill.progress = 0;
        hotGrill.overcookTimer = 0;
        hotGrill.startedByBrigade = false;
        events.push({
          type: 'FLOATING_TEXT',
          zone: 'middle',
          x: 466,
          y: 420,
          text: '老头掀盖救出压烤卷!',
          color: 0xfde047,
        });
      }
    }
  }

  // 2. HALL_GUARD (`大堂防盗岗`): patrols counter sill on deterministic guard cadence
  if (duty === 'HALL_GUARD') {
    const guardInterval = isWhirlwind ? 0.55 : mods.oldManTrained ? 0.85 : 1.1;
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
    return;
  }

  // 3. Single-Bay Station Assistant cadence (acts ONLY on his 1 assigned bay!)
  const workInterval = isWhirlwind ? 0.9 : mods.oldManTrained ? 1.5 : 2.1;
  const prevWork = Math.floor(state.elapsedSec / workInterval);
  const nextWork = Math.floor((state.elapsedSec + dt) / workInterval);
  if (nextWork <= prevWork) return;

  const trays = state.workbench.trays;

  if (duty === 'SPIT_POST') {
    const spit = findStation(state, (s) => s.type === 'SPIT' && !s.onFire);
    if (!spit) return;
    if (spit.spitPortions <= 0) {
      spit.spitPortions = spit.spitMaxPortions;
      events.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP' });
      events.push({
        type: 'FLOATING_TEXT',
        zone: 'middle',
        x: 98,
        y: 410,
        text: '老头换上鲜肉柱!',
        color: 0x86efac,
      });
      return;
    }
    if (trays.meat <= TRAY_MAX.meat - 2) {
      const taken = Math.min(spit.spitPortions, mods.spitPortionsPerShave);
      spit.spitPortions = Math.max(0, spit.spitPortions - taken);
      if (addRestock(state, 'meat', taken, taken, 'food_meat', 98, 495, events, true)) {
        events.push({ type: 'SFX', cue: 'SFX_KNIFE_SHAVE' });
      }
    }
    return;
  }

  if (duty === 'FRY_PREP') {
    const fryer = findStation(state, (s) => s.type === 'FRYER' && !s.onFire);
    if (fryer) {
      // Lift golden-ready fries/kibbeh before burning
      if (
        (fryer.state === 'READY' && fryer.overcookTimer >= 0.45) ||
        fryer.state === 'OVERCOOK_WARN'
      ) {
        const isKib = fryer.item?.kind === 'RAW_KIBBEH' || fryer.item?.kind === 'COOKED_KIBBEH';
        fryer.item = null;
        fryer.state = 'IDLE';
        fryer.progress = 0;
        fryer.overcookTimer = 0;
        fryer.startedByBrigade = false;
        addRestock(
          state,
          isKib ? 'kibbeh' : 'fries',
          4,
          4,
          isKib ? 'food_kibbeh' : 'food_fries',
          282,
          495,
          events,
          true,
        );
        events.push({ type: 'SFX', cue: 'SFX_TORTILLA_SLAP' });
        return;
      }
      // Drop a fresh fry basket when fries or kibbeh run low
      if (fryer.state === 'IDLE' && !fryer.item) {
        const wantKib =
          Boolean(findStation(state, (s) => s.type === 'CRATE_KIBBEH')) &&
          trays.kibbeh <= 1 &&
          trays.fries >= 3;
        const wantFries = trays.fries <= 4 || state.priorityRestockTray === 'fries';
        if (wantKib || wantFries) {
          fryer.item = { kind: wantKib ? 'RAW_KIBBEH' : 'CHOPPED_POTATO' };
          fryer.state = 'PROCESSING';
          fryer.progress = 0;
          fryer.overcookTimer = 0;
          fryer.startedByBrigade = true;
          fryer.cookDuration = wantKib
            ? Math.max(2.0, mods.fryDuration * 0.65)
            : Math.min(3.4, mods.fryDuration * 0.78);
          events.push({ type: 'SFX', cue: 'SFX_FRY_SIZZLE' });
          return;
        }
      }
    }
    // Also assist raw prep toppings when depleted on Bay 2
    if (findStation(state, (s) => s.type === 'CRATE_CONDIMENT') && trays.pickle <= 2) {
      addRestock(state, 'pickle', 4, 3, 'food_pickle', 282, 520, events, false);
      return;
    }
    if (findStation(state, (s) => s.type === 'CRATE_VEG') && trays.tomatoOnion <= 2) {
      addRestock(state, 'tomatoOnion', 4, 3, 'food_tomato_onion', 282, 520, events, false);
      return;
    }
    if (findStation(state, (s) => s.type === 'CRATE_CHEESE') && trays.cheese <= 2) {
      addRestock(state, 'cheese', 4, 3, 'food_cheese', 282, 520, events, false);
    }
    return;
  }

  if (duty === 'GRILL_DRINK') {
    // 1. Pop any READY/OVERCOOK_WARN Panini Press wrap in Golden Crisp window!
    const grill = findStation(
      state,
      (s) =>
        s.type === 'GRILL' &&
        !s.onFire &&
        Boolean(s.item?.wrap) &&
        ((s.state === 'READY' && s.overcookTimer >= 0.45) || s.state === 'OVERCOOK_WARN'),
    );
    if (grill && grill.item?.wrap) {
      const wrap = grill.item.wrap;
      wrap.grilled = true;
      wrap.goldenCrisp = grill.state === 'READY';
      if (wrap.goldenCrisp) wrap.freshCount += 1;
      if (returnGrilledWrapToWorkbench(state, wrap, mods.wrapAutoPackage, events)) {
        grill.item = null;
        grill.state = 'IDLE';
        grill.progress = 0;
        grill.overcookTimer = 0;
        grill.startedByBrigade = false;
        events.push({ type: 'SFX', cue: 'SFX_SERVE_COMBO', combo: 3 });
        events.push({
          type: 'FLOATING_TEXT',
          zone: 'middle',
          x: 466,
          y: 410,
          text: wrap.goldenCrisp ? '老头卡金区掀盖 +35%!' : '老头及时取出压烤卷!',
          color: 0xfde047,
        });
        return;
      }
    }

    // 2. Keep Bay 4 unlocked drinks & soup stocked!
    if (findStation(state, (s) => s.type === 'FRIDGE_JUICE') && trays.orangeJuice <= 2) {
      addRestock(state, 'orangeJuice', 3, 2, 'food_orange_juice', 650, 495, events, false);
      events.push({ type: 'SFX', cue: 'SFX_SINK_WASH' });
      return;
    }
    if (findStation(state, (s) => s.type === 'SODA_MACHINE') && trays.cola <= 1) {
      addRestock(state, 'cola', 2, 1, 'food_cola', 650, 495, events, false);
      events.push({ type: 'SFX', cue: 'SFX_SINK_WASH' });
      return;
    }
    if (findStation(state, (s) => s.type === 'SOUP_POT') && trays.soup <= 0) {
      addRestock(state, 'soup', 1, 1, 'food_soup_bowl', 650, 495, events, true);
      events.push({ type: 'SFX', cue: 'SFX_SINK_WASH' });
      return;
    }
    if (findStation(state, (s) => s.type === 'WARMER_BASBOUSA') && trays.basbousa <= 1) {
      addRestock(state, 'basbousa', 2, 1, 'food_basbousa', 650, 495, events, false);
    }
  }
}

/** Backwards-compatible export alias */
export const tickOldManAI = tickAutonomousBrigade;

export function grantOldManSnackBuff(
  ai: ActorState,
  events: SimEvent[],
  state?: StageState,
  mods?: UpgradeModifiers,
): void {
  ai.speedBuffTimer = 12.0;
  if (state) {
    state.oldManSleeping = false;
    state.oldManAwakeTimer = mods?.oldManTrained ? 36.0 : 22.0;
  }
  events.push({ type: 'SFX', cue: 'SFX_OLDMAN_MUNCH' });
  events.push({
    type: 'FLOATING_TEXT',
    zone: 'middle',
    x: 375,
    y: 410,
    text: '老头12s旋风狂飙 · 免打盹全灶防糊!',
    color: 0xfde047,
  });
}
