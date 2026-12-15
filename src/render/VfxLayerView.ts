import { Container, Graphics, Text } from 'pixi.js';
import type { StageState } from '@sim/types';
import { CRAFT_FONT, CRAFT_PALETTE } from '@ui/CraftComponents';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from './ViewportScaler';

interface FloatingLabel {
  text: Text;
  vy: number;
  age: number;
  lifetime: number;
}

interface BurstParticle {
  g: Graphics;
  vx: number;
  vy: number;
  age: number;
  lifetime: number;
}

/**
 * Isolated L07 VFX & Ambient Lighting Layer:
 * - Floating score/combo/warning callouts
 * - Extinguisher foam & coin sparkle bursts
 * - Sultan Fever golden vignette & Overcook red pulse border
 * - 3-2-1 Countdown & 00:00 metallic shutter closing animation
 */
export class VfxLayerView {
  public readonly view = new Container();

  private readonly addLayer = new Container();
  private readonly textLayer = new Container();
  private readonly borderOverlay = new Graphics();
  private readonly shutterOverlay = new Graphics();
  private readonly countdownBanner = new Container();
  private readonly countdownText: Text;

  private readonly labels: FloatingLabel[] = [];
  private readonly particles: BurstParticle[] = [];
  private pulseClock = 0;

  constructor() {
    this.view.eventMode = 'none';
    this.view.addChild(this.addLayer, this.borderOverlay, this.textLayer, this.shutterOverlay, this.countdownBanner);

    const badge = new Graphics();
    badge
      .roundRect(-170, -68, 340, 136, 22)
      .fill({ color: CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.terracotta, width: 6 });
    this.countdownText = new Text({
      text: '3',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 64,
        fontWeight: '900',
        fill: CRAFT_PALETTE.terracotta,
      },
    });
    this.countdownText.anchor.set(0.5);
    this.countdownBanner.addChild(badge, this.countdownText);
    this.countdownBanner.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 - 40);
    this.countdownBanner.visible = false;
  }

  public spawnFloatingText(x: number, y: number, message: string, color: number): void {
    const t = new Text({
      text: message,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 23,
        fontWeight: '900',
        fill: color,
        stroke: { color: 0x231710, width: 4 },
      },
    });
    t.anchor.set(0.5);
    t.position.set(Math.max(110, Math.min(DESIGN_WIDTH - 110, x)), y);
    this.textLayer.addChild(t);
    this.labels.push({ text: t, vy: -52, age: 0, lifetime: 1.15 });
  }

  public spawnBurst(x: number, y: number, color: number, count = 8): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 45 + Math.random() * 85;
      const g = new Graphics();
      g.circle(0, 0, 5 + Math.random() * 4).fill({ color });
      g.position.set(x, y);
      this.addLayer.addChild(g);
      this.particles.push({
        g,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        age: 0,
        lifetime: 0.48,
      });
    }
  }

  public update(state: StageState, anyAlert: boolean, dt: number): void {
    this.pulseClock += dt;

    // 1. Floating texts
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const item = this.labels[i]!;
      item.age += dt;
      item.text.y += item.vy * dt;
      item.text.alpha = Math.max(0, 1 - item.age / item.lifetime);
      if (item.age >= item.lifetime) {
        this.textLayer.removeChild(item.text);
        item.text.destroy();
        this.labels.splice(i, 1);
      }
    }

    // 2. Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.age += dt;
      p.g.x += p.vx * dt;
      p.g.y += p.vy * dt;
      p.vy += 180 * dt;
      p.g.alpha = Math.max(0, 1 - p.age / p.lifetime);
      if (p.age >= p.lifetime) {
        this.addLayer.removeChild(p.g);
        p.g.destroy();
        this.particles.splice(i, 1);
      }
    }

    // 3. Countdown banner
    if (state.countdownTimer > 0) {
      this.countdownBanner.visible = true;
      const sec = Math.ceil(state.countdownTimer);
      this.countdownText.text = sec <= 1 ? '开灶！' : `${sec}`;
      const pulse = 1 + Math.sin(state.countdownTimer * Math.PI * 2) * 0.06;
      this.countdownBanner.scale.set(pulse);
    } else {
      this.countdownBanner.visible = false;
    }

    // 4. Urgent red border (last 10s / fire alert) or Sultan Fever golden border
    this.borderOverlay.clear();
    if (state.feverTimer > 0) {
      const a = 0.25 + Math.sin(this.pulseClock * 8) * 0.12;
      this.borderOverlay
        .rect(6, 6, DESIGN_WIDTH - 12, DESIGN_HEIGHT - 12)
        .stroke({ color: 0xfde047, width: 12, alpha: a });
    } else if (anyAlert || (state.mode !== 'endless' && state.remainingSec <= 10 && state.remainingSec > 0)) {
      const a = 0.22 + Math.sin(this.pulseClock * 10) * 0.14;
      this.borderOverlay
        .rect(6, 6, DESIGN_WIDTH - 12, DESIGN_HEIGHT - 12)
        .stroke({ color: 0xef4444, width: 12, alpha: a });
    }

    // 5. 00:00 metallic shutter slam overlay during buzzerSlowMoTimer
    this.shutterOverlay.clear();
    if (state.buzzerSlowMoTimer > 0) {
      const progress = 1 - state.buzzerSlowMoTimer / 0.5;
      const shutterH = Math.round(progress * DESIGN_HEIGHT);
      this.shutterOverlay.rect(0, 0, DESIGN_WIDTH, shutterH).fill({ color: 0x2b221e, alpha: 0.72 });
      for (let sy = 28; sy < shutterH; sy += 34) {
        this.shutterOverlay
          .moveTo(0, sy)
          .lineTo(DESIGN_WIDTH, sy)
          .stroke({ color: 0x4b3d36, width: 3 });
      }
    }
  }
}
