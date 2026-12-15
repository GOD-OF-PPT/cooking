import { Application, Container, Graphics, RenderTexture, Sprite } from 'pixi.js';
import type { LevelThemeTextures } from '@data/types';
import { CRAFT_PALETTE } from '@ui/CraftComponents';
import type { AtlasRegistry } from './AtlasRegistry';

export interface BoardProjection {
  cols: number;
  rows: number;
  tileW: number;
  tileH: number;
  scale: number;
  originX: number;
  originY: number;
}

export function computeBoardProjection(cols: number, rows: number): BoardProjection {
  const scale = cols >= 9 || rows >= 7 ? 0.88 : 1.0;
  const tileW = Math.round(84 * scale);
  const tileH = Math.round(64 * scale);
  const boardW = cols * tileW;
  const boardH = rows * tileH;
  const originX = Math.round((750 - boardW) / 2);
  const originY = Math.round(360 + (580 - boardH) / 2 + 22);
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

const CHAPTER_TINTS: Record<number, { voidCol: number; tint: number; plinth: number; wall: number; chasm: number }> = {
  1: { voidCol: 0x2c1d13, tint: 0xffffff, plinth: 0xa45638, wall: 0xd9c2a0, chasm: 0x1c120c },
  2: { voidCol: 0x242b33, tint: 0xd7e1eb, plinth: 0x52606e, wall: 0xc97b42, chasm: 0x181e24 },
  3: { voidCol: 0x173947, tint: 0xe6cdb2, plinth: 0x6b4528, wall: 0x874525, chasm: 0x0e2a38 },
  4: { voidCol: 0x211419, tint: 0xcab9c4, plinth: 0x59312e, wall: 0x6b4d6e, chasm: 0x1a0c0e },
};

/**
 * Offscreen RenderTexture baker using the REAL macro stop-motion handcrafted terracotta tile
 * & balsa wood diorama floor photograph (`bg_diorama_floor.webp`), keeping L01-L04 at 1-2 Draw Calls!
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

  // L00 Dark walnut studio tabletop surround behind the miniature diorama box
  const bg = new Graphics();
  bg.rect(0, 360, 750, 580).fill({ color: theme.voidCol });
  root.addChild(bg);

  const floorPhoto = atlases.getCraftBackdrop('bg_diorama_floor');

  const buildSection = (xMin: number, xMax: number): { sprite: Sprite; rt: RenderTexture } => {
    const temp = new Container();
    const boardX0 = proj.originX + xMin * proj.tileW;
    const boardW = (xMax - xMin + 1) * proj.tileW;
    const boardH = proj.rows * proj.tileH;

    // Ground drop shadow under the wooden diorama box
    const shadow = new Graphics();
    shadow
      .roundRect(boardX0 - 10, proj.originY - 30, boardW + 20, boardH + 74, 14)
      .fill({ color: 0x0d0704, alpha: 0.55 });
    temp.addChild(shadow);

    if (floorPhoto) {
      // Mask real macro stop-motion terracotta-tile diorama box cleanly to this section
      const boxW = boardW + 18;
      const boxH = boardH + 66;
      const sp = new Sprite(floorPhoto);
      // Crop inner tabletop framing so wooden border & terracotta brick plinth align neatly!
      sp.position.set(boardX0 - 9, proj.originY - 34);
      sp.width = boxW;
      sp.height = boxH;
      sp.tint = theme.tint;
      temp.addChild(sp);
    } else {
      const fallback = new Graphics();
      fallback
        .roundRect(boardX0 - 6, proj.originY - 34, boardW + 12, boardH + 62, 10)
        .fill({ color: 0xe6d4b8 })
        .stroke({ color: CRAFT_PALETTE.espresso, width: 2.5 });
      temp.addChild(fallback);
    }

    // Subtle crisp grid seams & dark recessed chasms ('~') cut cleanly through the diorama floor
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
            .stroke({ color: 0x0b0604, width: 2, alpha: 0.6 });
          if (chapter === 4) {
            // Subtle warm volcanic ember glow inside chasm
            gridG.rect(tx + 8, ty + 8, proj.tileW - 16, proj.tileH - 16).fill({
              color: 0xb9381c,
              alpha: 0.16,
            });
          } else if (chapter === 3) {
            gridG.rect(tx + 4, ty + 4, proj.tileW - 8, proj.tileH - 8).fill({
              color: 0x164e63,
              alpha: 0.45,
            });
          }
        } else {
          gridG
            .rect(tx, ty, proj.tileW, proj.tileH)
            .stroke({ color: 0x3b2416, width: 1, alpha: 0.16 });
        }
      }
    }
    temp.addChild(gridG);

    // Subtle warm balsa edge shadow under north wall
    const ao = new Graphics();
    ao.rect(boardX0, proj.originY, boardW, 10).fill({ color: 0x1a0f08, alpha: 0.2 });
    temp.addChild(ao);

    const rt = RenderTexture.create({ width: 750, height: 580, resolution: 1 });
    temp.position.set(0, -360);
    app.renderer.render({ container: temp, target: rt, clear: true });
    temp.destroy({ children: true });

    const sprite = new Sprite(rt);
    sprite.position.set(0, 360);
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
