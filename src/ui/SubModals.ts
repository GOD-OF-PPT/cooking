import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { AudioManager } from '@audio/AudioManager';
import type { CloudProfileService } from '@data/cloudSync';
import { UPGRADE_BRANCH_META, type GameCatalog } from '@data/loader';
import type { SaveStore } from '@data/saveStore';
import type { BonusToggleId, CampaignLevelSpec, UpgradeBranchId } from '@data/types';
import type { AtlasRegistry } from '@render/AtlasRegistry';
import type { StageConfig } from '@sim/StageSimulation';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftButton,
  createCraftModal,
  drawDashedRect,
  fitTextWidth,
  parseBossStageTitle,
} from './CraftComponents';
import { drawCraftIcon } from './CraftIcons';
import { CoopLobbyModal } from './CoopLobbyModal';
import { buildLevelLeaderboardOverlay } from './LeaderboardModal';

const CHAPTER_META: ReadonlyArray<{ chapter: number; short: string; tagline: string; prop: string }> = [
  { chapter: 1, short: '街角老店', tagline: '第一幕 · 烟火老街烤肉摊', prop: 'st_spit' },
  { chapter: 2, short: '餐车大街', tagline: '第二幕 · 流动双拼餐车街', prop: 'st_fryer' },
  { chapter: 3, short: '海盗甲板', tagline: '第三幕 · 摇晃海风木甲板', prop: 'st_grill' },
  { chapter: 4, short: '火山巴扎', tagline: '第四幕 · 熔岩秘境大巴扎', prop: 'st_soup_pot' },
];

const BRANCH_SPRITE: Record<UpgradeBranchId, string> = {
  UPG_MEAT: 'st_spit',
  UPG_WRAP: 'food_wrap_sleeved',
  UPG_TOPPING: 'food_pomegranate',
  UPG_GRILL: 'st_grill',
  UPG_FRYER: 'st_fryer',
  UPG_DRINK: 'st_soda',
  UPG_STAFF: 'char_oldman',
};

function recipeCraftSprite(recipeId: string): string {
  switch (recipeId) {
    case 'R01_CLASSIC_WRAP':
      return 'food_wrap_meat_sleeved';
    case 'R10_FRENCH_FRIES':
      return 'food_fries';
    case 'R11_BOXED_ORANGE_JUICE':
    case 'R11_ORANGE_JUICE':
      return 'food_orange_juice';
    case 'R12_FOUNTAIN_COLA':
      return 'food_cola';
    case 'R13_CRISPY_KIBBEH':
      return 'food_kibbeh';
    case 'R14_SWEET_BASBOUSA':
      return 'food_basbousa';
    case 'R15_LENTIL_SOUP':
      return 'st_soup_pot';
    case 'R03_FRIES_STUFFED_WRAP':
      return 'food_fries';
    case 'R04_POMEGRANATE_WRAP':
      return 'food_pomegranate';
    case 'R06_TOMATO_ONION_WRAP':
      return 'food_tomato_onion';
    case 'R07_CHEESE_DELUXE_WRAP':
    case 'R07_MELTED_CHEESE_WRAP':
      return 'food_cheese';
    case 'R08_VOLCANO_SPICY_WRAP':
    case 'R08_HARISSA_VOLCANO_WRAP':
      return 'food_harissa';
    default:
      return 'food_wrap_sleeved';
  }
}

function shortRecipeTitle(nameCn: string): string {
  return nameCn
    .replace('经典纯肉沙威玛', '纯肉卷')
    .replace('传统黄瓜白酱沙威玛', '黄瓜白酱卷')
    .replace('薯条满载沙威玛', '薯条卷')
    .replace('石榴糖浆风味卷', '石榴卷')
    .replace('焦香压烤卷', '压烤卷')
    .replace('鲜切番茄洋葱融合卷', '鲜蔬卷')
    .replace('熔岩拉丝芝士豪华卷', '芝士卷')
    .replace('火山哈里萨爆辣卷', '火山辣卷')
    .replace('黄金脆薯条', '脆薯条')
    .replace('冰镇盒装橙汁', '冰橙汁')
    .replace('现打冰爽可乐', '冰可乐')
    .replace('香脆中东炸克比', '炸克比')
    .replace('蜜糖巴斯布萨甜点', '巴斯布萨')
    .replace('香料扁豆热汤', '扁豆热汤');
}

export class ModalRouter {
  public readonly layer = new Container();

  private readonly catalog: GameCatalog;
  private readonly saveStore: SaveStore;
  private readonly atlases: AtlasRegistry;
  private readonly audio: AudioManager;
  private readonly cloudSync: CloudProfileService;
  private readonly onToggleSafeArea: () => boolean;
  private readonly isSafeAreaVisible: () => boolean;
  private readonly onStartStage: (config: StageConfig) => void;

  private activeModal: Container | null = null;
  private activeCoopLobby: CoopLobbyModal | null = null;
  private modalAnim: {
    overlay: Container;
    panel: Container;
    baseY: number;
    elapsed: number;
  } | null = null;
  private selectedChapter = 1;
  private selectedLevelId = '1-1';
  private selectedBranch: UpgradeBranchId = 'UPG_MEAT';

  constructor(
    catalog: GameCatalog,
    saveStore: SaveStore,
    atlases: AtlasRegistry,
    audio: AudioManager,
    cloudSync: CloudProfileService,
    safeAreaHooks: { toggle: () => boolean; isVisible: () => boolean },
    onStartStage: (config: StageConfig) => void,
  ) {
    this.catalog = catalog;
    this.saveStore = saveStore;
    this.atlases = atlases;
    this.audio = audio;
    this.cloudSync = cloudSync;
    this.onToggleSafeArea = safeAreaHooks.toggle;
    this.isSafeAreaVisible = safeAreaHooks.isVisible;
    this.onStartStage = onStartStage;
    this.selectedLevelId = this.saveStore.getNextPlayableLevelId();
    const curSpec = this.catalog.levelById.get(this.selectedLevelId);
    if (curSpec) this.selectedChapter = curSpec.chapter;
  }

