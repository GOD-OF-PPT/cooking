import { Application, Container, Graphics, Text } from 'pixi.js';
import { AudioManager } from '@audio/AudioManager';
import { loadGameCatalog } from '@data/loader';
import { SaveStore } from '@data/saveStore';
import { WebPlatformAdapter } from '@platform/WebPlatformAdapter';
import { AtlasRegistry } from '@render/AtlasRegistry';
import { DESIGN_HEIGHT, DESIGN_WIDTH, ViewportScaler } from '@render/ViewportScaler';
import { CRAFT_FONT, createSafeAreaOverlay } from '@ui/CraftComponents';
import { HomeScreen } from '@ui/HomeScreen';
import { ModalRouter } from '@ui/SubModals';

function updateBootDom(ratio: number, detail: string): void {
  const bar = document.getElementById('boot-bar');
  const txt = document.getElementById('boot-detail');
  if (bar) bar.style.width = `${Math.max(8, Math.round(ratio * 100))}%`;
  if (txt) txt.textContent = `${Math.round(ratio * 100)}% · ${detail}`;
}

function hideBootDom(): void {
  const splash = document.getElementById('boot-splash');
  if (!splash) return;
  splash.classList.add('is-hidden');
  window.setTimeout(() => splash.remove(), 340);
}

async function bootstrap(): Promise<void> {
  const host = document.getElementById('stage-host');
  if (!host) throw new Error('Missing #stage-host mount element');

  const params = new URLSearchParams(window.location.search);
  const debugEnabled = params.get('debug') === '1';
  const safeAreaDefault = params.get('safearea') === '1' || debugEnabled;

  // 1. Load strongly typed data catalog & persistent save store
  updateBootDom(0.1, '校验 6 份数据表');
  const catalog = loadGameCatalog();
  const platform = new WebPlatformAdapter();
  const saveStore = new SaveStore(catalog, platform);
  const audio = new AudioManager(saveStore, platform);

  // 2. Initialize PixiJS v8 Application (750×1334 @2x canonical vertical stage)
  const app = new Application();
  await app.init({
    width: DESIGN_WIDTH,
    height: DESIGN_HEIGHT,
    backgroundColor: 0x231710,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: false,
    preference: 'webgl',
  });
  host.appendChild(app.canvas);

  const scaler = new ViewportScaler(app, host);
  scaler.start();

  // 3. Load hero stop-motion artwork + all 6 boot PixiJS WebP atlases
  const atlases = new AtlasRegistry(catalog, platform);
  await atlases.loadBootBundle((progress) => {
    updateBootDom(0.15 + progress.ratio * 0.85, progress.currentLabel);
  });

  // 4. Mount Home Screen, Modal Router & optional WeChat Safe-Area Guide
  const safeAreaOverlay = createSafeAreaOverlay(platform.getSafeAreaInsets());
  safeAreaOverlay.visible = safeAreaDefault;

  const modals = new ModalRouter(catalog, saveStore, audio, {
    toggle: () => {
      safeAreaOverlay.visible = !safeAreaOverlay.visible;
      return safeAreaOverlay.visible;
    },
    isVisible: () => safeAreaOverlay.visible,
  });

  const home = new HomeScreen(catalog, saveStore, atlases, audio, {
    onOpenCampaign: () => modals.openCampaignMap(),
    onOpenWorkshop: () => modals.openWorkshop(),
    onOpenCoop: () => modals.openCoopModal(),
    onOpenEndless: () => modals.openEndlessModal(),
    onOpenSettings: () => modals.openSettingsModal(),
  });

  app.stage.addChild(home.view);
  app.stage.addChild(modals.layer);
  app.stage.addChild(safeAreaOverlay);

  // 5. Optional ?debug=1 live telemetry pill placed cleanly in blank dark walnut gap
  //    (below WeChat capsule y=84 and above the wooden signboard y=205, zero overlap with UI!)
  let debugText: Text | null = null;
  if (debugEnabled) {
    const dbg = new Container();
    dbg.position.set(272, 118);
    const dbgBg = new Graphics();
    dbgBg
      .roundRect(0, 0, 458, 34, 8)
      .fill({ color: 0x140c07, alpha: 0.78 })
      .stroke({ color: 0x5c4824, width: 1.5 });
    dbg.addChild(dbgBg);
    debugText = new Text({
      text: 'FPS -- | 图集 6/9 | 资产库 603',
      style: { fontFamily: CRAFT_FONT, fontSize: 15, fill: 0xa7f3d0 },
    });
    debugText.position.set(12, 8);
    dbg.addChild(debugText);
    app.stage.addChild(dbg);
  }

  // Pause audio cleanly on mobile tab switch / wx.onHide equivalent
  platform.onVisibilityChange((visible) => {
    if (!visible) {
      audio.setAlertDucking(true);
    } else {
      audio.setAlertDucking(false);
    }
  });

  // 6. Main animation tick
  let fpsAccum = 0;
  let fpsFrames = 0;
  app.ticker.add((ticker) => {
    const dtSec = Math.min(0.1, ticker.deltaMS / 1000);
    home.update(dtSec);

    if (debugText) {
      fpsAccum += dtSec;
      fpsFrames += 1;
      if (fpsAccum >= 0.5) {
        const fps = Math.round(fpsFrames / fpsAccum);
        debugText.text = `FPS ${fps} | 图集 ${atlases.getLoadedAtlasNames().length}/9 (${atlases.getLoadedFrameCount()} 帧) | 资产 ${catalog.textures.total_textures}`;
        fpsAccum = 0;
        fpsFrames = 0;
      }
    }
  });

  // Expose read-only diagnostics handle for automated E2E checks
  (window as unknown as Record<string, unknown>)['__BOSS_ONE_WRAP__'] = {
    version: '0.1.0-m0',
    catalogStats: {
      levels: catalog.levels.total_campaign_levels,
      recipes: catalog.recipes.recipes.length,
      upgrades: catalog.upgrades.total_nodes,
      textures: catalog.textures.total_textures,
      loadedAtlases: atlases.getLoadedAtlasNames(),
    },
    getSave: () => saveStore.getState(),
  };

  hideBootDom();
}

bootstrap().catch((err: unknown) => {
  console.error('[BossOneWrap] Bootstrap failed:', err);
  const detail = document.getElementById('boot-detail');
  if (detail) {
    detail.textContent = `启动异常：${err instanceof Error ? err.message : String(err)}`;
  }
});
