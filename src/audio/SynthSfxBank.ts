export type SfxCueId =
  | 'SFX_UI_CLICK'
  | 'SFX_UI_PATCH_TAP'
  | 'SFX_UI_MODAL_OPEN'
  | 'SFX_UI_MODAL_CLOSE'
  | 'SFX_UI_TOGGLE'
  | 'SFX_UI_LOCKED'
  | 'SFX_KNIFE_SHAVE'
  | 'SFX_CHOP_WOOD'
  | 'SFX_TORTILLA_SLAP'
  | 'SFX_SAUCE_SQUIRT'
  | 'SFX_WRAP_ROLL_SWOOSH'
  | 'SFX_PAPER_SLEEVE_SNAP'
  | 'SFX_THROW_WHOOSH'
  | 'SFX_DASH_ZIP'
  | 'SFX_OVERCOOK_BEEP'
  | 'SFX_SERVE_COMBO'
  | 'SFX_COIN_SWEEP'
  | 'SFX_BONK_COMIC'
  | 'SFX_BASBOUSA_HEAL'
  | 'SFX_SHUTTER_CLOSE'
  | 'SFX_FRY_SIZZLE'
  | 'SFX_GRILL_PRESS'
  | 'SFX_OLDMAN_MUNCH'
  | 'SFX_SINK_WASH'
  | 'SFX_FOAM_EXTINGUISH'
  | 'SFX_FIRE_ROAR'
  | 'SFX_GIMMICK_WARN';

const COMBO_NOTES_HZ = [523.25, 587.33, 659.25, 783.99]; // C5 -> D5 -> E5 -> G5

/**
 * Zero-dependency WebAudio procedural SFX synthesizer implementing warm tactile craft sounds
 * and all gameplay audio cues for 《老板来一卷》.
 */
