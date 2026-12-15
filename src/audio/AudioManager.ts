import type { SaveStore } from '@data/saveStore';
import type { HapticKind, PlatformAdapter } from '@platform/PlatformAdapter';
import { SynthSfxBank, type SfxCueId } from './SynthSfxBank';

/**
 * Unified Audio & Haptics controller with -4dB alert ducking support.
 */
export class AudioManager {
  private readonly saveStore: SaveStore;
  private readonly platform: PlatformAdapter;
  private readonly synth = new SynthSfxBank();
  private ducked = false;

  constructor(saveStore: SaveStore, platform: PlatformAdapter) {
    this.saveStore = saveStore;
    this.platform = platform;
    this.syncSettings();
    this.saveStore.subscribe(() => this.syncSettings());
  }

  private syncSettings(): void {
    const { sfx_volume } = this.saveStore.getState().settings;
    this.synth.setVolume(sfx_volume);
  }

  public unlockOnGesture(): void {
    this.synth.unlock();
  }

  public setAlertDucking(active: boolean): void {
    this.ducked = active;
  }

  public isDucked(): boolean {
    return this.ducked;
  }

  public playSfx(cue: SfxCueId, comboLevel = 1): void {
    if (this.saveStore.getState().settings.sfx_volume <= 0.001) return;
    this.synth.play(cue, comboLevel);
  }

  public pulseHaptic(kind: HapticKind): void {
    if (!this.saveStore.getState().settings.haptics_enabled) return;
    this.platform.vibrate(kind);
  }
}
