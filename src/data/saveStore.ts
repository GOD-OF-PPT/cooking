import type { PlatformAdapter } from '@platform/PlatformAdapter';
import type { GameCatalog } from './loader';
import type {
  BonusToggleId,
  CampaignLevelRecord,
  ControlMode,
  PlayerSaveData,
  UpgradeNodeSpec,
} from './types';

export const SAVE_STORAGE_KEY = 'boss_one_wrap_save_v1';

type SaveListener = (state: Readonly<PlayerSaveData>) => void;

const LEVEL_ID_PATTERN = /^[1-4]-[1-5]$/;
const UPGRADE_ID_PATTERN = /^UPG_[A-Z]+_\d{2}$/;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function deepCloneSave(src: PlayerSaveData): PlayerSaveData {
  return {
    schema_version: '1.0.0',
    wallet_gold: src.wallet_gold,
    owned_upgrades: [...src.owned_upgrades],
    bonus_menu_toggles: { ...src.bonus_menu_toggles },
    campaign_records: Object.fromEntries(
      Object.entries(src.campaign_records).map(([k, v]) => [k, { ...v }]),
    ),
    endless_record: { ...src.endless_record },
    tutorial_completed_flags: [...src.tutorial_completed_flags],
    settings: { ...src.settings },
    updated_at_ms: src.updated_at_ms,
  };
}

export class SaveStore {
  private readonly catalog: GameCatalog;
  private readonly platform: PlatformAdapter;
  private readonly listeners = new Set<SaveListener>();
  private state: PlayerSaveData;

  constructor(catalog: GameCatalog, platform: PlatformAdapter) {
    this.catalog = catalog;
    this.platform = platform;
    this.state = this.loadFromStorage();
  }

  public getState(): Readonly<PlayerSaveData> {
    return this.state;
  }

