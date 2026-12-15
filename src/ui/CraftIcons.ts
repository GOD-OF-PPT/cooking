import { Graphics } from 'pixi.js';
import { CRAFT_PALETTE } from './CraftComponents';

/**
 * Hand-drawn matte espresso-ink PixiJS vector icons (ZERO OS emojis!).
 * Matches the crisp hand-inked iconography on the Home Screen stitched patches
 * (wrench, chef hats, compass, coin, star).
 */
export function drawCraftIcon(
  g: Graphics,
  kind:
    | 'pause'
    | 'book'
    | 'tap'
    | 'stick'
    | 'coin'
    | 'star'
    | 'clock'
    | 'flame'
    | 'heart'
    | 'swap'
    | 'check'
    | 'close'
    | 'gear'
    | 'play',
  cx: number,
  cy: number,
  size = 24,
  color: number = CRAFT_PALETTE.espresso,
): void {
  const r = size * 0.45;
  const sw = Math.max(2, size * 0.11);

  switch (kind) {
    case 'pause':
      g.roundRect(cx - r * 0.65, cy - r * 0.8, r * 0.42, r * 1.6, 2).fill({ color });
      g.roundRect(cx + r * 0.23, cy - r * 0.8, r * 0.42, r * 1.6, 2).fill({ color });
      break;

    case 'book':
      g.roundRect(cx - r * 0.95, cy - r * 0.72, r * 0.92, r * 1.44, 2).stroke({ color, width: sw });
      g.roundRect(cx + r * 0.03, cy - r * 0.72, r * 0.92, r * 1.44, 2).stroke({ color, width: sw });
      g.moveTo(cx - r * 0.65, cy - r * 0.25).lineTo(cx - r * 0.2, cy - r * 0.25).stroke({ color, width: sw * 0.75 });
      g.moveTo(cx - r * 0.65, cy + r * 0.15).lineTo(cx - r * 0.2, cy + r * 0.15).stroke({ color, width: sw * 0.75 });
      g.moveTo(cx + r * 0.22, cy - r * 0.25).lineTo(cx + r * 0.68, cy - r * 0.25).stroke({ color, width: sw * 0.75 });
      g.moveTo(cx + r * 0.22, cy + r * 0.15).lineTo(cx + r * 0.68, cy + r * 0.15).stroke({ color, width: sw * 0.75 });
      break;

    case 'tap':
      g.circle(cx, cy - r * 0.25, r * 0.52).stroke({ color, width: sw });
      g.circle(cx, cy - r * 0.25, r * 0.2).fill({ color });
      g.moveTo(cx, cy + r * 0.25).lineTo(cx, cy + r * 0.95).stroke({ color, width: sw });
      break;

    case 'stick':
      g.circle(cx, cy, r * 0.85).stroke({ color, width: sw });
      g.circle(cx, cy, r * 0.36).fill({ color });
      break;

    case 'coin':
      g.circle(cx, cy, r * 0.88).fill({ color: 0xd9a84e }).stroke({ color, width: sw });
      g.circle(cx, cy, r * 0.54).stroke({ color, width: sw * 0.75 });
      break;

    case 'star': {
      const pts: number[] = [];
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? r * 0.95 : r * 0.42;
        pts.push(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad);
      }
      g.poly(pts).fill({ color: 0xc98b2c }).stroke({ color, width: sw * 0.85 });
      break;
    }

    case 'clock':
      g.circle(cx, cy, r * 0.88).stroke({ color, width: sw });
      g.moveTo(cx, cy).lineTo(cx, cy - r * 0.52).stroke({ color, width: sw });
      g.moveTo(cx, cy).lineTo(cx + r * 0.42, cy + r * 0.18).stroke({ color, width: sw });
      break;

    case 'flame':
      g.poly([
        cx, cy - r,
        cx + r * 0.68, cy + r * 0.15,
        cx + r * 0.42, cy + r * 0.92,
        cx - r * 0.42, cy + r * 0.92,
        cx - r * 0.68, cy + r * 0.15,
      ])
        .fill({ color: CRAFT_PALETTE.terracotta })
        .stroke({ color, width: sw * 0.85 });
      break;

    case 'heart':
      g.circle(cx - r * 0.4, cy - r * 0.2, r * 0.48).fill({ color });
      g.circle(cx + r * 0.4, cy - r * 0.2, r * 0.48).fill({ color });
      g.poly([cx - r * 0.86, cy - r * 0.05, cx + r * 0.86, cy - r * 0.05, cx, cy + r * 0.9]).fill({ color });
      break;

    case 'swap':
      g.moveTo(cx - r * 0.8, cy - r * 0.35).lineTo(cx + r * 0.7, cy - r * 0.35).stroke({ color, width: sw });
      g.moveTo(cx + r * 0.3, cy - r * 0.72).lineTo(cx + r * 0.75, cy - r * 0.35).lineTo(cx + r * 0.3, cy + r * 0.02).stroke({ color, width: sw });
      g.moveTo(cx + r * 0.8, cy + r * 0.35).lineTo(cx - r * 0.7, cy + r * 0.35).stroke({ color, width: sw });
      g.moveTo(cx - r * 0.3, cy - r * 0.02).lineTo(cx - r * 0.75, cy + r * 0.35).lineTo(cx - r * 0.3, cy + r * 0.72).stroke({ color, width: sw });
      break;

    case 'check':
      g.moveTo(cx - r * 0.7, cy + r * 0.05)
        .lineTo(cx - r * 0.15, cy + r * 0.6)
        .lineTo(cx + r * 0.75, cy - r * 0.55)
        .stroke({ color, width: sw * 1.25 });
      break;

    case 'close':
      g.moveTo(cx - r * 0.65, cy - r * 0.65).lineTo(cx + r * 0.65, cy + r * 0.65).stroke({ color, width: sw });
      g.moveTo(cx + r * 0.65, cy - r * 0.65).lineTo(cx - r * 0.65, cy + r * 0.65).stroke({ color, width: sw });
      break;

    case 'gear': {
      // Hand-inked 8-tooth matte gear cog (replaces raw Unicode ⚙)
      g.circle(cx, cy, r * 0.56).stroke({ color, width: sw });
      g.circle(cx, cy, r * 0.22).fill({ color });
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const x1 = cx + Math.cos(ang) * r * 0.58;
        const y1 = cy + Math.sin(ang) * r * 0.58;
        const x2 = cx + Math.cos(ang) * r * 0.94;
        const y2 = cy + Math.sin(ang) * r * 0.94;
        g.moveTo(x1, y1).lineTo(x2, y2).stroke({ color, width: sw * 1.15, cap: 'round' });
      }
      break;
    }

    case 'play':
      g.poly([
        cx - r * 0.55, cy - r * 0.78,
        cx + r * 0.78, cy,
        cx - r * 0.55, cy + r * 0.78,
      ]).fill({ color });
      break;
  }
}
