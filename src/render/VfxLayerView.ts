import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import type { StageState } from '@sim/types';
import { CRAFT_FONT, CRAFT_PALETTE, drawBrassBrad, drawDashedRect, fitTextWidth } from '@ui/CraftComponents';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from './ViewportScaler';

interface FloatingLabel {
  text: Text;
  vy: number;
  age: number;
  lifetime: number;
  popDur: number;
  baseScale: number;
}

interface BurstParticle {
  g: Graphics;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  rotSpeed: number;
  scaleGrow: number;
  age: number;
  lifetime: number;
  baseAlpha: number;
}

interface SlashArcFx {
  g: Graphics;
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
  burstCount: number;
  onLand?: () => void;
}

/**
 * Isolated L07 VFX & Tactile Stop-Motion Feedback Layer:
 * - Juicy parabolic clay wrap, side-dish, restock, AND bowl-to-wrap ingredient flights with landing squash callback
 * - Soft cream flour-dust puffs on flatbread slap / wrap roll
 * - Gleaming curved knife-slash arcs & ember sparks on Shawarma Spit carving
 * - Creamy sauce splash droplets when squeezing garlic mayo / pomegranate / harissa
 * - Felt-star sparkle bursts, spring-pop floating callouts, Sultan/Hearth Fever vignette & countdown sign
 */
export class VfxLayerView {
  public readonly view = new Container();

  private readonly addLayer = new Container();
  private readonly flightLayer = new Container();
  private readonly slashLayer = new Container();
  private readonly textLayer = new Container();
  private readonly borderOverlay = new Graphics();
  private readonly shutterOverlay = new Graphics();
  private readonly countdownBanner = new Container();
  private readonly countdownText: Text;

  private readonly labels: FloatingLabel[] = [];
  private readonly particles: BurstParticle[] = [];
  private readonly flights: ParabolicSprite[] = [];
  private readonly slashes: SlashArcFx[] = [];
  private pulseClock = 0;

