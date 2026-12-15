import type { PlatformAdapter } from '@platform/PlatformAdapter';
import type { StageOutcome } from '@sim/types';
import type { SaveStore } from './saveStore';
import type { PlayerSaveData } from './types';

const PROFILE_STORAGE_KEY = 'boss_one_wrap_profile_v1';
const LB_CACHE_PREFIX = 'boss_one_wrap_lb_cache_v1_';
const COOKIE_UID_NAME = 'bow_uid';
const IDB_DB_NAME = 'boss_one_wrap_idb';
const IDB_STORE_NAME = 'kv';

export type GameplaySpeedMult = 1 | 1.5 | 2;

export interface PlayerProfileState {
  playerId: string;
  playerName: string;
  syncCode: string | null;
  preferredSpeed: GameplaySpeedMult;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'offline';
  lastSyncedAtMs: number;
}

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  playerName: string;
  score: number;
  stars: number;
  maxCombo: number;
  perfectOrders: number;
  updatedAtMs: number;
}

export interface LeaderboardSnapshot {
  levelId: string;
  top: LeaderboardEntry[];
  myRank: number | null;
  myBest: number | null;
  isNewRecord?: boolean;
  fromCache?: boolean;
}

function generatePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `bow_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  return `bow_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function defaultChefName(playerId: string): string {
  const tail = playerId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
  return `阿卷${tail || '001'}`;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      const val = decodeURIComponent(rest.join('='));
      return val.length >= 8 ? val : null;
    }
  }
  return null;
}

