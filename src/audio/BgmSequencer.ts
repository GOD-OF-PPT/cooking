export type BgmTrackId = 'none' | 'menu' | 'stage';

/** MIDI note number -> frequency in Hz */
function midiHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Cozy 64-step (4-bar @ 16th) "Warm Lantern Bazaar" acoustic folk motif in D Hijaz / D Minor (102 BPM)
// 0 = rest
const MENU_LEAD: readonly number[] = [
  // Bar 1 (D): D5 . F#5 . G5 . A5 . | G5 . F#5 . Eb5 . D5 .
  74, 0, 78, 0, 79, 0, 81, 0, 79, 0, 78, 0, 75, 0, 74, 0,
  // Bar 2 (Gm): G5 . Bb5 . A5 . G5 . | F#5 . . . D5 . . .
  79, 0, 82, 0, 81, 0, 79, 0, 78, 0, 0, 0, 74, 0, 0, 0,
  // Bar 3 (A7 -> Gm): A5 . Bb5 . A5 . G5 . | F#5 . G5 . Eb5 . C5 .
  81, 0, 82, 0, 81, 0, 79, 0, 78, 0, 79, 0, 75, 0, 72, 0,
  // Bar 4 (D resolve): D5 . Eb5 . F#5 . A5 . | D5 . . . . . . .
  74, 0, 75, 0, 78, 0, 81, 0, 74, 0, 0, 0, 0, 0, 0, 0,
];

const MENU_BASS: readonly number[] = [
  50, 0, 0, 0, 57, 0, 0, 0, 50, 0, 0, 0, 57, 0, 55, 0,
  55, 0, 0, 0, 50, 0, 0, 0, 50, 0, 0, 0, 57, 0, 0, 0,
  57, 0, 0, 0, 55, 0, 0, 0, 51, 0, 0, 0, 48, 0, 0, 0,
  50, 0, 0, 0, 57, 0, 0, 0, 50, 0, 0, 0, 0, 0, 0, 0,
];

// Upbeat 64-step (4-bar @ 16th) "Shawarma Rush Groove" in D Hijaz / Bazaar Dance (126 BPM, 138 BPM high energy)
const STAGE_LEAD: readonly number[] = [
  // Bar 1: lively oud pluck phrase
  74, 0, 74, 75, 78, 0, 79, 0, 81, 0, 79, 78, 75, 0, 74, 0,
  // Bar 2: call-and-response bounce
  79, 0, 79, 81, 82, 0, 81, 0, 79, 78, 75, 0, 74, 0, 72, 0,
  // Bar 3: rising market energy
  74, 75, 78, 0, 79, 0, 81, 82, 84, 0, 82, 0, 81, 0, 79, 0,
  // Bar 4: cheeky cadence turn-around
  78, 0, 79, 78, 75, 0, 74, 0, 72, 0, 75, 0, 74, 0, 0, 0,
];

const STAGE_BASS: readonly number[] = [
  50, 0, 0, 50, 57, 0, 50, 0, 50, 0, 0, 50, 57, 0, 55, 0,
  55, 0, 0, 55, 50, 0, 55, 0, 51, 0, 0, 51, 50, 0, 48, 0,
  50, 0, 0, 50, 55, 0, 57, 0, 55, 0, 0, 55, 57, 0, 55, 0,
  51, 0, 0, 51, 50, 0, 48, 0, 50, 0, 57, 0, 50, 0, 0, 0,
];

// Classic Middle-Eastern Maqsum / Baladi darbuka groove (16 steps per bar): 'D' = Dum, 'T' = Tak, 's' = Shaker
const MENU_PERC: readonly string[] = [
  'D', '.', '.', 's', 'T', '.', 's', 'T', 'D', '.', 's', '.', 'T', '.', 's', '.',
];
const STAGE_PERC: readonly string[] = [
  'D', 's', 'T', 's', 'T', '.', 'D', 's', 'D', '.', 'T', 's', 'T', 's', 'T', 's',
];

/**
 * Zero-asset-bloat WebAudio Procedural Acoustic BGM Engine for 《老板来一卷》.
 * Synthesizes warm plucked wooden Oud, upright pizzicato bass & soft felt Darbuka percussion
 * with zero harsh square-wave chiptune timbre and smooth -5dB alert/pause ducking.
 */
export class BgmSequencer {
  private readonly getCtx: () => AudioContext | null;
  private bgmBus: GainNode | null = null;
  private warmthFilter: BiquadFilterNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private track: BgmTrackId = 'none';
  private volume = 0.7;
  private ducked = false;
  private suspended = false;
  private highEnergy = false;
  private speedScale = 1.0;

  private timerId: number | null = null;
  private stepIndex = 0;
  private nextStepTime = 0;

  constructor(getCtx: () => AudioContext | null) {
    this.getCtx = getCtx;
  }

  public setTrack(track: BgmTrackId): void {
    if (this.track === track) return;
    this.track = track;
    this.stepIndex = 0;
    const ctx = this.getCtx();
    if (ctx) {
      this.nextStepTime = ctx.currentTime + 0.06;
    }
    this.updateLoopState();
  }

  public getTrack(): BgmTrackId {
    return this.track;
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyGain();
    this.updateLoopState();
  }

  public setDucked(ducked: boolean): void {
    this.ducked = ducked;
    this.applyGain();
  }

