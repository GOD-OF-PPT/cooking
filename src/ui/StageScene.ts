import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import type { AudioManager } from '@audio/AudioManager';
import type { SfxCueId } from '@audio/SynthSfxBank';
import type { GameCatalog } from '@data/loader';
import type { SaveStore } from '@data/saveStore';
import type { AtlasRegistry } from '@render/AtlasRegistry';
import { DioramaKitchenView } from '@render/DioramaKitchenView';
import { gridToScreen } from '@render/StaticStageBaker';
import { UpperStreetView } from '@render/UpperStreetView';
import { VfxLayerView } from '@render/VfxLayerView';
import { DESIGN_WIDTH } from '@render/ViewportScaler';
import { WorkbenchView } from '@render/WorkbenchView';
import { StageSimulation, type StageConfig } from '@sim/StageSimulation';
import { computeActiveWorkbenchScope, type SideServeKind } from '@sim/WorkbenchVisibility';
import type { StageOutcome } from '@sim/types';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftButton,
  createCraftModal,
  drawDashedRect,
} from './CraftComponents';
import { drawCraftIcon } from './CraftIcons';

export interface StageSceneCallbacks {
  onExitToHome: () => void;
  onExitToWorkshop: () => void;
  onPlayNextLevel: (nextLevelId: string) => void;
  onReplay: (config: StageConfig) => void;
}

type DragPayload =
  | { kind: 'wrap'; source: 'active' | 'staging0' | 'staging1' }
  | { kind: 'side'; side: SideServeKind };

const DRAG_SPRITE_MAP: Record<SideServeKind, string> = {
  fries: 'food_fries',
  orange_juice: 'food_orange_juice',
  cola: 'food_cola',
  kibbeh: 'food_kibbeh',
  basbousa: 'food_basbousa',
  soup: 'st_soup_pot',
};

/**
 * Complete Zero-Plastic, Zero-Emoji 3-Zone Playable Battle Scene for 《老板来一卷》.
 */
export class StageScene {
  public readonly view = new Container();
  public readonly sim: StageSimulation;

  private readonly catalog: GameCatalog;
  private readonly saveStore: SaveStore;
  private readonly atlases: AtlasRegistry;
  private readonly audio: AudioManager;
  private readonly config: StageConfig;
  private readonly callbacks: StageSceneCallbacks;

  private readonly upperView: UpperStreetView;
  private readonly dioramaView: DioramaKitchenView;
  private readonly workbenchView: WorkbenchView;
  private readonly vfxView: VfxLayerView;

  private readonly hudLayer = new Container();
  private readonly controlsOverlay = new Container();
  private readonly tutorialBanner = new Container();
  private readonly dragGhostLayer = new Container();
  private readonly modalLayer = new Container();

  private scoreText!: Text;
  private timerText!: Text;
  private comboText!: Text;
  private modeToggleLabel!: Text;
  private modeToggleIcon!: Graphics;
  private tutorialText!: Text;
  private swapChefBtn!: Container;
  private joystickLayer!: Container;

  private activeDrag: DragPayload | null = null;
  private dragGhostSprite: Sprite | null = null;
  private anyAlertActive = false;
  private settled = false;
  private readonly keysDown = new Set<string>();
  private readonly handleKeyDown: (e: KeyboardEvent) => void;
  private readonly handleKeyUp: (e: KeyboardEvent) => void;

