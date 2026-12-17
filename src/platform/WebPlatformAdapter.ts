import type { AtlasName } from '@data/types';
import {
  WECHAT_CAPSULE_RECT_2X,
  type HapticKind,
  type PlatformAdapter,
  type SafeAreaInsets,
} from './PlatformAdapter';

export class WebPlatformAdapter implements PlatformAdapter {
  public readonly kind = 'web' as const;

  public getStorageItem(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  public setStorageItem(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota / private mode failures cleanly
    }
  }

  public getSafeAreaInsets(): SafeAreaInsets {
    return {
      top: 16,
      bottom: 34,
      capsuleRect: { ...WECHAT_CAPSULE_RECT_2X },
    };
  }

  public vibrate(kind: HapticKind): void {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (ua && !ua.hasBeenActive) return;
    const ms = kind === 'heavy' ? 36 : kind === 'medium' ? 20 : 10;
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore blocked vibration calls
    }
  }

  public onVisibilityChange(cb: (visible: boolean) => void): () => void {
    if (typeof document === 'undefined') return () => {};
    const handler = () => cb(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }

  public resolveAtlasUrl(atlas: AtlasName): string {
    return `./assets/atlases/${atlas}.json`;
  }

  public resolveHeroUrl(): string {
    return './assets/hero/main-ui-final-boss-one-wrap.webp?v=v82';
  }

  public resolveCraftUrl(filename: string): string {
    return `./assets/craft/${filename}?v=v82`;
  }

  public async loadChapterSubpackage(_chapterAtlas: AtlasName): Promise<void> {
    // Web H5 loads chapter atlases directly over HTTP; M5 WeChat adapter calls wx.loadSubpackage.
  }
}

export class MemoryPlatformAdapter implements PlatformAdapter {
  public readonly kind = 'memory' as const;
  private readonly store = new Map<string, string>();
  public readonly hapticsLog: HapticKind[] = [];

  public getStorageItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  public setStorageItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  public getSafeAreaInsets(): SafeAreaInsets {
    return {
      top: 16,
      bottom: 34,
      capsuleRect: { ...WECHAT_CAPSULE_RECT_2X },
    };
  }

  public vibrate(kind: HapticKind): void {
    this.hapticsLog.push(kind);
  }

  public onVisibilityChange(_cb: (visible: boolean) => void): () => void {
    return () => {};
  }

  public resolveAtlasUrl(atlas: AtlasName): string {
    return `./assets/atlases/${atlas}.json`;
  }

  public resolveHeroUrl(): string {
    return './assets/hero/main-ui-final-boss-one-wrap.webp?v=v82';
  }

  public resolveCraftUrl(filename: string): string {
    return `./assets/craft/${filename}?v=v82`;
  }

  public async loadChapterSubpackage(_chapterAtlas: AtlasName): Promise<void> {}
}