  public setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    this.applyGain();
    this.updateLoopState();
  }

  public setHighEnergy(active: boolean): void {
    this.highEnergy = active;
  }

  public setSpeedMultiplier(mult: number): void {
    this.speedScale = mult >= 2 ? 1.14 : mult >= 1.5 ? 1.07 : 1.0;
  }

  public wake(): void {
    this.ensureGraph();
    this.applyGain();
    this.updateLoopState();
  }

  public isRunning(): boolean {
    return this.timerId !== null;
  }

  private ensureGraph(): AudioContext | null {
    const ctx = this.getCtx();
    if (!ctx) return null;
    if (!this.bgmBus || this.bgmBus.context !== ctx) {
      this.bgmBus = ctx.createGain();
      this.warmthFilter = ctx.createBiquadFilter();
      this.warmthFilter.type = 'lowpass';
      this.warmthFilter.frequency.value = 2350;
      this.warmthFilter.Q.value = 0.65;
      this.bgmBus.connect(this.warmthFilter);
      this.warmthFilter.connect(ctx.destination);
      this.noiseBuf = this.buildShortNoiseBuffer(ctx);
      this.applyGain();
    }
    return ctx;
  }

  private buildShortNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.08);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private applyGain(): void {
    if (!this.bgmBus) return;
    const ctx = this.getCtx();
    if (!ctx) return;
    const target =
      this.suspended || this.track === 'none' || this.volume <= 0.001
        ? 0.0001
        : this.volume * 0.32 * (this.ducked ? 0.52 : 1.0);
    this.bgmBus.gain.setTargetAtTime(target, ctx.currentTime, 0.06);
  }

  private updateLoopState(): void {
    const shouldRun = !this.suspended && this.track !== 'none' && this.volume > 0.001;
    if (!shouldRun) {
      if (this.timerId !== null) {
        window.clearInterval(this.timerId);
        this.timerId = null;
      }
      return;
    }

    const ctx = this.ensureGraph();
    if (!ctx || ctx.state !== 'running') return;

    if (this.timerId === null) {
      this.nextStepTime = Math.max(this.nextStepTime, ctx.currentTime + 0.04);
      this.timerId = window.setInterval(() => this.scheduleAhead(), 75);
      this.scheduleAhead();
    }
  }

  private scheduleAhead(): void {
    const ctx = this.ensureGraph();
    if (!ctx || ctx.state !== 'running' || this.track === 'none' || this.suspended) {
      return;
    }

    // Re-sync if tab slept
    if (this.nextStepTime < ctx.currentTime - 0.25) {
      this.nextStepTime = ctx.currentTime + 0.04;
    }

    const baseBpm =
      this.track === 'menu' ? 102 : this.highEnergy ? 138 : 126;
    const bpm = this.track === 'stage' ? baseBpm * this.speedScale : baseBpm;
    const stepDur = 60 / bpm / 4; // 16th note duration

    while (this.nextStepTime < ctx.currentTime + 0.2) {
      this.scheduleStep(ctx, this.stepIndex, this.nextStepTime, stepDur);
      this.stepIndex = (this.stepIndex + 1) % 64;
      this.nextStepTime += stepDur;
    }
  }

  private scheduleStep(ctx: AudioContext, step: number, time: number, stepDur: number): void {
    if (!this.bgmBus) return;

    const leadSeq = this.track === 'menu' ? MENU_LEAD : STAGE_LEAD;
    const bassSeq = this.track === 'menu' ? MENU_BASS : STAGE_BASS;
    const percSeq = this.track === 'menu' ? MENU_PERC : STAGE_PERC;

    const leadMidi = leadSeq[step] ?? 0;
    const bassMidi = bassSeq[step] ?? 0;
    const percHit = percSeq[step % 16] ?? '.';

    if (leadMidi > 0) {
      this.playOudPluck(ctx, time, midiHz(leadMidi), Math.min(0.32, stepDur * 2.1), this.track === 'menu' ? 0.22 : 0.25);
    }

    if (bassMidi > 0) {
      this.playUprightBass(ctx, time, midiHz(bassMidi), Math.min(0.36, stepDur * 2.5), this.track === 'menu' ? 0.26 : 0.3);
    }

    if (percHit === 'D') {
      this.playDarbukaDum(ctx, time, this.track === 'menu' ? 0.2 : 0.28);
    } else if (percHit === 'T') {
      this.playDarbukaTak(ctx, time, this.track === 'menu' ? 0.09 : 0.13);
    } else if (percHit === 's') {
      this.playLinenShaker(ctx, time, this.highEnergy ? 0.075 : 0.048);
    }
  }

  private playOudPluck(
    ctx: AudioContext,
    time: number,
    freq: number,
    dur: number,
    peak: number,
  ): void {
    if (!this.bgmBus) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g = ctx.createGain();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2.002, time);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.22, time);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc1.connect(g);
    osc2.connect(g2);
    g2.connect(g);
    g.connect(this.bgmBus);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }

  private playUprightBass(
    ctx: AudioContext,
    time: number,
    freq: number,
    dur: number,
    peak: number,
  ): void {
    if (!this.bgmBus) return;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, time);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.bgmBus);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playDarbukaDum(ctx: AudioContext, time: number, peak: number): void {
    if (!this.bgmBus) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(142, time);
    osc.frequency.exponentialRampToValueAtTime(62, time + 0.09);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

    osc.connect(g);
    g.connect(this.bgmBus);
    osc.start(time);
    osc.stop(time + 0.12);
  }

  private playDarbukaTak(ctx: AudioContext, time: number, peak: number): void {
    if (!this.bgmBus || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, time);
    bp.Q.setValueAtTime(2.6, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.042);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.bgmBus);
    src.start(time);
    src.stop(time + 0.05);
  }

  private playLinenShaker(ctx: AudioContext, time: number, peak: number): void {
    if (!this.bgmBus || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4800, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.028);

    src.connect(hp);
    hp.connect(g);
    g.connect(this.bgmBus);
    src.start(time);
    src.stop(time + 0.035);
  }
}
