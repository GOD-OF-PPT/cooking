import { Container, Graphics, NineSliceSprite, Text } from 'pixi.js';
import type { SafeAreaInsets } from '@platform/PlatformAdapter';
import type { AtlasRegistry } from '@render/AtlasRegistry';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '@render/ViewportScaler';

/** Locked-in zero-plastic matte craft palette matching main-ui-final-boss-one-wrap.jpg */
export const CRAFT_PALETTE = {
  walnutDeep: 0x231710,
  walnutMid: 0x3a2518,
  espresso: 0x3b2416,
  espressoMuted: 0x6b4d37,
  linen: 0xeae0cc,
  linenLight: 0xf4ecdc,
  kraft: 0xc9ae84,
  kraftEdge: 0x9c7e54,
  terracotta: 0xba5a3c,
  terracottaDark: 0x8f3f26,
  cork: 0xb88b5d,
  corkEdge: 0x8a643c,
  stitchRed: 0xa84d3a,
  stitchCream: 0xf3e4cf,
  brass: 0xa5894f,
  brassRim: 0x5c4824,
  sage: 0x5d7a4f,
  amberGold: 0xc98b2c,
  shadow: 0x160d08,
} as const;

export const CRAFT_FONT =
  '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif';

/** Draws a dashed hand-stitched rectangle border inside craft patches and modals. */
export function drawDashedRect(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number,
  dash = 8,
  gap = 5,
  strokeWidth = 2,
): void {
  const drawEdge = (x1: number, y1: number, x2: number, y2: number) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len <= 0) return;
    const ux = dx / len;
    const uy = dy / len;
    let pos = 0;
    while (pos < len) {
      const end = Math.min(pos + dash, len);
      g.moveTo(x1 + ux * pos, y1 + uy * pos);
      g.lineTo(x1 + ux * end, y1 + uy * end);
      pos += dash + gap;
    }
  };

  drawEdge(x, y, x + w, y);
  drawEdge(x + w, y, x + w, y + h);
  drawEdge(x + w, y + h, x, y + h);
  drawEdge(x, y + h, x, y);
  g.stroke({ color, width: strokeWidth, alpha: 0.85 });
}

/** Draws a matte antique brass brad rivet (zero glossy plastic reflection). */
export function drawBrassBrad(g: Graphics, cx: number, cy: number, radius = 6): void {
  g.circle(cx + 1, cy + 2, radius).fill({ color: CRAFT_PALETTE.shadow, alpha: 0.35 });
  g.circle(cx, cy, radius)
    .fill({ color: CRAFT_PALETTE.brass })
    .stroke({ color: CRAFT_PALETTE.brassRim, width: 1.5 });
  g.circle(cx - radius * 0.22, cy - radius * 0.22, radius * 0.3).fill({
    color: 0xd8c188,
    alpha: 0.5,
  });
}

let craftUiTapAudioHook: (() => void) | null = null;
let craftUiAtlases: AtlasRegistry | null = null;

/** Registers a global tactile click SFX hook fired on every Craft button press & modal dismiss. */
export function setCraftUiTapAudioHook(hook: (() => void) | null): void {
  craftUiTapAudioHook = hook;
}

/** Binds loaded macro stop-motion craft textures so all buttons & modals render genuine fabric/wood/cork materiality. */
export function setCraftUiAtlasRegistry(atlases: AtlasRegistry | null): void {
  craftUiAtlases = atlases;
}

/** Builds a clean 9-slice macro craft sprite anchored strictly at top-left (0, 0). */
export function createCraftNineSlice(
  spriteKey: string,
  width: number,
  height: number,
  insetRatio = 0.2,
): NineSliceSprite | null {
  const tex = craftUiAtlases?.getCraftSprite(spriteKey);
  if (!tex) return null;
  const texInsetX = Math.max(8, Math.round(tex.width * insetRatio));
  const texInsetY = Math.max(8, Math.round(tex.height * insetRatio));
  // Keep full source-texture border slices intact; scale uniformly on compact buttons so stitched borders never fold into the center!
  const scale = Math.min(1, width / (texInsetX * 2 + 16), height / (texInsetY * 2 + 16));
  const slice = new NineSliceSprite({
    texture: tex,
    leftWidth: texInsetX,
    topHeight: texInsetY,
    rightWidth: texInsetX,
    bottomHeight: texInsetY,
    width: width / scale,
    height: height / scale,
  });
  slice.scale.set(scale);
  slice.anchor.set(0, 0);
  return slice;
}

