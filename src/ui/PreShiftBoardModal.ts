import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { AudioManager } from '@audio/AudioManager';
import type { GameCatalog } from '@data/loader';
import type { CampaignLevelSpec } from '@data/types';
import type { AtlasRegistry } from '@render/AtlasRegistry';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '@render/ViewportScaler';
import type { OldManDuty, ShiftThemeId } from '@sim/types';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftButton,
  createCraftNineSlice,
  drawBrassBrad,
  drawDashedRect,
  fitTextWidth,
  parseBossStageTitle,
} from './CraftComponents';

export interface PreShiftBoardOptions {
  catalog: GameCatalog;
  atlases: AtlasRegistry;
  audio: AudioManager;
  levelId: string;
  title: string;
  levelSpec: CampaignLevelSpec | null;
  shiftTheme: ShiftThemeId;
  initialDuty: OldManDuty;
  unlockedRecipes: readonly string[];
  onStartShift: (chosenDuty: OldManDuty) => void;
}

const DUTY_CARDS: ReadonlyArray<{
  duty: OldManDuty;
  title: string;
  desc: string;
  tag: string;
}> = [
  {
    duty: 'FRY_PREP',
    title: '切炸岗',
    desc: '专盯切土豆/蔬菜\n与炸锅起锅防糊',
    tag: '推荐多炸物关卡',
  },
  {
    duty: 'SPIT_SOUP',
    title: '烤肉汤饮岗',
    desc: '专盯削烤肉、补酱\n煲汤洗碗与饮品',
    tag: '推荐快节奏/汤饮关',
  },
  {
    duty: 'HALL_GUARD',
    title: '大堂防盗岗',
    desc: '自动拍摸金贼、敲\n逃单乞丐并收金币',
    tag: '推荐夜市/Boss关',
  },
];

const THEME_META: Record<ShiftThemeId, { badge: string; detail: string; color: number }> = {
  NORMAL: {
    badge: '烟火老街 · 常规营业',
    detail: '今日客流稳步攀升，盯紧粗陶碗余量及时补料！',
    color: CRAFT_PALETTE.sage,
  },
  FRIES_FEST: {
    badge: '黄金脆薯节 · 溢价 +30%',
    detail: '含脆薯卷与薯条盒今日享 +30% 主题小费，炸锅别停火！',
    color: CRAFT_PALETTE.amberGold,
  },
  GRILL_NIGHT: {
    badge: '铁板焦香夜 · 溢价 +35%',
    detail: '压烤卷与黄铜表盘“黄金焦脆”卡秒出炉享巨额溢价！',
    color: CRAFT_PALETTE.terracotta,
  },
  VIP_INSPECTION: {
    badge: '美食评委巡访 · 溢价 +35%',
    detail: '严苛评委与高峰客流驾到！零失误完美出餐享 +35% 打赏！',
    color: 0x991b1b,
  },
};

/**
 * V6 Pre-Shift Corkboard & Kraft Clipboard Ritual (`开店前 · 今日备菜与老头定岗`, inspired by Dave the Diver):
 * Gives every shift a crisp 5-second tactical ceremony: read today's theme/rush forecast,
 * snap the brass clip onto Red-Fez Old Man's duty post, and pull open the stall shutters!
 */
export class PreShiftBoardModal {
  public readonly view = new Container();

  private readonly opts: PreShiftBoardOptions;
  private selectedDuty: OldManDuty;

  constructor(opts: PreShiftBoardOptions) {
    this.opts = opts;
    this.selectedDuty = opts.initialDuty;
    this.render();
  }

