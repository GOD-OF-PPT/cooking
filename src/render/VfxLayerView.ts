import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import type { StageState } from '@sim/types';
import { CRAFT_FONT, CRAFT_PALETTE, drawBrassBrad, drawDashedRect } from '@ui/CraftComponents';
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

interface ParabolicSprite {
  sprite: Sprite;
  baseScaleX: number;
  baseScaleY: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  arcHeight: number;
  age: number;
  duration: number;
  spinRate: number;
  burstColor: number;
}

/**
 * Isolated L07 VFX & Parabolic Flight Layer:
 * - Juicy parabolic clay wrap & side-dish launches (`FLY_SERVE` straight into customer card!)
 * - Juicy parabolic kitchen-to-bowl restock arcs (`FLY_RESTOCK` from Spit/Fryer straight into ceramic bowls!)
 * - Floating score/combo/warning callouts & tactile sparkle bursts
 * - Sultan Fever golden vignette, Overcook red pulse border, 3-2-1 countdown & closing shutter
 */
export class VfxLayerView {
  public readonly view = new Container();

  private readonly addLayer = new Container();
  private readonly flightLayer = new Container();
  private readonly textLayer = new Container();
  private readonly borderOverlay = new Graphics();
  private readonly shutterOverlay = new Graphics();
  private readonly countdownBanner = new Container();
  private readonly countdownText: Text;

  private readonly labels: FloatingLabel[] = [];
  private readonly particles: BurstParticle[] = [];
  private readonly flights: ParabolicSprite[] = [];
  private pulseClock = 0;

