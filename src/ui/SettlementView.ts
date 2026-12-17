import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { AudioManager } from '@audio/AudioManager';
import type { CampaignLevelSpec } from '@data/types';
import type { AtlasRegistry } from '@render/AtlasRegistry';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '@render/ViewportScaler';
import type { StageMode, StageOutcome } from '@sim/types';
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

export interface SettlementConfig {
  mode: StageMode;
  levelId: string;
  levelTitle: string;
  outcome: StageOutcome;
  bonusGold: number;
  levelSpec: CampaignLevelSpec | null;
  nextLevel: CampaignLevelSpec | null;
  hasAffordableUpgrade: boolean;
  onPlayNext: (nextLevelId: string) => void;
  onReplay: () => void;
  onOpenWorkshop: () => void;
  onOpenLeaderboard?: () => void;
  onExitToHome: () => void;
}

interface SparkleParticle {
  g: Graphics;
  vx: number;
  vy: number;
  age: number;
  lifetime: number;
}

/**
 * Handcrafted Stop-Motion Daily Ledger & 3-Star Medal Celebration Screen (`打烊结算手账`):
 * - Tiled red-and-cream linen awning trim + hanging balsa wood sign header
 * - Cheering needle-felted Main Chef & Red-Fez Old Man figurines
 * - 3 animated plump needle-felted wool & antique brass Star Medals stamping in sequentially
 * - Crimson hand-stamped Wax Seal slamming down on 3-star perfection
 * - Visual 3-star score ruler + structured 2×2 Daily Cash Receipt KPI cards
 * - Clear 2-tier bottom action deck with upgrade-affordable alert dot
 */
export class SettlementView {
  public readonly view = new Container();

  private readonly atlases: AtlasRegistry;
  private readonly audio: AudioManager;
  private readonly cfg: SettlementConfig;

  private readonly panel = new Container();
  private readonly sparkleLayer = new Container();
  private readonly starSlots: Array<{
    litSprite: Sprite | null;
    emptySprite: Sprite | null;
    earned: boolean;
    stamped: boolean;
    delay: number;
    animAge: number;
    cx: number;
    cy: number;
    targetSize: number;
  }> = [];

  private waxSeal: Sprite | null = null;
  private waxStamped = false;
  private chefSprite: Sprite | null = null;
  private oldManSprite: Sprite | null = null;
  private chefBaseY = 0;
  private oldManBaseY = 0;

  private scoreBarFill: Graphics | null = null;
  private scoreBarW = 540;
  private scoreBarTargetRatio = 0;
  private scoreDisplayText: Text | null = null;
  private goldDisplayText: Text | null = null;
  private rankRibbonText: Text | null = null;
  private rollCompleted = false;

  private elapsed = 0;
  private readonly sparkles: SparkleParticle[] = [];

  constructor(atlases: AtlasRegistry, audio: AudioManager, cfg: SettlementConfig) {
    this.atlases = atlases;
    this.audio = audio;
    this.cfg = cfg;
    this.build();
  }

