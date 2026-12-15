import { Application, Container, Graphics, RenderTexture, Sprite } from 'pixi.js';
import type { LevelThemeTextures } from '@data/types';
import { CRAFT_PALETTE } from '@ui/CraftComponents';
import type { AtlasRegistry } from './AtlasRegistry';

export const KITCHEN_TOP_Y = 308;
export const KITCHEN_HEIGHT = 544;
export const KITCHEN_BOTTOM_Y = KITCHEN_TOP_Y + KITCHEN_HEIGHT; // 852

export interface BoardProjection {
  cols: number;
  rows: number;
  tileW: number;
  tileH: number;
  scale: number;
  originX: number;
  originY: number;
}

/**
 * Cutaway Miniature Wooden Shawarma Stall Projection (Y: 308..852, 544px tall × 750px wide):
 * - Top ~94px exposes the real handcrafted balsa-wood back wall with wooden pickle shelves, hanging spatulas & corner lanterns!
 * - Left & right ~38px frame the balsa-wood cutaway stall walls!
 * - Playable 8×6 / 9×7 terracotta tile floor sits cleanly inside X: 39..711, Y: 404..846!
 */
export function computeBoardProjection(cols: number, rows: number): BoardProjection {
  const usableW = 672;
  const usableH = 442;
  const tileW = Math.floor(usableW / Math.max(1, cols));
  const tileH = Math.floor(usableH / Math.max(1, rows));
  const scale = Math.min(tileW / 86, tileH / 76);
  const boardW = cols * tileW;
  const boardH = rows * tileH;
  const originX = Math.round((750 - boardW) / 2);
  const originY = Math.round(KITCHEN_TOP_Y + 94 + (usableH - boardH) / 2);
  return { cols, rows, tileW, tileH, scale, originX, originY };
}

export function gridToScreen(proj: BoardProjection, gx: number, gy: number): { x: number; y: number } {
  return {
    x: proj.originX + (gx + 0.5) * proj.tileW,
    y: proj.originY + (gy + 0.5) * proj.tileH,
  };
}

export function screenToGrid(proj: BoardProjection, sx: number, sy: number): { x: number; y: number } | null {
  const gx = Math.floor((sx - proj.originX) / proj.tileW);
  const gy = Math.floor((sy - proj.originY) / proj.tileH);
  if (gx < 0 || gy < 0 || gx >= proj.cols || gy >= proj.rows) return null;
  return { x: gx, y: gy };
}

export interface BakedStageLayers {
  container: Container;
  leftHalf: Sprite | null;
  rightHalf: Sprite | null;
  destroy: () => void;
}

const CHAPTER_TINTS: Record<number, { surround: number; tint: number; wallBeam: number; chasm: number; cabinetry: number }> = {
  1: { surround: 0x3b2416, tint: 0xffffff, wallBeam: 0x7c5333, chasm: 0x1e130c, cabinetry: 0xa67c52 },
  2: { surround: 0x323942, tint: 0xe3eaf2, wallBeam: 0x5c6670, chasm: 0x24282e, cabinetry: 0x9b7f62 },
  3: { surround: 0x1d4354, tint: 0xeed9bf, wallBeam: 0x6b4528, chasm: 0x0e2a38, cabinetry: 0x8a5e3c },
  4: { surround: 0x2c171c, tint: 0xd8c3cd, wallBeam: 0x5c3632, chasm: 0x1a0b0d, cabinetry: 0x6c4a42 },
};

/**
 * Cutaway Shawarma Stall Offscreen RenderTexture Baker (Y: 308..852):
 * Renders the Home-Screen-matching balsa-wood stall back wall (with spice/pickle shelves & lanterns),
 * terracotta tile floor, recessed chasms, and continuous built-in perimeter wooden cabinetry
 * (eliminating the 22 repetitive floating shipping boxes!).
 */
