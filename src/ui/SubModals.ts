import { Container, Graphics, Text } from 'pixi.js';
import type { AudioManager } from '@audio/AudioManager';
import { UPGRADE_BRANCH_META, type GameCatalog } from '@data/loader';
import type { SaveStore } from '@data/saveStore';
import type { BonusToggleId, CampaignLevelSpec, UpgradeBranchId } from '@data/types';
import type { StageConfig } from '@sim/StageSimulation';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftButton,
  createCraftModal,
} from './CraftComponents';

const CHAPTER_TITLES: ReadonlyArray<{ chapter: number; short: string }> = [
  { chapter: 1, short: 'Ch1 街角店' },
  { chapter: 2, short: 'Ch2 餐车街' },
  { chapter: 3, short: 'Ch3 海盗船' },
  { chapter: 4, short: 'Ch4 火山巴扎' },
];

export class ModalRouter {
  public readonly layer = new Container();

  private readonly catalog: GameCatalog;
  private readonly saveStore: SaveStore;
  private readonly audio: AudioManager;
  private readonly onToggleSafeArea: () => boolean;
  private readonly isSafeAreaVisible: () => boolean;
  private readonly onStartStage: (config: StageConfig) => void;

  private activeModal: Container | null = null;
  private selectedChapter = 1;
  private selectedLevelId = '1-1';
  private selectedBranch: UpgradeBranchId = 'UPG_MEAT';

  constructor(
    catalog: GameCatalog,
    saveStore: SaveStore,
    audio: AudioManager,
    safeAreaHooks: { toggle: () => boolean; isVisible: () => boolean },
    onStartStage: (config: StageConfig) => void,
  ) {
    this.catalog = catalog;
    this.saveStore = saveStore;
    this.audio = audio;
    this.onToggleSafeArea = safeAreaHooks.toggle;
    this.isSafeAreaVisible = safeAreaHooks.isVisible;
    this.onStartStage = onStartStage;
    this.selectedLevelId = this.saveStore.getNextPlayableLevelId();
  }

  public closeCurrent(silent = false): void {
    if (!this.activeModal) return;
    this.layer.removeChild(this.activeModal);
    this.activeModal.destroy({ children: true });
    this.activeModal = null;
    if (!silent) this.audio.playSfx('SFX_UI_MODAL_CLOSE');
  }

  private mount(modal: Container): void {
    this.closeCurrent(true);
    this.activeModal = modal;
    this.layer.addChild(modal);
    this.audio.playSfx('SFX_UI_MODAL_OPEN');
  }

