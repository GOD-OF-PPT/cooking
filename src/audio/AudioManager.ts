import type { SaveStore } from '@data/saveStore';
import type { HapticKind, PlatformAdapter } from '@platform/PlatformAdapter';
import { BgmSequencer, type BgmTrackId } from './BgmSequencer';
import { SynthSfxBank, type SfxCueId } from './SynthSfxBank';

const CLICK_DEDUPE_CUES: ReadonlySet<SfxCueId> = new Set([
  'SFX_UI_CLICK',
  'SFX_UI_PATCH_TAP',
  'SFX_UI_TOGGLE',
]);

/**
 * Unified Audio (Procedural Acoustic BGM + Tactile Craft SFX) & Haptics controller
 * with smooth -5dB alert/pause ducking and automatic first-gesture WebAudio unlock.
 */
export class AudioManager {
  private readonly saveStore: SaveStore;
  private readonly platform: PlatformAdapter;
  private readonly synth = new SynthSfxBank();
  private readonly bgm: BgmSequencer;
  private ducked = false;
  private lastUiClickAtMs = 0;

  constructor(saveStore: SaveStore, platform: PlatformAdapter) {
    this.saveStore = saveStore;
    this.platform = platform;
    this.bgm = new BgmSequencer(() => this.synth.getContext());
    this.syncSettings();
    this.saveStore.subscribe(() => this.syncSettings());
  }

  private syncSettings(): void {
    const { sfx_volume, bgm_volume } = this.saveStore.getState().settings;
    this.synth.setVolume(sfx_volume);
    this.bgm.setVolume(bgm_volume);
  }

  public unlockOnGesture(): void {
    this.synth.unlock();
    const ctx = this.synth.getContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        this.bgm.wake();
      });
    } else {
      this.bgm.wake();
    }
  }

  public setBgmTrack(track: BgmTrackId): void {
    this.bgm.setTrack(track);
  }

  public setBgmHighEnergy(active: boolean): void {
    this.bgm.setHighEnergy(active);
  }

  public setBgmSpeedMultiplier(mult: number): void {
    this.bgm.setSpeedMultiplier(mult);
  }

  public setVisibilityPaused(paused: boolean): void {
    this.bgm.setSuspended(paused);
    const ctx = this.synth.getContext();
    if (!ctx) return;
    if (paused && ctx.state === 'running') {
      void ctx.suspend();
    } else if (!paused && ctx.state === 'suspended') {
      void ctx.resume().then(() => this.bgm.wake());
    }
  }

  public setAlertDucking(active: boolean): void {
    this.ducked = active;
    this.bgm.setDucked(active);
  }

  public isDucked(): boolean {
    return this.ducked;
  }

  public playSfx(cue: SfxCueId, comboLevel = 1): void {
    if (this.saveStore.getState().settings.sfx_volume <= 0.001) return;
    if (CLICK_DEDUPE_CUES.has(cue)) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowMs - this.lastUiClickAtMs < 24) return;
      this.lastUiClickAtMs = nowMs;
    }
    this.synth.play(cue, comboLevel);
    this.bgm.wake();
  }

  public pulseHaptic(kind: HapticKind): void {
    if (!this.saveStore.getState().settings.haptics_enabled) return;
    this.platform.vibrate(kind);
  }

  public getDebugState(): {
    contextState: string;
    bgmTrack: BgmTrackId;
    bgmRunning: boolean;
    bgmVolume: number;
    sfxVolume: number;
    ducked: boolean;
  } {
    const s = this.saveStore.getState().settings;
    return {
      contextState: this.synth.getContext()?.state ?? 'uninitialized',
      bgmTrack: this.bgm.getTrack(),
      bgmRunning: this.bgm.isRunning(),
      bgmVolume: s.bgm_volume,
      sfxVolume: s.sfx_volume,
      ducked: this.ducked,
    };
  }
}
