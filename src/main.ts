import { Application, Container, Graphics, Text } from 'pixi.js';
import { AudioManager } from '@audio/AudioManager';
import { CloudProfileService } from '@data/cloudSync';
import { loadGameCatalog } from '@data/loader';
import { SaveStore } from '@data/saveStore';
import { WebPlatformAdapter } from '@platform/WebPlatformAdapter';
import { WeChatPlatformAdapter } from '@platform/WeChatPlatformAdapter';
import { AtlasRegistry } from '@render/AtlasRegistry';
import { DESIGN_HEIGHT, DESIGN_WIDTH, ViewportScaler } from '@render/ViewportScaler';
import {
  CRAFT_FONT,
  createSafeAreaOverlay,
  setCraftUiAtlasRegistry,
  setCraftUiTapAudioHook,
} from '@ui/CraftComponents';
import { HomeScreen } from '@ui/HomeScreen';
import { StageScene } from '@ui/StageScene';
import { ModalRouter } from '@ui/SubModals';
import type { StageConfig } from '@sim/StageSimulation';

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
  window.setTimeout(() => {
    splash.style.display = 'none';
    splash.remove();
  }, 340);
}

/**
 * Installs multi-engine iOS Safari / Android Chrome / WeChat WebView guards
 * so long-presses, downward meat-carving swipes, and rapid multi-taps NEVER
 * trigger native text selection, magnifier loupes, context menus, or rubber-band bounce.
 */
function installMobileTouchGuards(host: HTMLElement, canvas: HTMLCanvasElement): void {
  const isTextInput = (target: EventTarget | null): boolean =>
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

  const clearSelection = () => {
    try {
      window.getSelection?.()?.removeAllRanges();
    } catch {
      // ignore
    }
  };

  const blockEvent = (ev: Event) => {
    if (isTextInput(ev.target)) return;
    ev.preventDefault();
    clearSelection();
  };

  document.addEventListener('selectstart', blockEvent, { passive: false });
  document.addEventListener('contextmenu', blockEvent, { passive: false });
  document.addEventListener('dragstart', blockEvent, { passive: false });
  window.addEventListener('gesturestart', blockEvent, { passive: false });
  window.addEventListener('gesturechange', blockEvent, { passive: false });
  window.addEventListener('gestureend', blockEvent, { passive: false });

  // Prevent iOS/Android native touch callout, loupe & double-tap zoom directly on canvas/host
  // while leaving W3C PointerEvents (used natively by PixiJS v8) 100% active.
  for (const el of [host, canvas]) {
    el.addEventListener('touchstart', blockEvent, { passive: false });
    el.addEventListener('touchmove', blockEvent, { passive: false });
    el.addEventListener('pointerdown', clearSelection, { passive: true });
  }
}