function writeCookie(name: string, value: string): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=31536000; SameSite=Lax`;
  } catch {
    // Ignore cookie restrictions in sandboxed iframes/webviews
  }
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * 4-Layer Indestructible Progress Persistence & Per-Level Leaderboard Client:
 *  Layer 1: Synchronous localStorage (`boss_one_wrap_save_v1` + `boss_one_wrap_profile_v1`)
 *  Layer 2: Asynchronous IndexedDB backup (`boss_one_wrap_idb`) + StorageManager.persist()
 *  Layer 3: 1-year first-party cookie (`bow_uid`) preserving playerId even if localStorage is purged
 *  Layer 4: Automatic Cloudflare D1 cloud backup (`/api/progress`) + monotonic merge + 6-char recovery code
 */
export class CloudProfileService {
  private readonly saveStore: SaveStore;
  private readonly platform: PlatformAdapter;
  private readonly profileListeners = new Set<(p: Readonly<PlayerProfileState>) => void>();

  private profile: PlayerProfileState;
  private pushTimer: number | null = null;
  private lastPushedDigest = '';
  private persistentRequested = false;

  constructor(saveStore: SaveStore, platform: PlatformAdapter) {
    this.saveStore = saveStore;
    this.platform = platform;
    this.profile = this.loadLocalProfile();
    this.persistLocalProfile();
  }

  public getProfile(): Readonly<PlayerProfileState> {
    return this.profile;
  }

  public subscribeProfile(fn: (p: Readonly<PlayerProfileState>) => void): () => void {
    this.profileListeners.add(fn);
    return () => this.profileListeners.delete(fn);
  }

  private emitProfile(): void {
    this.persistLocalProfile();
    for (const fn of this.profileListeners) {
      fn(this.profile);
    }
  }

  private loadLocalProfile(): PlayerProfileState {
    const cookieUid = readCookie(COOKIE_UID_NAME);
    const raw = this.platform.getStorageItem(PROFILE_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<PlayerProfileState>;
        const playerId =
          typeof parsed.playerId === 'string' && parsed.playerId.length >= 8
            ? parsed.playerId
            : (cookieUid ?? generatePlayerId());
        const speed: GameplaySpeedMult =
          parsed.preferredSpeed === 1.5 || parsed.preferredSpeed === 2 ? parsed.preferredSpeed : 1;
        return {
          playerId,
          playerName:
            typeof parsed.playerName === 'string' && parsed.playerName.trim().length > 0
              ? parsed.playerName.trim().slice(0, 14)
              : defaultChefName(playerId),
          syncCode: typeof parsed.syncCode === 'string' && parsed.syncCode.length >= 6 ? parsed.syncCode : null,
          preferredSpeed: speed,
          syncStatus: 'idle',
          lastSyncedAtMs: typeof parsed.lastSyncedAtMs === 'number' ? parsed.lastSyncedAtMs : 0,
        };
      } catch {
        // Fall through to fresh profile with cookie recovery
      }
    }

    const playerId = cookieUid ?? generatePlayerId();
    return {
      playerId,
      playerName: defaultChefName(playerId),
      syncCode: null,
      preferredSpeed: 1,
      syncStatus: 'idle',
      lastSyncedAtMs: 0,
    };
  }

  private persistLocalProfile(): void {
    writeCookie(COOKIE_UID_NAME, this.profile.playerId);
    const payload = {
      playerId: this.profile.playerId,
      playerName: this.profile.playerName,
      syncCode: this.profile.syncCode,
      preferredSpeed: this.profile.preferredSpeed,
      lastSyncedAtMs: this.profile.lastSyncedAtMs,
    };
    this.platform.setStorageItem(PROFILE_STORAGE_KEY, JSON.stringify(payload));
    void idbSet('profile', payload);
  }

  private computeSaveDigest(save: Readonly<PlayerSaveData>): string {
    return JSON.stringify({
      w: save.wallet_gold,
      u: save.owned_upgrades,
      c: save.campaign_records,
      e: save.endless_record,
      t: save.tutorial_completed_flags,
      s: save.settings,
      n: this.profile.playerName,
    });
  }

  public requestPersistentStorage(): void {
    if (this.persistentRequested) return;
    this.persistentRequested = true;
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
      void navigator.storage.persist().catch(() => undefined);
    }
  }

  /** Hydrates from IndexedDB + Cloudflare D1 on boot, and binds auto-sync + pagehide sendBeacon! */
  public async init(): Promise<void> {
    // 1. Recover profile or save from IndexedDB if localStorage was wiped by browser
    const idbProfile = await idbGet<Partial<PlayerProfileState>>('profile');
    if (idbProfile?.playerId && idbProfile.playerId.length >= 8 && !readCookie(COOKIE_UID_NAME)) {
      this.profile.playerId = idbProfile.playerId;
      if (idbProfile.playerName) this.profile.playerName = idbProfile.playerName.slice(0, 14);
      if (idbProfile.syncCode) this.profile.syncCode = idbProfile.syncCode;
      this.emitProfile();
    }

    const idbSave = await idbGet<PlayerSaveData>('save_backup');
    if (idbSave) {
      this.saveStore.mergeExternalSave(idbSave);
    } else {
      void idbSet('save_backup', this.saveStore.getState());
    }

    // 2. Mirror every future SaveStore mutation to IndexedDB + debounced Cloudflare D1 sync
    this.saveStore.subscribe((state) => {
      void idbSet('save_backup', state);
      this.scheduleCloudPush();
    });

    // 3. Flush unsaved changes via sendBeacon whenever mobile tab closes or hides
    if (typeof window !== 'undefined') {
      const flushBeacon = () => this.flushWithBeacon();
      window.addEventListener('pagehide', flushBeacon);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushBeacon();
      });
    }

    // 4. Pull & merge Cloudflare D1 cloud save on boot (never blocks gameplay startup!)
    await this.pullAndMergeCloudSave();
  }

  public setPreferredSpeed(speed: GameplaySpeedMult): void {
    if (this.profile.preferredSpeed === speed) return;
    this.profile.preferredSpeed = speed;
    this.emitProfile();
  }

  public setPlayerName(rawName: string): string {
    const cleaned = rawName
      .replace(/[\u0000-\u001f\u007f<>]/g, '')
      .trim()
      .slice(0, 14);
    const finalName = cleaned.length > 0 ? cleaned : defaultChefName(this.profile.playerId);
    this.profile.playerName = finalName;
    this.emitProfile();
    void this.pushCloudSaveNow();
    return finalName;
  }

  public async pullAndMergeCloudSave(): Promise<boolean> {
    if (typeof fetch !== 'function' || this.platform.kind !== 'web') return false;
    this.profile.syncStatus = 'syncing';
    this.emitProfile();

    try {
      const res = await fetch(
        `/api/progress?playerId=${encodeURIComponent(this.profile.playerId)}`,
        { cache: 'no-store' },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        ok?: boolean;
        found?: boolean;
        syncCode?: string;
        playerName?: string;
        save?: unknown;
        updatedAtMs?: number;
      };

      if (data.ok && data.found) {
        if (data.syncCode) this.profile.syncCode = data.syncCode;
        if (data.playerName) this.profile.playerName = data.playerName;
        const merged = this.saveStore.mergeExternalSave(data.save);
        this.profile.syncStatus = 'synced';
        this.profile.lastSyncedAtMs = data.updatedAtMs ?? Date.now();
        this.lastPushedDigest = this.computeSaveDigest(this.saveStore.getState());
        this.emitProfile();
        // If local had richer progress than cloud, immediately push the merged snapshot back!
        if (merged || this.saveStore.getTotalStars() > 0) {
          void this.pushCloudSaveNow();
        }
        return true;
      }

      // First visit for this playerId -> seed cloud record so player immediately gets a 6-char syncCode!
      await this.pushCloudSaveNow();
      return true;
    } catch {
      this.profile.syncStatus = 'offline';
      this.emitProfile();
      return false;
    }
  }

  public scheduleCloudPush(): void {
    if (typeof window === 'undefined' || this.platform.kind !== 'web') return;
    if (this.pushTimer !== null) {
      window.clearTimeout(this.pushTimer);
    }
    this.pushTimer = window.setTimeout(() => {
      this.pushTimer = null;
      void this.pushCloudSaveNow();
    }, 550);
  }

  public async pushCloudSaveNow(forceReplace = false): Promise<boolean> {
    if (typeof fetch !== 'function' || this.platform.kind !== 'web') return false;
    const state = this.saveStore.getState();
    const digest = this.computeSaveDigest(state);
    if (!forceReplace && digest === this.lastPushedDigest && this.profile.syncCode) {
      return true;
    }

    try {
      const res = await fetch('/api/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId: this.profile.playerId,
          playerName: this.profile.playerName,
          save: state,
          totalStars: this.saveStore.getTotalStars(),
          walletGold: state.wallet_gold,
          updatedAtMs: state.updated_at_ms,
          forceReplace,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { ok?: boolean; syncCode?: string; updatedAtMs?: number };
      if (data.ok) {
        if (data.syncCode) this.profile.syncCode = data.syncCode;
        this.profile.syncStatus = 'synced';
        this.profile.lastSyncedAtMs = data.updatedAtMs ?? Date.now();
        this.lastPushedDigest = digest;
        this.emitProfile();
        return true;
      }
      return false;
    } catch {
      this.profile.syncStatus = 'offline';
      this.emitProfile();
      return false;
    }
  }

  public flushWithBeacon(): void {
    if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function' || this.platform.kind !== 'web') {
      return;
    }
    const state = this.saveStore.getState();
    const digest = this.computeSaveDigest(state);
    if (digest === this.lastPushedDigest && this.profile.syncCode) return;

    try {
      const payload = JSON.stringify({
        playerId: this.profile.playerId,
        playerName: this.profile.playerName,
        save: state,
        totalStars: this.saveStore.getTotalStars(),
        walletGold: state.wallet_gold,
        updatedAtMs: state.updated_at_ms,
      });
      const blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
      navigator.sendBeacon('/api/progress', blob);
    } catch {
      // Ignore beacon errors
    }
  }

  /** Restores progress from another browser/domain using a 6-character cloud sync code (`引继码`). */
  public async restoreBySyncCode(rawCode: string): Promise<{ ok: boolean; message: string }> {
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 6) {
      return { ok: false, message: '请输入 6 位云端引继码' };
    }
    if (typeof fetch !== 'function' || this.platform.kind !== 'web') {
      return { ok: false, message: '当前环境暂不支持云端恢复' };
    }

    try {
      const res = await fetch(`/api/progress?syncCode=${encodeURIComponent(code)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return { ok: false, message: '云端服务暂时不可用，请稍后重试' };
      const data = (await res.json()) as {
        ok?: boolean;
        found?: boolean;
        playerId?: string;
        syncCode?: string;
        playerName?: string;
        save?: unknown;
        totalStars?: number;
      };
      if (!data.ok || !data.found || !data.save) {
        return { ok: false, message: `未找到引继码 ${code} 对应的云端进度` };
      }

      if (data.playerId) this.profile.playerId = data.playerId;
      if (data.syncCode) this.profile.syncCode = data.syncCode;
      if (data.playerName) this.profile.playerName = data.playerName;
      this.saveStore.replaceFromExternalSave(data.save);
      void idbSet('save_backup', this.saveStore.getState());
      this.profile.syncStatus = 'synced';
      this.profile.lastSyncedAtMs = Date.now();
      this.lastPushedDigest = this.computeSaveDigest(this.saveStore.getState());
      this.emitProfile();
      return {
        ok: true,
        message: `已恢复【${this.profile.playerName}】的云端存档（${this.saveStore.getTotalStars()} 星）`,
      };
    } catch {
      return { ok: false, message: '网络异常，请检查网络后重试' };
    }
  }

  private readCachedLeaderboard(levelId: string): LeaderboardSnapshot | null {
    const raw = this.platform.getStorageItem(`${LB_CACHE_PREFIX}${levelId}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as LeaderboardSnapshot;
      return { ...parsed, fromCache: true };
    } catch {
      return null;
    }
  }

  private writeCachedLeaderboard(snapshot: LeaderboardSnapshot): void {
    this.platform.setStorageItem(`${LB_CACHE_PREFIX}${snapshot.levelId}`, JSON.stringify(snapshot));
  }

  public async fetchLevelLeaderboard(levelId: string): Promise<LeaderboardSnapshot> {
    if (typeof fetch === 'function' && this.platform.kind === 'web') {
      try {
        const res = await fetch(
          `/api/leaderboard?level=${encodeURIComponent(levelId)}&playerId=${encodeURIComponent(this.profile.playerId)}`,
          { cache: 'no-store' },
        );
        if (res.ok) {
          const data = (await res.json()) as LeaderboardSnapshot & { ok?: boolean };
          if (data.ok && Array.isArray(data.top)) {
            const snap: LeaderboardSnapshot = {
              levelId,
              top: data.top,
              myRank: data.myRank ?? null,
              myBest: data.myBest ?? null,
              fromCache: false,
            };
            this.writeCachedLeaderboard(snap);
            return snap;
          }
        }
      } catch {
        // Fall through to cached/local leaderboard
      }
    }

    const cached = this.readCachedLeaderboard(levelId);
    if (cached) return cached;

    const localBest =
      levelId === 'ENDLESS'
        ? this.saveStore.getState().endless_record.best_score
        : (this.saveStore.getState().campaign_records[levelId]?.best_score ?? 0);
    const localStars =
      levelId === 'ENDLESS'
        ? Math.min(3, Math.ceil(this.saveStore.getState().endless_record.best_wave / 2))
        : (this.saveStore.getState().campaign_records[levelId]?.stars ?? 0);

    return {
      levelId,
      top:
        localBest > 0
          ? [
              {
                rank: 1,
                playerId: this.profile.playerId,
                playerName: this.profile.playerName,
                score: localBest,
                stars: localStars,
                maxCombo: 0,
                perfectOrders: 0,
                updatedAtMs: Date.now(),
              },
            ]
          : [],
      myRank: localBest > 0 ? 1 : null,
      myBest: localBest > 0 ? localBest : null,
      fromCache: true,
    };
  }

  public async submitLevelScore(
    levelId: string,
    outcome: StageOutcome,
  ): Promise<LeaderboardSnapshot | null> {
    if (outcome.score <= 0) return null;
    if (typeof fetch !== 'function' || this.platform.kind !== 'web') {
      return this.fetchLevelLeaderboard(levelId);
    }

    try {
      const res = await fetch('/api/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          levelId,
          playerId: this.profile.playerId,
          playerName: this.profile.playerName,
          score: outcome.score,
          stars: outcome.stars,
          maxCombo: outcome.maxCombo,
          perfectOrders: outcome.perfectOrders,
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as LeaderboardSnapshot & { ok?: boolean };
      if (data.ok && Array.isArray(data.top)) {
        const snap: LeaderboardSnapshot = {
          levelId,
          top: data.top,
          myRank: data.myRank ?? null,
          myBest: data.myBest ?? null,
          isNewRecord: Boolean(data.isNewRecord),
          fromCache: false,
        };
        this.writeCachedLeaderboard(snap);
        return snap;
      }
      return null;
    } catch {
      return this.readCachedLeaderboard(levelId);
    }
  }
}