  public subscribe(listener: SaveListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    this.state.updated_at_ms = Date.now();
    this.platform.setStorageItem(SAVE_STORAGE_KEY, JSON.stringify(this.state));
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private createDefaultSave(): PlayerSaveData {
    return deepCloneSave(this.catalog.saveSchema.default_initial_save);
  }

  private sanitize(raw: unknown): PlayerSaveData {
    const fallback = this.createDefaultSave();
    if (!raw || typeof raw !== 'object') return fallback;
    const obj = raw as Record<string, unknown>;

    const wallet =
      typeof obj['wallet_gold'] === 'number' && Number.isFinite(obj['wallet_gold'])
        ? Math.max(0, Math.floor(obj['wallet_gold']))
        : fallback.wallet_gold;

    const ownedSet = new Set<string>();
    if (Array.isArray(obj['owned_upgrades'])) {
      for (const item of obj['owned_upgrades']) {
        if (
          typeof item === 'string' &&
          UPGRADE_ID_PATTERN.test(item) &&
          this.catalog.upgradeById.has(item)
        ) {
          ownedSet.add(item);
        }
      }
    }

    const toggles = { ...fallback.bonus_menu_toggles };
    if (obj['bonus_menu_toggles'] && typeof obj['bonus_menu_toggles'] === 'object') {
      const tObj = obj['bonus_menu_toggles'] as Record<string, unknown>;
      for (const key of ['UPG_TOP_03', 'UPG_GRILL_01', 'UPG_TOP_05'] as BonusToggleId[]) {
        if (typeof tObj[key] === 'boolean') {
          toggles[key] = tObj[key] as boolean;
        }
      }
    }

    const records: Record<string, CampaignLevelRecord> = {};
    if (obj['campaign_records'] && typeof obj['campaign_records'] === 'object') {
      const rObj = obj['campaign_records'] as Record<string, unknown>;
      for (const [lvlId, val] of Object.entries(rObj)) {
        if (!LEVEL_ID_PATTERN.test(lvlId) || !val || typeof val !== 'object') continue;
        const rec = val as Record<string, unknown>;
        const starsNum =
          typeof rec['stars'] === 'number' && Number.isFinite(rec['stars'])
            ? (clamp(Math.floor(rec['stars']), 0, 3) as 0 | 1 | 2 | 3)
            : 0;
        const bestScore =
          typeof rec['best_score'] === 'number' && Number.isFinite(rec['best_score'])
            ? Math.max(0, Math.floor(rec['best_score']))
            : 0;
        records[lvlId] = {
          stars: starsNum,
          best_score: bestScore,
          first_clear_claimed: Boolean(rec['first_clear_claimed']),
          three_star_claimed: Boolean(rec['three_star_claimed']),
        };
      }
    }

    const endless = { ...fallback.endless_record };
    if (obj['endless_record'] && typeof obj['endless_record'] === 'object') {
      const eObj = obj['endless_record'] as Record<string, unknown>;
      endless.unlocked = Boolean(eObj['unlocked']);
      if (typeof eObj['best_wave'] === 'number' && Number.isFinite(eObj['best_wave'])) {
        endless.best_wave = Math.max(0, Math.floor(eObj['best_wave']));
      }
      if (typeof eObj['best_score'] === 'number' && Number.isFinite(eObj['best_score'])) {
        endless.best_score = Math.max(0, Math.floor(eObj['best_score']));
      }
    }
    if ((records['1-5']?.stars ?? 0) >= 1) {
      endless.unlocked = true;
    }

    const tutorialFlags = new Set<string>();
    if (Array.isArray(obj['tutorial_completed_flags'])) {
      for (const flag of obj['tutorial_completed_flags']) {
        if (typeof flag === 'string' && flag.length > 0) tutorialFlags.add(flag);
      }
    }

    const settings = { ...fallback.settings };
    if (obj['settings'] && typeof obj['settings'] === 'object') {
      const sObj = obj['settings'] as Record<string, unknown>;
      if (sObj['control_mode'] === 'tap_to_move' || sObj['control_mode'] === 'virtual_joystick') {
        settings.control_mode = sObj['control_mode'];
      }
      if (typeof sObj['sfx_volume'] === 'number' && Number.isFinite(sObj['sfx_volume'])) {
        settings.sfx_volume = clamp(sObj['sfx_volume'], 0, 1);
      }
      if (typeof sObj['bgm_volume'] === 'number' && Number.isFinite(sObj['bgm_volume'])) {
        settings.bgm_volume = clamp(sObj['bgm_volume'], 0, 1);
      }
      if (typeof sObj['voice_meme_enabled'] === 'boolean') {
        settings.voice_meme_enabled = sObj['voice_meme_enabled'];
      }
      if (typeof sObj['haptics_enabled'] === 'boolean') {
        settings.haptics_enabled = sObj['haptics_enabled'];
      }
    }

    const updated =
      typeof obj['updated_at_ms'] === 'number' && Number.isFinite(obj['updated_at_ms'])
        ? Math.max(0, Math.floor(obj['updated_at_ms']))
        : 0;

    return {
      schema_version: '1.0.0',
      wallet_gold: wallet,
      owned_upgrades: [...ownedSet],
      bonus_menu_toggles: toggles,
      campaign_records: records,
      endless_record: endless,
      tutorial_completed_flags: [...tutorialFlags],
      settings,
      updated_at_ms: updated,
    };
  }

  private loadFromStorage(): PlayerSaveData {
    const rawStr = this.platform.getStorageItem(SAVE_STORAGE_KEY);
    if (!rawStr) return this.createDefaultSave();
    try {
      const parsed: unknown = JSON.parse(rawStr);
      return this.sanitize(parsed);
    } catch {
      return this.createDefaultSave();
    }
  }

  public getTotalStars(): number {
    let total = 0;
    for (const rec of Object.values(this.state.campaign_records)) {
      total += rec.stars;
    }
    return total;
  }

  public getMaxStars(): number {
    return this.catalog.levels.total_campaign_levels * 3;
  }

  public isLevelUnlocked(levelId: string): boolean {
    const levels = this.catalog.levels.campaign_levels;
    const idx = levels.findIndex((l) => l.id === levelId);
    if (idx === -1) return false;
    if (idx === 0) return true;
    const prev = levels[idx - 1];
    if (!prev) return false;
    return (this.state.campaign_records[prev.id]?.stars ?? 0) >= 1;
  }

  public getNextPlayableLevelId(): string {
    for (const lvl of this.catalog.levels.campaign_levels) {
      const stars = this.state.campaign_records[lvl.id]?.stars ?? 0;
      if (stars === 0) return lvl.id;
    }
    return this.catalog.levels.campaign_levels[this.catalog.levels.campaign_levels.length - 1]?.id ?? '1-1';
  }

  public isCoopUnlocked(): boolean {
    return (this.state.campaign_records['1-2']?.stars ?? 0) >= 1;
  }

  public isEndlessUnlocked(): boolean {
    return this.state.endless_record.unlocked || (this.state.campaign_records['1-5']?.stars ?? 0) >= 1;
  }

  public isUpgradePrereqMet(node: UpgradeNodeSpec): boolean {
    if (node.prereq === 'NONE' || node.prereq === 'LEVEL_1-1') {
      return true;
    }
    if (node.prereq.startsWith('LEVEL_')) {
      const reqLevelId = node.prereq.slice('LEVEL_'.length);
      return this.isLevelUnlocked(reqLevelId);
    }
    return this.state.owned_upgrades.includes(node.prereq);
  }

  public canPurchaseUpgrade(upgradeId: string): { ok: boolean; reason?: string } {
    const node = this.catalog.upgradeById.get(upgradeId);
    if (!node) return { ok: false, reason: '未知升级项' };
    if (this.state.owned_upgrades.includes(upgradeId)) {
      return { ok: false, reason: '已拥有' };
    }
    if (!this.isUpgradePrereqMet(node)) {
      return { ok: false, reason: `需先解锁 ${node.prereq}` };
    }
    if (this.state.wallet_gold < node.cost) {
      return { ok: false, reason: `金币不足（还差 ${node.cost - this.state.wallet_gold}）` };
    }
    return { ok: true };
  }

  public purchaseUpgrade(upgradeId: string): boolean {
    const check = this.canPurchaseUpgrade(upgradeId);
    if (!check.ok) return false;
    const node = this.catalog.upgradeById.get(upgradeId);
    if (!node) return false;
    this.state.wallet_gold -= node.cost;
    this.state.owned_upgrades.push(upgradeId);
    this.emit();
    return true;
  }

  public addGold(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.state.wallet_gold += Math.floor(amount);
    this.emit();
  }

  public recordStageResult(levelId: string, score: number, earnedGold: number): {
    stars: 0 | 1 | 2 | 3;
    bonusGold: number;
  } {
    const lvl = this.catalog.levelById.get(levelId);
    if (!lvl) throw new Error(`Unknown campaign level ${levelId}`);

    let stars: 0 | 1 | 2 | 3 = 0;
    if (score >= lvl.stars.star3) stars = 3;
    else if (score >= lvl.stars.star2) stars = 2;
    else if (score >= lvl.stars.star1) stars = 1;

    const prev = this.state.campaign_records[levelId] ?? {
      stars: 0 as 0 | 1 | 2 | 3,
      best_score: 0,
      first_clear_claimed: false,
      three_star_claimed: false,
    };

    let bonusGold = 0;
    if (stars >= 1 && !prev.first_clear_claimed) {
      prev.first_clear_claimed = true;
      bonusGold += lvl.first_clear_gold;
    }
    if (stars === 3 && !prev.three_star_claimed) {
      prev.three_star_claimed = true;
      bonusGold += Math.round(lvl.first_clear_gold * 0.8);
    }

    prev.stars = Math.max(prev.stars, stars) as 0 | 1 | 2 | 3;
    prev.best_score = Math.max(prev.best_score, Math.floor(score));
    this.state.campaign_records[levelId] = prev;

    if (levelId === '1-5' && stars >= 1) {
      this.state.endless_record.unlocked = true;
    }

    this.state.wallet_gold += Math.max(0, Math.floor(earnedGold)) + bonusGold;
    this.emit();
    return { stars, bonusGold };
  }

  public toggleBonusMenu(id: BonusToggleId, enabled: boolean): void {
    this.state.bonus_menu_toggles[id] = enabled;
    this.emit();
  }

  public updateSettings(patch: Partial<PlayerSaveData['settings']>): void {
    if (patch.control_mode) {
      this.state.settings.control_mode = patch.control_mode as ControlMode;
    }
    if (typeof patch.sfx_volume === 'number') {
      this.state.settings.sfx_volume = clamp(patch.sfx_volume, 0, 1);
    }
    if (typeof patch.bgm_volume === 'number') {
      this.state.settings.bgm_volume = clamp(patch.bgm_volume, 0, 1);
    }
    if (typeof patch.voice_meme_enabled === 'boolean') {
      this.state.settings.voice_meme_enabled = patch.voice_meme_enabled;
    }
    if (typeof patch.haptics_enabled === 'boolean') {
      this.state.settings.haptics_enabled = patch.haptics_enabled;
    }
    this.emit();
  }

  public resetSave(): void {
    this.state = this.createDefaultSave();
    this.emit();
  }

  /**
   * Monotonic conflict-free merge between local save and an external snapshot (IndexedDB or Cloudflare D1).
   * Guarantees a freshly opened empty browser NEVER clobbers richer stars, scores, or upgrades!
   */
  public mergeExternalSave(incomingRaw: unknown): boolean {
    if (!incomingRaw || typeof incomingRaw !== 'object') return false;
    const remote = this.sanitize(incomingRaw);
    const local = this.state;

    const sumStars = (s: PlayerSaveData): number =>
      Object.values(s.campaign_records).reduce((acc, r) => acc + r.stars, 0);
    const sumBest = (s: PlayerSaveData): number =>
      Object.values(s.campaign_records).reduce((acc, r) => acc + r.best_score, 0);

    const mergedRecords: Record<string, CampaignLevelRecord> = {};
    const allLevelIds = new Set([
      ...Object.keys(local.campaign_records),
      ...Object.keys(remote.campaign_records),
    ]);
    for (const lvlId of allLevelIds) {
      const a = local.campaign_records[lvlId];
      const b = remote.campaign_records[lvlId];
      if (a && b) {
        mergedRecords[lvlId] = {
          stars: Math.max(a.stars, b.stars) as 0 | 1 | 2 | 3,
          best_score: Math.max(a.best_score, b.best_score),
          first_clear_claimed: a.first_clear_claimed || b.first_clear_claimed,
          three_star_claimed: a.three_star_claimed || b.three_star_claimed,
        };
      } else if (a) {
        mergedRecords[lvlId] = { ...a };
      } else if (b) {
        mergedRecords[lvlId] = { ...b };
      }
    }

    const mergedUpgrades = Array.from(
      new Set([...local.owned_upgrades, ...remote.owned_upgrades]),
    );
    const mergedTutorials = Array.from(
      new Set([...local.tutorial_completed_flags, ...remote.tutorial_completed_flags]),
    );
    const mergedEndless = {
      unlocked:
        local.endless_record.unlocked ||
        remote.endless_record.unlocked ||
        (mergedRecords['1-5']?.stars ?? 0) >= 1,
      best_wave: Math.max(local.endless_record.best_wave, remote.endless_record.best_wave),
      best_score: Math.max(local.endless_record.best_score, remote.endless_record.best_score),
    };

    const localRank =
      sumStars(local) * 100000 + local.owned_upgrades.length * 1000 + sumBest(local);
    const remoteRank =
      sumStars(remote) * 100000 + remote.owned_upgrades.length * 1000 + sumBest(remote);

    const preferRemoteMeta =
      remoteRank > localRank ||
      (remoteRank === localRank && remote.updated_at_ms > local.updated_at_ms);

    const mergedGold =
      remoteRank > localRank
        ? remote.wallet_gold
        : localRank > remoteRank
          ? local.wallet_gold
          : Math.max(local.wallet_gold, remote.wallet_gold);

    const merged: PlayerSaveData = {
      schema_version: '1.0.0',
      wallet_gold: mergedGold,
      owned_upgrades: mergedUpgrades,
      bonus_menu_toggles: preferRemoteMeta
        ? { ...remote.bonus_menu_toggles }
        : { ...local.bonus_menu_toggles },
      campaign_records: mergedRecords,
      endless_record: mergedEndless,
      tutorial_completed_flags: mergedTutorials,
      settings: preferRemoteMeta ? { ...remote.settings } : { ...local.settings },
      updated_at_ms: Math.max(local.updated_at_ms, remote.updated_at_ms),
    };

    const stripTs = (s: PlayerSaveData) =>
      JSON.stringify({ ...s, updated_at_ms: 0 });
    if (stripTs(merged) === stripTs(local)) {
      return false;
    }

    this.state = merged;
    this.emit();
    return true;
  }

  /** Replaces local save explicitly when the player restores progress via a 6-character sync code. */
  public replaceFromExternalSave(incomingRaw: unknown): void {
    this.state = this.sanitize(incomingRaw);
    this.emit();
  }
}