async function bootstrap(): Promise<void> {
  const host = document.getElementById('stage-host');
  if (!host) throw new Error('Missing #stage-host mount element');

  const params = new URLSearchParams(window.location.search);
  const debugEnabled = params.get('debug') === '1';
  const safeAreaDefault = params.get('safearea') === '1';

  // 1. Load strongly typed data catalog & persistent save store
  updateBootDom(0.1, '校验 6 份数据表');
  const catalog = loadGameCatalog();
  const platform = WeChatPlatformAdapter.isAvailable()
    ? new WeChatPlatformAdapter()
    : new WebPlatformAdapter();
  const saveStore = new SaveStore(catalog, platform);
  const cloudSync = new CloudProfileService(saveStore, platform);
  void cloudSync.init();

  // Register auto-updating PWA Service Worker (updateViaCache: 'none' ensures new icons & builds take effect!)
  if (
    !WeChatPlatformAdapter.isAvailable() &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator
  ) {
    window.addEventListener('load', () => {
      void navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          void reg.update();
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              void reg.update();
            }
          });
        })
        .catch(() => undefined);
    });
  }

  const audio = new AudioManager(saveStore, platform);
  audio.setBgmTrack('menu');
  setCraftUiTapAudioHook(() => {
    audio.unlockOnGesture();
    cloudSync.requestPersistentStorage();
    audio.playSfx('SFX_UI_CLICK');
  });

  // Unlock WebAudio, start Bazaar BGM & request eviction-exempt persistent browser storage on first gesture
  const unlockAudioOnce = () => {
    audio.unlockOnGesture();
    cloudSync.requestPersistentStorage();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true, capture: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true, capture: true });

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
  installMobileTouchGuards(host, app.canvas);

  const scaler = new ViewportScaler(app, host);
  scaler.start();

  // 3. Load hero stop-motion artwork + all 6 boot PixiJS WebP atlases
  const atlases = new AtlasRegistry(catalog, platform);
  await atlases.loadBootBundle((progress) => {
    updateBootDom(0.15 + progress.ratio * 0.85, progress.currentLabel);
  });
  setCraftUiAtlasRegistry(atlases);

  // 4. Mount Home Screen, Active Stage Layer, Modal Router & optional WeChat Safe-Area Guide
  const safeAreaOverlay = createSafeAreaOverlay(platform.getSafeAreaInsets());
  safeAreaOverlay.visible = safeAreaDefault;

  const sceneHost = new Container();
  let activeStage: StageScene | null = null;

  const returnHome = (openWorkshopAfter = false) => {
    if (activeStage) {
      sceneHost.removeChild(activeStage.view);
      activeStage.destroy();
      activeStage = null;
    }
    home.view.visible = true;
    home.syncDynamicState();
    if (!openWorkshopAfter) {
      home.playEntrance();
    }
    audio.setBgmHighEnergy(false);
    audio.setBgmTrack('menu');
    if (openWorkshopAfter) {
      modals.openWorkshop();
    }
  };

  const launchStage = async (config: StageConfig): Promise<StageScene> => {
    modals.closeCurrent(true);
    if (activeStage) {
      sceneHost.removeChild(activeStage.view);
      activeStage.destroy();
      activeStage = null;
    }

    // Lazy-load Ch2/Ch3/Ch4 chapter atlas on demand while keeping resident atlases <= 6!
    if (config.mode === 'campaign' && config.levelId) {
      const spec = catalog.levelById.get(config.levelId);
      if (spec) {
        await atlases.activateChapterAtlas(spec.theme_textures.atlas);
      }
    } else if (config.mode === 'coop_2p') {
      await atlases.activateChapterAtlas('atlas_ch4_volcano');
    } else {
      await atlases.activateChapterAtlas('atlas_ch1_street');
    }

    home.view.visible = false;
    audio.setBgmHighEnergy(false);
    audio.setBgmTrack('stage');
    const stage = new StageScene(app, catalog, saveStore, atlases, audio, cloudSync, config, {
      onExitToHome: () => returnHome(false),
      onExitToWorkshop: () => returnHome(true),
      onPlayNextLevel: (nextId) => {
        void launchStage({ mode: 'campaign', levelId: nextId });
      },
      onReplay: (cfg) => {
        if (cfg.coopSession) {
          returnHome(false);
          modals.openCoopModal();
          return;
        }
        void launchStage(cfg);
      },
    });
    activeStage = stage;
    sceneHost.addChild(stage.view);
    return stage;
  };

  const modals = new ModalRouter(
    catalog,
    saveStore,
    atlases,
    audio,
    cloudSync,
    {
      toggle: () => {
        safeAreaOverlay.visible = !safeAreaOverlay.visible;
        return safeAreaOverlay.visible;
      },
      isVisible: () => safeAreaOverlay.visible,
    },
    (cfg) => {
      void launchStage(cfg);
    },
  );

  const home = new HomeScreen(catalog, saveStore, atlases, audio, {
    onOpenCampaign: () => modals.openCampaignMap(),
    onOpenWorkshop: () => modals.openWorkshop(),
    onOpenCoop: () => modals.openCoopModal(),
    onOpenEndless: () => modals.openEndlessModal(),
    onOpenSettings: () => modals.openSettingsModal(),
  });

  app.stage.addChild(home.view);
  app.stage.addChild(sceneHost);
  app.stage.addChild(modals.layer);
  app.stage.addChild(safeAreaOverlay);

  // 5. Optional ?debug=1 compact telemetry pill tucked inside top-right WeChat capsule slot
  //    (zero overlap with customer cards or gameplay!)
  let debugText: Text | null = null;
  if (debugEnabled) {
    const dbg = new Container();
    dbg.position.set(554, 22);
    const dbgBg = new Graphics();
    dbgBg
      .roundRect(0, 0, 182, 40, 10)
      .fill({ color: 0x140c07, alpha: 0.78 })
      .stroke({ color: 0x5c4824, width: 1.5 });
    dbg.addChild(dbgBg);
    debugText = new Text({
      text: 'FPS -- · 6/9',
      style: { fontFamily: CRAFT_FONT, fontSize: 15, fill: 0xa7f3d0 },
    });
    debugText.position.set(12, 10);
    dbg.addChild(debugText);
    app.stage.addChild(dbg);
  }

  // Pause audio & stage cleanly on mobile tab switch / wx.onHide equivalent
  platform.onVisibilityChange((visible) => {
    audio.setVisibilityPaused(!visible);
    if (!visible) {
      audio.setAlertDucking(true);
      if (activeStage) activeStage.sim.dispatch({ type: 'SET_PAUSED', paused: true });
    } else {
      audio.setAlertDucking(false);
    }
  });

  // 6. Main animation tick
  let fpsAccum = 0;
  let fpsFrames = 0;
  app.ticker.add((ticker) => {
    const dtSec = Math.min(0.1, ticker.deltaMS / 1000);
    if (activeStage) {
      activeStage.update(dtSec);
    } else {
      home.update(dtSec);
    }
    modals.update(dtSec);

    if (debugText) {
      fpsAccum += dtSec;
      fpsFrames += 1;
      if (fpsAccum >= 0.5) {
        const fps = Math.round(fpsFrames / fpsAccum);
        debugText.text = `FPS ${fps} · 图集${atlases.getLoadedAtlasNames().length}/9`;
        fpsAccum = 0;
        fpsFrames = 0;
      }
    }
  });

  // Expose read-only diagnostics handle for automated E2E checks
  (window as unknown as Record<string, unknown>)['__BOSS_ONE_WRAP__'] = {
    version: '1.0.0-full',
    catalogStats: {
      levels: catalog.levels.total_campaign_levels,
      recipes: catalog.recipes.recipes.length,
      upgrades: catalog.upgrades.total_nodes,
      textures: catalog.textures.total_textures,
      loadedAtlases: atlases.getLoadedAtlasNames(),
    },
    getSave: () => saveStore.getState(),
    getCloudProfile: () => cloudSync.getProfile(),
    getAudioState: () => audio.getDebugState(),
    getStageSnapshot: () => activeStage?.sim.exportNetworkSnapshot() ?? null,
    getActiveSim: () => activeStage?.sim ?? null,
    launchStage: (cfg: StageConfig) => launchStage(cfg),
    previewSettlement: (outcome: import('@sim/types').StageOutcome) =>
      activeStage?.previewSettlement(outcome),
  };

  hideBootDom();

  // Direct 2P Co-op invite link auto-join (`?room=XXXX`)
  const inviteRoomCode = params.get('room')?.trim();
  const qaPreset = params.get('qaPreset');
  const previewMode = params.get('previewSettlement');
  if (inviteRoomCode && /^\d{4}$/.test(inviteRoomCode) && !qaPreset && !previewMode) {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('room');
      window.history.replaceState({}, '', cleanUrl.toString());
    }
    modals.openCoopModal(inviteRoomCode);
  }

  // Optional QA scenario presets for deterministic mobile visual verification (`?qaPreset=...`)
  if (qaPreset === 'pre-shift') {
    await launchStage({ mode: 'campaign', levelId: '1-3', seed: 13, skipPreShift: false });
  } else if (qaPreset === '1-2-fire') {
    const stage = await launchStage({ mode: 'campaign', levelId: '1-2', seed: 100, skipPreShift: true });
    stage.sim.state.countdownTimer = 0;
    for (let i = 0; i < 20; i++) stage.sim.tick(0.1);
    for (const st of stage.sim.state.stations.values()) {
      if (st.type === 'FRYER') {
        st.onFire = true;
        st.state = 'BURNED_ON_FIRE';
        st.item = { kind: 'COOKED_FRIES' };
        st.extinguishProgress = 0.85;
        stage.sim.state.actors.P1.x = Math.min(stage.sim.state.cols - 2, st.x + 1);
        stage.sim.state.actors.P1.y = st.y;
        stage.sim.state.actors.P1.holding = { kind: 'EXTINGUISHER' };
        break;
      }
    }
    stage.sim.state.workbench.stagingSlots[0] = {
      id: 701,
      tortillaLaid: true,
      bitmask: 0x000d,
      freshCount: 2,
      rolled: true,
      rollAnimTimer: 0,
      grilled: true,
      goldenCrisp: true,
      burned: false,
      packaged: true,
    };
  } else if (qaPreset === '1-5-beggar-thief') {
    const stage = await launchStage({ mode: 'campaign', levelId: '1-5', seed: 15, skipPreShift: true });
    stage.sim.state.countdownTimer = 0;
    for (let i = 0; i < 20; i++) stage.sim.tick(0.1);
    stage.sim.state.remainingSec = 8;
    stage.sim.state.customers[0] = {
      slotIndex: 0,
      customerId: 901,
      npcId: 'NPC_CUST_BEGGAR',
      nameCn: '逃单街头乞丐',
      role: 'customer_beggar',
      strictAccuracy: false,
      tipMultiplier: 1,
      phase: 'BEGGAR_FLEEING',
      phaseTimer: 1.8,
      patience: 30,
      maxPatience: 35,
      expression: 'SWEAT',
      items: [],
      pendingGold: 42,
      bonksNeeded: 2,
      bonksDone: 1,
      isSultan: false,
      lateralX: 0.64,
      exitX: 0.95,
      basbousaFed: false,
      patienceFreezeTimer: 0,
    };
    stage.sim.state.thief = {
      active: true,
      hp: 2,
      maxHp: 3,
      stealTimer: 3.8,
      targetCoinId: 910,
      stunTimer: 0,
    };
    stage.sim.state.coinPiles = [
      { id: 910, slotIndex: 1, amount: 42, xRatio: 0.28, age: 1.2 },
      { id: 911, slotIndex: 2, amount: 58, xRatio: 0.68, age: 0.5 },
    ];
  } else if (qaPreset === '2-1-split-trucks') {
    const stage = await launchStage({ mode: 'campaign', levelId: '2-1', seed: 21, skipPreShift: true });
    stage.sim.state.countdownTimer = 0;
    for (let i = 0; i < 20; i++) stage.sim.tick(0.1);
    stage.sim.state.gimmicks.truckTimer = 16.0;
    stage.sim.state.gimmicks.truckSplitActive = true;
    stage.sim.state.gimmicks.truckSplitOffset = 1.0;
    stage.sim.state.actors.P1.holding = { kind: 'CHOPPED_POTATO' };
    stage.sim.tick(0.05);
  } else if (qaPreset === '1-1-live') {
    const stage = await launchStage({ mode: 'campaign', levelId: '1-1', seed: 11, skipPreShift: true });
    stage.sim.state.countdownTimer = 0;
    for (let i = 0; i < 35; i++) stage.sim.tick(0.1);
  } else if (qaPreset === '4-5-full-bench') {
    const stage = await launchStage({ mode: 'campaign', levelId: '4-5', seed: 45, skipPreShift: true });
    stage.sim.state.countdownTimer = 0;
    for (let i = 0; i < 25; i++) stage.sim.tick(0.1);
    stage.sim.state.oldManDuty = 'GRILL_DRINK';
    stage.sim.state.hearthHeat = 82;
    stage.sim.state.workbench.trays.meat = 6;
    stage.sim.state.workbench.trays.pickle = 5;
    stage.sim.state.workbench.trays.fries = 3;
    stage.sim.state.workbench.trays.tomatoOnion = 4;
    stage.sim.state.workbench.trays.cheese = 0;
    stage.sim.state.workbench.freshTrays.meat = 4;
    stage.sim.state.workbench.freshTrays.fries = 2;
    stage.sim.state.workbench.freshTrays.pickle = 0;
    stage.sim.state.workbench.freshTrays.tomatoOnion = 0;
    stage.sim.state.workbench.freshTrays.cheese = 0;
    if (stage.sim.state.customers[0]) {
      stage.sim.state.customers[0].npcId = 'NPC_CUST_CRITIC';
      stage.sim.state.customers[0].nameCn = '美食评委';
    }
    if (stage.sim.state.customers[1]) {
      stage.sim.state.customers[1].npcId = 'NPC_CUST_OFFICE';
      stage.sim.state.customers[1].nameCn = '上班族';
      stage.sim.state.customers[1].expression = 'SWEAT';
    }
    if (stage.sim.state.customers[2]) {
      stage.sim.state.customers[2].npcId = 'NPC_CUST_VIP';
      stage.sim.state.customers[2].nameCn = '贵宾女士';
    }
    for (const st of stage.sim.state.stations.values()) {
      if (st.type === 'FRYER') {
        st.state = 'PROCESSING';
        st.progress = 0.62;
        st.item = { kind: 'CHOPPED_POTATO' };
        st.overcookTimer = 0;
      } else if (st.type === 'GRILL') {
        st.state = 'PROCESSING';
        st.progress = 0.72;
        st.overcookTimer = 0;
        st.item = {
          kind: 'WRAP_ITEM',
          wrap: {
            id: 777,
            tortillaLaid: true,
            bitmask: 0x000d,
            freshCount: 2,
            rolled: true,
            rollAnimTimer: 0,
            grilled: true,
            goldenCrisp: true,
            burned: false,
            packaged: true,
          },
        };
      }
    }
    stage.sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'meat' });
    stage.sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'fries' });
    stage.sim.dispatch({ type: 'WB_TAP_TRAY', tray: 'pickle' });
    stage.sim.dispatch({ type: 'WB_DRIZZLE_SAUCE', tray: 'mayo' });
    stage.sim.tick(0.05);
  }

  // Optional direct settlement preview URL param for automated visual QA (`?previewSettlement=3star|0star`)
  if (previewMode === '3star' || previewMode === '0star') {
    const stage = await launchStage({ mode: 'campaign', levelId: '1-1', skipPreShift: true });
    stage.previewSettlement(
      previewMode === '3star'
        ? {
            finished: true,
            reason: 'TIME_UP',
            score: 580,
            collectedGold: 420,
            forfeitedGold: 0,
            grossRevenue: 310,
            goldenTipBonus: 88,
            bountyGold: 22,
            wastePenaltyGold: 0,
            wasteCount: 0,
            stars: 3,
            servedOrders: 16,
            perfectOrders: 15,
            maxCombo: 9,
            endlessWaveReached: 0,
          }
        : {
            finished: true,
            reason: 'TIME_UP',
            score: 210,
            collectedGold: 165,
            forfeitedGold: 45,
            grossRevenue: 196,
            goldenTipBonus: 32,
            bountyGold: 0,
            wastePenaltyGold: 18,
            wasteCount: 2,
            stars: 0,
            servedOrders: 6,
            perfectOrders: 5,
            maxCombo: 3,
            endlessWaveReached: 0,
          },
    );
  }
}

bootstrap().catch((err: unknown) => {
  console.error('[BossOneWrap] Bootstrap failed:', err);
  const detail = document.getElementById('boot-detail');
  if (detail) {
    detail.textContent = `启动异常：${err instanceof Error ? err.message : String(err)}`;
  }
});