/** Scales a Pixi Text down proportionally whenever it exceeds maxWidth (zero clipped/overflowing labels!). */
export function fitTextWidth(txt: Text, maxWidth: number): void {
  txt.scale.set(1);
  if (maxWidth > 0 && txt.width > maxWidth) {
    txt.scale.set(maxWidth / txt.width);
  }
}

/** Extracts redundant Boss prefix brackets (e.g. `【第1章Boss】`) into a clean pill badge + short title. */
export function parseBossStageTitle(title: string): {
  isBoss: boolean;
  badge: string | null;
  cleanTitle: string;
} {
  const m = title.match(/^【([^】]+)】\s*(.+)$/);
  if (m && m[1] && m[2]) {
    return {
      isBoss: /boss/i.test(m[1]),
      badge: m[1].includes('终极') ? '终极BOSS' : 'BOSS',
      cleanTitle: m[2].trim(),
    };
  }
  return { isBoss: false, badge: null, cleanTitle: title.trim() };
}

export interface CraftButtonOptions {
  label: string;
  width: number;
  height: number;
  variant?: 'terracotta' | 'linen' | 'cork' | 'sage' | 'muted';
  fontSize?: number;
  showBrad?: boolean;
  disabled?: boolean;
  onTap: () => void;
}

export function createCraftButton(opts: CraftButtonOptions): Container {
  const {
    label,
    width,
    height,
    variant = 'linen',
    fontSize = 24,
    showBrad = false,
    disabled = false,
    onTap,
  } = opts;

  const root = new Container();
  const body = new Container();
  root.addChild(body);

  let fillColor: number = CRAFT_PALETTE.linen;
  let edgeColor: number = CRAFT_PALETTE.kraft;
  let stitchColor: number = CRAFT_PALETTE.stitchRed;
  let textColor: number = CRAFT_PALETTE.espresso;

  if (variant === 'terracotta') {
    fillColor = CRAFT_PALETTE.terracotta;
    edgeColor = CRAFT_PALETTE.kraft;
    stitchColor = CRAFT_PALETTE.stitchCream;
    textColor = CRAFT_PALETTE.linenLight;
  } else if (variant === 'cork') {
    fillColor = CRAFT_PALETTE.cork;
    edgeColor = CRAFT_PALETTE.corkEdge;
    stitchColor = CRAFT_PALETTE.espresso;
    textColor = CRAFT_PALETTE.walnutDeep;
  } else if (variant === 'sage') {
    fillColor = CRAFT_PALETTE.sage;
    edgeColor = CRAFT_PALETTE.kraft;
    stitchColor = CRAFT_PALETTE.stitchCream;
    textColor = CRAFT_PALETTE.linenLight;
  } else if (variant === 'muted') {
    fillColor = 0xc5baa6;
    edgeColor = 0x9b8f7a;
    stitchColor = 0x7b705e;
    textColor = 0x5c5244;
  }

  const shadow = new Graphics();
  shadow.roundRect(2, 6, width - 4, height - 2, 12).fill({ color: CRAFT_PALETTE.shadow, alpha: 0.42 });
  root.addChildAt(shadow, 0);

  const spriteKey =
    variant === 'terracotta'
      ? 'ui_btn_terracotta'
      : variant === 'cork'
        ? 'ui_btn_cork'
        : 'ui_btn_linen';
  const texturedPatch = createCraftNineSlice(spriteKey, width, height, 0.22);
  if (texturedPatch) {
    if (variant === 'sage') {
      texturedPatch.tint = 0x769a68;
      textColor = 0xfbf7ee;
    } else if (variant === 'muted') {
      texturedPatch.tint = 0xcac0ae;
      textColor = 0x5c5244;
    }
    body.addChild(texturedPatch);
    if (showBrad && variant !== 'cork') {
      const bradG = new Graphics();
      drawBrassBrad(bradG, width / 2, 13, 5);
      body.addChild(bradG);
    }
  } else {
    const bg = new Graphics();
    bg.roundRect(0, 0, width, height, 12)
      .fill({ color: fillColor })
      .stroke({ color: edgeColor, width: 3.5 });
    drawDashedRect(bg, 8, 8, width - 16, height - 16, stitchColor, 7, 5, 1.8);
    if (showBrad) {
      drawBrassBrad(bg, width / 2, 13, 5);
    }
    body.addChild(bg);
  }

  const txt = new Text({
    text: label,
    style: {
      fontFamily: CRAFT_FONT,
      fontSize,
      fontWeight: '800',
      fill: textColor,
      letterSpacing: 1,
    },
  });
  txt.anchor.set(0.5);
  txt.position.set(width / 2, showBrad ? height / 2 + 5 : height / 2);
  fitTextWidth(txt, Math.max(24, width - 22));
  body.addChild(txt);

  if (disabled) {
    root.alpha = 0.65;
    return root;
  }

  root.eventMode = 'static';
  root.cursor = 'pointer';

  let pressed = false;
  const resetPose = () => {
    pressed = false;
    body.y = 0;
    shadow.alpha = 1;
  };

  root.on('pointerover', () => {
    if (!pressed) body.y = -1;
  });
  root.on('pointerout', resetPose);
  root.on('pointerdown', () => {
    pressed = true;
    body.y = 3;
    shadow.alpha = 0.55;
    craftUiTapAudioHook?.();
  });
  root.on('pointerup', () => {
    if (!pressed) return;
    resetPose();
    onTap();
  });
  root.on('pointerupoutside', resetPose);

  return root;
}