  public openLevelLeaderboard(levelId: string, returnToCampaign = true): void {
    const overlay = buildLevelLeaderboardOverlay({
      catalog: this.catalog,
      atlases: this.atlases,
      audio: this.audio,
      cloudSync: this.cloudSync,
      initialLevelId: levelId,
      onClose: () => {
        if (returnToCampaign) {
          this.openCampaignMap();
        } else {
          this.closeCurrent();
        }
      },
    });
    this.mount(overlay);
  }

  public closeCurrent(silent = false): void {
    this.modalAnim = null;
    if (this.activeCoopLobby) {
      this.activeCoopLobby.dispose(true);
      this.activeCoopLobby = null;
    }
    if (!this.activeModal) return;
    this.layer.removeChild(this.activeModal);
    this.activeModal.destroy({ children: true });
    this.activeModal = null;
    if (!silent) this.audio.playSfx('SFX_UI_MODAL_CLOSE');
  }

  public update(dtSec: number): void {
    if (!this.modalAnim) return;
    const anim = this.modalAnim;
    if (anim.overlay.destroyed || anim.panel.destroyed) {
      this.modalAnim = null;
      return;
    }
    anim.elapsed += Math.min(0.05, dtSec);
    const dur = 0.24;
    const t = Math.min(1, anim.elapsed / dur);
    // Smooth back-out spring curve (1.0 -> slight tactile overshoot -> settle)
    const c1 = 1.45;
    const c3 = c1 + 1;
    const easeOutBack = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    const fade = Math.min(1, t * 2.2);

    const scrim = anim.overlay.children[0];
    if (scrim) scrim.alpha = fade;
    anim.panel.alpha = fade;
    anim.panel.y = anim.baseY + (1 - easeOutBack) * 38;

    if (t >= 1) {
      if (scrim) scrim.alpha = 1;
      anim.panel.alpha = 1;
      anim.panel.y = anim.baseY;
      this.modalAnim = null;
    }
  }

  private mount(modal: Container): void {
    const wasClosed = !this.activeModal;
    this.closeCurrent(true);
    this.activeModal = modal;
    this.layer.addChild(modal);
    this.audio.playSfx('SFX_UI_MODAL_OPEN');

    if (wasClosed && modal.children.length >= 2) {
      const scrim = modal.children[0];
      const panel = modal.children[1] as Container;
      const baseY = panel.y;
      if (scrim) scrim.alpha = 0;
      panel.alpha = 0;
      panel.y = baseY + 38;
      this.modalAnim = { overlay: modal, panel, baseY, elapsed: 0 };
    }
  }

  private addModalAwning(panel: Container, width: number): void {
    const awningTex =
      this.atlases.getCraftSprite('ui_awning_seamless') ??
      this.atlases.getCraftSprite('ui_awning_trim');
    if (!awningTex) return;
    const count = 4;
    const tileW = (width - 28) / count;
    const tileH = Math.round((tileW / awningTex.width) * awningTex.height * 0.62);
    const awningGroup = new Container();
    for (let i = 0; i < count; i++) {
      const sp = new Sprite(awningTex);
      sp.anchor.set(0, 0);
      sp.position.set(14 + i * tileW, -16);
      sp.width = tileW + 1.5;
      sp.height = tileH;
      awningGroup.addChild(sp);
    }
    // Insert BEHIND header title and close button (`✕ 关闭`) so awning never crosses header controls!
    panel.addChildAt(awningGroup, Math.min(2, panel.children.length));
  }