export class SynthSfxBank {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private targetVolume = 0.85;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.targetVolume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public setVolume(volume: number): void {
    this.targetVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.targetVolume, this.ctx.currentTime, 0.02);
    }
  }

  public play(cue: SfxCueId, comboLevel = 1): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.targetVolume <= 0.001) return;

    const now = this.ctx.currentTime;
    switch (cue) {
      case 'SFX_UI_CLICK':
        // Crisp warm balsa-wood & brass button click (42ms, pleasant and non-fatiguing)
        this.tone(now, 'triangle', 620, 320, 0.042, 0.24);
        this.tone(now, 'sine', 1180, 740, 0.024, 0.11);
        this.noiseBurst(now, 0.018, 2200, 0.06);
        break;
      case 'SFX_UI_PATCH_TAP':
        // Soft damped wooden/felt patch thump + crisp click top
        this.tone(now, 'triangle', 260, 140, 0.068, 0.3);
        this.tone(now, 'sine', 780, 480, 0.028, 0.09);
        this.noiseBurst(now, 0.026, 1100, 0.08);
        break;
      case 'SFX_UI_MODAL_OPEN':
        this.tone(now, 'triangle', 293.66, 440, 0.1, 0.2);
        this.tone(now + 0.05, 'sine', 440, 587.33, 0.12, 0.17);
        break;
      case 'SFX_UI_MODAL_CLOSE':
        this.tone(now, 'triangle', 392, 246.94, 0.085, 0.2);
        break;
      case 'SFX_UI_TOGGLE':
        this.tone(now, 'triangle', 392, 587.33, 0.055, 0.21);
        this.noiseBurst(now, 0.016, 1800, 0.05);
        break;
      case 'SFX_UI_LOCKED':
        this.tone(now, 'triangle', 175, 130, 0.095, 0.2);
        this.tone(now + 0.085, 'triangle', 145, 108, 0.11, 0.18);
        break;
      case 'SFX_COIN_SWEEP':
        this.tone(now, 'sine', 1318.5, 1760, 0.09, 0.22);
        this.tone(now + 0.055, 'sine', 1568, 2093, 0.11, 0.2);
        break;
      case 'SFX_SERVE_COMBO': {
        const idx = Math.max(0, Math.min(COMBO_NOTES_HZ.length - 1, comboLevel - 1));
        const base = COMBO_NOTES_HZ[idx] ?? 523.25;
        this.tone(now, 'triangle', base, base * 1.02, 0.14, 0.26);
        this.tone(now + 0.07, 'sine', base * 1.5, base * 1.52, 0.18, 0.22);
        break;
      }
      case 'SFX_OVERCOOK_BEEP':
        this.tone(now, 'triangle', 880, 860, 0.075, 0.2);
        this.tone(now + 0.085, 'triangle', 1046.5, 1020, 0.065, 0.16);
        break;
      case 'SFX_KNIFE_SHAVE':
        this.noiseBurst(now, 0.09, 2600, 0.18);
        this.tone(now, 'sine', 760, 420, 0.05, 0.08);
        break;
      case 'SFX_CHOP_WOOD':
        this.tone(now, 'triangle', 280, 102, 0.055, 0.3);
        this.noiseBurst(now, 0.025, 1350, 0.09);
        break;
      case 'SFX_TORTILLA_SLAP':
        this.tone(now, 'sine', 200 + comboLevel * 12, 112, 0.062, 0.25);
        this.noiseBurst(now, 0.03, 950, 0.08);
        break;
      case 'SFX_SAUCE_SQUIRT':
        this.tone(now, 'sine', 440, 195, 0.09, 0.18);
        this.noiseBurst(now, 0.06, 1600, 0.07);
        break;
      case 'SFX_WRAP_ROLL_SWOOSH':
        this.noiseBurst(now, 0.14, 1450, 0.15);
        this.tone(now, 'triangle', 260, 390, 0.1, 0.1);
        break;
      case 'SFX_PAPER_SLEEVE_SNAP':
        this.noiseBurst(now, 0.06, 2900, 0.14);
        this.tone(now, 'triangle', 480, 320, 0.04, 0.14);
        break;
      case 'SFX_THROW_WHOOSH':
        this.tone(now, 'sine', 300, 620, 0.14, 0.16);
        this.noiseBurst(now, 0.1, 1700, 0.08);
        break;
      case 'SFX_DASH_ZIP':
        this.noiseBurst(now, 0.08, 1800, 0.16);
        this.tone(now, 'sine', 360, 580, 0.07, 0.1);
        break;
      case 'SFX_BONK_COMIC':
        this.tone(now, 'triangle', 320, 120, 0.12, 0.35);
        this.tone(now + 0.06, 'sine', 640, 980, 0.12, 0.16);
        break;
      case 'SFX_BASBOUSA_HEAL':
        this.tone(now, 'sine', 523.25, 659.25, 0.12, 0.2);
        this.tone(now + 0.07, 'sine', 659.25, 1046.5, 0.18, 0.2);
        break;
      case 'SFX_SHUTTER_CLOSE':
        this.noiseBurst(now, 0.26, 650, 0.28);
        this.tone(now + 0.16, 'triangle', 140, 58, 0.16, 0.35);
        break;
      case 'SFX_FRY_SIZZLE':
        // Warm deep-fryer oil crackle & golden bubble pop
        this.noiseBurst(now, 0.22, 2500, 0.16);
        this.noiseBurst(now + 0.06, 0.16, 3600, 0.11);
        this.tone(now + 0.03, 'sine', 520, 340, 0.045, 0.08);
        break;
      case 'SFX_GRILL_PRESS':
        // Cast-iron panini press thud + steam sear hiss
        this.tone(now, 'triangle', 165, 76, 0.11, 0.28);
        this.noiseBurst(now + 0.02, 0.22, 3100, 0.15);
        break;
      case 'SFX_OLDMAN_MUNCH':
        // Happy double crunchy bite + cheerful rise
        this.noiseBurst(now, 0.06, 1300, 0.16);
        this.tone(now, 'triangle', 320, 210, 0.055, 0.18);
        this.noiseBurst(now + 0.09, 0.065, 1500, 0.16);
        this.tone(now + 0.16, 'sine', 523.25, 783.99, 0.12, 0.16);
        break;
      case 'SFX_SINK_WASH':
        // Bubbling dishwater ripple
        this.noiseBurst(now, 0.16, 1650, 0.14);
        this.tone(now + 0.03, 'sine', 640, 1120, 0.09, 0.12);
        break;
      case 'SFX_FOAM_EXTINGUISH':
        // Pressurized foam spray whoosh
        this.noiseBurst(now, 0.26, 1200, 0.22);
        this.tone(now, 'sine', 240, 120, 0.16, 0.12);
        break;
      case 'SFX_FIRE_ROAR':
        // Low dramatic flame flare + urgent brass chime
        this.noiseBurst(now, 0.28, 520, 0.24);
        this.tone(now, 'triangle', 190, 88, 0.22, 0.22);
        this.tone(now + 0.05, 'triangle', 740, 680, 0.11, 0.14);
        break;
      case 'SFX_GIMMICK_WARN':
        // Brass bazaar bell warning chime
        this.tone(now, 'triangle', 587.33, 587.33, 0.12, 0.2);
        this.tone(now + 0.12, 'triangle', 880, 860, 0.16, 0.2);
        break;
    }
  }

  private tone(
    startTime: number,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private noiseBurst(startTime: number, duration: number, cutoffHz: number, peakGain: number): void {
    if (!this.ctx || !this.masterGain) return;
    const sampleCount = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      channel[i] = Math.random() * 2 - 1;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    source.start(startTime);
    source.stop(startTime + duration + 0.01);
  }
}