export interface CraftModalShell {
  overlay: Container;
  panel: Container;
  content: Container;
  close: () => void;
}

export function createCraftModal(opts: {
  title: string;
  subtitle?: string;
  width?: number;
  height?: number;
  onClose: () => void;
}): CraftModalShell {
  const width = opts.width ?? 670;
  const height = opts.height ?? 980;
  const overlay = new Container();

  // Warm walnut dark backdrop scrim
  const scrim = new Graphics();
  scrim.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x140c07, alpha: 0.78 });
  scrim.eventMode = 'static';
  scrim.on('pointertap', () => {
    craftUiTapAudioHook?.();
    opts.onClose();
  });
  overlay.addChild(scrim);

  const panel = new Container();
  panel.position.set((DESIGN_WIDTH - width) / 2, Math.max(108, (DESIGN_HEIGHT - height) / 2));
  panel.eventMode = 'static'; // prevent clicks bubbling to scrim
  overlay.addChild(panel);

  // Outer cardboard shadow + genuine woven stitched linen texture panel (zero flat HTML box!)
  const frameShadow = new Graphics();
  frameShadow.roundRect(6, 12, width - 4, height - 4, 20).fill({ color: CRAFT_PALETTE.shadow, alpha: 0.56 });
  panel.addChild(frameShadow);

  const linenSlice = createCraftNineSlice('ui_btn_linen', width, height, 0.16);
  if (linenSlice) {
    panel.addChild(linenSlice);
    const brads = new Graphics();
    drawBrassBrad(brads, 30, 30, 6);
    drawBrassBrad(brads, width - 30, 30, 6);
    drawBrassBrad(brads, 30, height - 30, 6);
    drawBrassBrad(brads, width - 30, height - 30, 6);
    panel.addChild(brads);
  } else {
    const frame = new Graphics();
    frame
      .roundRect(0, 0, width, height, 18)
      .fill({ color: CRAFT_PALETTE.kraft })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 3 });
    frame.roundRect(10, 10, width - 20, height - 20, 13).fill({ color: CRAFT_PALETTE.linen });
    drawDashedRect(frame, 18, 18, width - 36, height - 36, CRAFT_PALETTE.stitchRed, 9, 6, 2);
    drawBrassBrad(frame, 28, 28, 6);
    drawBrassBrad(frame, width - 28, 28, 6);
    drawBrassBrad(frame, 28, height - 28, 6);
    drawBrassBrad(frame, width - 28, height - 28, 6);
    panel.addChild(frame);
  }

  // Header band
  const titleText = new Text({
    text: opts.title,
    style: {
      fontFamily: CRAFT_FONT,
      fontSize: 32,
      fontWeight: '900',
      fill: CRAFT_PALETTE.espresso,
      letterSpacing: 1.5,
    },
  });
  titleText.position.set(42, 34);
  fitTextWidth(titleText, Math.max(120, width - 208));
  panel.addChild(titleText);

  if (opts.subtitle) {
    const sub = new Text({
      text: opts.subtitle,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 16,
        fill: CRAFT_PALETTE.espressoMuted,
      },
    });
    sub.position.set(42, 76);
    fitTextWidth(sub, Math.max(120, width - 208));
    panel.addChild(sub);
  }

  // Close button on modal top-right (well below global WeChat capsule y=16..84)
  const closeBtn = createCraftButton({
    label: '✕ 关闭',
    width: 112,
    height: 48,
    variant: 'cork',
    fontSize: 20,
    onTap: () => opts.onClose(),
  });
  closeBtn.position.set(width - 148, 34);
  panel.addChild(closeBtn);

  // Horizontal divider stitch
  const divider = new Graphics();
  divider
    .moveTo(36, 112)
    .lineTo(width - 36, 112)
    .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2, alpha: 0.65 });
  panel.addChild(divider);

  const content = new Container();
  content.position.set(36, 126);
  panel.addChild(content);

  return {
    overlay,
    panel,
    content,
    close: opts.onClose,
  };
}

