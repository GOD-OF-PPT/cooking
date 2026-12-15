import type { GameCatalog } from '@data/loader';
import { parseHexBitmask } from './WrapAssembly';
import { WrapBit, type UpgradeModifiers, type WorkbenchTrays } from './types';

export type SideServeKind = 'fries' | 'orange_juice' | 'cola' | 'kibbeh' | 'basbousa' | 'soup';

export interface ActiveWorkbenchScope {
  wrapTrays: Array<keyof WorkbenchTrays>;
  sideTrays: SideServeKind[];
}

/**
 * Computes the EXACT set of wrap ingredient trays and side serve trays required by a stage's
 * unlocked_recipes + upgrades. Guarantees:
 *  1) Level 1-1 shows ONLY its 4 real trays (no distracting locked 0-stock clutter).
 *  2) Ch4 / 2P Co-op NEVER truncates required toppings like pomegranate or harissa!
 */
export function computeActiveWorkbenchScope(
  catalog: GameCatalog,
  unlockedRecipeIds: readonly string[],
  mods: UpgradeModifiers,
): ActiveWorkbenchScope {
  const wrapSet = new Set<keyof WorkbenchTrays>(['tortilla', 'meat']);
  const sideSet = new Set<SideServeKind>();

  for (const rId of unlockedRecipeIds) {
    const r = catalog.recipeById.get(rId);
    if (!r) continue;

    if (r.type === 'wrap') {
      const mask = parseHexBitmask(r.required_bitmask);
      if ((mask & WrapBit.PICKLE) !== 0) wrapSet.add('pickle');
      if ((mask & WrapBit.MAYO) !== 0) wrapSet.add('mayo');
      if ((mask & WrapBit.FRIES) !== 0) wrapSet.add('fries');
      if ((mask & WrapBit.TOMATO_ONION) !== 0) wrapSet.add('tomatoOnion');
      if ((mask & WrapBit.CHEESE) !== 0) wrapSet.add('cheese');
      if ((mask & WrapBit.POMEGRANATE) !== 0) wrapSet.add('pomegranate');
      if ((mask & WrapBit.HARISSA) !== 0) wrapSet.add('harissa');
    } else if (r.id === 'R10_FRENCH_FRIES') {
      sideSet.add('fries');
    } else if (r.id === 'R11_BOXED_ORANGE_JUICE' || r.id === 'R11_ORANGE_JUICE') {
      sideSet.add('orange_juice');
    } else if (r.id === 'R12_FOUNTAIN_COLA') {
      sideSet.add('cola');
    } else if (r.id === 'R13_CRISPY_KIBBEH') {
      sideSet.add('kibbeh');
    } else if (r.id === 'R14_SWEET_BASBOUSA') {
      sideSet.add('basbousa');
    } else if (r.id === 'R15_LENTIL_SOUP') {
      sideSet.add('soup');
    }
  }

  if (mods.pomegranateUnlocked && unlockedRecipeIds.includes('R04_POMEGRANATE_WRAP')) {
    wrapSet.add('pomegranate');
  }

  // Canonical stable ordering
  const wrapOrder: Array<keyof WorkbenchTrays> = [
    'tortilla',
    'meat',
    'pickle',
    'mayo',
    'fries',
    'tomatoOnion',
    'cheese',
    'pomegranate',
    'harissa',
  ];
  const sideOrder: SideServeKind[] = [
    'fries',
    'orange_juice',
    'cola',
    'kibbeh',
    'basbousa',
    'soup',
  ];

  return {
    wrapTrays: wrapOrder.filter((k) => wrapSet.has(k)),
    sideTrays: sideOrder.filter((k) => sideSet.has(k)),
  };
}