  /**
   * 1. Handcrafted Start & Chapter Menu Board (`出摊菜单 · 四幕风味街区`):
   * - Real striped awning trim, stitched 5-node map trail with felt wool stars & brass padlocks
   * - Illustrated Today's Menu showcase with real clay dish sprites & wool chef portrait
   * - Clean 3-star progress markers, treasure chest reward preview & zero dev jargon!
   */
  public openCampaignMap(): void {
    const chMeta =
      CHAPTER_META.find((c) => c.chapter === this.selectedChapter) ?? CHAPTER_META[0]!;
    const chLevels = this.catalog.levels.campaign_levels.filter(
      (l) => l.chapter === this.selectedChapter,
    );
    const chStars = chLevels.reduce(
      (sum, l) => sum + (this.saveStore.getState().campaign_records[l.id]?.stars ?? 0),
      0,
    );

    const shell = createCraftModal({
      title: '出摊菜单 · 选关开灶',
      subtitle: `${chMeta.tagline}   ·   本幕已得 ${chStars} / ${chLevels.length * 3} 星`,
      width: 682,
      height: 1084,
      onClose: () => this.closeCurrent(),
    });
    this.addModalAwning(shell.panel, 682);

    const contentW = 610;

    // 1. 4 Chapter Stamp Tabs
    const tabW = 145;
    CHAPTER_META.forEach((ch, idx) => {
      const btn = createCraftButton({
        label: ch.short,
        width: tabW,
        height: 48,
        variant: this.selectedChapter === ch.chapter ? 'terracotta' : 'linen',
        fontSize: 18,
        onTap: () => {
          this.selectedChapter = ch.chapter;
          const firstInCh = this.catalog.levels.campaign_levels.find(
            (l) => l.chapter === ch.chapter,
          );
          if (firstInCh) this.selectedLevelId = firstInCh.id;
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openCampaignMap();
        },
      });
      btn.position.set(idx * (tabW + 10), 4);
      shell.content.addChild(btn);
    });

    // 2. Stitched 5-Stage Map Path (`1-1 ── 1-2 ── 1-3 ── 1-4 ── 1-5`) with real felt stars & brass padlocks!
    const nodeRow = new Container();
    nodeRow.position.set(0, 68);
    const nodeW = 112;
    const nodeH = 92;
    const nodeGap = 12;

    // Dotted stitched path line connecting the 5 stage patches
    const trailG = new Graphics();
    for (let sx = 56; sx < contentW - 56; sx += 18) {
      trailG
        .moveTo(sx, nodeH / 2)
        .lineTo(Math.min(contentW - 56, sx + 10), nodeH / 2)
        .stroke({ color: CRAFT_PALETTE.stitchRed, width: 3, alpha: 0.55 });
    }
    nodeRow.addChild(trailG);

    const litStarTex = this.atlases.getCraftSprite('ui_star_lit');
    const emptyStarTex = this.atlases.getCraftSprite('ui_star_empty');
    const lockTex = this.atlases.getCraftSprite('ui_padlock');

    chLevels.forEach((lvl, idx) => {
      const unlocked = this.saveStore.isLevelUnlocked(lvl.id);
      const stars = this.saveStore.getState().campaign_records[lvl.id]?.stars ?? 0;
      const isSelected = this.selectedLevelId === lvl.id;
      const nx = idx * (nodeW + nodeGap);

      const node = new Container();
      node.position.set(nx, 0);
      node.eventMode = 'static';
      node.cursor = 'pointer';
      node.on('pointertap', () => {
        this.selectedLevelId = lvl.id;
        this.audio.playSfx('SFX_UI_PATCH_TAP');
        this.openCampaignMap();
      });

      const shadow = new Graphics();
      shadow.roundRect(2, 5, nodeW, nodeH, 13).fill({ color: CRAFT_PALETTE.shadow, alpha: 0.35 });
      node.addChild(shadow);

      const bg = new Graphics();
      bg.roundRect(0, 0, nodeW, nodeH, 13)
        .fill({
          color: isSelected
            ? 0xfbf0d4
            : unlocked
              ? CRAFT_PALETTE.linenLight
              : 0xd4c8b4,
        })
        .stroke({
          color: isSelected
            ? CRAFT_PALETTE.terracotta
            : unlocked
              ? CRAFT_PALETTE.kraftEdge
              : 0x9b8f7a,
          width: isSelected ? 3.5 : 2,
        });
      drawDashedRect(
        bg,
        5,
        5,
        nodeW - 10,
        nodeH - 10,
        isSelected ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.kraft,
        5,
        4,
        1.1,
      );
      node.addChild(bg);

      if (lvl.is_boss) {
        const bossPill = new Graphics();
        bossPill
          .roundRect(nodeW / 2 - 24, -13, 48, 20, 6)
          .fill({ color: 0xb91c1c })
          .stroke({ color: 0xfef3c7, width: 1.4 });
        const bossTxt = new Text({
          text: 'BOSS',
          style: { fontFamily: CRAFT_FONT, fontSize: 11, fontWeight: '900', fill: 0xfbf7ee },
        });
        bossTxt.anchor.set(0.5);
        bossTxt.position.set(nodeW / 2, -3);
        node.addChild(bossPill, bossTxt);
      }

      const idTxt = new Text({
        text: lvl.id,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 22,
          fontWeight: '900',
          fill: unlocked ? CRAFT_PALETTE.espresso : 0x736858,
        },
      });
      idTxt.anchor.set(0.5);
      idTxt.position.set(nodeW / 2, lvl.is_boss ? 31 : 27);
      node.addChild(idTxt);

      if (!unlocked && lockTex) {
        const lockSp = new Sprite(lockTex);
        lockSp.anchor.set(0.5);
        lockSp.width = 34;
        lockSp.height = 34;
        lockSp.position.set(nodeW / 2, 64);
        node.addChild(lockSp);
      } else {
        for (let s = 0; s < 3; s++) {
          const stTex = s < stars ? litStarTex : emptyStarTex;
          if (!stTex) continue;
          const sp = new Sprite(stTex);
          sp.anchor.set(0.5);
          sp.width = 27;
          sp.height = 27;
          sp.position.set(nodeW / 2 + (s - 1) * 28, 66);
          node.addChild(sp);
        }
      }

      nodeRow.addChild(node);
    });
    shell.content.addChild(nodeRow);

    // 3. Illustrated "Today's Stall Menu Card" (`Y: 178..812`)
    const lvl: CampaignLevelSpec =
      this.catalog.levelById.get(this.selectedLevelId) ?? chLevels[0]!;
    const unlocked = this.saveStore.isLevelUnlocked(lvl.id);
    const bestRec = this.saveStore.getState().campaign_records[lvl.id];

    const card = new Container();
    card.position.set(0, 178);
    const cardH = 626;