/** Toggleable visual overlay showing exact WeChat capsule & Home Indicator forbidden zones. */
export function createSafeAreaOverlay(insets: SafeAreaInsets): Container {
  const layer = new Container();
  layer.eventMode = 'none';
  const g = new Graphics();

  const c = insets.capsuleRect;
  g.roundRect(c.x, c.y, c.w, c.h, c.h / 2)
    .fill({ color: 0x059669, alpha: 0.22 })
    .stroke({ color: 0x34d399, width: 3 });

  // Mock capsule icons
  g.circle(c.x + 48, c.y + c.h / 2, 5).fill({ color: 0xffffff, alpha: 0.85 });
  g.circle(c.x + 66, c.y + c.h / 2, 7).fill({ color: 0xffffff, alpha: 0.85 });
  g.circle(c.x + 84, c.y + c.h / 2, 5).fill({ color: 0xffffff, alpha: 0.85 });
  g.moveTo(c.x + c.w / 2 + 6, c.y + 16)
    .lineTo(c.x + c.w / 2 + 6, c.y + c.h - 16)
    .stroke({ color: 0xffffff, width: 2, alpha: 0.45 });
  g.circle(c.x + c.w - 42, c.y + c.h / 2, 13).stroke({ color: 0xffffff, width: 3, alpha: 0.85 });
  g.circle(c.x + c.w - 42, c.y + c.h / 2, 5).fill({ color: 0xffffff, alpha: 0.85 });

  // Bottom 34px Home Indicator guard
  g.rect(0, DESIGN_HEIGHT - insets.bottom, DESIGN_WIDTH, insets.bottom).fill({
    color: 0x059669,
    alpha: 0.16,
  });
  g.roundRect(DESIGN_WIDTH / 2 - 120, DESIGN_HEIGHT - 18, 240, 8, 4).fill({
    color: 0xffffff,
    alpha: 0.6,
  });

  layer.addChild(g);

  const label = new Text({
    text: '微信胶囊安全区 180×68',
    style: {
      fontFamily: CRAFT_FONT,
      fontSize: 14,
      fontWeight: '700',
      fill: 0xa7f3d0,
    },
  });
  label.position.set(c.x + 6, c.y + c.h + 6);
  layer.addChild(label);

  return layer;
}
