import type { AtlasName } from '@data/types';
import {
  WECHAT_CAPSULE_RECT_2X,
  type HapticKind,
  type PlatformAdapter,
  type SafeAreaInsets,
} from './PlatformAdapter';

interface WxMiniGameGlobal {
  getStorageSync?: (key: string) => string;
  setStorageSync?: (key: string, value: string) => void;
  getMenuButtonBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
  getWindowInfo?: () => { windowWidth: number; windowHeight: number; safeArea?: { top: number; bottom: number } };
  vibrateShort?: (opts: { type: 'light' | 'medium' | 'heavy' }) => void;
  onHide?: (cb: () => void) => void;
  offHide?: (cb: () => void) => void;
  onShow?: (cb: () => void) => void;
  offShow?: (cb: () => void) => void;
  loadSubpackage?: (opts: {
    name: string;
    success?: () => void;
    fail?: (err: unknown) => void;
  }) => void;
}

const CHAPTER_SUBPACKAGE_NAME: Partial<Record<AtlasName, string>> = {
  atlas_ch2_truck: 'sub_ch2_truck',
  atlas_ch3_pirate: 'sub_ch3_pirate',
  atlas_ch4_volcano: 'sub_ch4_volcano',
};

function getWx(): WxMiniGameGlobal | undefined {
  return (globalThis as unknown as { wx?: WxMiniGameGlobal }).wx;
}

/**
 * WeChat / Douyin Mini-Game PlatformAdapter implementation:
 * - Maps hardware menu-button capsule rect into 750×1334 (@2x) logical coordinates
 * - Uses synchronous wx storage, wx.vibrateShort, wx.onHide/onShow lifecycle
 * - Loads Ch2/Ch3/Ch4 chapter atlases lazily via wx.loadSubpackage (< 0.5 MB each)
 */
export class WeChatPlatformAdapter implements PlatformAdapter {
  public readonly kind = 'wechat' as const;
  private readonly loadedSubpackages = new Set<string>();

  public static isAvailable(): boolean {
    return typeof getWx()?.getStorageSync === 'function';
  }

  public getStorageItem(key: string): string | null {
    try {
      const val = getWx()?.getStorageSync?.(key);
      return val && val.length > 0 ? val : null;
    } catch {
      return null;
    }
  }

  public setStorageItem(key: string, value: string): void {
    try {
      getWx()?.setStorageSync?.(key, value);
    } catch {
      // Ignore storage failure cleanly
    }
  }

  public getSafeAreaInsets(): SafeAreaInsets {
    const wx = getWx();
    const cap = wx?.getMenuButtonBoundingClientRect?.();
    const win = wx?.getWindowInfo?.();
    if (cap && win && win.windowWidth > 0) {
      const ratio = 750 / win.windowWidth;
      const top = Math.round((win.safeArea?.top ?? 8) * ratio);
      const bottom = Math.max(
        34,
        Math.round((win.windowHeight - (win.safeArea?.bottom ?? win.windowHeight)) * ratio),
      );
      return {
        top,
        bottom,
        capsuleRect: {
          x: Math.round(cap.left * ratio),
          y: Math.round(cap.top * ratio),
          w: Math.round(cap.width * ratio),
          h: Math.round(cap.height * ratio),
        },
      };
    }
    return {
      top: 16,
      bottom: 34,
      capsuleRect: { ...WECHAT_CAPSULE_RECT_2X },
    };
  }

  public vibrate(kind: HapticKind): void {
    try {
      getWx()?.vibrateShort?.({ type: kind });
    } catch {
      // Ignore unsupported haptic devices
    }
  }

  public onVisibilityChange(cb: (visible: boolean) => void): () => void {
    const wx = getWx();
    const onHide = () => cb(false);
    const onShow = () => cb(true);
    wx?.onHide?.(onHide);
    wx?.onShow?.(onShow);
    return () => {
      wx?.offHide?.(onHide);
      wx?.offShow?.(onShow);
    };
  }

  public resolveAtlasUrl(atlas: AtlasName): string {
    const sub = CHAPTER_SUBPACKAGE_NAME[atlas];
    if (sub) return `./subpackages/${sub}/${atlas}.json`;
    return `./assets/atlases/${atlas}.json`;
  }

  public resolveHeroUrl(): string {
    return './assets/hero/main-ui-final-boss-one-wrap.webp';
  }

  public resolveCraftUrl(filename: string): string {
    return `./assets/craft/${filename}`;
  }

  public async loadChapterSubpackage(chapterAtlas: AtlasName): Promise<void> {
    const subName = CHAPTER_SUBPACKAGE_NAME[chapterAtlas];
    if (!subName || this.loadedSubpackages.has(subName)) return;

    const wx = getWx();
    if (!wx?.loadSubpackage) {
      this.loadedSubpackages.add(subName);
      return;
    }

    await new Promise<void>((resolve, reject) => {
      wx.loadSubpackage!({
        name: subName,
        success: () => {
          this.loadedSubpackages.add(subName);
          resolve();
        },
        fail: (err) => reject(err),
      });
    });
  }
}