  /** 1. Campaign Chapter Map (20 Levels) + Pre-Stage Loadout */
  public openCampaignMap(): void {
    const shell = createCraftModal({
      title: '微缩章节选关 · 20 关主线',
      subtitle: '完整绑定 data/levels.json 全部 4 大章节与星级目标',
      width: 678,
      height: 1020,
      onClose: () => this.closeCurrent(),
    });

    const contentW = 606;

    // Chapter tabs
    const tabRow = new Container();
    const tabW = 144;
    CHAPTER_TITLES.forEach((ch, idx) => {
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
      btn.position.set(idx * (tabW + 10), 0);
      tabRow.addChild(btn);
    });
    shell.content.addChild(tabRow);

    // 5 Level nodes in selected chapter
    const chLevels = this.catalog.levels.campaign_levels.filter(
      (l) => l.chapter === this.selectedChapter,
    );
    const nodeRow = new Container();
    nodeRow.position.set(0, 64);
    const nodeW = 112;
    chLevels.forEach((lvl, idx) => {
      const unlocked = this.saveStore.isLevelUnlocked(lvl.id);
      const stars = this.saveStore.getState().campaign_records[lvl.id]?.stars ?? 0;
      const starStr = `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`;
      const isSelected = this.selectedLevelId === lvl.id;
      const btn = createCraftButton({
        label: `${lvl.id}\n${unlocked ? starStr : '🔒'}`,
        width: nodeW,
        height: 78,
        variant: isSelected ? 'cork' : unlocked ? 'linen' : 'muted',
        fontSize: 18,
        onTap: () => {
          this.selectedLevelId = lvl.id;
          this.audio.playSfx('SFX_UI_PATCH_TAP');
          this.openCampaignMap();
        },
      });
      btn.position.set(idx * (nodeW + 11), 0);
      nodeRow.addChild(btn);
    });
    shell.content.addChild(nodeRow);

    // Selected level Pre-Stage Loadout card
    const lvl: CampaignLevelSpec =
      this.catalog.levelById.get(this.selectedLevelId) ?? chLevels[0]!;
    const card = new Container();
    card.position.set(0, 162);

    const cardBg = new Graphics();
    cardBg
      .roundRect(0, 0, contentW, 560, 12)
      .fill({ color: CRAFT_PALETTE.linenLight })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.5 });
    card.addChild(cardBg);

    const unlocked = this.saveStore.isLevelUnlocked(lvl.id);
    const header = new Text({
      text: `${lvl.id} · ${lvl.title}${lvl.is_boss ? ' 【章节BOSS】' : ''}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 25,
        fontWeight: '900',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    header.position.set(22, 18);
    card.addChild(header);

    const metaLines = [
      `营业时长：${lvl.duration_sec}s   |   网格：${lvl.grid.cols}×${lvl.grid.rows}   |   推荐：${lvl.recommended_upgrade_tier}`,
      `星级分数线：★ ${lvl.stars.star1}   ★★ ${lvl.stars.star2}   ★★★ ${lvl.stars.star3}   (首通奖励 +${lvl.first_clear_gold} 金币)`,
      `本关菜谱（${lvl.unlocked_recipes.length} 项）：${lvl.unlocked_recipes
        .map((id) => this.catalog.recipeById.get(id)?.name_cn ?? id)
        .join(' / ')}`,
      `核心机关：${lvl.gimmicks.map((g) => `${g.name}（${g.desc}）`).join('；')}`,
      `通关提示：${lvl.strategy_note}`,
    ];

    let curY = 62;
    for (const line of metaLines) {
      const t = new Text({
        text: line,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 18,
          lineHeight: 27,
          fill: CRAFT_PALETTE.espressoMuted,
          wordWrap: true,
          wordWrapWidth: contentW - 44,
          breakWords: true,
        },
      });
      t.position.set(22, curY);
      card.addChild(t);
      curY += t.height + 10;
    }

    // Optional Pre-Stage bonus toggles (anti-trap feature from spec)
    const toggleLabel = new Text({
      text: '关前可选增益拨片（防早期升级陷阱）：',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 17,
        fontWeight: '800',
        fill: CRAFT_PALETTE.espresso,
      },
    });
    toggleLabel.position.set(22, 476);
    card.addChild(toggleLabel);

    const toggleDefs: Array<{ id: BonusToggleId; name: string }> = [
      { id: 'UPG_TOP_03', name: '石榴酱' },
      { id: 'UPG_GRILL_01', name: '压烤刷金' },
      { id: 'UPG_TOP_05', name: '自选口味' },
    ];
    const toggles = this.saveStore.getState().bonus_menu_toggles;
    toggleDefs.forEach((td, idx) => {
      const owned = this.saveStore.getState().owned_upgrades.includes(td.id);
      const isOn = toggles[td.id];
      const tBtn = createCraftButton({
        label: owned ? `${td.name}:${isOn ? '开' : '关'}` : `${td.name}(未购)`,
        width: 178,
        height: 44,
        variant: owned ? (isOn ? 'sage' : 'linen') : 'muted',
        fontSize: 16,
        disabled: !owned,
        onTap: () => {
          this.saveStore.toggleBonusMenu(td.id, !isOn);
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openCampaignMap();
        },
      });
      tBtn.position.set(22 + idx * 188, 506);
      card.addChild(tBtn);
    });
    shell.content.addChild(card);

    // Bottom CTA bar: Real Stage Launch!
    const launchBanner = new Text({
      text: unlocked
        ? `已就绪：点击立即进入 ${lvl.id} 三区微缩厨房实战！`
        : `通关前置关卡后自动解锁 ${lvl.id}（或在设置中开启全关试玩）`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 16,
        fill: CRAFT_PALETTE.terracottaDark,
      },
    });
    launchBanner.position.set(0, 744);
    shell.content.addChild(launchBanner);

    const playBtn = createCraftButton({
      label: unlocked ? `▶ 立即开灶 · ${lvl.id}` : '尚未解锁',
      width: contentW,
      height: 76,
      variant: unlocked ? 'terracotta' : 'muted',
      fontSize: 24,
      disabled: !unlocked,
      onTap: () => {
        this.audio.playSfx('SFX_SERVE_COMBO', 2);
        this.audio.pulseHaptic('medium');
        this.closeCurrent(true);
        this.onStartStage({ mode: 'campaign', levelId: lvl.id });
      },
    });
    playBtn.position.set(0, 778);
    shell.content.addChild(playBtn);

    this.mount(shell.overlay);
  }

  /** 2. 7-Branch 28-Node Upgrade Workshop (live purchase connected to SaveStore!) */
  public openWorkshop(): void {
    const save = this.saveStore.getState();
    const shell = createCraftModal({
      title: '升级工坊 · 7 分支 28 节点',
      subtitle: `当前金币：${save.wallet_gold.toLocaleString('en-US')}   |   已拥有升级：${save.owned_upgrades.length} / ${this.catalog.upgrades.total_nodes}`,
      width: 678,
      height: 1020,
      onClose: () => this.closeCurrent(),
    });

    const contentW = 606;

    // 7 Branch tabs in 2 neat rows (4 + 3)
    const tabW = 144;
    UPGRADE_BRANCH_META.forEach((b, idx) => {
      const row = idx < 4 ? 0 : 1;
      const col = idx < 4 ? idx : idx - 4;
      const btn = createCraftButton({
        label: `${b.icon} ${b.label}`,
        width: tabW,
        height: 44,
        variant: this.selectedBranch === b.id ? 'terracotta' : 'linen',
        fontSize: 17,
        onTap: () => {
          this.selectedBranch = b.id;
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openWorkshop();
        },
      });
      btn.position.set(col * (tabW + 10), row * 54);
      shell.content.addChild(btn);
    });

    // Render all nodes of selected branch
    const nodes = this.catalog.upgradesByBranch.get(this.selectedBranch) ?? [];
    const listStartY = 122;
    const cardH = 152;

    nodes.forEach((node, idx) => {
      const y = listStartY + idx * (cardH + 14);
      const owned = save.owned_upgrades.includes(node.id);
      const check = this.saveStore.canPurchaseUpgrade(node.id);

      const card = new Container();
      card.position.set(0, y);

      const bg = new Graphics();
      bg.roundRect(0, 0, contentW, cardH, 12)
        .fill({ color: owned ? 0xe1ead9 : CRAFT_PALETTE.linenLight })
        .stroke({ color: owned ? CRAFT_PALETTE.sage : CRAFT_PALETTE.kraftEdge, width: 2.2 });
      card.addChild(bg);

      const workloadTag =
        node.workload_rating > 0
          ? `⚡操作复杂度 ${'⚡'.repeat(node.workload_rating)}`
          : '✓ 纯减负自动化';

      const nameTxt = new Text({
        text: `${node.name_cn}   [${workloadTag}]`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 22,
          fontWeight: '900',
          fill: CRAFT_PALETTE.espresso,
        },
      });
      nameTxt.position.set(18, 16);
      card.addChild(nameTxt);

      const deltaTxt = new Text({
        text: `${node.delta}\n前置条件：${node.prereq}\n贴图资产：${node.texture_id}`,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 16,
          lineHeight: 23,
          fill: CRAFT_PALETTE.espressoMuted,
          wordWrap: true,
          wordWrapWidth: contentW - 186,
          breakWords: true,
        },
      });
      deltaTxt.position.set(18, 52);
      card.addChild(deltaTxt);

      const buyBtn = createCraftButton({
        label: owned ? '已拥有 ✓' : `${node.cost} 币`,
        width: 140,
        height: 60,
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
      buyBtn.position.set(contentW - 156, 46);
      card.addChild(buyBtn);

      shell.content.addChild(card);
    });

    this.mount(shell.overlay);
  }

  /** 3. 2P Co-op Modal */
  public openCoopModal(): void {
    const coop = this.catalog.coopMode;
    const unlocked = this.saveStore.isCoopUnlocked();
    const shell = createCraftModal({
      title: '2P 联机 · 4 位房号互坑',
      subtitle: `${coop.name_cn}（解锁条件：${coop.unlock_condition}）`,
      width: 650,
      height: 680,
      onClose: () => this.closeCurrent(),
    });

    const roles = Object.entries(coop.recommended_role_split)
      .map(([k, v]) => `• ${k}：${v}`)
      .join('\n');

    const body = new Text({
      text:
        `联机规则预览（已从 data/levels.json 加载）：\n` +
        `• 专属地图：${coop.coop_showcase_grid.cols}×${coop.coop_showcase_grid.rows} 双厨大箱庭（含双传送带 + 沉降浮桥 + 双传菜口）\n` +
        `• 同步客流上限：${coop.concurrent_customer_cap} 个并发顾客槽，星级倍率 ×${coop.star_score_multiplier}\n` +
        `• 推荐分工：\n${roles}\n\n` +
        `当前状态：${unlocked ? '已解锁（M5 里程碑接入 WebSocket 4位房号联机服）' : '尚未解锁（通关 1-2 后开放）'}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 19,
        lineHeight: 31,
        fill: CRAFT_PALETTE.espresso,
        wordWrap: true,
        wordWrapWidth: 576,
        breakWords: true,
      },
    });
    body.position.set(0, 12);
    shell.content.addChild(body);

    const okBtn = createCraftButton({
      label: '▶ 进入 9×7 双厨联机大箱庭（试玩/建房）',
      width: 578,
      height: 68,
      variant: 'terracotta',
      fontSize: 21,
      onTap: () => {
        this.closeCurrent(true);
        this.onStartStage({ mode: 'coop_2p' });
      },
    });
    okBtn.position.set(0, 446);
    shell.content.addChild(okBtn);

    this.mount(shell.overlay);
  }

  /** 4. Endless Bazaar Modal */
  public openEndlessModal(): void {
    const endless = this.catalog.endlessMode;
    const rec = this.saveStore.getState().endless_record;
    const unlocked = this.saveStore.isEndlessUnlocked();

    const shell = createCraftModal({
      title: '无尽巴扎冲刺',
      subtitle: `${endless.name_cn}（解锁条件：${endless.unlock_condition}）`,
      width: 650,
      height: 660,
      onClose: () => this.closeCurrent(),
    });

    const body = new Text({
      text:
        `模式规则（已从 data/levels.json 加载）：\n` +
        `• 店铺口碑红心：${endless.reputation_hearts} 颗（顾客暴怒离场扣 1 心，归零结算）\n` +
        `• 每波时长：${endless.wave_duration_sec}s，每 ${endless.boss_event_every_waves} 波触发高危混合事件\n` +
        `• 4 大主题微缩场景轮换：Ch1 街角 → Ch2 餐车 → Ch3 海盗船 → Ch4 火山\n\n` +
        `历史最佳：第 ${rec.best_wave} 波  |  最高分 ${rec.best_score}\n` +
        `当前状态：${unlocked ? '已解锁（M3 里程碑接入无尽波次引擎）' : '通关 1-5 后解锁'}`,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 19,
        lineHeight: 31,
        fill: CRAFT_PALETTE.espresso,
        wordWrap: true,
        wordWrapWidth: 576,
        breakWords: true,
      },
    });
    body.position.set(0, 12);
    shell.content.addChild(body);

    const okBtn = createCraftButton({
      label: unlocked ? '▶ 开启无尽巴扎 5 心挑战' : '▶ 试玩无尽巴扎（预览入口）',
      width: 578,
      height: 68,
      variant: 'terracotta',
      fontSize: 22,
      onTap: () => {
        this.closeCurrent(true);
        this.onStartStage({ mode: 'endless' });
      },
    });
    okBtn.position.set(0, 426);
    shell.content.addChild(okBtn);

    this.mount(shell.overlay);
  }

  /** 5. Persisted Settings Modal */
  public openSettingsModal(): void {
    const s = this.saveStore.getState().settings;
    const shell = createCraftModal({
      title: '厨房偏好设置',
      subtitle: '实时持久化至本地存档（符合 data/save_schema.json）',
      width: 640,
      height: 760,
      onClose: () => this.closeCurrent(),
    });

    const rows: Array<{
      label: string;
      btnLabel: string;
      variant: 'terracotta' | 'linen' | 'sage' | 'cork';
      onTap: () => void;
    }> = [
      {
        label: '中区走位操控模式',
        btnLabel: s.control_mode === 'tap_to_move' ? 'Mode A · 点击寻路' : 'Mode B · 虚拟摇杆',
        variant: 'cork',
        onTap: () => {
          this.saveStore.updateSettings({
            control_mode: s.control_mode === 'tap_to_move' ? 'virtual_joystick' : 'tap_to_move',
          });
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openSettingsModal();
        },
      },
      {
        label: '厨房音效（24-Cue 合成）',
        btnLabel: s.sfx_volume > 0 ? `开启 (${Math.round(s.sfx_volume * 100)}%)` : '已静音',
        variant: s.sfx_volume > 0 ? 'sage' : 'linen',
        onTap: () => {
          this.saveStore.updateSettings({ sfx_volume: s.sfx_volume > 0 ? 0 : 0.85 });
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openSettingsModal();
        },
      },
      {
        label: '中东魔性口播语音',
        btnLabel: s.voice_meme_enabled ? '开启 ✓' : '关闭',
        variant: s.voice_meme_enabled ? 'sage' : 'linen',
        onTap: () => {
          this.saveStore.updateSettings({ voice_meme_enabled: !s.voice_meme_enabled });
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openSettingsModal();
        },
      },
      {
        label: '移动端触觉震动反馈',
        btnLabel: s.haptics_enabled ? '开启 ✓' : '关闭',
        variant: s.haptics_enabled ? 'sage' : 'linen',
        onTap: () => {
          this.saveStore.updateSettings({ haptics_enabled: !s.haptics_enabled });
          this.audio.playSfx('SFX_UI_TOGGLE');
          this.openSettingsModal();
        },
      },
      {
        label: '微信小游戏安全区校验框',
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
      const y = idx * 88 + 10;
      const lbl = new Text({
        text: r.label,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 22,
          fontWeight: '700',
          fill: CRAFT_PALETTE.espresso,
        },
      });
      lbl.position.set(0, y + 18);
      shell.content.addChild(lbl);

      const btn = createCraftButton({
        label: r.btnLabel,
        width: 240,
        height: 58,
        variant: r.variant,
        fontSize: 19,
        onTap: r.onTap,
      });
      btn.position.set(328, y);
      shell.content.addChild(btn);
    });

    // Bottom debug helper + unlock all 20 levels + reset save row
    const grantBtn = createCraftButton({
      label: '+1,000 币 · 全关解锁',
      width: 274,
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
    grantBtn.position.set(0, 502);
    shell.content.addChild(grantBtn);

    const resetBtn = createCraftButton({
      label: '重置本地存档',
      width: 274,
      height: 58,
      variant: 'terracotta',
      fontSize: 19,
      onTap: () => {
        this.saveStore.resetSave();
        this.audio.playSfx('SFX_SHUTTER_CLOSE');
        this.openSettingsModal();
      },
    });
    resetBtn.position.set(294, 502);
    shell.content.addChild(resetBtn);

    this.mount(shell.overlay);
  }
}