  private build(): void {
    const { outcome, mode, levelId, levelTitle, bonusGold, levelSpec, nextLevel } = this.cfg;
    const isWin = outcome.stars >= 1 || mode === 'endless';

    // 1. Warm espresso backdrop scrim
    const scrim = new Graphics();
    scrim.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x160d08, alpha: 0.82 });
    scrim.eventMode = 'static';
    this.view.addChild(scrim);

    const cardW = 682;
    const cardH = 1096;
    const cardX = Math.round((DESIGN_WIDTH - cardW) / 2);
    const cardY = Math.round((DESIGN_HEIGHT - cardH) / 2 + 12);
    this.panel.position.set(cardX, cardY);
    this.view.addChild(this.panel, this.sparkleLayer);

    // 2. Handcrafted Textured Cork & Stitched Linen Ledger Backing
    const frame = new Graphics();
    frame.roundRect(6, 12, cardW, cardH, 22).fill({ color: 0x0b0604, alpha: 0.55 });
    this.panel.addChild(frame);

    const outerSlice = createCraftNineSlice('ui_btn_cork', cardW, cardH, 0.14);
    const innerSlice = createCraftNineSlice('ui_btn_linen', cardW - 24, cardH - 24, 0.14);
    if (outerSlice && innerSlice) {
      this.panel.addChild(outerSlice);
      innerSlice.position.set(12, 12);
      this.panel.addChild(innerSlice);
    } else {
      frame
        .roundRect(0, 0, cardW, cardH, 22)
        .fill({ color: CRAFT_PALETTE.kraft })
        .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 3.5 });
      frame.roundRect(10, 10, cardW - 20, cardH - 20, 16).fill({ color: CRAFT_PALETTE.linen });
      drawDashedRect(frame, 18, 18, cardW - 36, cardH - 36, CRAFT_PALETTE.stitchRed, 9, 6, 2);
      drawBrassBrad(frame, 28, cardH - 28, 6);
      drawBrassBrad(frame, cardW - 28, cardH - 28, 6);
    }

    // 3. Striped Coarse Linen Awning Canopy across top of ledger!
    const awningTex = this.atlases.getCraftSprite('ui_awning_trim');
    if (awningTex) {
      const tileW = (cardW - 28) / 4;
      const tileH = Math.round((tileW / awningTex.width) * awningTex.height * 0.72);
      for (let i = 0; i < 4; i++) {
        const sp = new Sprite(awningTex);
        sp.anchor.set(0, 0);
        sp.position.set(14 + i * tileW, -18);
        sp.width = tileW + 1;
        sp.height = tileH;
        this.panel.addChild(sp);
      }
    }

    // 4. Hanging Wooden Signboard Header (`打烊大吉！` / `巴扎收官！` / `再接再厉！`)
    const signW = 376;
    const signH = 74;
    const signX = Math.round((cardW - signW) / 2);
    const signY = 34;
    const signSlice = createCraftNineSlice(
      isWin ? 'ui_btn_terracotta' : 'ui_walnut_plaque',
      signW,
      signH,
      0.22,
    );
    if (signSlice) {
      signSlice.position.set(signX, signY);
      this.panel.addChild(signSlice);
    } else {
      const signBg = new Graphics();
      signBg.roundRect(signX + 3, signY + 6, signW, signH, 14).fill({ color: 0x1a0f08, alpha: 0.42 });
      signBg
        .roundRect(signX, signY, signW, signH, 14)
        .fill({ color: isWin ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.walnutMid })
        .stroke({ color: CRAFT_PALETTE.linenLight, width: 3 });
      drawDashedRect(signBg, signX + 7, signY + 7, signW - 14, signH - 14, 0xfbf7ee, 7, 4, 1.5);
      drawBrassBrad(signBg, signX + 18, signY + 18, 4.5);
      drawBrassBrad(signBg, signX + signW - 18, signY + 18, 4.5);
      this.panel.addChild(signBg);
    }

    const headline =
      mode === 'endless'
        ? '无尽巴扎收官！'
        : outcome.stars >= 3
          ? '三星打烊大吉！'
          : outcome.stars >= 1
            ? '营业达标 · 打烊大吉'
            : '差一点点 · 再接再厉';

    const titleTxt = new Text({
      text: headline,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 30,
        fontWeight: '900',
        fill: 0xfbf7ee,
        letterSpacing: 1.5,
      },
    });
    titleTxt.anchor.set(0.5);
    titleTxt.position.set(cardW / 2, signY + 37);
    fitTextWidth(titleTxt, signW - 36);
    this.panel.addChild(titleTxt);

    const cleanLevelTitle = parseBossStageTitle(levelTitle).cleanTitle;
    const subTxt = new Text({
      text: `${levelId} · ${cleanLevelTitle}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 18,
        fontWeight: '800',
        fill: CRAFT_PALETTE.espressoMuted,
      },
    });
    subTxt.anchor.set(0.5);
    subTxt.position.set(cardW / 2, 128);
    fitTextWidth(subTxt, cardW - 88);
    this.panel.addChild(subTxt);

    // 5. Hero Diorama Medal Theater (`Y: 146..364`)
    const stageCard = new Graphics();
    stageCard
      .roundRect(30, 146, cardW - 60, 218, 16)
      .fill({ color: CRAFT_PALETTE.linenLight })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.2 });
    this.panel.addChild(stageCard);

    // Cheering needle-felted Main Chef (left) & Red-Fez Old Man (right)
    const chefTex = this.atlases.getCraftSprite('char_chef_main');
    if (chefTex) {
      const sp = new Sprite(chefTex);
      sp.anchor.set(0.5, 1);
      const h = 152;
      sp.height = h;
      sp.width = Math.round((h * chefTex.width) / Math.max(1, chefTex.height));
      sp.position.set(104, 354);
      this.chefSprite = sp;
      this.chefBaseY = 354;
      this.panel.addChild(sp);
    }

    const oldTex = this.atlases.getCraftSprite('char_oldman');
    if (oldTex) {
      const sp = new Sprite(oldTex);
      sp.anchor.set(0.5, 1);
      const h = 144;
      sp.height = h;
      sp.width = Math.round((h * oldTex.width) / Math.max(1, oldTex.height));
      sp.position.set(cardW - 102, 354);
      this.oldManSprite = sp;
      this.oldManBaseY = 354;
      this.panel.addChild(sp);
    }

    // 3 Arced Needle-Felted Wool & Brass Star Medals!
    const litTex = this.atlases.getCraftSprite('ui_star_lit');
    const emptyTex = this.atlases.getCraftSprite('ui_star_empty');
    const starPositions = [
      { cx: cardW / 2 - 116, cy: 248, size: 100, delay: 0.2 },
      { cx: cardW / 2, cy: 222, size: 124, delay: 0.5 },
      { cx: cardW / 2 + 116, cy: 248, size: 100, delay: 0.8 },
    ];

    starPositions.forEach((pos, idx) => {
      const earned = mode === 'endless' ? idx < Math.min(3, Math.ceil(outcome.endlessWaveReached / 2)) : idx < outcome.stars;

      let emptySp: Sprite | null = null;
      if (emptyTex) {
        emptySp = new Sprite(emptyTex);
        emptySp.anchor.set(0.5);
        emptySp.width = pos.size;
        emptySp.height = pos.size;
        emptySp.position.set(pos.cx, pos.cy);
        this.panel.addChild(emptySp);
      }

      let litSp: Sprite | null = null;
      if (litTex && earned) {
        litSp = new Sprite(litTex);
        litSp.anchor.set(0.5);
        litSp.width = pos.size;
        litSp.height = pos.size;
        litSp.position.set(pos.cx, pos.cy);
        litSp.visible = false;
        this.panel.addChild(litSp);
      }

      this.starSlots.push({
        litSprite: litSp,
        emptySprite: emptySp,
        earned,
        stamped: false,
        delay: pos.delay,
        animAge: 0,
        cx: pos.cx,
        cy: pos.cy,
        targetSize: pos.size,
      });
    });

    // Score hero numeral right beneath the 3 stars
    this.scoreDisplayText = new Text({
      text: `0 分`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 34,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    this.scoreDisplayText.anchor.set(0.5);
    this.scoreDisplayText.position.set(cardW / 2, 326);
    this.panel.addChild(this.scoreDisplayText);

    // 3-Star Crimson Hand-Stamped Wax Seal perched cleanly above Old Man's hat!
    const sealTex = this.atlases.getCraftSprite('ui_wax_seal');
    if (sealTex && outcome.stars === 3) {
      const seal = new Sprite(sealTex);
      seal.anchor.set(0.5);
      seal.width = 86;
      seal.height = 86;
      seal.position.set(cardW - 86, 106);
      seal.rotation = -0.18;
      seal.visible = false;
      this.waxSeal = seal;
      this.panel.addChild(seal);
    }

    // 6. Visual 3-Star Progress Ruler (`Y: 382..468`)
    this.buildStarProgressRuler(cardW, 382, levelSpec, outcome);

    // 7. Structured 2×2 Daily Cash Receipt Ledger (`今日收银小票`, `Y: 486..822`)
    this.buildReceiptGrid(cardW, 486, outcome, bonusGold);

    // 7b. Interactive Per-Level Leaderboard Rank Ribbon (`Y: 828..878`)
    const lbBarW = cardW - 60;
    const lbBar = new Container();
    lbBar.position.set(30, 828);
    const lbBg = new Graphics();
    lbBg
      .roundRect(0, 0, lbBarW, 48, 12)
      .fill({ color: 0x3a2518 })
      .stroke({ color: CRAFT_PALETTE.amberGold, width: 2.2 });
    drawDashedRect(lbBg, 5, 5, lbBarW - 10, 38, 0xfef08a, 6, 4, 1.1);
    lbBar.addChild(lbBg);

    this.rankRibbonText = new Text({
      text: `${levelId} 本关英雄榜 · 正在上传战绩…  [点此查看排行 ▶]`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 18,
        fontWeight: '900',
        fill: 0xfef08a,
      },
    });
    this.rankRibbonText.anchor.set(0.5);
    this.rankRibbonText.position.set(lbBarW / 2, 24);
    fitTextWidth(this.rankRibbonText, lbBarW - 28);
    lbBar.addChild(this.rankRibbonText);

    if (this.cfg.onOpenLeaderboard) {
      lbBar.eventMode = 'static';
      lbBar.cursor = 'pointer';
      lbBar.on('pointertap', () => {
        this.audio.playSfx('SFX_UI_CLICK');
        this.cfg.onOpenLeaderboard?.();
      });
    }
    this.panel.addChild(lbBar);

    // 8. Ergonomic 2-Tier Decision Action Deck (`Y: 886..1050`)
    const primaryW = cardW - 60;
    const nextClean = nextLevel ? parseBossStageTitle(nextLevel.title).cleanTitle : '';
    const primaryLabel =
      nextLevel && outcome.stars >= 1
        ? `挑战下一关 · ${nextLevel.id} ${nextClean}`
        : mode === 'endless'
          ? '再来一局无尽冲刺'
          : outcome.stars === 0
            ? '立即重开 · 达标过关'
            : '再玩一次 · 冲击更高星级';

    const primaryBtn = createCraftButton({
      label: primaryLabel,
      width: primaryW,
      height: 78,
      variant: 'terracotta',
      fontSize: 24,
      onTap: () => {
        this.audio.playSfx('SFX_SERVE_COMBO', 2);
        if (nextLevel && outcome.stars >= 1) {
          this.cfg.onPlayNext(nextLevel.id);
        } else {
          this.cfg.onReplay();
        }
      },
    });
    primaryBtn.position.set(30, 886);
    this.panel.addChild(primaryBtn);

    const secGap = 14;
    const isPrimaryReplay = !(nextLevel && outcome.stars >= 1);
    const secCount = isPrimaryReplay ? 2 : 3;
    const secW = Math.floor((primaryW - secGap * (secCount - 1)) / secCount);
    const secY = 982;

    const shopBtn = createCraftButton({
      label: '升级工坊',
      width: secW,
      height: 68,
      variant: 'sage',
      fontSize: 21,
      onTap: () => {
        this.audio.playSfx('SFX_UI_PATCH_TAP');
        this.cfg.onOpenWorkshop();
      },
    });
    shopBtn.position.set(30, secY);
    if (this.cfg.hasAffordableUpgrade) {
      const dot = new Graphics();
      dot
        .circle(secW - 10, 8, 13)
        .fill({ color: CRAFT_PALETTE.terracotta })
        .stroke({ color: CRAFT_PALETTE.linenLight, width: 2.2 });
      const bang = new Text({
        text: '!',
        style: { fontFamily: CRAFT_FONT, fontSize: 16, fontWeight: '900', fill: 0xfbf7ee },
      });
      bang.anchor.set(0.5);
      bang.position.set(secW - 10, 8);
      shopBtn.addChild(dot, bang);
    }
    this.panel.addChild(shopBtn);

    if (!isPrimaryReplay) {
      const replayBtn = createCraftButton({
        label: '重玩本关',
        width: secW,
        height: 68,
        variant: 'linen',
        fontSize: 21,
        onTap: () => {
          this.audio.playSfx('SFX_UI_PATCH_TAP');
          this.cfg.onReplay();
        },
      });
      replayBtn.position.set(30 + secW + secGap, secY);
      this.panel.addChild(replayBtn);
    }

    const homeBtn = createCraftButton({
      label: '返回店面',
      width: secW,
      height: 68,
      variant: 'cork',
      fontSize: 21,
      onTap: () => {
        this.audio.playSfx('SFX_UI_PATCH_TAP');
        this.cfg.onExitToHome();
      },
    });
    homeBtn.position.set(30 + (secW + secGap) * (secCount - 1), secY);
    this.panel.addChild(homeBtn);
  }

  private buildStarProgressRuler(
    cardW: number,
    y: number,
    levelSpec: CampaignLevelSpec | null,
    outcome: StageOutcome,
  ): void {
    const barX = 48;
    const barW = cardW - 96;
    this.scoreBarW = barW;

    const s1 = levelSpec?.stars.star1 ?? 300;
    const s2 = levelSpec?.stars.star2 ?? 450;
    const s3 = levelSpec?.stars.star3 ?? 620;
    const maxScale = Math.max(s3 * 1.08, outcome.score, 100);
    this.scoreBarTargetRatio = Math.min(1, outcome.score / maxScale);

    const track = new Graphics();
    track
      .roundRect(barX, y + 26, barW, 22, 11)
      .fill({ color: 0xd9cbb4 })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2 });
    this.panel.addChild(track);

    this.scoreBarFill = new Graphics();
    this.scoreBarFill.position.set(barX + 2, y + 28);
    this.panel.addChild(this.scoreBarFill);

    const markers = [
      { val: s1, tag: `★ ${s1}` },
      { val: s2, tag: `★★ ${s2}` },
      { val: s3, tag: `★★★ ${s3}` },
    ];
    for (const m of markers) {
      const mx = barX + Math.round((m.val / maxScale) * barW);
      const tick = new Graphics();
      tick.moveTo(mx, y + 22).lineTo(mx, y + 52).stroke({ color: CRAFT_PALETTE.espresso, width: 2 });
      this.panel.addChild(tick);

      const lbl = new Text({
        text: m.tag,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 13,
          fontWeight: '800',
          fill: outcome.score >= m.val ? CRAFT_PALETTE.terracottaDark : CRAFT_PALETTE.espressoMuted,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(Math.min(cardW - 56, Math.max(66, mx)), y + 10);
      this.panel.addChild(lbl);
    }

    let gapHint = '三星主厨评级达成！手速与调度无可挑剔';
    if (this.cfg.mode === 'endless') {
      gapHint = `无尽冲刺止步第 ${outcome.endlessWaveReached} 波，实力记录已载入档案`;
    } else if (outcome.score < s1) {
      gapHint = `距离一星过关还差 ${s1 - outcome.score} 分，去工坊升级装备再战更轻松！`;
    } else if (outcome.score < s2) {
      gapHint = `已稳稳过关！再多拿 ${s2 - outcome.score} 分即可解锁二星评价`;
    } else if (outcome.score < s3) {
      gapHint = `距离满星只差 ${s3 - outcome.score} 分！连击不断轻松冲三星`;
    }

    const hintTxt = new Text({
      text: gapHint,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 16,
        fontWeight: '800',
        fill: CRAFT_PALETTE.terracottaDark,
      },
    });
    hintTxt.anchor.set(0.5);
    hintTxt.position.set(cardW / 2, y + 70);
    fitTextWidth(hintTxt, cardW - 72);
    this.panel.addChild(hintTxt);
  }

  /** V6 Stitched Kraft Profit & Loss Accounting Receipt + Workshop Appliance Upgrade Preview (`Y: 486..822`) */
  private buildReceiptGrid(
    cardW: number,
    startY: number,
    outcome: StageOutcome,
    bonusGold: number,
  ): void {
    const hdr = new Text({
      text: '── 今日打烊损益手账 · 收支明细 ──',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 16,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espressoMuted,
        letterSpacing: 1.5,
      },
    });
    hdr.anchor.set(0.5);
    hdr.position.set(cardW / 2, startY);
    this.panel.addChild(hdr);

    const slipX = 32;
    const slipY = startY + 20;
    const slipW = cardW - 64;
    const slipH = 224;

    const slipBg = new Graphics();
    slipBg
      .roundRect(slipX, slipY, slipW, slipH, 14)
      .fill({ color: 0xfbf5e6 })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.2 });
    drawDashedRect(slipBg, slipX + 7, slipY + 7, slipW - 14, slipH - 14, CRAFT_PALETTE.kraft, 6, 4, 1.2);
    this.panel.addChild(slipBg);

    const gross = outcome.grossRevenue ?? Math.max(0, outcome.collectedGold);
    const tipAndBounty = (outcome.goldenTipBonus ?? 0) + (outcome.bountyGold ?? 0);
    const wasteLoss = outcome.wastePenaltyGold ?? 0;
    const wasteCount = outcome.wasteCount ?? 0;

    const rows: Array<{ label: string; value: string; color: number; bold?: boolean }> = [
      {
        label: `营业基础营收（出餐 ${outcome.servedOrders} 单 · 完美 ${outcome.perfectOrders} · 最高连击 x${outcome.maxCombo}）`,
        value: `+${gross} 币`,
        color: CRAFT_PALETTE.espresso,
      },
      {
        label: '鲜料黄金焦脆与打赏赏金（含抓贼/连击溢价）',
        value: `+${tipAndBounty} 币`,
        color: CRAFT_PALETTE.sage,
      },
      {
        label:
          wasteLoss > 0
            ? `焦糊起火与废饼食材损耗（共 ${wasteCount} 次）`
            : '食材损耗审计（零焦糊控火大师 ✓）',
        value: wasteLoss > 0 ? `-${wasteLoss} 币` : '-0 币',
        color: wasteLoss > 0 ? 0xb91c1c : CRAFT_PALETTE.sage,
      },
      {
        label:
          outcome.forfeitedGold > 0
            ? `窗台漏收黄铜币（打烊前记得横划窗台收钱！）`
            : bonusGold > 0
              ? `首通 / 三星工坊宝箱额外嘉奖`
              : `窗台黄铜币清点（一分未漏 ✓）`,
        value:
          outcome.forfeitedGold > 0
            ? `漏 ${outcome.forfeitedGold} 币`
            : bonusGold > 0
              ? `+${bonusGold} 币`
              : '全额入账',
        color:
          outcome.forfeitedGold > 0
            ? 0xb91c1c
            : bonusGold > 0
              ? CRAFT_PALETTE.amberGold
              : CRAFT_PALETTE.sage,
      },
    ];

    rows.forEach((r, idx) => {
      const ry = slipY + 22 + idx * 35;
      const lTxt = new Text({
        text: r.label,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 14,
          fontWeight: '800',
          fill: CRAFT_PALETTE.espressoMuted,
        },
      });
      lTxt.position.set(slipX + 20, ry);
      fitTextWidth(lTxt, slipW - 156);

      const vTxt = new Text({
        text: r.value,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 16,
          fontWeight: '900',
          fill: r.color,
        },
      });
      vTxt.anchor.set(1, 0);
      vTxt.position.set(slipX + slipW - 20, ry - 1);
      this.panel.addChild(lTxt, vTxt);
    });

    // Divider line + Net Profit Hero Row
    const divY = slipY + 162;
    const divG = new Graphics();
    divG.moveTo(slipX + 18, divY).lineTo(slipX + slipW - 18, divY).stroke({ color: CRAFT_PALETTE.kraftEdge, width: 1.8 });
    this.panel.addChild(divG);

    const coinTex = this.atlases.getCraftSprite(bonusGold > 0 ? 'ui_chest' : 'prop_coins');
    if (coinTex) {
      const sp = new Sprite(coinTex);
      sp.anchor.set(0.5);
      sp.width = 44;
      sp.height = 44;
      sp.position.set(slipX + 44, divY + 31);
      this.panel.addChild(sp);
    }

    const netLbl = new Text({
      text: '今日实收净赚入箱',
      style: { fontFamily: CRAFT_FONT, fontSize: 20, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
    });
    netLbl.anchor.set(0, 0.5);
    netLbl.position.set(slipX + 74, divY + 31);

    this.goldDisplayText = new Text({
      text: `+0 币`,
      style: { fontFamily: CRAFT_FONT, fontSize: 30, fontWeight: '900', fill: CRAFT_PALETTE.terracottaDark },
    });
    this.goldDisplayText.anchor.set(1, 0.5);
    this.goldDisplayText.position.set(slipX + slipW - 20, divY + 31);
    this.panel.addChild(netLbl, this.goldDisplayText);

    // Compact Workshop Appliance Evolution Teaser Strip (`Y: 738..818`)
    const prevY = slipY + slipH + 10;
    const prevH = 74;
    const prevSlice = createCraftNineSlice('ui_walnut_plaque', slipW, prevH, 0.22);
    if (prevSlice) {
      prevSlice.position.set(slipX, prevY);
      this.panel.addChild(prevSlice);
    } else {
      const pg = new Graphics();
      pg.roundRect(slipX, prevY, slipW, prevH, 12).fill({ color: CRAFT_PALETTE.walnutMid });
      this.panel.addChild(pg);
    }

    const lv1Tex = this.atlases.getCraftSprite('st_fryer');
    const lv2Tex = this.atlases.getCraftSprite('st_fryer_lv2');
    if (lv1Tex) {
      const sp1 = new Sprite(lv1Tex);
      sp1.anchor.set(0.5);
      sp1.width = 52;
      sp1.height = 52;
      sp1.position.set(slipX + 46, prevY + prevH / 2);
      this.panel.addChild(sp1);
    }
    const arrowTxt = new Text({
      text: '➔',
      style: { fontFamily: CRAFT_FONT, fontSize: 22, fontWeight: '900', fill: 0xfacc15 },
    });
    arrowTxt.anchor.set(0.5);
    arrowTxt.position.set(slipX + 94, prevY + prevH / 2);
    this.panel.addChild(arrowTxt);
    if (lv2Tex) {
      const sp2 = new Sprite(lv2Tex);
      sp2.anchor.set(0.5);
      sp2.width = 58;
      sp2.height = 58;
      sp2.position.set(slipX + 144, prevY + prevH / 2);
      this.panel.addChild(sp2);
    }

    const teaserTitle = new Text({
      text: this.cfg.hasAffordableUpgrade
        ? '工坊新黄铜厨具已可锻造升级！'
        : '攒够金币即可升级黄铜双篮炸锅 / 自动转刀架',
      style: { fontFamily: CRAFT_FONT, fontSize: 16, fontWeight: '900', fill: 0xfef08a },
    });
    teaserTitle.position.set(slipX + 186, prevY + 14);
    fitTextWidth(teaserTitle, slipW - 204);

    const teaserSub = new Text({
      text: '升级后摊位实体贴图同步焕新，容量与防糊窗口双翻倍',
      style: { fontFamily: CRAFT_FONT, fontSize: 13, fontWeight: '700', fill: 0xe6d2b5 },
    });
    teaserSub.position.set(slipX + 186, prevY + 42);
    fitTextWidth(teaserSub, slipW - 204);
    this.panel.addChild(teaserTitle, teaserSub);
  }

  private spawnSparkles(localX: number, localY: number, color: number, count = 12): void {
    const gx = this.panel.x + localX;
    const gy = this.panel.y + localY;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 65 + Math.random() * 115;
      const g = new Graphics();
      g.circle(0, 0, 5 + Math.random() * 4).fill({ color });
      g.position.set(gx, gy);
      this.sparkleLayer.addChild(g);
      this.sparkles.push({
        g,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        age: 0,
        lifetime: 0.55,
      });
    }
  }

  public update(dt: number): void {
    this.elapsed += dt;

    // 1. Sequential elastic wool star medal stamp-in!
    for (let i = 0; i < this.starSlots.length; i++) {
      const slot = this.starSlots[i]!;
      if (!slot.earned || !slot.litSprite) continue;
      if (this.elapsed < slot.delay) continue;

      if (!slot.stamped) {
        slot.stamped = true;
        slot.litSprite.visible = true;
        this.audio.playSfx('SFX_SERVE_COMBO', Math.min(4, i + 1));
        this.audio.pulseHaptic('medium');
        this.spawnSparkles(slot.cx, slot.cy, 0xfde047, 14);
      }

      slot.animAge += dt;
      const t = Math.min(1, slot.animAge / 0.28);
      // Elastic stamp overshoot: 1.55 -> 0.94 -> 1.0
      const ease = t < 0.7 ? 1.55 - (t / 0.7) * 0.62 : 0.93 + ((t - 0.7) / 0.3) * 0.07;
      const baseScale = slot.targetSize / Math.max(1, slot.litSprite.texture.width);
      slot.litSprite.scale.set(baseScale * ease);
    }

    // 2. Crimson Wax Seal stamp on 3-star perfection
    if (this.waxSeal && this.elapsed >= 1.05) {
      if (!this.waxStamped) {
        this.waxStamped = true;
        this.waxSeal.visible = true;
        this.audio.playSfx('SFX_COIN_SWEEP');
        this.audio.pulseHaptic('heavy');
        this.spawnSparkles(this.waxSeal.x, this.waxSeal.y, 0xba5a3c, 16);
      }
      const wt = Math.min(1, (this.elapsed - 1.05) / 0.2);
      if (wt <= 1) {
        const baseS = 86 / Math.max(1, this.waxSeal.texture.width);
        this.waxSeal.scale.set(baseS * (1.6 - 0.6 * wt));
      }
    }

    // 3. Smooth rolling score & gold counters + animated star ruler bar (stops redrawing once complete!)
    if (!this.rollCompleted) {
      const rollT = Math.min(1, this.elapsed / 0.85);
      const easeOut = 1 - Math.pow(1 - rollT, 3);
      const shownScore = Math.round(this.cfg.outcome.score * easeOut);
      const shownGold = Math.round((this.cfg.outcome.collectedGold + this.cfg.bonusGold) * easeOut);
      if (this.scoreDisplayText) this.scoreDisplayText.text = `${shownScore} 分`;
      if (this.goldDisplayText) this.goldDisplayText.text = `+${shownGold} 币`;

      if (this.scoreBarFill) {
        const curW = Math.max(8, Math.round((this.scoreBarW - 4) * this.scoreBarTargetRatio * easeOut));
        this.scoreBarFill.clear();
        this.scoreBarFill
          .roundRect(0, 0, curW, 18, 9)
          .fill({ color: this.cfg.outcome.stars >= 1 ? CRAFT_PALETTE.sage : CRAFT_PALETTE.terracotta });
      }
      if (rollT >= 1) this.rollCompleted = true;
    }

    // 4. Gentle cheering bounce on wool Chef & Old Man (settles gently after 2.5s to stay battery-friendly)
    if (this.elapsed <= 2.5) {
      const decay = Math.max(0, 1 - Math.max(0, this.elapsed - 1.8) / 0.7);
      const bounceAmp = (this.cfg.outcome.stars >= 1 ? 6 : 2) * decay;
      if (this.chefSprite) {
        this.chefSprite.y = this.chefBaseY - Math.abs(Math.sin(this.elapsed * 5.5)) * bounceAmp;
      }
      if (this.oldManSprite) {
        this.oldManSprite.y = this.oldManBaseY - Math.abs(Math.sin(this.elapsed * 5.5 + 1.1)) * bounceAmp;
      }
    }

    // 5. Update golden sparkles
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const p = this.sparkles[i]!;
      p.age += dt;
      p.g.x += p.vx * dt;
      p.g.y += p.vy * dt;
      p.vy += 200 * dt;
      p.g.alpha = Math.max(0, 1 - p.age / p.lifetime);
      if (p.age >= p.lifetime) {
        this.sparkleLayer.removeChild(p.g);
        p.g.destroy();
        this.sparkles.splice(i, 1);
      }
    }
  }

  public setRankBanner(rank: number | null, isNewRecord: boolean): void {
    if (!this.rankRibbonText) return;
    const lvl = this.cfg.levelId;
    if (rank !== null) {
      this.rankRibbonText.text = isNewRecord
        ? `${lvl} 英雄榜：新纪录！当前第 ${rank} 名  [点此查看完整榜单 ▶]`
        : `${lvl} 英雄榜：当前第 ${rank} 名  [点此查看完整榜单 ▶]`;
    } else {
      this.rankRibbonText.text = `${lvl} 英雄榜：战绩已本地保存  [点此查看本关榜单 ▶]`;
    }
    fitTextWidth(this.rankRibbonText, 594);
  }

  public destroy(): void {
    this.view.destroy({ children: true });
  }
}
