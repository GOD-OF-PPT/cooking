export type SfxCueId =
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
  | 'SFX_THROW_WHOOSH'
  | 'SFX_DASH_ZIP'
  | 'SFX_OVERCOOK_BEEP'
  | 'SFX_SERVE_COMBO'
  | 'SFX_COIN_SWEEP'
  | 'SFX_BONK_COMIC'
  | 'SFX_BASBOUSA_HEAL'
  | 'SFX_SHUTTER_CLOSE';

const COMBO_NOTES_HZ = [523.25, 587.33, 659.25, 783.99]; // C5 -> D5 -> E5 -> G5

/**
 * Zero-dependency WebAudio procedural SFX synthesizer implementing tactile matte craft sounds
 * and core 24-Cue gameplay feedback before real studio recordings drop in during M4/M5.
 */
export class SynthSfxBank {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setVolume(volume: number): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), this.ctx.currentTime, 0.02);
    }
  }

  public play(cue: SfxCueId, comboLevel = 1): void {
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    switch (cue) {
      case 'SFX_UI_PATCH_TAP':
        // Soft damped wooden/felt thump (zero metallic plastic ping)
        this.tone(now, 'triangle', 210, 125, 0.075, 0.34);
        this.noiseBurst(now, 0.03, 900, 0.08);
        break;
      case 'SFX_UI_MODAL_OPEN':
        this.tone(now, 'triangle', 280, 420, 0.11, 0.22);
        this.tone(now + 0.05, 'sine', 420, 560, 0.12, 0.18);
        break;
      case 'SFX_UI_MODAL_CLOSE':
        this.tone(now, 'triangle', 390, 230, 0.09, 0.22);
        break;
      case 'SFX_UI_TOGGLE':
        this.tone(now, 'sine', 340, 490, 0.06, 0.2);
        break;
      case 'SFX_UI_LOCKED':
        this.tone(now, 'sawtooth', 160, 120, 0.11, 0.16);
        this.tone(now + 0.09, 'sawtooth', 130, 100, 0.12, 0.14);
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
        this.tone(now, 'square', 880, 880, 0.08, 0.18);
        break;
      case 'SFX_KNIFE_SHAVE':
        this.noiseBurst(now, 0.09, 2600, 0.18);
        break;
      case 'SFX_CHOP_WOOD':
        this.tone(now, 'triangle', 260, 95, 0.055, 0.32);
        break;
      case 'SFX_TORTILLA_SLAP':
        this.tone(now, 'sine', 190 + comboLevel * 12, 110, 0.06, 0.25);
        break;
      case 'SFX_SAUCE_SQUIRT':
        this.tone(now, 'sine', 420, 190, 0.09, 0.18);
        break;
      case 'SFX_WRAP_ROLL_SWOOSH':
        this.noiseBurst(now, 0.14, 1400, 0.14);
        break;
      case 'SFX_THROW_WHOOSH':
        this.tone(now, 'sine', 300, 620, 0.14, 0.16);
        break;
      case 'SFX_DASH_ZIP':
        this.noiseBurst(now, 0.08, 1800, 0.16);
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
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.01);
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
