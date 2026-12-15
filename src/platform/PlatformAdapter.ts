import type { AtlasName } from '@data/types';

export interface SafeAreaRect {
  /** Logical pixels in 750×1334 (@2x) coordinate space */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SafeAreaInsets {
  top: number;
  bottom: number;
  /** Top-right Mini-Game capsule forbidden zone (180×68 @2x by spec) */
  capsuleRect: SafeAreaRect;
}

export type HapticKind = 'light' | 'medium' | 'heavy';

/**
 * Platform abstraction decoupling Web H5 from WeChat/Douyin Mini-Game APIs.
 * M0 implements WebPlatformAdapter; M5 adds WeChatPlatformAdapter (wx.*).
 */
export interface PlatformAdapter {
  readonly kind: 'web' | 'wechat' | 'memory';
  getStorageItem(key: string): string | null;
  setStorageItem(key: string, value: string): void;
  getSafeAreaInsets(): SafeAreaInsets;
  vibrate(kind: HapticKind): void;
  onVisibilityChange(cb: (visible: boolean) => void): () => void;
  resolveAtlasUrl(atlas: AtlasName): string;
  resolveHeroUrl(): string;
  resolveCraftUrl(filename: string): string;
  loadChapterSubpackage(chapterAtlas: AtlasName): Promise<void>;
}

/** Standard WeChat Mini-Game capsule forbidden rect in 750×1334 (@2x) logical coords */
export const WECHAT_CAPSULE_RECT_2X: Readonly<SafeAreaRect> = Object.freeze({
  x: 554,
  y: 16,
  w: 180,
  h: 68,
});

export function rectsOverlap(a: SafeAreaRect, b: SafeAreaRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