  constructor() {
    this.view.eventMode = 'none';
    this.view.addChild(
      this.addLayer,
      this.flightLayer,
      this.borderOverlay,
      this.textLayer,
      this.shutterOverlay,
      this.countdownBanner,
    );

    // Hand-painted twine-hung wooden shop open sign for 3-2-1 countdown!
    const ropes = new Graphics();
    ropes
      .moveTo(-125, -140)
      .lineTo(-125, -72)
      .moveTo(125, -140)
      .lineTo(125, -72)
      .stroke({ color: 0xc9ae84, width: 4 });
    const shadow = new Graphics();
    shadow.roundRect(-194, -70, 388, 152, 22).fill({ color: 0x160d08, alpha: 0.48 });
    const badge = new Graphics();
    badge
      .roundRect(-196, -78, 392, 152, 22)
      .fill({ color: CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.terracotta, width: 5 });
    drawDashedRect(badge, -184, -66, 368, 128, CRAFT_PALETTE.stitchRed, 8, 5, 1.8);
    drawBrassBrad(badge, -125, -62, 6);
    drawBrassBrad(badge, 125, -62, 6);
    const subTag = new Text({
      text: '烤肉架预热中 · 准备营业',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 17,
        fontWeight: '800',
        fill: CRAFT_PALETTE.espressoMuted,
        letterSpacing: 1.5,
      },
    });
    subTag.anchor.set(0.5);
    subTag.position.set(0, -40);
    this.countdownText = new Text({
      text: '3',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 58,
        fontWeight: '900',
        fill: CRAFT_PALETTE.terracotta,
      },
    });
    this.countdownText.anchor.set(0.5);
    this.countdownText.position.set(0, 20);
    this.countdownBanner.addChild(ropes, shadow, badge, subTag, this.countdownText);
    this.countdownBanner.position.set(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 - 48);
    this.countdownBanner.visible = false;
  }

  public spawnFlyingSprite(
    tex: Texture | null,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    options?: { size?: number; arcHeight?: number; duration?: number; burstColor?: number },
  ): void {
    if (!tex) {
      this.spawnBurst(toX, toY, options?.burstColor ?? 0xfde047, 8);
      return;
    }
    const sp = new Sprite(tex);
    sp.anchor.set(0.5);
    const sz = options?.size ?? 72;
    const baseScaleX = sz / Math.max(1, tex.width);
    const baseScaleY = sz / Math.max(1, tex.height);
    sp.scale.set(baseScaleX, baseScaleY);
    sp.position.set(fromX, fromY);
    this.flightLayer.addChild(sp);

    this.flights.push({
      sprite: sp,
      baseScaleX,
      baseScaleY,
      fromX,
      fromY,
      toX,
      toY,
      arcHeight: options?.arcHeight ?? 110,
      age: 0,
      duration: options?.duration ?? 0.34,
      spinRate: fromX <= toX ? 5.2 : -5.2,
      burstColor: options?.burstColor ?? 0xfde047,
    });
  }

  public spawnFloatingText(x: number, y: number, message: string, color: number): void {
    const t = new Text({
      text: message,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 22,
        fontWeight: '900',
        fill: color,
        stroke: { color: 0x231710, width: 4 },
      },
    });
    t.anchor.set(0.5);
    t.position.set(Math.max(120, Math.min(DESIGN_WIDTH - 120, x)), y);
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
        lifetime: 0.46,
      });
    }
  }

  public update(state: StageState, anyAlert: boolean, dt: number): void {
    this.pulseClock += dt;

    // 1. Parabolic flying clay wraps & restock arcs
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i]!;
      f.age += dt;
      const t = Math.min(1, f.age / Math.max(0.05, f.duration));
      // Smooth ease-out arc
      const ease = 1 - Math.pow(1 - t, 2);
      const cx = f.fromX + (f.toX - f.fromX) * ease;
      const cy = f.fromY + (f.toY - f.fromY) * ease - Math.sin(t * Math.PI) * f.arcHeight;
      const pop = 1 + Math.sin(t * Math.PI) * 0.28;
      f.sprite.position.set(cx, cy);
      f.sprite.rotation = f.spinRate * f.age;
      f.sprite.scale.set(f.baseScaleX * pop, f.baseScaleY * pop);
      if (t >= 1) {
        this.spawnBurst(f.toX, f.toY, f.burstColor, 9);
        this.flightLayer.removeChild(f.sprite);
        f.sprite.destroy();
        this.flights.splice(i, 1);
      }
    }

    // 2. Floating texts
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

    // 3. Particles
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

    // 4. Twine-hung Wooden Shop Open Sign Countdown (with gentle stop-motion swing!)
    if (state.countdownTimer > 0) {
      this.countdownBanner.visible = true;
      const sec = Math.ceil(state.countdownTimer);
      this.countdownText.text = sec <= 1 ? '开灶大吉！' : `${sec}`;
      const pulse = 1 + Math.sin(state.countdownTimer * Math.PI * 2) * 0.05;
      this.countdownBanner.scale.set(pulse);
      this.countdownBanner.rotation = Math.sin(state.countdownTimer * Math.PI * 2.5) * 0.045;
    } else {
      this.countdownBanner.visible = false;
    }

    // 5. Urgent red border (last 10s / fire alert) or Sultan Fever golden border
    this.borderOverlay.clear();
    if (state.feverTimer > 0) {
      const a = 0.25 + Math.sin(this.pulseClock * 8) * 0.12;
      this.borderOverlay
        .rect(6, 6, DESIGN_WIDTH - 12, DESIGN_HEIGHT - 12)
        .stroke({ color: 0xfde047, width: 12, alpha: a });
    } else if (
      anyAlert ||
      (state.mode !== 'endless' && state.remainingSec <= 10 && state.remainingSec > 0)
    ) {
      const a = 0.22 + Math.sin(this.pulseClock * 10) * 0.14;
      this.borderOverlay
        .rect(6, 6, DESIGN_WIDTH - 12, DESIGN_HEIGHT - 12)
        .stroke({ color: 0xef4444, width: 12, alpha: a });
    }

    // 6. 00:00 metallic shutter slam overlay during buzzerSlowMoTimer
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