  private render(): void {
    this.view.removeChildren().forEach((c) => c.destroy({ children: true }));

    // 1. Warm espresso shutter backdrop scrim
    const scrim = new Graphics();
    scrim.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x160d08, alpha: 0.78 });
    scrim.eventMode = 'static';
    this.view.addChild(scrim);

    const cardW = 668;
    const cardH = 928;
    const cardX = Math.round((DESIGN_WIDTH - cardW) / 2);
    const cardY = Math.round((DESIGN_HEIGHT - cardH) / 2 + 16);

    const panel = new Container();
    panel.position.set(cardX, cardY);
    panel.eventMode = 'static';
    this.view.addChild(panel);

    // 2. Textured Corkboard / Linen Frame + Top Awning Trim
    const shadow = new Graphics();
    shadow.roundRect(6, 12, cardW - 4, cardH - 4, 20).fill({ color: 0x0b0604, alpha: 0.56 });
    panel.addChild(shadow);

    const corkBack = createCraftNineSlice('ui_btn_cork', cardW, cardH, 0.14);
    if (corkBack) {
      panel.addChild(corkBack);
    } else {
      const fb = new Graphics();
      fb.roundRect(0, 0, cardW, cardH, 20)
        .fill({ color: CRAFT_PALETTE.cork })
        .stroke({ color: CRAFT_PALETTE.walnutDeep, width: 3.5 });
      panel.addChild(fb);
    }

    const awningTex = this.opts.atlases.getCraftSprite('ui_awning_trim');
    if (awningTex) {
      const tileW = (cardW - 28) / 4;
      const tileH = Math.round((tileW / awningTex.width) * awningTex.height * 0.72);
      for (let i = 0; i < 4; i++) {
        const sp = new Sprite(awningTex);
        sp.anchor.set(0, 0);
        sp.position.set(14 + i * tileW, -20);
        sp.width = tileW + 1;
        sp.height = tileH;
        panel.addChild(sp);
      }
    }

    // 3. Walnut Signboard Title (`开店前 · 今日营业备忘`)
    const signW = 420;
    const signH = 68;
    const signX = Math.round((cardW - signW) / 2);
    const plaque = createCraftNineSlice('ui_walnut_plaque', signW, signH, 0.22);
    if (plaque) {
      plaque.position.set(signX, 34);
      panel.addChild(plaque);
    } else {
      const sg = new Graphics();
      sg.roundRect(signX, 34, signW, signH, 12).fill({ color: CRAFT_PALETTE.walnutMid });
      panel.addChild(sg);
    }

    const headerTxt = new Text({
      text: '开店前 · 今日营业备忘',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 28,
        fontWeight: '900',
        fill: 0xfbf7ee,
        letterSpacing: 1.5,
      },
    });
    headerTxt.anchor.set(0.5);
    headerTxt.position.set(cardW / 2, 68);
    fitTextWidth(headerTxt, signW - 40);
    panel.addChild(headerTxt);

    // 4. Crinkled Kraft Forecast Clipboard (`Y: 118..396`)
    const clipX = 32;
    const clipY = 118;
    const clipW = cardW - 64;
    const clipH = 266;
    const clipSlice = createCraftNineSlice('ui_btn_linen', clipW, clipH, 0.16);
    if (clipSlice) {
      clipSlice.position.set(clipX, clipY);
      panel.addChild(clipSlice);
    } else {
      const cg = new Graphics();
      cg.roundRect(clipX, clipY, clipW, clipH, 14).fill({ color: CRAFT_PALETTE.linen });
      panel.addChild(cg);
    }

    const parsed = parseBossStageTitle(this.opts.title);
    const stageHdr = new Text({
      text: parsed.badge
        ? `${this.opts.levelId} [${parsed.badge}] · ${parsed.cleanTitle}`
        : `${this.opts.levelId} · ${parsed.cleanTitle}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 23,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    stageHdr.position.set(clipX + 26, clipY + 22);
    fitTextWidth(stageHdr, clipW - 52);
    panel.addChild(stageHdr);

    // Theme Night / Rush Badge
    const tm = THEME_META[this.opts.shiftTheme];
    const badgeG = new Graphics();
    badgeG
      .roundRect(clipX + 24, clipY + 62, clipW - 48, 38, 10)
      .fill({ color: tm.color })
      .stroke({ color: 0xfef3c7, width: 1.8 });
    panel.addChild(badgeG);

    const badgeTxt = new Text({
      text: tm.badge,
      style: { fontFamily: CRAFT_FONT, fontSize: 18, fontWeight: '900', fill: 0xfbf7ee },
    });
    badgeTxt.anchor.set(0.5);
    badgeTxt.position.set(clipX + clipW / 2, clipY + 81);
    fitTextWidth(badgeTxt, clipW - 72);
    panel.addChild(badgeTxt);

    const starLine = this.opts.levelSpec
      ? `今日星级目标：★ ${this.opts.levelSpec.stars.star1}   ★★ ${this.opts.levelSpec.stars.star2}   ★★★ ${this.opts.levelSpec.stars.star3}`
      : '无尽巴扎挑战 · 五颗口碑红心极限经营';

    const forecastTxt = new Text({
      text:
        `${tm.detail}\n` +
        `${starLine}\n` +
        '• 真实粗陶料碗会见底：烤肉见底点碗直接下滑削肉，热锅盯紧黄铜表盘金区起锅 (+35%)\n' +
        '• 烧焦起火 (-12币) 与废饼喂老头 (-6币) 将记入打烊牛皮纸损益账单',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 15,
        lineHeight: 24,
        fontWeight: '700',
        fill: CRAFT_PALETTE.espresso,
        wordWrap: true,
        wordWrapWidth: clipW - 52,
        breakWords: true,
      },
    });
    forecastTxt.position.set(clipX + 26, clipY + 114);
    if (forecastTxt.height > 136) forecastTxt.scale.set(136 / forecastTxt.height);
    panel.addChild(forecastTxt);

    // 5. Red-Fez Old Man 3-Post Duty Assignment (`Y: 404..760`)
    const secTitle = new Text({
      text: '指派红帽老头今日岗位（轻点切换 · 局内也可随时换岗）',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 18,
        fontWeight: '900',
        fill: 0xfbf7ee,
      },
    });
    secTitle.anchor.set(0.5, 0);
    secTitle.position.set(cardW / 2, 404);
    fitTextWidth(secTitle, cardW - 56);
    panel.addChild(secTitle);

    const gap = 14;
    const dCardW = Math.floor((cardW - 64 - gap * 2) / 3);
    const dCardH = 306;
    const dCardY = 442;
    const oldManTex =
      this.opts.atlases.getCraftSprite('char_oldman_idle') ??
      this.opts.atlases.getCraftSprite('char_oldman');

    DUTY_CARDS.forEach((item, idx) => {
      const isSelected = this.selectedDuty === item.duty;
      const dx = 32 + idx * (dCardW + gap);

      const card = new Container();
      card.position.set(dx, dCardY);
      card.eventMode = 'static';
      card.cursor = 'pointer';
      card.on('pointertap', () => {
        this.selectedDuty = item.duty;
        this.opts.audio.playSfx('SFX_UI_TOGGLE');
        this.opts.audio.pulseHaptic('light');
        this.render();
      });

      const sh = new Graphics();
      sh.roundRect(2, 6, dCardW, dCardH, 14).fill({ color: 0x160d08, alpha: 0.4 });
      card.addChild(sh);

      const bgSlice = createCraftNineSlice(isSelected ? 'ui_btn_linen' : 'ui_btn_linen', dCardW, dCardH, 0.18);
      if (bgSlice) {
        bgSlice.tint = isSelected ? 0xfff5dc : 0xd9cbb6;
        card.addChild(bgSlice);
      } else {
        const bg = new Graphics();
        bg.roundRect(0, 0, dCardW, dCardH, 14)
          .fill({ color: isSelected ? 0xfcf2d6 : CRAFT_PALETTE.linen })
          .stroke({ color: isSelected ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.kraftEdge, width: isSelected ? 3.5 : 2 });
        drawDashedRect(bg, 6, 6, dCardW - 12, dCardH - 12, CRAFT_PALETTE.stitchRed, 6, 4, 1.2);
        card.addChild(bg);
      }

      if (isSelected) {
        const ring = new Graphics();
        ring
          .roundRect(-2, -2, dCardW + 4, dCardH + 4, 15)
          .stroke({ color: 0xfacc15, width: 4 });
        drawBrassBrad(ring, dCardW / 2, 14, 7);
        card.addChild(ring);
      }

      if (oldManTex) {
        const sp = new Sprite(oldManTex);
        sp.anchor.set(0.5);
        const h = 112;
        sp.height = h;
        sp.width = Math.round((h * oldManTex.width) / Math.max(1, oldManTex.height));
        sp.position.set(dCardW / 2, 86);
        sp.alpha = isSelected ? 1 : 0.72;
        card.addChild(sp);
      }

      const nameBg = new Graphics();
      nameBg
        .roundRect(14, 150, dCardW - 28, 34, 8)
        .fill({ color: isSelected ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.walnutMid });
      card.addChild(nameBg);

      const nameTxt = new Text({
        text: isSelected ? `✓ ${item.title}` : item.title,
        style: { fontFamily: CRAFT_FONT, fontSize: 18, fontWeight: '900', fill: 0xfbf7ee },
      });
      nameTxt.anchor.set(0.5);
      nameTxt.position.set(dCardW / 2, 167);
      fitTextWidth(nameTxt, dCardW - 38);
      card.addChild(nameTxt);

      const descTxt = new Text({
        text: item.desc,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 14,
          lineHeight: 21,
          fontWeight: '800',
          fill: CRAFT_PALETTE.espresso,
          align: 'center',
        },
      });
      descTxt.anchor.set(0.5, 0);
      descTxt.position.set(dCardW / 2, 196);
      fitTextWidth(descTxt, dCardW - 22);
      card.addChild(descTxt);

      const tagTxt = new Text({
        text: item.tag,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 12,
          fontWeight: '800',
          fill: isSelected ? CRAFT_PALETTE.terracottaDark : CRAFT_PALETTE.espressoMuted,
        },
      });
      tagTxt.anchor.set(0.5);
      tagTxt.position.set(dCardW / 2, dCardH - 26);
      fitTextWidth(tagTxt, dCardW - 22);
      card.addChild(tagTxt);

      panel.addChild(card);
    });

    // 6. Big Chunky Terracotta Stitched CTA (`拉闸开张`)
    const openBtn = createCraftButton({
      label: '拉闸开张 · 立即营业!',
      width: cardW - 64,
      height: 82,
      variant: 'terracotta',
      fontSize: 28,
      onTap: () => {
        this.opts.audio.playSfx('SFX_SERVE_COMBO', 2);
        this.opts.audio.pulseHaptic('medium');
        this.opts.onStartShift(this.selectedDuty);
      },
    });
    openBtn.position.set(32, 796);
    panel.addChild(openBtn);
  }
}