  constructor() {
    this.view.eventMode = 'none';
    this.view.addChild(
      this.addLayer,
      this.flightLayer,
      this.slashLayer,
      this.borderOverlay,
      this.textLayer,
      this.shutterOverlay,
      this.countdownBanner,
    );

    // Hand-painted twine-hung wooden shop open sign for 3-2-1 countdown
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
    options?: {
      size?: number;
      arcHeight?: number;
      duration?: number;
      burstColor?: number;
      burstCount?: number;
      spinRate?: number;
      onLand?: () => void;
    },
  ): void {
    if (!tex) {
      this.spawnBurst(toX, toY, options?.burstColor ?? 0xfde047, options?.burstCount ?? 8);
      options?.onLand?.();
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
      spinRate: options?.spinRate ?? (fromX <= toX ? 5.2 : -5.2),
      burstColor: options?.burstColor ?? 0xfde047,
      burstCount: options?.burstCount ?? 8,
      onLand: options?.onLand,
    });
  }

  public spawnFloatingText(x: number, y: number, message: string, color: number): void {
    const t = new Text({
      text: message,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 21,
        fontWeight: '900',
        fill: color,
        stroke: { color: 0x1a0e07, width: 5.5 },
        dropShadow: {
          color: 0x0e0704,
          alpha: 0.72,
          blur: 2,
          distance: 2,
          angle: Math.PI / 2,
        },
      },
    });
    t.anchor.set(0.5);
    // Cap wide callouts and dynamically clamp X by actual measured half-width so text NEVER clips off screen edges!
    fitTextWidth(t, DESIGN_WIDTH - 48);
    const halfW = (t.width * t.scale.x) / 2 + 18;
    const clampedX = Math.max(halfW, Math.min(DESIGN_WIDTH - halfW, x));

    // De-collide vertically with any recent overlapping floating label so two callouts NEVER merge into garbled text!
    let finalY = Math.max(96, Math.min(DESIGN_HEIGHT - 44, y));
    for (const existing of this.labels) {
      if (
        existing.age < 0.55 &&
        Math.abs(existing.text.x - clampedX) < 210 &&
        Math.abs(existing.text.y - finalY) < 32
      ) {
        finalY = Math.max(96, existing.text.y - 34);
        existing.age = Math.max(existing.age, existing.lifetime * 0.52);
      }
    }

    const baseScale = t.scale.x;
    t.position.set(clampedX, finalY);
    t.scale.set(baseScale * 0.7);
    this.textLayer.addChild(t);
    this.labels.push({ text: t, vy: -52, age: 0, lifetime: 1.05, popDur: 0.16, baseScale });
  }

  /** Tactile 4-point felt star + warm crumb burst! */
  public spawnBurst(x: number, y: number, color: number, count = 8): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = 55 + Math.random() * 110;
      const r = 4 + Math.random() * 4;
      const g = new Graphics();
      if (i % 3 === 0) {
        g.poly([
          0, -r * 1.65,
          r * 0.5, -r * 0.5,
          r * 1.65, 0,
          r * 0.5, r * 0.5,
          0, r * 1.65,
          -r * 0.5, r * 0.5,
          -r * 1.65, 0,
          -r * 0.5, -r * 0.5,
        ]).fill({ color });
      } else {
        g.circle(0, 0, r).fill({ color });
      }
      g.position.set(x, y);
      this.addLayer.addChild(g);
      this.particles.push({
        g,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 42,
        gravity: 220,
        drag: 0.96,
        rotSpeed: (Math.random() - 0.5) * 10,
        scaleGrow: -0.5,
        age: 0,
        lifetime: 0.44 + Math.random() * 0.18,
        baseAlpha: 0.95,
      });
    }
  }

  /** Soft expanding warm white flour-dust clouds when slapping flatbread or rolling a wrap! */
  public spawnFlourPuff(x: number, y: number, count = 9): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 48 + Math.random() * 72;
      const r = 8 + Math.random() * 9;
      const g = new Graphics();
      g.circle(0, 0, r).fill({ color: 0xfbf5e8, alpha: 0.72 });
      g.circle(r * 0.4, -r * 0.3, r * 0.65).fill({ color: 0xf4e8d4, alpha: 0.55 });
      g.position.set(x + Math.cos(ang) * 18, y + Math.sin(ang) * 12);
      this.addLayer.addChild(g);
      this.particles.push({
        g,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.65 - 16,
        gravity: -18,
        drag: 0.91,
        rotSpeed: (Math.random() - 0.5) * 2.5,
        scaleGrow: 0.95,
        age: 0,
        lifetime: 0.42 + Math.random() * 0.16,
        baseAlpha: 0.68,
      });
    }
  }

  /** Creamy organic sauce droplets bursting smoothly when drizzling garlic mayo / pomegranate / harissa! */
  public spawnSauceSplash(fromX: number, fromY: number, toX: number, toY: number, color: number): void {
    for (let i = 0; i < 10; i++) {
      const t = i / 10;
      const mx = fromX + (toX - fromX) * (0.25 + t * 0.75) + (Math.random() - 0.5) * 34;
      const my = fromY + (toY - fromY) * (0.25 + t * 0.75) + (Math.random() - 0.5) * 22;
      const r = 4.5 + Math.random() * 4.5;
      const g = new Graphics();
      g.circle(0, 0, r).fill({ color }).stroke({ color: 0x2b1708, width: 0.8, alpha: 0.22 });
      g.position.set(mx, my);
      this.addLayer.addChild(g);
      this.particles.push({
        g,
        vx: (toX - fromX) * 0.45 + (Math.random() - 0.5) * 90,
        vy: (toY - fromY) * 0.35 + (Math.random() - 0.5) * 60 - 20,
        gravity: 210,
        drag: 0.94,
        rotSpeed: 0,
        scaleGrow: -0.4,
        age: 0,
        lifetime: 0.32 + Math.random() * 0.16,
        baseAlpha: 0.92,
      });
    }
  }

  /** Gleaming curved chef-knife slash arc + sizzling ember sparks across Bay 1 Shawarma Spit! */
  public spawnKnifeSlashArc(cx: number, cy: number): void {
    const g = new Graphics();
    g.moveTo(cx + 38, cy - 68)
      .quadraticCurveTo(cx - 24, cy - 4, cx + 18, cy + 72)
      .stroke({ color: 0xfff8e7, width: 7, alpha: 0.92, cap: 'round' });
    g.moveTo(cx + 34, cy - 62)
      .quadraticCurveTo(cx - 14, cy - 2, cx + 14, cy + 64)
      .stroke({ color: 0xfde047, width: 3.5, alpha: 0.95, cap: 'round' });
    this.slashLayer.addChild(g);
    this.slashes.push({ g, age: 0, lifetime: 0.24 });

    this.spawnBurst(cx + 8, cy + 16, 0xfb923c, 7);
    this.spawnBurst(cx + 4, cy + 8, 0xfef08a, 5);
  }

  public update(state: StageState, anyAlert: boolean, dt: number): void {
    this.pulseClock += dt;

    // 1. Parabolic flying clay wraps, ingredients & restock arcs
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i]!;
      f.age += dt;
      const t = Math.min(1, f.age / Math.max(0.05, f.duration));
      const ease = 1 - Math.pow(1 - t, 2);
      const cx = f.fromX + (f.toX - f.fromX) * ease;
      const cy = f.fromY + (f.toY - f.fromY) * ease - Math.sin(t * Math.PI) * f.arcHeight;
      const pop = 1 + Math.sin(t * Math.PI) * 0.3;
      f.sprite.position.set(cx, cy);
      f.sprite.rotation = f.spinRate * f.age;
      f.sprite.scale.set(f.baseScaleX * pop, f.baseScaleY * pop);
      if (t >= 1) {
        if (f.burstCount > 0) {
          this.spawnBurst(f.toX, f.toY, f.burstColor, f.burstCount);
        }
        f.onLand?.();
        this.flightLayer.removeChild(f.sprite);
        f.sprite.destroy();
        this.flights.splice(i, 1);
      }
    }

    // 2. Curved knife slash streaks
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i]!;
      s.age += dt;
      const t = Math.min(1, s.age / s.lifetime);
      s.g.alpha = 1 - t * t;
      s.g.y += 45 * dt;
      if (t >= 1) {
        this.slashLayer.removeChild(s.g);
        s.g.destroy();
        this.slashes.splice(i, 1);
      }
    }

    // 3. Spring-pop floating callout texts
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const item = this.labels[i]!;
      item.age += dt;
      item.text.y += item.vy * dt;
      item.vy *= 0.96;
      if (item.age < item.popDur) {
        const p = item.age / item.popDur;
        const sc = 0.65 + Math.sin(p * Math.PI * 0.65) * 0.48;
        item.text.scale.set(item.baseScale * sc);
      } else {
        item.text.scale.set(item.baseScale);
      }
      const fadeStart = item.lifetime * 0.58;
      item.text.alpha =
        item.age > fadeStart
          ? Math.max(0, 1 - (item.age - fadeStart) / (item.lifetime - fadeStart))
          : 1;
      if (item.age >= item.lifetime) {
        this.textLayer.removeChild(item.text);
        item.text.destroy();
        this.labels.splice(i, 1);
      }
    }

    // 4. Particles (flour clouds, felt stars, creamy droplets)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.age += dt;
      const t = Math.min(1, p.age / p.lifetime);
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity * dt;
      p.g.x += p.vx * dt;
      p.g.y += p.vy * dt;
      p.g.rotation += p.rotSpeed * dt;
      p.g.scale.set(Math.max(0.2, 1 + t * p.scaleGrow));
      p.g.alpha = p.baseAlpha * Math.max(0, 1 - t * t);
      if (t >= 1) {
        this.addLayer.removeChild(p.g);
        p.g.destroy();
        this.particles.splice(i, 1);
      }
    }

    // 5. Twine-hung Wooden Shop Open Sign Countdown (with gentle stop-motion swing)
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

    // 6. Urgent crimson border (last 10s / fire alert) or Sultan/Hearth Fever golden aura
    this.borderOverlay.clear();
    if (state.feverTimer > 0 || state.hearthFeverTimer > 0) {
      const a = 0.24 + Math.sin(this.pulseClock * 8) * 0.1;
      this.borderOverlay
        .rect(5, 5, DESIGN_WIDTH - 10, DESIGN_HEIGHT - 10)
        .stroke({ color: 0xfde047, width: 10, alpha: a });
    } else if (
      anyAlert ||
      (state.mode !== 'endless' && state.remainingSec > 0 && state.remainingSec <= 10)
    ) {
      const a = 0.22 + Math.abs(Math.sin(this.pulseClock * 9)) * 0.28;
      this.borderOverlay
        .rect(5, 5, DESIGN_WIDTH - 10, DESIGN_HEIGHT - 10)
        .stroke({ color: 0xdc2626, width: 10, alpha: a });
    }

    // 7. Closing shutter drop when stage finishes
    this.shutterOverlay.clear();
    if (state.outcome?.finished) {
      this.shutterOverlay.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x160d08, alpha: 0.35 });
    }
  }

  public destroy(): void {
    this.view.destroy({ children: true });
  }
}
