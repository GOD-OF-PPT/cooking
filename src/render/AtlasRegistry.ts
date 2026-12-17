import { Assets, Spritesheet, Texture, type SpritesheetData } from 'pixi.js';
import { BOOT_ATLASES, type GameCatalog } from '@data/loader';
import type { AtlasName, TextureAssetEntry } from '@data/types';
import type { PlatformAdapter } from '@platform/PlatformAdapter';

export interface AtlasLoadProgress {
  loadedCount: number;
  totalCount: number;
  ratio: number;
  currentLabel: string;
}

/**
 * Manages the 9 uniform 1024×2048 PixiJS v8 WebP+JSON atlases plus the locked-in
 * stop-motion wool-clay hero texture. Enforces boot-6 resident / Ch2-4 lazy-chapter budget.
 */
export class AtlasRegistry {
  private readonly catalog: GameCatalog;
  private readonly platform: PlatformAdapter;
  private readonly loadedSheets = new Map<AtlasName, Spritesheet>();
  private heroTexture: Texture | null = null;
  private craftSheet: Spritesheet | null = null;
  private readonly craftBackdrops = new Map<string, Texture>();
  private activeChapterAtlas: AtlasName = 'atlas_ch1_street';

  constructor(catalog: GameCatalog, platform: PlatformAdapter) {
    this.catalog = catalog;
    this.platform = platform;
  }

  public async loadBootBundle(
    onProgress?: (progress: AtlasLoadProgress) => void,
  ): Promise<void> {
    const total = BOOT_ATLASES.length + 5; // 6 boot atlases + hero + craft sheet + 3 macro backdrops
    let loaded = 0;

    const notify = (label: string) => {
      onProgress?.({
        loadedCount: loaded,
        totalCount: total,
        ratio: loaded / total,
        currentLabel: label,
      });
    };

    notify('并行加载毛毡黏土底景与精灵图集');

    const bump = (label: string) => {
      loaded += 1;
      notify(label);
    };

    const bgKeys = ['bg_upper_street', 'bg_appliance_counter_v7', 'bg_walnut_bench_v7'] as const;

    await Promise.all([
      Assets.load<Texture>(this.platform.resolveHeroUrl()).then((tex) => {
        this.heroTexture = tex;
        bump('已载入定格毛毡主视觉');
      }),
      (async () => {
        const jsonUrl = this.platform.resolveCraftUrl('craft_sprites.json');
        const imgUrl = this.platform.resolveCraftUrl('craft_sprites.webp');
        if (typeof fetch === 'function' && jsonUrl.includes('?v=')) {
          // Cache-busted Web load: explicitly fetch versioned JSON & WebP texture so PixiJS never resolves stale unversioned image paths!
          const [tex, data] = await Promise.all([
            Assets.load<Texture>(imgUrl),
            fetch(jsonUrl, { cache: 'no-cache' }).then((r) => r.json() as Promise<SpritesheetData>),
          ]);
          const sheet = new Spritesheet(tex, data);
          await sheet.parse();
          this.craftSheet = sheet;
        } else {
          this.craftSheet = await Assets.load<Spritesheet>(jsonUrl);
        }
        bump('已载入毛毡黏土手作精灵图集');
      })(),
      ...bgKeys.map((bgKey) =>
        Assets.load<Texture>(this.platform.resolveCraftUrl(`${bgKey}.webp`)).then((tex) => {
          this.craftBackdrops.set(bgKey, tex);
          bump(`已载入底景 ${bgKey}`);
        }),
      ),
      ...BOOT_ATLASES.map((atlasName) =>
        this.loadAtlas(atlasName).then(() => {
          bump(`已载入 ${atlasName}`);
        }),
      ),
    ]);
  }

  public async loadAtlas(atlasName: AtlasName): Promise<Spritesheet> {
    const existing = this.loadedSheets.get(atlasName);
    if (existing) return existing;

    const url = this.platform.resolveAtlasUrl(atlasName);
    const sheet = await Assets.load<Spritesheet>(url);
    this.loadedSheets.set(atlasName, sheet);
    return sheet;
  }

  /**
   * Swaps the active chapter atlas while unloading previous non-Ch1 chapter atlases
   * to keep resident GPU atlas count fixed at <= 6 (<= 36MB VRAM budget).
   */
  public async activateChapterAtlas(chapterAtlas: AtlasName): Promise<void> {
    if (this.activeChapterAtlas === chapterAtlas && this.loadedSheets.has(chapterAtlas)) {
      return;
    }
    if (
      this.activeChapterAtlas !== 'atlas_ch1_street' &&
      this.activeChapterAtlas !== chapterAtlas &&
      this.loadedSheets.has(this.activeChapterAtlas)
    ) {
      const oldUrl = this.platform.resolveAtlasUrl(this.activeChapterAtlas);
      await Assets.unload(oldUrl);
      this.loadedSheets.delete(this.activeChapterAtlas);
    }

    await this.platform.loadChapterSubpackage(chapterAtlas);
    await this.loadAtlas(chapterAtlas);
    this.activeChapterAtlas = chapterAtlas;
  }

  public getHeroTexture(): Texture {
    if (!this.heroTexture) {
      throw new Error('Hero texture not loaded yet — call loadBootBundle() first.');
    }
    return this.heroTexture;
  }

  public getCraftSprite(name: string): Texture | null {
    return this.craftSheet?.textures[name] ?? null;
  }

  public getCraftBackdrop(
    key: 'bg_upper_street' | 'bg_appliance_counter_v7' | 'bg_walnut_bench_v7',
  ): Texture | null {
    return this.craftBackdrops.get(key) ?? null;
  }

  public getTexture(textureId: string): Texture {
    const meta = this.catalog.textureById.get(textureId);
    if (!meta) {
      throw new Error(`Unknown texture_id: ${textureId}`);
    }
    const sheet = this.loadedSheets.get(meta.atlas);
    if (!sheet) {
      throw new Error(`Atlas "${meta.atlas}" for "${textureId}" is not loaded.`);
    }
    const tex = sheet.textures[textureId] ?? sheet.textures[`${textureId}_f00`];
    if (!tex) {
      throw new Error(`Frame "${textureId}" missing from loaded spritesheet "${meta.atlas}".`);
    }
    return tex;
  }

  public getAnimationFrames(textureId: string): Texture[] {
    const meta = this.catalog.textureById.get(textureId);
    if (!meta) {
      throw new Error(`Unknown texture_id: ${textureId}`);
    }
    const sheet = this.loadedSheets.get(meta.atlas);
    if (!sheet) {
      throw new Error(`Atlas "${meta.atlas}" for "${textureId}" is not loaded.`);
    }
    const anim = sheet.animations[textureId];
    if (anim && anim.length > 0) return anim;
    return [this.getTexture(textureId)];
  }

  public getMeta(textureId: string): TextureAssetEntry | undefined {
    return this.catalog.textureById.get(textureId);
  }

  public getLoadedAtlasNames(): AtlasName[] {
    return [...this.loadedSheets.keys()];
  }

  public getLoadedFrameCount(): number {
    let count = 0;
    for (const sheet of this.loadedSheets.values()) {
      count += Object.keys(sheet.data.frames).length;
    }
    return count;
  }
}