export function bakeStaticDiorama(
  app: Application,
  atlases: AtlasRegistry,
  proj: BoardProjection,
  asciiMap: readonly string[],
  chapter: number,
  _themeTextures: LevelThemeTextures | null,
  hasTruckSplit: boolean,
): BakedStageLayers {
  const theme = CHAPTER_TINTS[chapter] ?? CHAPTER_TINTS[1]!;
  const root = new Container();

  const bg = new Graphics();
  bg.rect(0, KITCHEN_TOP_Y, 750, KITCHEN_HEIGHT).fill({ color: theme.surround });
  // Seamless wooden sill beam joining Upper Street Window (Y=308) into the cutaway stall interior
  bg.rect(0, KITCHEN_TOP_Y, 750, 8).fill({ color: theme.wallBeam });
  // Lower wooden plinth trim joining back-kitchen into Foreground Butcher-Block Workbench (Y=852)
  bg.rect(0, KITCHEN_BOTTOM_Y - 6, 750, 6).fill({ color: theme.wallBeam });
  root.addChild(bg);

  const floorPhoto = atlases.getCraftBackdrop('bg_diorama_floor');

  const buildSection = (xMin: number, xMax: number): { sprite: Sprite; rt: RenderTexture } => {
    const temp = new Container();
    const isWhole = xMin === 0 && xMax === proj.cols - 1;
    const boardX0 = proj.originX + xMin * proj.tileW;
    const boardW = (xMax - xMin + 1) * proj.tileW;

    if (floorPhoto) {
      if (isWhole) {
        const sp = new Sprite(floorPhoto);
        sp.position.set(0, KITCHEN_TOP_Y);
        sp.width = 750;
        sp.height = KITCHEN_HEIGHT;
        sp.tint = theme.tint;
        temp.addChild(sp);
      } else {
        // Split food truck half-chassis
        const padX = 12;
        const sp = new Sprite(floorPhoto);
        sp.position.set(boardX0 - padX, KITCHEN_TOP_Y + 6);
        sp.width = boardW + padX * 2;
        sp.height = KITCHEN_HEIGHT - 12;
        sp.tint = theme.tint;
        temp.addChild(sp);

        // Wooden food-truck frame rail outline
        const rail = new Graphics();
        rail
          .roundRect(boardX0 - padX, KITCHEN_TOP_Y + 8, boardW + padX * 2, KITCHEN_HEIGHT - 16, 10)
          .stroke({ color: theme.wallBeam, width: 5 });
        temp.addChild(rail);
      }
    } else {
      const fallback = new Graphics();
      fallback
        .roundRect(boardX0 - 8, proj.originY - 12, boardW + 16, proj.rows * proj.tileH + 24, 8)
        .fill({ color: 0xe6d4b8 })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 2.5 });
      temp.addChild(fallback);
    }

    // Continuous built-in balsa-wood perimeter cabinetry for inert '#' wall counters + chasms ('~')
    const gridG = new Graphics();
    for (let gy = 0; gy < proj.rows; gy++) {
      for (let gx = xMin; gx <= xMax; gx++) {
        const ch = asciiMap[gy]?.[gx] ?? '.';
        const tx = proj.originX + gx * proj.tileW;
        const ty = proj.originY + gy * proj.tileH;
        const isPerim = gx === 0 || gx === proj.cols - 1 || gy === 0 || gy === proj.rows - 1;

        if (ch === '~') {
          gridG
            .rect(tx, ty, proj.tileW, proj.tileH)
            .fill({ color: theme.chasm, alpha: 0.94 })
            .stroke({ color: 0x0b0604, width: 2, alpha: 0.65 });
          if (chapter === 4) {
            gridG.rect(tx + 7, ty + 7, proj.tileW - 14, proj.tileH - 14).fill({
              color: 0xc24124,
              alpha: 0.28,
            });
          } else if (chapter === 3) {
            gridG.rect(tx + 4, ty + 4, proj.tileW - 8, proj.tileH - 8).fill({
              color: 0x164e63,
              alpha: 0.55,
            });
          } else if (chapter === 2) {
            // Dashed highway lane markings in split truck gap
            gridG.rect(tx + proj.tileW / 2 - 3, ty + 14, 6, proj.tileH - 28).fill({
              color: 0xe2d5b7,
              alpha: 0.45,
            });
          }
        } else if (ch === '#' && isPerim) {
          // Seamless continuous built-in wooden kitchen cabinetry (flush between adjacent perimeter '#' tiles — zero blocky gaps!)
          const hasL = gx > xMin && (asciiMap[gy]?.[gx - 1] ?? '.') === '#';
          const hasR = gx < xMax && (asciiMap[gy]?.[gx + 1] ?? '.') === '#';
          const hasU = gy > 0 && (asciiMap[gy - 1]?.[gx] ?? '.') === '#';
          const hasD = gy < proj.rows - 1 && (asciiMap[gy + 1]?.[gx] ?? '.') === '#';
          const x0 = tx + (hasL ? 0 : 4);
          const y0 = ty + (hasU ? 0 : 4);
          const w0 = proj.tileW - (hasL ? 0 : 4) - (hasR ? 0 : 4);
          const h0 = proj.tileH - (hasU ? 0 : 4) - (hasD ? 0 : 4);

          // Continuous warm oiled-balsa counter slab
          gridG.rect(x0, y0, w0, h0).fill({ color: theme.cabinetry, alpha: 0.92 });
          // Subtle inner butcher-block wood plank grain
          gridG
            .rect(x0 + (hasL ? 0 : 4), y0 + (hasU ? 0 : 4), w0 - (hasL ? 0 : 4) - (hasR ? 0 : 4), h0 - (hasU ? 0 : 4) - (hasD ? 0 : 4))
            .fill({ color: 0xdec29b, alpha: 0.22 });
          // Crisp dark walnut trim ONLY on exposed counter edges (never between joined cabinets!)
          if (!hasU) gridG.moveTo(x0, y0).lineTo(x0 + w0, y0).stroke({ color: 0x4b2f1c, width: 2.2 });
          if (!hasD) gridG.moveTo(x0, y0 + h0).lineTo(x0 + w0, y0 + h0).stroke({ color: 0x3b2416, width: 2.6 });
          if (!hasL) gridG.moveTo(x0, y0).lineTo(x0, y0 + h0).stroke({ color: 0x4b2f1c, width: 2.2 });
          if (!hasR) gridG.moveTo(x0 + w0, y0).lineTo(x0 + w0, y0 + h0).stroke({ color: 0x4b2f1c, width: 2.2 });
        } else {
          // Subtle clay floor tile seam for spatial clarity
          gridG
            .rect(tx, ty, proj.tileW, proj.tileH)
            .stroke({ color: 0x3b2416, width: 1, alpha: 0.12 });
        }
      }
    }
    temp.addChild(gridG);

    const rt = RenderTexture.create({ width: 750, height: KITCHEN_HEIGHT, resolution: 1 });
    temp.position.set(0, -KITCHEN_TOP_Y);
    app.renderer.render({ container: temp, target: rt, clear: true });
    temp.destroy({ children: true });

    const sprite = new Sprite(rt);
    sprite.position.set(0, KITCHEN_TOP_Y);
    return { sprite, rt };
  };

  const texturesToFree: RenderTexture[] = [];
  let leftHalf: Sprite | null = null;
  let rightHalf: Sprite | null = null;

  if (hasTruckSplit) {
    const left = buildSection(0, 2);
    const right = buildSection(4, proj.cols - 1);
    leftHalf = left.sprite;
    rightHalf = right.sprite;
    texturesToFree.push(left.rt, right.rt);
    root.addChild(leftHalf, rightHalf);
  } else {
    const whole = buildSection(0, proj.cols - 1);
    texturesToFree.push(whole.rt);
    root.addChild(whole.sprite);
  }

  return {
    container: root,
    leftHalf,
    rightHalf,
    destroy: () => {
      for (const rt of texturesToFree) rt.destroy(true);
      root.destroy({ children: true });
    },
  };
}
