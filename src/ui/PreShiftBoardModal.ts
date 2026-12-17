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
  onCancel?: () => void;
}

const DUTY_CARDS: ReadonlyArray<{
  duty: OldManDuty;
  title: string;
  desc: string;
  tag: string;
  propSprite: string;
  unlockTag: string;
}> = [
  {
    duty: 'SPIT_POST',
    title: '驻守烤肉柱',
    desc: '驻守削肉换柱（打盹时记得拍醒!）',
    tag: '每14s打盹·拍醒复工',
    propSprite: 'st_spit',
    unlockTag: '1-1 开放',
  },
  {
    duty: 'FRY_PREP',
    title: '驻守热油炸锅',
    desc: '自动下篮提篮防糊 + 切配',
    tag: '推荐多炸物关卡',
    propSprite: 'st_fryer',
    unlockTag: '1-2 解锁',
  },
  {
    duty: 'GRILL_DRINK',
    title: '驻守压烤茶饮',
    desc: '卡金区掀盖压烤 + 补饮煲汤',
    tag: '推荐中后期压烤关',
    propSprite: 'st_grill',
    unlockTag: '1-3 解锁',
  },
  {
    duty: 'HALL_GUARD',
    title: '驻守大堂防盗',
    desc: '自动拍小偷、敲乞丐并收银',
    tag: '推荐夜市 / Boss 关',
    propSprite: 'prop_coins',
    unlockTag: '1-5 解锁',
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
    this.selectedDuty = opts.initialDuty === 'SPIT_SOUP' ? 'GRILL_DRINK' : opts.initialDuty;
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

    const awningTex =
      this.opts.atlases.getCraftSprite('ui_awning_seamless') ??
      this.opts.atlases.getCraftSprite('ui_awning_trim');
    if (awningTex) {
      const tileW = (cardW - 28) / 4;
      const tileH = Math.round((tileW / awningTex.width) * awningTex.height * 0.62);
      for (let i = 0; i < 4; i++) {
        const sp = new Sprite(awningTex);
        sp.anchor.set(0, 0);
        sp.position.set(14 + i * tileW, -16);
        sp.width = tileW + 1.5;
        sp.height = tileH;
        panel.addChild(sp);
      }
    }

    // 3. Walnut Signboard Title (`开店前 · 今日营业备忘`) + Top-Right Back/Close Button (`✕ 返回`)
    const hasCancel = Boolean(this.opts.onCancel);
    const signW = hasCancel ? 392 : 420;
    const signH = 64;
    const signX = hasCancel ? 32 : Math.round((cardW - signW) / 2);
    const plaque = createCraftNineSlice('ui_walnut_plaque', signW, signH, 0.22);
    if (plaque) {
      plaque.position.set(signX, 36);
      panel.addChild(plaque);
    } else {
      const sg = new Graphics();
      sg.roundRect(signX, 36, signW, signH, 12).fill({ color: CRAFT_PALETTE.walnutMid });
      panel.addChild(sg);
    }

    const headerTxt = new Text({
      text: '开店前 · 今日营业备忘',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 26,
        fontWeight: '900',
        fill: 0xfbf7ee,
        letterSpacing: 1.5,
      },
    });
    headerTxt.anchor.set(0.5);
    headerTxt.position.set(signX + signW / 2, 68);
    fitTextWidth(headerTxt, signW - 36);
    panel.addChild(headerTxt);

    if (this.opts.onCancel) {
      const backBtn = createCraftButton({
        label: '✕ 返回',
        width: 112,
        height: 50,
        variant: 'linen',
        fontSize: 19,
        onTap: () => {
          this.opts.audio.playSfx('SFX_UI_MODAL_CLOSE');
          this.opts.onCancel?.();
        },
      });
      backBtn.position.set(cardW - 144, 43);
      panel.addChild(backBtn);
    }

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

    const recs = new Set(this.opts.unlockedRecipes);
    const hasFryer =
      !this.opts.levelSpec ||
      recs.has('R03_FRIES_STUFFED_WRAP') ||
      recs.has('R10_FRENCH_FRIES') ||
      recs.has('R13_CRISPY_KIBBEH') ||
      this.opts.levelSpec.chapter >= 2;
    const hasGrillOrDrink =
      !this.opts.levelSpec ||
      recs.has('R05_GRILLED_WRAP') ||
      recs.has('R11_BOXED_ORANGE_JUICE') ||
      recs.has('R11_ORANGE_JUICE') ||
      recs.has('R12_FOUNTAIN_COLA') ||
      recs.has('R15_LENTIL_SOUP') ||
      this.opts.levelSpec.chapter >= 2;
    const hasHallThreat =
      !this.opts.levelSpec ||
      this.opts.levelSpec.chapter >= 2 ||
      this.opts.levelSpec.is_boss ||
      this.opts.levelSpec.gimmicks.some((g) => /盗|乞丐|偷/.test(g.name));

    const dutyAvailable: Record<OldManDuty, boolean> = {
      SPIT_POST: true,
      FRY_PREP: hasFryer,
      GRILL_DRINK: hasGrillOrDrink,
      HALL_GUARD: hasHallThreat,
      SPIT_SOUP: hasGrillOrDrink,
    };
    if (!dutyAvailable[this.selectedDuty]) {
      this.selectedDuty = 'SPIT_POST';
    }

    const activeTipLine =
      !hasFryer && !hasGrillOrDrink
        ? '• 本关开放核心烤肉柱与卷饼台：轻点粗陶碗加料、挤白蒜酱、上滑卷起出餐并点击窗台收金币！\n' +
          '• 红帽老头已就位烤肉柱自动削肉补碗（1-2 起逐步解锁炸锅、饮品、压烤与防盗工位）'
        : '• 中区已解锁厨具由你亲手直操：下滑削肉、提篮炸薯、压烤掀盖、接满冰饮！\n' +
          '• 红帽老头驻守你选中的 1 台工位（局内点老头可随时切换至已解锁工位）';

    const forecastTxt = new Text({
      text: `${tm.detail}\n${starLine}\n${activeTipLine}`,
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

    // 5. Red-Fez Old Man 4-Post Single-Bay Assignment (`Y: 404..768`, crisp 2×2 grid!)
    const secTitle = new Text({
      text:
        !hasFryer && !hasGrillOrDrink
          ? '本关红帽老头驻守烤肉柱（后续关卡逐步解锁更多自动岗位）'
          : '指派红帽老头驻守 1 台厨具（其余厨具由你亲手操控 · 局内可随时换岗）',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 17,
        fontWeight: '900',
        fill: 0xfbf7ee,
      },
    });
    secTitle.anchor.set(0.5, 0);
    secTitle.position.set(cardW / 2, 402);
    fitTextWidth(secTitle, cardW - 48);
    panel.addChild(secTitle);

    const gap = 14;
    const dCardW = Math.floor((cardW - 64 - gap) / 2);
    const dCardH = 154;
    const baseY = 438;
    const oldManTex =
      this.opts.atlases.getCraftSprite('portrait_oldman') ??
      this.opts.atlases.getCraftSprite('char_oldman_idle') ??
      this.opts.atlases.getCraftSprite('char_oldman');

    DUTY_CARDS.forEach((item, idx) => {
      const isAvail = dutyAvailable[item.duty];
      const isSelected = isAvail && this.selectedDuty === item.duty;
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const dx = 32 + col * (dCardW + gap);
      const dy = baseY + row * (dCardH + gap);

      const card = new Container();
      card.position.set(dx, dy);
      card.eventMode = 'static';
      card.cursor = isAvail ? 'pointer' : 'not-allowed';
      card.on('pointertap', () => {
        if (!isAvail) {
          this.opts.audio.playSfx('SFX_UI_LOCKED');
          this.opts.audio.pulseHaptic('light');
          return;
        }
        this.selectedDuty = item.duty;
        this.opts.audio.playSfx('SFX_UI_TOGGLE');
        this.opts.audio.pulseHaptic('light');
        this.render();
      });

      const sh = new Graphics();
      sh.roundRect(2, 6, dCardW, dCardH, 14).fill({ color: 0x160d08, alpha: isAvail ? 0.4 : 0.22 });
      card.addChild(sh);

      const bgSlice = createCraftNineSlice('ui_btn_linen', dCardW, dCardH, 0.18);
      if (bgSlice) {
        bgSlice.tint = !isAvail ? 0xb8a995 : isSelected ? 0xfff6e0 : 0xdfd2be;
        card.addChild(bgSlice);
      } else {
        const bg = new Graphics();
        bg.roundRect(0, 0, dCardW, dCardH, 14)
          .fill({ color: !isAvail ? 0xc2b5a2 : isSelected ? 0xfcf2d6 : CRAFT_PALETTE.linen })
          .stroke({
            color: isSelected ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.kraftEdge,
            width: isSelected ? 3.5 : 2,
          });
        card.addChild(bg);
      }

      if (isSelected) {
        // Warm stitched terracotta craft highlight + antique brass corner brads (zero harsh 2D yellow neon!)
        const ring = new Graphics();
        ring
          .roundRect(1, 1, dCardW - 2, dCardH - 2, 14)
          .stroke({ color: CRAFT_PALETTE.terracotta, width: 3.5 });
        drawDashedRect(ring, 7, 7, dCardW - 14, dCardH - 14, CRAFT_PALETTE.stitchRed, 6, 4, 1.3);
        drawBrassBrad(ring, dCardW - 18, 18, 5.2);
        drawBrassBrad(ring, 18, dCardH - 18, 5.2);
        card.addChild(ring);
      }

      // Composite distinctive icon: unique station prop sprite + mini Old Man badge (zero 4x identical clones!)
      const propTex = this.opts.atlases.getCraftSprite(item.propSprite) ?? oldManTex;
      if (propTex) {
        const psp = new Sprite(propTex);
        psp.anchor.set(0.5);
        const targetH = 66;
        psp.height = targetH;
        psp.width = Math.min(72, Math.round((targetH * propTex.width) / Math.max(1, propTex.height)));
        psp.position.set(50, dCardH / 2 - 4);
        psp.alpha = !isAvail ? 0.45 : isSelected ? 1 : 0.85;
        if (!isAvail) psp.tint = 0x9b8c7c;
        card.addChild(psp);
      }
      if (isSelected && oldManTex) {
        const omMini = new Sprite(oldManTex);
        omMini.anchor.set(0.5);
        omMini.width = 40;
        omMini.height = 40;
        omMini.position.set(70, dCardH - 36);
        card.addChild(omMini);
      }

      const nameBg = new Graphics();
      nameBg
        .roundRect(96, 18, dCardW - 112, 34, 8)
        .fill({
          color: !isAvail
            ? 0x7c6f61
            : isSelected
              ? CRAFT_PALETTE.terracotta
              : CRAFT_PALETTE.walnutMid,
        });
      card.addChild(nameBg);

      const nameTxt = new Text({
        text: !isAvail ? `${item.title}` : isSelected ? `✓ ${item.title}` : item.title,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 17,
          fontWeight: '900',
          fill: !isAvail ? 0xe5dccd : 0xfbf7ee,
        },
      });
      nameTxt.anchor.set(0.5);
      nameTxt.position.set(96 + (dCardW - 112) / 2, 35);
      fitTextWidth(nameTxt, dCardW - 124);
      card.addChild(nameTxt);

      const descTxt = new Text({
        text: item.desc,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 13.5,
          lineHeight: 19,
          fontWeight: '800',
          fill: !isAvail ? 0x6b5d4e : CRAFT_PALETTE.espresso,
          wordWrap: true,
          wordWrapWidth: dCardW - 114,
          breakWords: true,
        },
      });
      descTxt.position.set(98, 58);
      card.addChild(descTxt);

      const tagTxt = new Text({
        text: isAvail ? item.tag : `暂未解锁 · ${item.unlockTag}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 12.5,
          fontWeight: '900',
          fill: !isAvail
            ? 0x6b5847
            : isSelected
              ? CRAFT_PALETTE.terracottaDark
              : 0x5c3a21,
        },
      });
      tagTxt.position.set(98, dCardH - 36);
      fitTextWidth(tagTxt, dCardW - 116);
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