  constructor(
    app: Application,
    catalog: GameCatalog,
    saveStore: SaveStore,
    atlases: AtlasRegistry,
    audio: AudioManager,
    config: StageConfig,
    callbacks: StageSceneCallbacks,
  ) {
    this.catalog = catalog;
    this.saveStore = saveStore;
    this.atlases = atlases;
    this.audio = audio;
    this.config = config;
    this.callbacks = callbacks;

    this.sim = new StageSimulation(catalog, saveStore.getState(), config);

    this.upperView = new UpperStreetView(catalog, atlases, {
      onTapCustomerSlot: (slotIdx) => this.handleQuickTapCustomer(slotIdx),
      onBonkBeggar: (slotIdx) => this.sim.dispatch({ type: 'UPPER_BONK_BEGGAR', customerSlot: slotIdx }),
      onSwipeCoins: (coinId) => this.sim.dispatch({ type: 'UPPER_SWIPE_COINS', coinId }),
      onWhackThief: () => this.sim.dispatch({ type: 'UPPER_WHACK_THIEF' }),
    });

    const hasTruckSplit = Boolean(
      this.sim.levelSpec?.gimmicks.some((g) => g.id === 'GIM_TRUCK_SPLIT'),
    );

    this.dioramaView = new DioramaKitchenView(
      app,
      atlases,
      this.sim.state,
      this.sim.asciiMap,
      this.sim.levelSpec?.theme_textures ?? null,
      hasTruckSplit,
      {
        onTapTile: (gx, gy) => this.sim.dispatch({ type: 'TAP_TILE', x: gx, y: gy }),
        onDoubleTapDash: (gx, gy) => {
          const actor = this.sim.state.actors[this.sim.state.activeControlledId];
          this.sim.dispatch({
            type: 'DOUBLE_TAP_DASH',
            dirX: gx - actor.x,
            dirY: gy - actor.y,
          });
        },
        onThrowRaw: (gx, gy) =>
          this.sim.dispatch({ type: 'THROW_RAW', targetX: gx, targetY: gy }),
      },
    );

    const wbScope = computeActiveWorkbenchScope(
      catalog,
      this.sim.unlockedRecipes,
      this.sim.mods,
    );

    this.workbenchView = new WorkbenchView(atlases, wbScope, {
      onTapTray: (tray) => this.sim.dispatch({ type: 'WB_TAP_TRAY', tray }),
      onSwipeRoll: () => this.sim.dispatch({ type: 'WB_SWIPE_ROLL' }),
      onSendToGrill: (slotIndex) =>
        this.sim.dispatch({ type: 'WB_SEND_WRAP_TO_GRILL', slotIndex }),
      onFeedToOldMan: (slotIndex) =>
        this.sim.dispatch({ type: 'WB_FEED_WRAP_TO_OLDMAN', slotIndex }),
      onDragStartItem: (payload, gx, gy) => this.beginDrag(payload, gx, gy),
    });

    this.vfxView = new VfxLayerView();

    this.view.addChild(
      this.dioramaView.view,
      this.upperView.view,
      this.workbenchView.view,
      this.vfxView.view,
      this.controlsOverlay,
      this.hudLayer,
      this.tutorialBanner,
      this.dragGhostLayer,
      this.modalLayer,
    );

    this.buildTopHud();
    this.buildControlsOverlay();
    this.buildTutorialBanner();
    this.bindGlobalDrag();

    this.handleKeyDown = (e: KeyboardEvent) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(
          e.code,
        )
      ) {
        this.keysDown.add(e.code);
      } else if (e.code === 'Space' || e.code === 'Enter') {
        this.sim.dispatch({ type: 'ACTION_BUTTON' });
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        const actor = this.sim.state.actors[this.sim.state.activeControlledId];
        const dir =
          actor.facing === 'E'
            ? [1, 0]
            : actor.facing === 'W'
              ? [-1, 0]
              : actor.facing === 'N'
                ? [0, -1]
                : [0, 1];
        this.sim.dispatch({ type: 'DOUBLE_TAP_DASH', dirX: dir[0]!, dirY: dir[1]! });
      }
    };
    this.handleKeyUp = (e: KeyboardEvent) => {
      this.keysDown.delete(e.code);
      if (this.keysDown.size === 0) {
        this.sim.dispatch({ type: 'JOYSTICK_MOVE', dx: 0, dy: 0 });
      }
    };
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private buildIconPatchButton(
    x: number,
    y: number,
    w: number,
    h: number,
    variant: 'linen' | 'cork',
    iconKind: 'pause' | 'book',
    onTap: () => void,
  ): Container {
    const root = new Container();
    root.position.set(x, y);
    const fill = variant === 'cork' ? CRAFT_PALETTE.cork : CRAFT_PALETTE.linen;
    const bg = new Graphics();
    bg.roundRect(0, 0, w, h, 10)
      .fill({ color: fill })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.5 });
    drawDashedRect(bg, 5, 5, w - 10, h - 10, CRAFT_PALETTE.stitchRed, 5, 4, 1.3);
    drawCraftIcon(bg, iconKind, w / 2, h / 2, 26, CRAFT_PALETTE.espresso);
    root.addChild(bg);
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.on('pointertap', onTap);
    return root;
  }

  private buildTopHud(): void {
    const bar = new Graphics();
    bar.rect(0, 0, DESIGN_WIDTH, 110).fill({ color: CRAFT_PALETTE.walnutMid });
    bar.moveTo(0, 110).lineTo(DESIGN_WIDTH, 110).stroke({ color: CRAFT_PALETTE.espresso, width: 2.5 });
    this.hudLayer.addChild(bar);

    // Zero-emoji hand-inked craft HUD controls (strictly left of WeChat top-right capsule!)
    this.hudLayer.addChild(
      this.buildIconPatchButton(14, 24, 56, 54, 'linen', 'pause', () => this.openPauseAndRecipes()),
    );
    this.hudLayer.addChild(
      this.buildIconPatchButton(78, 24, 56, 54, 'cork', 'book', () => this.openPauseAndRecipes()),
    );

    const modeBtn = new Container();
    modeBtn.position.set(142, 24);
    const mBg = new Graphics();
    mBg
      .roundRect(0, 0, 82, 54, 10)
      .fill({ color: CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.5 });
    drawDashedRect(mBg, 5, 5, 72, 44, CRAFT_PALETTE.stitchRed, 5, 4, 1.2);
    this.modeToggleIcon = new Graphics();
    drawCraftIcon(
      this.modeToggleIcon,
      this.sim.state.controlMode === 'tap_to_move' ? 'tap' : 'stick',
      22,
      27,
      20,
      CRAFT_PALETTE.espresso,
    );
    this.modeToggleLabel = new Text({
      text: this.sim.state.controlMode === 'tap_to_move' ? '点走' : '摇杆',
      style: { fontFamily: CRAFT_FONT, fontSize: 16, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
    });
    this.modeToggleLabel.anchor.set(0, 0.5);
    this.modeToggleLabel.position.set(36, 27);
    modeBtn.addChild(mBg, this.modeToggleIcon, this.modeToggleLabel);
    modeBtn.eventMode = 'static';
    modeBtn.cursor = 'pointer';
    modeBtn.on('pointertap', () => {
      const next =
        this.sim.state.controlMode === 'tap_to_move' ? 'virtual_joystick' : 'tap_to_move';
      this.sim.dispatch({ type: 'SET_CONTROL_MODE', mode: next });
      this.saveStore.updateSettings({ control_mode: next });
      this.modeToggleLabel.text = next === 'tap_to_move' ? '点走' : '摇杆';
      this.modeToggleIcon.clear();
      drawCraftIcon(
        this.modeToggleIcon,
        next === 'tap_to_move' ? 'tap' : 'stick',
        22,
        27,
        20,
        CRAFT_PALETTE.espresso,
      );
      this.joystickLayer.visible = next === 'virtual_joystick';
      this.audio.playSfx('SFX_UI_TOGGLE');
    });
    this.hudLayer.addChild(modeBtn);

    // Stitched kraft score/clock plaque (X: 232..538)
    const infoCard = new Graphics();
    infoCard
      .roundRect(232, 18, 306, 72, 10)
      .fill({ color: CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.5 });
    drawDashedRect(infoCard, 237, 23, 296, 62, CRAFT_PALETTE.stitchRed, 6, 4, 1.2);
    drawCraftIcon(infoCard, 'coin', 256, 36, 20, CRAFT_PALETTE.espresso);
    drawCraftIcon(infoCard, 'clock', 256, 68, 19, CRAFT_PALETTE.terracottaDark);
    this.hudLayer.addChild(infoCard);

    this.scoreText = new Text({
      text: '0  ·  目标 300',
      style: { fontFamily: CRAFT_FONT, fontSize: 19, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
    });
    this.scoreText.position.set(272, 24);
    this.hudLayer.addChild(this.scoreText);

    this.timerText = new Text({
      text: '02:30',
      style: { fontFamily: CRAFT_FONT, fontSize: 19, fontWeight: '900', fill: CRAFT_PALETTE.terracottaDark },
    });
    this.timerText.position.set(272, 56);
    this.hudLayer.addChild(this.timerText);

    this.comboText = new Text({
      text: '',
      style: { fontFamily: CRAFT_FONT, fontSize: 18, fontWeight: '900', fill: 0xb45309 },
    });
    this.comboText.position.set(418, 56);
    this.hudLayer.addChild(this.comboText);
  }

  private buildControlsOverlay(): void {
    this.swapChefBtn = createCraftButton({
      label: '切人',
      width: 88,
      height: 48,
      variant: 'cork',
      fontSize: 18,
      onTap: () => this.sim.dispatch({ type: 'SWAP_CONTROLLED_ACTOR' }),
    });
    this.swapChefBtn.position.set(648, 374);
    this.swapChefBtn.visible =
      this.sim.state.mode === 'campaign' && this.sim.state.actors.AI_OR_P2.x >= 0;
    this.controlsOverlay.addChild(this.swapChefBtn);

    this.joystickLayer = new Container();
    this.joystickLayer.visible = this.sim.state.controlMode === 'virtual_joystick';

    const stickBase = new Graphics();
    stickBase
      .circle(96, 845, 58)
      .fill({ color: CRAFT_PALETTE.linen, alpha: 0.35 })
      .stroke({ color: CRAFT_PALETTE.linenLight, width: 3, alpha: 0.7 });
    const stickKnob = new Graphics();
    stickKnob.circle(0, 0, 26).fill({ color: CRAFT_PALETTE.terracotta, alpha: 0.88 });
    stickKnob.position.set(96, 845);

    stickBase.eventMode = 'static';
    let sticking = false;
    stickBase.on('pointerdown', (ev) => {
      sticking = true;
      this.updateJoystick(ev.global.x, ev.global.y, stickKnob);
    });
    stickBase.on('globalpointermove', (ev) => {
      if (!sticking) return;
      this.updateJoystick(ev.global.x, ev.global.y, stickKnob);
    });
    const endStick = () => {
      if (!sticking) return;
      sticking = false;
      stickKnob.position.set(96, 845);
      this.sim.dispatch({ type: 'JOYSTICK_MOVE', dx: 0, dy: 0 });
    };
    stickBase.on('pointerup', endStick);
    stickBase.on('pointerupoutside', endStick);

    const actionBtn = createCraftButton({
      label: '交互',
      width: 92,
      height: 60,
      variant: 'terracotta',
      fontSize: 20,
      onTap: () => this.sim.dispatch({ type: 'ACTION_BUTTON' }),
    });
    actionBtn.position.set(642, 814);

    this.joystickLayer.addChild(stickBase, stickKnob, actionBtn);
    this.controlsOverlay.addChild(this.joystickLayer);
  }

  private updateJoystick(gx: number, gy: number, knob: Graphics): void {
    const local = this.view.toLocal({ x: gx, y: gy });
    const dx = local.x - 96;
    const dy = local.y - 845;
    const dist = Math.hypot(dx, dy);
    const maxR = 46;
    const clamped = Math.min(dist, maxR);
    const nx = dist > 0.01 ? dx / dist : 0;
    const ny = dist > 0.01 ? dy / dist : 0;
    knob.position.set(96 + nx * clamped, 845 + ny * clamped);
    this.sim.dispatch({ type: 'JOYSTICK_MOVE', dx: nx, dy: ny });
  }

  private buildTutorialBanner(): void {
    this.tutorialBanner.position.set(16, 892);
    this.tutorialBanner.eventMode = 'none';
    const bg = new Graphics();
    bg.roundRect(0, 0, 718, 42, 10)
      .fill({ color: 0x231710, alpha: 0.9 })
      .stroke({ color: CRAFT_PALETTE.kraft, width: 2 });
    this.tutorialText = new Text({
      text: '',
      style: { fontFamily: CRAFT_FONT, fontSize: 17, fontWeight: '800', fill: CRAFT_PALETTE.linenLight },
    });
    this.tutorialText.anchor.set(0.5);
    this.tutorialText.position.set(359, 21);
    this.tutorialBanner.addChild(bg, this.tutorialText);
    this.tutorialBanner.visible = false;
  }

  private beginDrag(payload: DragPayload, globalX: number, globalY: number): void {
    this.activeDrag = payload;
    this.dragGhostLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const key = payload.kind === 'wrap' ? 'food_wrap_sleeved' : DRAG_SPRITE_MAP[payload.side];
    const tex = this.atlases.getCraftSprite(key);
    if (!tex) return;

    const ghost = new Sprite(tex);
    ghost.anchor.set(0.5);
    ghost.width = 76;
    ghost.height = 76;
    const local = this.view.toLocal({ x: globalX, y: globalY });
    ghost.position.set(local.x, local.y - 48);
    this.dragGhostSprite = ghost;
    this.dragGhostLayer.addChild(ghost);
  }

  private bindGlobalDrag(): void {
    this.view.eventMode = 'static';
    this.view.on('globalpointermove', (ev) => {
      if (!this.activeDrag || !this.dragGhostSprite) return;
      const local = this.view.toLocal(ev.global);
      this.dragGhostSprite.position.set(local.x, local.y - 48);
      const slot = this.upperView.findSlotAtScreenPos(
        this.sim.state.customers.length,
        local.x,
        local.y - 48,
      );
      this.upperView.setMagnetHighlight(slot, this.sim.state.customers.length);
    });

    const endDrag = (ev: { global: { x: number; y: number } }) => {
      if (!this.activeDrag) return;
      const payload = this.activeDrag;
      this.activeDrag = null;
      this.dragGhostLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.dragGhostSprite = null;
      this.upperView.setMagnetHighlight(null, this.sim.state.customers.length);

      const local = this.view.toLocal(ev.global);
      const dropY = local.y - 48;
      if (dropY < 410) {
        const slot = this.upperView.findSlotAtScreenPos(
          this.sim.state.customers.length,
          local.x,
          Math.max(150, dropY),
        );
        if (slot !== null) {
          if (payload.kind === 'wrap') {
            this.sim.dispatch({
              type: 'WB_SERVE_WRAP',
              customerSlot: slot,
              wrapSource: payload.source,
            });
          } else {
            this.sim.dispatch({
              type: 'WB_SERVE_SIDE',
              customerSlot: slot,
              side: payload.side,
            });
          }
        }
      }
    };

    this.view.on('pointerup', endDrag);
    this.view.on('pointerupoutside', endDrag);
  }

  private handleQuickTapCustomer(slotIndex: number): void {
    const wb = this.sim.state.workbench;
    if (wb.activeWrap?.rolled && !wb.activeWrap.burned) {
      this.sim.dispatch({
        type: 'WB_SERVE_WRAP',
        customerSlot: slotIndex,
        wrapSource: 'active',
      });
      return;
    }
    if (wb.stagingSlots[0] && !wb.stagingSlots[0].burned) {
      this.sim.dispatch({
        type: 'WB_SERVE_WRAP',
        customerSlot: slotIndex,
        wrapSource: 'staging0',
      });
      return;
    }
    if (wb.stagingSlots[1] && !wb.stagingSlots[1].burned) {
      this.sim.dispatch({
        type: 'WB_SERVE_WRAP',
        customerSlot: slotIndex,
        wrapSource: 'staging1',
      });
    }
  }

  public update(dt: number): void {
    if (this.keysDown.size > 0) {
      let dx = 0;
      let dy = 0;
      if (this.keysDown.has('ArrowLeft') || this.keysDown.has('KeyA')) dx -= 1;
      if (this.keysDown.has('ArrowRight') || this.keysDown.has('KeyD')) dx += 1;
      if (this.keysDown.has('ArrowUp') || this.keysDown.has('KeyW')) dy -= 1;
      if (this.keysDown.has('ArrowDown') || this.keysDown.has('KeyS')) dy += 1;
      if (dx !== 0 || dy !== 0) {
        this.sim.dispatch({ type: 'JOYSTICK_MOVE', dx, dy });
      }
    }

    this.sim.tick(dt);
    const events = this.sim.drainEvents();

    for (const ev of events) {
      switch (ev.type) {
        case 'SFX':
          this.audio.playSfx(ev.cue as SfxCueId, ev.combo ?? 1);
          break;
        case 'HAPTIC':
          this.audio.pulseHaptic(ev.kind);
          break;
        case 'FLOATING_TEXT': {
          let sx = ev.x;
          let sy = ev.y;
          if (ev.zone === 'middle') {
            const scr = gridToScreen(this.dioramaView.proj, ev.x, ev.y);
            sx = scr.x;
            sy = scr.y - 36;
          }
          this.vfxView.spawnFloatingText(sx, sy, ev.text, ev.color);
          break;
        }
        case 'EMPTY_TRAY_HINT':
          this.workbenchView.flashEmptyTray(ev.tray);
          this.dioramaView.flashSourceHint(ev.sourceType);
          this.vfxView.spawnFloatingText(375, 916, '料槽空了！点中区高亮工位补货', 0xfca5a5);
          break;
        case 'DELIVERY_REJECTED':
          this.vfxView.spawnFloatingText(110 + ev.customerSlot * 175, 220, ev.reason, 0xfca5a5);
          break;
        case 'ALERT_STATE':
          this.anyAlertActive = ev.anyOvercookOrFire;
          this.audio.setAlertDucking(ev.anyOvercookOrFire);
          break;
        case 'STAGE_FINISHED':
          if (!this.settled) {
            this.settled = true;
            this.openSettlementModal(ev.outcome);
          }
          break;
      }
    }

    const st = this.sim.state;
    const starTarget = this.sim.levelSpec?.stars.star1 ?? 300;
    this.scoreText.text =
      st.mode === 'endless'
        ? `${st.score}  ·  口碑 ${st.endlessHearts}/${st.endlessMaxHearts}`
        : `${st.score}  ·  目标 ${starTarget}`;

    const mins = Math.floor(st.remainingSec / 60);
    const secs = Math.floor(st.remainingSec % 60);
    this.timerText.text =
      st.mode === 'endless'
        ? `第 ${st.endlessWave} 波`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    this.comboText.text = st.combo >= 2 ? `连击 x${st.combo}` : '';

    if (st.activeTutorial) {
      this.tutorialBanner.visible = true;
      this.tutorialText.text = st.activeTutorial.text;
    } else {
      this.tutorialBanner.visible = false;
    }

    this.upperView.sync(st);
    this.dioramaView.sync(st, dt);
    this.workbenchView.sync(st, dt);
    this.vfxView.update(st, this.anyAlertActive, dt);
  }

  private openPauseAndRecipes(): void {
    this.sim.dispatch({ type: 'SET_PAUSED', paused: true });
    this.modalLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const shell = createCraftModal({
      title: `暂停 · ${this.sim.state.levelId} 菜谱速查`,
      subtitle: '局内倒计时已冻结，合上后立即恢复营业',
      width: 650,
      height: 820,
      onClose: () => {
        this.modalLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
        this.sim.dispatch({ type: 'SET_PAUSED', paused: false });
      },
    });

    const recipes = this.sim.unlockedRecipes
      .map((id) => this.catalog.recipeById.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));

    const lines = recipes
      .map(
        (r) =>
          `• ${r.name_cn}（${r.base_price}币）：${
            r.ingredients
              ?.map((i) => this.catalog.ingredientById.get(i)?.name_cn ?? i)
              .join(' + ') ?? '动态定制修饰'
          }${r.requires_grill ? ' + 压烤G' : ''}`,
      )
      .join('\n');

    const body = new Text({
      text: lines,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 17,
        lineHeight: 28,
        fill: CRAFT_PALETTE.espresso,
        wordWrap: true,
        wordWrapWidth: 576,
        breakWords: true,
      },
    });
    body.position.set(0, 8);
    shell.content.addChild(body);

    const resumeBtn = createCraftButton({
      label: '继续营业',
      width: 578,
      height: 64,
      variant: 'terracotta',
      fontSize: 22,
      onTap: () => {
        this.modalLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
        this.sim.dispatch({ type: 'SET_PAUSED', paused: false });
      },
    });
    resumeBtn.position.set(0, 466);
    shell.content.addChild(resumeBtn);

    const replayBtn = createCraftButton({
      label: '重开本关',
      width: 280,
      height: 58,
      variant: 'linen',
      fontSize: 20,
      onTap: () => this.callbacks.onReplay(this.config),
    });
    replayBtn.position.set(0, 546);
    shell.content.addChild(replayBtn);

    const exitBtn = createCraftButton({
      label: '返回烤肉摊',
      width: 280,
      height: 58,
      variant: 'cork',
      fontSize: 20,
      onTap: () => this.callbacks.onExitToHome(),
    });
    exitBtn.position.set(298, 546);
    shell.content.addChild(exitBtn);

    this.modalLayer.addChild(shell.overlay);
  }

  private openSettlementModal(outcome: StageOutcome): void {
    this.modalLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    let bonusGold = 0;
    if (this.sim.state.mode === 'campaign' && this.sim.levelSpec) {
      const res = this.saveStore.recordStageResult(
        this.sim.levelSpec.id,
        outcome.score,
        outcome.collectedGold,
      );
      bonusGold = res.bonusGold;
    } else {
      this.saveStore.addGold(outcome.collectedGold);
    }

    const starStr = `${'★'.repeat(outcome.stars)}${'☆'.repeat(3 - outcome.stars)}`;
    const shell = createCraftModal({
      title: outcome.stars >= 1 || this.sim.state.mode === 'endless' ? `打烊结算 · ${starStr}` : '打烊结算 · 再接再厉',
      subtitle: `${this.sim.state.levelId}《${this.sim.state.title}》`,
      width: 650,
      height: 760,
      onClose: () => this.callbacks.onExitToHome(),
    });

    const summary = new Text({
      text:
        `本局总分：${outcome.score} 分\n` +
        `实收金币：+${outcome.collectedGold} 币${bonusGold > 0 ? `（含首通/三星宝箱 +${bonusGold} 币！）` : ''}\n` +
        `完成订单：${outcome.servedOrders} 单（完美 ${outcome.perfectOrders} 单 · 最高连击 x${outcome.maxCombo}）\n` +
        (outcome.forfeitedGold > 0
          ? `\n柜台漏收作废：${outcome.forfeitedGold} 金币（下次打烊前记得横划收钱哦！）`
          : '\n柜台金币全部收齐，一分未漏！'),
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 20,
        lineHeight: 34,
        fill: CRAFT_PALETTE.espresso,
        wordWrap: true,
        wordWrapWidth: 576,
        breakWords: true,
      },
    });
    summary.position.set(0, 14);
    shell.content.addChild(summary);

    const levels = this.catalog.levels.campaign_levels;
    const curIdx = levels.findIndex((l) => l.id === this.sim.state.levelId);
    const nextLvl = curIdx >= 0 ? levels[curIdx + 1] : undefined;

    if (nextLvl && outcome.stars >= 1) {
      const nextBtn = createCraftButton({
        label: `挑战下一关 ${nextLvl.id}`,
        width: 578,
        height: 68,
        variant: 'terracotta',
        fontSize: 23,
        onTap: () => this.callbacks.onPlayNextLevel(nextLvl.id),
      });
      nextBtn.position.set(0, 392);
      shell.content.addChild(nextBtn);
    }

    const shopBtn = createCraftButton({
      label: '升级工坊',
      width: 280,
      height: 60,
      variant: 'sage',
      fontSize: 20,
      onTap: () => this.callbacks.onExitToWorkshop(),
    });
    shopBtn.position.set(0, 476);
    shell.content.addChild(shopBtn);

    const replayBtn = createCraftButton({
      label: '再玩一次',
      width: 280,
      height: 60,
      variant: 'linen',
      fontSize: 20,
      onTap: () => this.callbacks.onReplay(this.config),
    });
    replayBtn.position.set(298, 476);
    shell.content.addChild(replayBtn);

    this.modalLayer.addChild(shell.overlay);
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.audio.setAlertDucking(false);
    this.dioramaView.destroy();
    this.view.destroy({ children: true });
  }
}
