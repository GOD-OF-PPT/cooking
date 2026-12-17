import type { GameCatalog } from '@data/loader';
import type { BonusToggleId, PlayerSaveData } from '@data/types';
import type { UpgradeModifiers } from './types';

export function computeUpgradeModifiers(
  catalog: GameCatalog,
  save: Readonly<PlayerSaveData>,
  levelChapter: number,
): UpgradeModifiers {
  const owned = new Set(save.owned_upgrades);
  const toggleOn = (id: BonusToggleId): boolean =>
    owned.has(id) && save.bonus_menu_toggles[id] !== false;

  const mods: UpgradeModifiers = {
    spitShaveTaps: 2,
    spitPortionsPerShave: 5,
    spitAutoLv2: false,
    spitAutoLv3: false,
    autoTortilla: false,
    wrapAutoRoll: false,
    wrapSemiPackage: false,
    wrapAutoPackage: false,
    toppingTapsNeeded: 3,
    pomegranateUnlocked: levelChapter >= 2,
    pomegranateInfinite: false,
    customModifiersUnlocked: levelChapter >= 3,
    grillSlots: 1,
    grillDuration: 4.5,
    grillAntiBurn: false,
    kibbehUnlocked: levelChapter >= 3,
    basbousaUnlocked: levelChapter >= 2,
    chopDuration: 1.8,
    fryDuration: 4.5,
    frySlots: 1,
    fryAntiBurn: false,
    orangeJuiceUnlocked: levelChapter >= 2,
    colaDuration: 2.8,
    colaAutoCup: false,
    soupCookDuration: 8.0,
    washDuration: 1.8,
    oldManTrained: false,
    oldManSpeedMult: 1.0,
    securityKnockLv1: false,
    securityAutoSweepLv2: false,
    shopPatienceMult: 1.0,
  };

  // UPG_MEAT
  if (owned.has('UPG_MEAT_01')) {
    mods.spitShaveTaps = 1;
    mods.spitPortionsPerShave = 6;
  }
  if (owned.has('UPG_MEAT_02')) {
    mods.spitAutoLv2 = true;
    mods.spitPortionsPerShave = 6;
  }
  if (owned.has('UPG_MEAT_03')) {
    mods.spitAutoLv3 = true;
    mods.spitPortionsPerShave = 6;
  }

  // UPG_WRAP: UPG_WRAP_03 enables 1-tap semi-auto paper sleeve; ONLY UPG_WRAP_04 auto-sleeves instantly on roll!
  if (owned.has('UPG_WRAP_01')) mods.autoTortilla = true;
  if (owned.has('UPG_WRAP_02')) mods.wrapAutoRoll = true;
  if (owned.has('UPG_WRAP_03')) {
    mods.wrapAutoRoll = true;
    mods.wrapSemiPackage = true;
  }
  if (owned.has('UPG_WRAP_04')) {
    mods.wrapAutoRoll = true;
    mods.wrapSemiPackage = true;
    mods.wrapAutoPackage = true;
  }

  // UPG_TOPPING: V8 tactile prep ladder (Lv0 = 3 chops / 2 sauce pumps -> Lv1 = 2 chops -> Lv2 = 1-tap instant!)
  if (owned.has('UPG_TOP_01')) mods.toppingTapsNeeded = 2;
  if (owned.has('UPG_TOP_02')) mods.toppingTapsNeeded = 1;
  if (toggleOn('UPG_TOP_03')) mods.pomegranateUnlocked = true;
  if (owned.has('UPG_TOP_04')) {
    mods.pomegranateUnlocked = true;
    mods.pomegranateInfinite = true;
  }
  if (toggleOn('UPG_TOP_05')) mods.customModifiersUnlocked = true;

  // UPG_GRILL & snacks
  if (toggleOn('UPG_GRILL_01')) mods.grillDuration = 3.6;
  if (owned.has('UPG_GRILL_02')) {
    mods.grillSlots = 2;
    mods.grillDuration = 3.0;
  }
  if (owned.has('UPG_GRILL_03')) {
    mods.grillSlots = 2;
    mods.grillDuration = 2.2;
    mods.grillAntiBurn = true;
  }
  if (owned.has('UPG_SNACK_01')) {
    mods.kibbehUnlocked = true;
    mods.basbousaUnlocked = true;
  }

  // UPG_FRYER
  if (owned.has('UPG_FRY_01')) mods.chopDuration = 1.2;
  if (owned.has('UPG_FRY_02')) mods.chopDuration = 0.9;
  if (owned.has('UPG_FRY_03')) {
    mods.frySlots = 2;
    mods.fryDuration = 3.0;
  }
  if (owned.has('UPG_FRY_04')) {
    mods.frySlots = 2;
    mods.fryDuration = 2.6;
    mods.fryAntiBurn = true;
  }

  // UPG_DRINK & soup
  if (owned.has('UPG_DRK_01')) mods.orangeJuiceUnlocked = true;
  if (owned.has('UPG_DRK_02')) mods.colaDuration = 1.8;
  if (owned.has('UPG_DRK_03')) {
    mods.colaDuration = 1.4;
    mods.colaAutoCup = true;
  }
  if (owned.has('UPG_SOUP_01')) {
    mods.soupCookDuration = 4.5;
    mods.washDuration = 0.7;
    mods.chopDuration = Math.min(mods.chopDuration, 1.4);
  }

  // UPG_STAFF, security & shop decor
  if (owned.has('UPG_STF_01')) {
    mods.oldManTrained = true;
    mods.oldManSpeedMult = 1.3;
  }
  if (owned.has('UPG_SEC_01')) mods.securityKnockLv1 = true;
  if (owned.has('UPG_SEC_02')) {
    mods.securityKnockLv1 = true;
    mods.securityAutoSweepLv2 = true;
  }
  if (owned.has('UPG_DEC_01')) mods.shopPatienceMult *= 1.25;

  // Reference catalog to keep signature honest & ready for future data-driven scaling
  void catalog.upgrades.total_nodes;
  return mods;
}