    const cardBg = new Graphics();
    cardBg
      .roundRect(0, 0, contentW, cardH, 16)
      .fill({ color: CRAFT_PALETTE.linenLight })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.5 });
    drawDashedRect(cardBg, 8, 8, contentW - 16, cardH - 16, CRAFT_PALETTE.kraft, 7, 5, 1.3);
    card.addChild(cardBg);

    // Top Hero Strip inside Menu Card: Wool Chef + Stage Title + Duration & First-Clear Chest!
    const chefFrame = new Graphics();
    chefFrame
      .roundRect(20, 20, 118, 134, 14)
      .fill({ color: 0x3a2518 })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2 });
    card.addChild(chefFrame);

    const chefTex = this.atlases.getCraftSprite('char_chef_main');
    if (chefTex) {
      const sp = new Sprite(chefTex);
      sp.anchor.set(0.5, 0.52);
      const h = 118;
      sp.height = h;
      sp.width = Math.round((h * chefTex.width) / Math.max(1, chefTex.height));
      sp.position.set(79, 88);
      card.addChild(sp);
    }

    const parsedTitle = parseBossStageTitle(lvl.title);
    let titleStartX = 154;
    if (parsedTitle.badge || lvl.is_boss) {
      const badgeLabel = parsedTitle.badge ?? 'BOSS';
      const badgeW = badgeLabel.length > 4 ? 86 : 62;
      const bBg = new Graphics();
      bBg
        .roundRect(154, 24, badgeW, 30, 8)
        .fill({ color: 0xb91c1c })
        .stroke({ color: 0xfef08a, width: 1.8 });
      const bTxt = new Text({
        text: badgeLabel,
        style: { fontFamily: CRAFT_FONT, fontSize: 14, fontWeight: '900', fill: 0xfbf7ee },
      });
      bTxt.anchor.set(0.5);
      bTxt.position.set(154 + badgeW / 2, 39);
      fitTextWidth(bTxt, badgeW - 10);
      card.addChild(bBg, bTxt);
      titleStartX = 154 + badgeW + 10;
    }

    const stageTitle = new Text({
      text: `${lvl.id} · ${parsedTitle.cleanTitle}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 25,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    stageTitle.position.set(titleStartX, 24);
    fitTextWidth(stageTitle, contentW - titleStartX - 20);
    card.addChild(stageTitle);

    // Time pill + First-Clear Chest pill
    const timePill = new Graphics();
    timePill
      .roundRect(154, 62, 134, 34, 9)
      .fill({ color: CRAFT_PALETTE.linen })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 1.5 });
    drawCraftIcon(timePill, 'clock', 174, 79, 18, CRAFT_PALETTE.terracottaDark);
    const timeTxt = new Text({
      text: `营业 ${lvl.duration_sec} 秒`,
      style: { fontFamily: CRAFT_FONT, fontSize: 15, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
    });
    timeTxt.position.set(190, 69);
    fitTextWidth(timeTxt, 92);
    card.addChild(timePill, timeTxt);

    const chestPill = new Graphics();
    chestPill
      .roundRect(298, 62, 206, 34, 9)
      .fill({ color: 0xfbf0d4 })
      .stroke({ color: 0xc98b2c, width: 1.5 });
    card.addChild(chestPill);
    const chestTex = this.atlases.getCraftSprite('ui_chest');
    if (chestTex) {
      const csp = new Sprite(chestTex);
      csp.anchor.set(0.5);
      csp.width = 28;
      csp.height = 28;
      csp.position.set(318, 79);
      card.addChild(csp);
    }
    const chestTxt = new Text({
      text: bestRec?.first_clear_claimed ? `最高 ${bestRec.best_score} 分` : `首通宝箱 +${lvl.first_clear_gold} 币`,
      style: { fontFamily: CRAFT_FONT, fontSize: 15, fontWeight: '900', fill: CRAFT_PALETTE.terracottaDark },
    });
    chestTxt.position.set(336, 69);
    fitTextWidth(chestTxt, 160);
    card.addChild(chestTxt);

    // 3-Star Score Targets Row with real felt star sprites
    const starGoals = [
      { n: 1, val: lvl.stars.star1 },
      { n: 2, val: lvl.stars.star2 },
      { n: 3, val: lvl.stars.star3 },
    ];
    starGoals.forEach((sg, idx) => {
      const gx = 154 + idx * 146;
      const gBg = new Graphics();
      gBg
        .roundRect(gx, 108, 138, 44, 10)
        .fill({ color: (bestRec?.stars ?? 0) >= sg.n ? 0xe5efe0 : CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.kraft, width: 1.5 });
      card.addChild(gBg);

      if (litStarTex) {
        const sp = new Sprite(litStarTex);
        sp.anchor.set(0.5);
        sp.width = 26;
        sp.height = 26;
        sp.position.set(gx + 22, 130);
        card.addChild(sp);
      }
      const lbl = new Text({
        text: `${sg.n}星 · ${sg.val}`,
        style: { fontFamily: CRAFT_FONT, fontSize: 15, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
      });
      lbl.position.set(gx + 39, 120);
      fitTextWidth(lbl, 92);
      card.addChild(lbl);
    });

    // Middle Showcase: Real Handcrafted Clay Dishes on Today's Menu (`本关供应菜品`)!
    const menuHdr = new Text({
      text: `今日供应菜单（${lvl.unlocked_recipes.length} 道招牌美味）`,
      style: { fontFamily: CRAFT_FONT, fontSize: 17, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
    });
    menuHdr.position.set(22, 174);
    card.addChild(menuHdr);

    const shownRecipes = lvl.unlocked_recipes.slice(0, 8);
    const cols = 4;
    const dishW = 136;
    const dishH = 92;
    const dishGap = 8;
    shownRecipes.forEach((rId, idx) => {
      const rec = this.catalog.recipeById.get(rId);
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const dx = 22 + col * (dishW + dishGap);
      const dy = 204 + row * (dishH + dishGap);

      const dCard = new Graphics();
      dCard
        .roundRect(dx, dy, dishW, dishH, 10)
        .fill({ color: CRAFT_PALETTE.linen })
        .stroke({ color: CRAFT_PALETTE.kraft, width: 1.5 });
      card.addChild(dCard);

      const spTex = this.atlases.getCraftSprite(recipeCraftSprite(rId));
      if (spTex) {
        const sp = new Sprite(spTex);
        sp.anchor.set(0.5);
        sp.width = 50;
        sp.height = 50;
        sp.position.set(dx + dishW / 2, dy + 33);
        card.addChild(sp);
      }
      const dTxt = new Text({
        text: shortRecipeTitle(rec?.name_cn ?? rId),
        style: { fontFamily: CRAFT_FONT, fontSize: 14, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
      });
      dTxt.anchor.set(0.5);
      dTxt.position.set(dx + dishW / 2, dy + 74);
      if (dTxt.width > dishW - 12) dTxt.scale.set((dishW - 12) / dTxt.width);
      card.addChild(dTxt);
    });

    // Lower Feature & Tips Plaque (friendly player copy, ZERO spreadsheet/JSON jargon!)
    const tipTopY = shownRecipes.length > 4 ? 412 : 316;
    const gimmickNames = lvl.gimmicks.map((g) => g.name).join(' · ') || '经典街角双区配合';
    const tipBox = new Graphics();
    tipBox
      .roundRect(22, tipTopY, contentW - 44, 134, 12)
      .fill({ color: 0xf6ebd6 })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 1.8 });
    card.addChild(tipBox);

    const gTitle = new Text({
      text: `本关特色：${gimmickNames}`,
      style: { fontFamily: CRAFT_FONT, fontSize: 16, fontWeight: '900', fill: CRAFT_PALETTE.terracottaDark },
    });
    gTitle.position.set(38, tipTopY + 13);
    fitTextWidth(gTitle, contentW - 76);
    card.addChild(gTitle);

    const tipBody = new Text({
      text: `主厨贴士：${lvl.strategy_note}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 15,
        lineHeight: 22,
        fontWeight: '700',
        fill: CRAFT_PALETTE.espresso,
        wordWrap: true,
        wordWrapWidth: contentW - 76,
        breakWords: true,
      },
    });
    tipBody.position.set(38, tipTopY + 42);
    if (tipBody.height > 82) {
      const sc = 82 / tipBody.height;
      tipBody.scale.set(sc);
    }
    card.addChild(tipBody);

    // Smart Optional Menu Toggles (when owned) OR Cozy Visual "Quick Controls Strip" on early stages (zero dead space!)
    const ownedUpgrades = this.saveStore.getState().owned_upgrades;
    const toggleDefs: Array<{ id: BonusToggleId; name: string }> = [
      { id: 'UPG_TOP_03', name: '石榴糖浆' },
      { id: 'UPG_GRILL_01', name: '焦香压烤' },
      { id: 'UPG_TOP_05', name: '定制忌口' },
    ];
    const ownedToggles = toggleDefs.filter((td) => ownedUpgrades.includes(td.id));
    if (ownedToggles.length > 0) {
      const toggles = this.saveStore.getState().bonus_menu_toggles;
      const tHdr = new Text({
        text: '特色加料开关：',
        style: { fontFamily: CRAFT_FONT, fontSize: 15, fontWeight: '800', fill: CRAFT_PALETTE.espressoMuted },
      });
      tHdr.position.set(22, cardH - 54);
      card.addChild(tHdr);

      ownedToggles.forEach((td, idx) => {
        const isOn = toggles[td.id];
        const tBtn = createCraftButton({
          label: `${td.name}:${isOn ? '开' : '关'}`,
          width: 146,
          height: 40,
          variant: isOn ? 'sage' : 'linen',
          fontSize: 15,
          onTap: () => {
            this.saveStore.toggleBonusMenu(td.id, !isOn);
            this.audio.playSfx('SFX_UI_TOGGLE');
            this.openCampaignMap();
          },
        });
        tBtn.position.set(138 + idx * 154, cardH - 64);
        card.addChild(tBtn);
      });
    } else if (shownRecipes.length <= 4) {
      const stepsY = tipTopY + 148;
      const pillW = 182;
      const pillH = 122;
      const pillGap = 10;
      const flowCards = [
        { step: '① 拍饼抓料挤酱', sub: '点空垫或左铲拍饼\n点陶碗抓料挤蒜酱', icon: 'food_tortilla' },
        { step: '② 上滑/轻点卷起', sub: '上滑或轻点卷饼\n一步卷紧自动套袋', icon: 'food_wrap_meat_sleeved' },
        { step: '③ 飞送出餐收银', sub: '点卷饼或点客出餐\n点收/横划连收金币', icon: 'prop_coins' },
      ];
      flowCards.forEach((fc, idx) => {
        const fx = 22 + idx * (pillW + pillGap);
        const fBg = new Graphics();
        fBg
          .roundRect(fx, stepsY, pillW, pillH, 11)
          .fill({ color: CRAFT_PALETTE.linen })
          .stroke({ color: CRAFT_PALETTE.kraft, width: 1.5 });
        card.addChild(fBg);

        const fTex =
          this.atlases.getCraftSprite(fc.icon) ?? this.atlases.getCraftSprite('food_wrap_sleeved');
        if (fTex) {
          const fsp = new Sprite(fTex);
          fsp.anchor.set(0.5);
          fsp.width = 38;
          fsp.height = 38;
          fsp.position.set(fx + 28, stepsY + 32);
          card.addChild(fsp);
        }
        const fTitle = new Text({
          text: fc.step,
          style: { fontFamily: CRAFT_FONT, fontSize: 14.5, fontWeight: '900', fill: CRAFT_PALETTE.terracottaDark },
        });
        fTitle.position.set(fx + 50, stepsY + 22);
        fitTextWidth(fTitle, pillW - 58);
        const fSub = new Text({
          text: fc.sub,
          style: { fontFamily: CRAFT_FONT, fontSize: 13.5, lineHeight: 20, fontWeight: '800', fill: CRAFT_PALETTE.espresso },
        });
        fSub.position.set(fx + 14, stepsY + 62);
        card.addChild(fTitle, fSub);
      });
    }

    shell.content.addChild(card);

    // 4. Bottom Action Bar: Workshop + Per-Level Leaderboard + Big Primary Start Button!
    const hasAffordable = this.catalog.upgrades.upgrades.some(
      (u) => this.saveStore.canPurchaseUpgrade(u.id).ok,
    );
    const shopBtn = createCraftButton({
      label: '升级工坊',
      width: 148,
      height: 76,
      variant: 'sage',
      fontSize: 20,
      onTap: () => {
        this.audio.playSfx('SFX_UI_PATCH_TAP');
        this.openWorkshop();
      },
    });
    shopBtn.position.set(0, 824);
    if (hasAffordable) {
      const dot = new Graphics();
      dot
        .circle(136, 10, 13)
        .fill({ color: CRAFT_PALETTE.terracotta })
        .stroke({ color: CRAFT_PALETTE.linenLight, width: 2 });
      const bang = new Text({
        text: '!',
        style: { fontFamily: CRAFT_FONT, fontSize: 16, fontWeight: '900', fill: 0xfbf7ee },
      });
      bang.anchor.set(0.5);
      bang.position.set(136, 10);
      shopBtn.addChild(dot, bang);
    }
    shell.content.addChild(shopBtn);

    const lbBtn = createCraftButton({
      label: '本关排行',
      width: 148,
      height: 76,
      variant: 'cork',
      fontSize: 20,
      onTap: () => {
        this.audio.playSfx('SFX_UI_PATCH_TAP');
        this.openLevelLeaderboard(lvl.id, true);
      },
    });
    lbBtn.position.set(158, 824);
    shell.content.addChild(lbBtn);

    const playBtn = createCraftButton({
      label: unlocked ? `立即开灶 · ${lvl.id}` : '通关前置关卡解锁',
      width: contentW - 316,
      height: 76,
      variant: unlocked ? 'terracotta' : 'muted',
      fontSize: 23,
      disabled: !unlocked,
      onTap: () => {
        this.audio.playSfx('SFX_SERVE_COMBO', 2);
        this.audio.pulseHaptic('medium');
        this.closeCurrent(true);
        this.onStartStage({ mode: 'campaign', levelId: lvl.id });
      },
    });
    playBtn.position.set(316, 824);
    shell.content.addChild(playBtn);

    this.mount(shell.overlay);
  }

  /** 2. 7-Branch 28-Node Upgrade Workshop (clean player copy, zero TEX_/dev jargon!) */
  public openWorkshop(): void {
    const save = this.saveStore.getState();
    const shell = createCraftModal({
      title: '卷饼升级工坊',
      subtitle: `钱箱余额：${save.wallet_gold.toLocaleString('en-US')} 币   ·   已添置装备：${save.owned_upgrades.length} / ${this.catalog.upgrades.total_nodes}`,
      width: 682,
      height: 1050,
      onClose: () => this.closeCurrent(),
    });
    this.addModalAwning(shell.panel, 682);

    const contentW = 610;
    const tabW = 145;
    UPGRADE_BRANCH_META.forEach((b, idx) => {
      const row = idx < 4 ? 0 : 1;
      const col = idx < 4 ? idx : idx - 4;
      const btn = createCraftButton({
        label: b.label,
        width: tabW,
        height: 46,
        variant: this.selectedBranch === b.id ? 'terracotta' : 'linen',
        fontSize: 18,
        onTap: () => {
          this.selectedBranch = b.id;
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openWorkshop();
        },
      });
      btn.position.set(col * (tabW + 10), row * 56);
      shell.content.addChild(btn);
    });

    const nodes = this.catalog.upgradesByBranch.get(this.selectedBranch) ?? [];
    const branchSpTex = this.atlases.getCraftSprite(BRANCH_SPRITE[this.selectedBranch]);
    const listStartY = 128;
    const cardH = 146;

    nodes.forEach((node, idx) => {
      const y = listStartY + idx * (cardH + 12);
      const owned = save.owned_upgrades.includes(node.id);
      const check = this.saveStore.canPurchaseUpgrade(node.id);

      const card = new Container();
      card.position.set(0, y);

      const bg = new Graphics();
      bg.roundRect(0, 0, contentW, cardH, 13)
        .fill({ color: owned ? 0xe1ead9 : CRAFT_PALETTE.linenLight })
        .stroke({ color: owned ? CRAFT_PALETTE.sage : CRAFT_PALETTE.kraftEdge, width: 2.2 });
      card.addChild(bg);

      if (branchSpTex) {
        const sp = new Sprite(branchSpTex);
        sp.anchor.set(0.5);
        sp.width = 72;
        sp.height = 72;
        sp.position.set(52, cardH / 2);
        card.addChild(sp);
      }

      const tagText = node.workload_rating > 0 ? '高收益' : '自动减负';
      const nameTxt = new Text({
        text: `${node.name_cn} · ${tagText}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 20,
          fontWeight: '900',
          fill: CRAFT_PALETTE.espresso,
        },
      });
      nameTxt.position.set(100, 14);
      fitTextWidth(nameTxt, contentW - 270);
      card.addChild(nameTxt);

      const prereqLabel =
        node.prereq === 'NONE' || node.prereq === 'LEVEL_1-1'
          ? '默认开放'
          : node.prereq.startsWith('LEVEL_')
            ? `解锁至关卡 ${node.prereq.slice('LEVEL_'.length)}`
            : `前置装备：${this.catalog.upgradeById.get(node.prereq)?.name_cn ?? node.prereq}`;

      const deltaTxt = new Text({
        text: `${node.delta}\n解锁条件：${prereqLabel}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 14.5,
          lineHeight: 20,
          fill: CRAFT_PALETTE.espressoMuted,
          wordWrap: true,
          wordWrapWidth: contentW - 270,
          breakWords: true,
        },
      });
      deltaTxt.position.set(100, 46);
      if (deltaTxt.height > 88) {
        deltaTxt.scale.set(88 / deltaTxt.height);
      }
      card.addChild(deltaTxt);

      const buyBtn = createCraftButton({
        label: owned ? '已拥有 ✓' : `${node.cost} 币`,
        width: 142,
        height: 62,
        variant: owned ? 'sage' : check.ok ? 'terracotta' : 'muted',
        fontSize: 20,
        disabled: owned || !check.ok,
        onTap: () => {
          if (this.saveStore.purchaseUpgrade(node.id)) {
            this.audio.playSfx('SFX_COIN_SWEEP');
            this.audio.pulseHaptic('medium');
            this.openWorkshop();
          } else {
            this.audio.playSfx('SFX_UI_LOCKED');
          }
        },
      });
      buyBtn.position.set(contentW - 158, 42);
      card.addChild(buyBtn);

      shell.content.addChild(card);
    });

    this.mount(shell.overlay);
  }

  /** 3. 2P Real Online Co-op Lobby Modal (Cloudflare Durable Objects + Quick Match + 4-Digit Invite Room) */
  public openCoopModal(autoJoinCode?: string): void {
    this.closeCurrent(true);
    this.audio.playSfx('SFX_UI_MODAL_OPEN');
    const lobby = new CoopLobbyModal({
      catalog: this.catalog,
      atlases: this.atlases,
      audio: this.audio,
      cloudSync: this.cloudSync,
      autoJoinCode,
      onStartStage: (cfg) => {
        if (this.activeCoopLobby === lobby) {
          this.activeCoopLobby = null;
        }
        this.closeCurrent(true);
        this.onStartStage(cfg);
      },
      onClose: () => this.closeCurrent(),
    });
    this.activeCoopLobby = lobby;
    this.activeModal = lobby.overlay;
    this.layer.addChild(lobby.overlay);
  }

  /** 4. Endless Bazaar Rush Entry Modal */
  public openEndlessModal(): void {
    const endless = this.catalog.endlessMode;
    const rec = this.saveStore.getState().endless_record;

    const shell = createCraftModal({
      title: '无尽巴扎冲刺',
      subtitle: `${endless.name_cn} · 五颗口碑红心极限挑战`,
      width: 656,
      height: 680,
      onClose: () => this.closeCurrent(),
    });
    this.addModalAwning(shell.panel, 656);

    const hero = new Graphics();
    hero
      .roundRect(0, 6, 584, 146, 14)
      .fill({ color: 0xfbf0d4 })
      .stroke({ color: 0xc98b2c, width: 2 });
    shell.content.addChild(hero);

    const sultanTex = this.atlases.getCraftSprite('char_cust_sultan');
    if (sultanTex) {
      const sp = new Sprite(sultanTex);
      sp.anchor.set(0.5);
      sp.height = 122;
      sp.width = Math.round((122 * sultanTex.width) / Math.max(1, sultanTex.height));
      sp.position.set(92, 80);
      shell.content.addChild(sp);
    }

    const recTxt = new Text({
      text: `历史最高波次：第 ${rec.best_wave} 波\n历史最高得分：${rec.best_score} 分`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 23,
        lineHeight: 38,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    recTxt.position.set(174, 42);
    shell.content.addChild(recTxt);

    const body = new Text({
      text:
        `• 店铺初始拥有 ${endless.reputation_hearts} 颗口碑红心，每位暴怒离场的客人扣除 1 颗\n` +
        `• 每波持续 ${endless.wave_duration_sec} 秒，客流节奏与单笔小费逐波攀升\n` +
        `• 每隔 ${endless.boss_event_every_waves} 波迎来苏丹特使与小偷混合突袭，收益翻倍！`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 19,
        lineHeight: 33,
        fill: CRAFT_PALETTE.espresso,
        wordWrap: true,
        wordWrapWidth: 580,
        breakWords: true,
      },
    });
    body.position.set(4, 178);
    shell.content.addChild(body);

    const endlessLbBtn = createCraftButton({
      label: '无尽排行',
      width: 176,
      height: 74,
      variant: 'cork',
      fontSize: 21,
      onTap: () => {
        this.openLevelLeaderboard('ENDLESS', false);
      },
    });
    endlessLbBtn.position.set(0, 424);
    shell.content.addChild(endlessLbBtn);

    const okBtn = createCraftButton({
      label: '开启无尽巴扎 5 心挑战',
      width: 396,
      height: 74,
      variant: 'terracotta',
      fontSize: 22,
      onTap: () => {
        this.closeCurrent(true);
        this.onStartStage({ mode: 'endless' });
      },
    });
    okBtn.position.set(188, 424);
    shell.content.addChild(okBtn);

    this.mount(shell.overlay);
  }

  /** 5. Clean Player Settings Modal with Cloud Auto-Save Status & Recovery Code */
  public openSettingsModal(): void {
    const s = this.saveStore.getState().settings;
    const profile = this.cloudSync.getProfile();
    const shell = createCraftModal({
      title: '厨房偏好设置',
      subtitle: '音乐、音效、云端防丢存档与引继码',
      width: 644,
      height: 896,
      onClose: () => this.closeCurrent(),
    });
    this.addModalAwning(shell.panel, 644);

    // Cloud Auto-Save Protection Plaque (`Y: 4..130`)
    const cloudCard = new Graphics();
    cloudCard
      .roundRect(0, 4, 572, 122, 12)
      .fill({ color: 0x3a2518 })
      .stroke({ color: CRAFT_PALETTE.kraft, width: 2 });
    drawDashedRect(cloudCard, 6, 10, 560, 110, CRAFT_PALETTE.stitchCream, 6, 4, 1.1);
    shell.content.addChild(cloudCard);

    const statusBadge =
      profile.syncStatus === 'synced'
        ? '云端+本地四重自动保存 ✓'
        : profile.syncStatus === 'syncing'
          ? '正在同步云端进度…'
          : '本地持久存档已保护（联网自动云备份）';

    const cTitle = new Text({
      text: `${statusBadge}`,
      style: { fontFamily: CRAFT_FONT, fontSize: 16, fontWeight: '900', fill: 0x86efac },
    });
    cTitle.position.set(18, 18);
    fitTextWidth(cTitle, 536);

    const cMeta = new Text({
      text: `摊主：${profile.playerName}   ·   跨设备引继码：${profile.syncCode ?? '联网生成中'}`,
      style: { fontFamily: CRAFT_FONT, fontSize: 17, fontWeight: '900', fill: 0xfef08a },
    });
    cMeta.position.set(18, 46);
    fitTextWidth(cMeta, 536);
    shell.content.addChild(cTitle, cMeta);

    const renameBtn = createCraftButton({
      label: '修改摊主昵称',
      width: 174,
      height: 40,
      variant: 'linen',
      fontSize: 15,
      onTap: () => {
        if (typeof window === 'undefined' || typeof window.prompt !== 'function') return;
        const next = window.prompt('请输入烤肉摊主昵称（用于各关排行榜，最多 14 字）：', profile.playerName);
        if (next && next.trim().length > 0) {
          this.cloudSync.setPlayerName(next);
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openSettingsModal();
        }
      },
    });
    renameBtn.position.set(16, 78);

    const syncNowBtn = createCraftButton({
      label: '立即云端备份',
      width: 174,
      height: 40,
      variant: 'sage',
      fontSize: 15,
      onTap: () => {
        void this.cloudSync.pushCloudSaveNow(false).then(() => {
          this.audio.playSfx('SFX_COIN_SWEEP');
          this.openSettingsModal();
        });
      },
    });
    syncNowBtn.position.set(199, 78);

    const restoreBtn = createCraftButton({
      label: '输入引继码恢复',
      width: 174,
      height: 40,
      variant: 'cork',
      fontSize: 15,
      onTap: () => {
        if (typeof window === 'undefined' || typeof window.prompt !== 'function') return;
        const code = window.prompt('请输入 6 位云端引继码（可跨域名/跨设备恢复全部星级与金币）：', '');
        if (!code || !code.trim()) return;
        void this.cloudSync.restoreBySyncCode(code).then((res) => {
          if (typeof window.alert === 'function') window.alert(res.message);
          this.openSettingsModal();
        });
      },
    });
    restoreBtn.position.set(382, 78);
    shell.content.addChild(renameBtn, syncNowBtn, restoreBtn);

    const rows: Array<{
      label: string;
      btnLabel: string;
      variant: 'terracotta' | 'linen' | 'sage' | 'cork';
      onTap: () => void;
    }> = [
      {
        label: '巴扎背景音乐',
        btnLabel: s.bgm_volume > 0 ? `开启 (${Math.round(s.bgm_volume * 100)}%)` : '已静音',
        variant: s.bgm_volume > 0 ? 'sage' : 'linen',
        onTap: () => {
          this.saveStore.updateSettings({ bgm_volume: s.bgm_volume > 0 ? 0 : 0.7 });
          this.audio.unlockOnGesture();
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openSettingsModal();
        },
      },
      {
        label: '厨房音效与点击声',
        btnLabel: s.sfx_volume > 0 ? `开启 (${Math.round(s.sfx_volume * 100)}%)` : '已静音',
        variant: s.sfx_volume > 0 ? 'sage' : 'linen',
        onTap: () => {
          this.saveStore.updateSettings({ sfx_volume: s.sfx_volume > 0 ? 0 : 0.85 });
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openSettingsModal();
        },
      },
      {
        label: '街角吆喝口播语音',
        btnLabel: s.voice_meme_enabled ? '开启 ✓' : '关闭',
        variant: s.voice_meme_enabled ? 'sage' : 'linen',
        onTap: () => {
          this.saveStore.updateSettings({ voice_meme_enabled: !s.voice_meme_enabled });
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openSettingsModal();
        },
      },
      {
        label: '移动端触觉震动',
        btnLabel: s.haptics_enabled ? '开启 ✓' : '关闭',
        variant: s.haptics_enabled ? 'sage' : 'linen',
        onTap: () => {
          this.saveStore.updateSettings({ haptics_enabled: !s.haptics_enabled });
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openSettingsModal();
        },
      },
      {
        label: '屏幕安全区参考线',
        btnLabel: this.isSafeAreaVisible() ? '显示中 ✓' : '已隐藏',
        variant: this.isSafeAreaVisible() ? 'terracotta' : 'linen',
        onTap: () => {
          this.onToggleSafeArea();
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openSettingsModal();
        },
      },
    ];

    rows.forEach((r, idx) => {
      const y = 144 + idx * 78;
      const lbl = new Text({
        text: r.label,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 21,
          fontWeight: '800',
          fill: CRAFT_PALETTE.espresso,
        },
      });
      lbl.position.set(4, y + 15);
      shell.content.addChild(lbl);

      const btn = createCraftButton({
        label: r.btnLabel,
        width: 236,
        height: 54,
        variant: r.variant,
        fontSize: 18,
        onTap: r.onTap,
      });
      btn.position.set(336, y);
      shell.content.addChild(btn);
    });

    const grantBtn = createCraftButton({
      label: '+1,000 币 · 全关自由试玩',
      width: 280,
      height: 58,
      variant: 'linen',
      fontSize: 18,
      onTap: () => {
        this.saveStore.addGold(1000);
        for (const lvl of this.catalog.levels.campaign_levels) {
          if (!this.saveStore.getState().campaign_records[lvl.id]) {
            this.saveStore.recordStageResult(lvl.id, lvl.stars.star1, 0);
          }
        }
        this.audio.playSfx('SFX_COIN_SWEEP');
        this.openSettingsModal();
      },
    });
    grantBtn.position.set(0, 550);
    shell.content.addChild(grantBtn);

    const resetBtn = createCraftButton({
      label: '重置本地存档',
      width: 280,
      height: 58,
      variant: 'terracotta',
      fontSize: 19,
      onTap: () => {
        this.saveStore.resetSave();
        void this.cloudSync.pushCloudSaveNow(true);
        this.audio.playSfx('SFX_SHUTTER_CLOSE');
        this.openSettingsModal();
      },
    });
    resetBtn.position.set(292, 550);
    shell.content.addChild(resetBtn);

    this.mount(shell.overlay);
  }
}
