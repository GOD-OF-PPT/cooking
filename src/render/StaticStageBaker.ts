import { Application, Container, Graphics, RenderTexture, Sprite } from 'pixi.js';
import type { LevelThemeTextures } from '@data/types';
import { CRAFT_PALETTE } from '@ui/CraftComponents';
import type { AtlasRegistry } from './AtlasRegistry';

export const KITCHEN_TOP_Y = 314;
export const KITCHEN_HEIGHT = 534;
export const KITCHEN_BOTTOM_Y = KITCHEN_TOP_Y + KITCHEN_HEIGHT; // 848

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
 * Zero-border edge-to-edge 9:16 dollhouse projection filling Y: 314..848 (534px tall × 750px wide):
 * - 8×6 campaign grids -> 91×83px tiles (~45×41 CSS px on 375px phone!)
 * - 9×7 Co-op grids    -> 81×71px tiles (~40×36 CSS px on 375px phone!)
 * Eliminates the old 170px black-purple dead space completely!
 */
export function computeBoardProjection(cols: number, rows: number): BoardProjection {
  const usableW = 730;
  const usableH = 502;
  const tileW = Math.floor(usableW / Math.max(1, cols));
  const tileH = Math.floor(usableH / Math.max(1, rows));
  const scale = Math.min(tileW / 86, tileH / 76);
  const boardW = cols * tileW;
  const boardH = rows * tileH;
  const originX = Math.round((750 - boardW) / 2);
  const originY = Math.round(KITCHEN_TOP_Y + (KITCHEN_HEIGHT - boardH) / 2 + 4);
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

const CHAPTER_TINTS: Record<number, { surround: number; tint: number; wallBeam: number; chasm: number }> = {
  1: { surround: 0x3a2518, tint: 0xffffff, wallBeam: 0x6f4a2e, chasm: 0x1c120c },
  2: { surround: 0x2c333c, tint: 0xdce4ee, wallBeam: 0x5c6670, chasm: 0x181e24 },
  3: { surround: 0x1d4150, tint: 0xe8d0b5, wallBeam: 0x6b4528, chasm: 0x0e2a38 },
  4: { surround: 0x2a181d, tint: 0xcfbcc7, wallBeam: 0x5c3632, chasm: 0x1a0c0e },
};

/**
 * Seamless Full-Width Offscreen RenderTexture Baker (Y: 314..848):
 * Fuses the real handcrafted terracotta-tile & balsa-wood dollhouse floor photograph
 * directly beneath the upper service window sill and above the foreground butcher-block bar —
 * ZERO dark dead space, 1–2 Draw Calls!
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

  // Warm wood studio frame backdrop behind chasm splits (never raw black void!)
  const bg = new Graphics();
  bg.rect(0, KITCHEN_TOP_Y, 750, KITCHEN_HEIGHT).fill({ color: theme.surround });
  // Seamless wooden sill lip joining Upper Street Window (Y=314) into the kitchen back wall
  bg.rect(0, KITCHEN_TOP_Y, 750, 12).fill({ color: theme.wallBeam });
  bg.rect(0, KITCHEN_TOP_Y + 12, 750, 6).fill({ color: 0x160d08, alpha: 0.35 });
  // Seamless lower wooden plinth lip joining kitchen floor into foreground workbench (Y=848)
  bg.rect(0, KITCHEN_BOTTOM_Y - 12, 750, 12).fill({ color: theme.wallBeam });
  root.addChild(bg);

  const floorPhoto = atlases.getCraftBackdrop('bg_diorama_floor');

  const buildSection = (xMin: number, xMax: number): { sprite: Sprite; rt: RenderTexture } => {
    const temp = new Container();
    const boardX0 = proj.originX + xMin * proj.tileW;
    const boardW = (xMax - xMin + 1) * proj.tileW;
    const boardH = proj.rows * proj.tileH;

    if (floorPhoto) {
      const padX = hasTruckSplit ? 6 : 12;
      const sp = new Sprite(floorPhoto);
      sp.position.set(boardX0 - padX, proj.originY - 14);
      sp.width = boardW + padX * 2;
      sp.height = boardH + 28;
      sp.tint = theme.tint;
      temp.addChild(sp);
    } else {
      const fallback = new Graphics();
      fallback
        .roundRect(boardX0 - 6, proj.originY - 10, boardW + 12, boardH + 20, 8)
        .fill({ color: 0xe6d4b8 })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 2.5 });
      temp.addChild(fallback);
    }

    // Crisp subtle clay tile grout seams & dark recessed chasms ('~')
    const gridG = new Graphics();
    for (let gy = 0; gy < proj.rows; gy++) {
      for (let gx = xMin; gx <= xMax; gx++) {
        const ch = asciiMap[gy]?.[gx] ?? '.';
        const tx = proj.originX + gx * proj.tileW;
        const ty = proj.originY + gy * proj.tileH;
        if (ch === '~') {
          gridG
            .rect(tx, ty, proj.tileW, proj.tileH)
            .fill({ color: theme.chasm, alpha: 0.94 })
            .stroke({ color: 0x0b0604, width: 2, alpha: 0.65 });
          if (chapter === 4) {
            gridG.rect(tx + 8, ty + 8, proj.tileW - 16, proj.tileH - 16).fill({
              color: 0xc24124,
              alpha: 0.22,
            });
          } else if (chapter === 3) {
            gridG.rect(tx + 4, ty + 4, proj.tileW - 8, proj.tileH - 8).fill({
              color: 0x164e63,
              alpha: 0.5,
            });
          }
        } else {
          gridG
            .rect(tx, ty, proj.tileW, proj.tileH)
            .stroke({ color: 0x3b2416, width: 1, alpha: 0.14 });
        }
      }
    }
    temp.addChild(gridG);

    // Soft ambient occlusion shadow along top pass-through sill
    const ao = new Graphics();
    ao.rect(boardX0, proj.originY, boardW, 12).fill({ color: 0x1a0f08, alpha: 0.22 });
    temp.addChild(ao);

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
