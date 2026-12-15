import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { AudioManager } from '@audio/AudioManager';
import type { CloudProfileService, LeaderboardSnapshot } from '@data/cloudSync';
import type { GameCatalog } from '@data/loader';
import type { AtlasRegistry } from '@render/AtlasRegistry';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftButton,
  createCraftModal,
  drawDashedRect,
  parseBossStageTitle,
} from './CraftComponents';

export interface LeaderboardModalOptions {
  catalog: GameCatalog;
  atlases: AtlasRegistry;
  audio: AudioManager;
  cloudSync: CloudProfileService;
  initialLevelId: string;
  initialSnapshot?: LeaderboardSnapshot | null;
  onClose: () => void;
}

/**
 * Handcrafted Stop-Motion Per-Level Leaderboard Modal (`本关英雄榜`):
 * - Covers ALL 20 campaign stages (`1-1`..`4-5`) + `ENDLESS` + `COOP_2P`
 * - Prev / Next stage switcher arrows so players can browse every level's rankings effortlessly
 * - Inline Chef Nickname editor (`改名`) synced to Cloudflare D1
 * - Zero raw OS emojis — uses real needle-felted wool stars & stitched terracotta/amber/sage rank badges!
 */
export function buildLevelLeaderboardOverlay(opts: LeaderboardModalOptions): Container {
  const { catalog, atlases, audio, cloudSync, onClose } = opts;
  const allIds = [
    ...catalog.levels.campaign_levels.map((l) => l.id),
    'ENDLESS',
    'COOP_2P',
  ];

  const host = new Container();
  let currentLevelId = allIds.includes(opts.initialLevelId) ? opts.initialLevelId : '1-1';
  let requestSeq = 0;

  const getLevelHeading = (lvlId: string): { title: string; sub: string } => {
    if (lvlId === 'ENDLESS') {
      return { title: '无尽巴扎 · 英雄榜', sub: '无尽冲刺模式全球摊主最高得分排行' };
    }
    if (lvlId === 'COOP_2P') {
      return { title: '双人同屏 · 英雄榜', sub: '双人协作厨房全球最高得分排行' };
    }
    const spec = catalog.levelById.get(lvlId);
    const clean = spec ? parseBossStageTitle(spec.title).cleanTitle : '关卡排行';
    return {
      title: `${lvlId} · ${clean}`,
      sub: spec
        ? `三星目标 ${spec.stars.star3} 分 · 云端实时更新个人最佳战绩`
        : '本关全球摊主最高得分排行',
    };
  };

  const renderBoard = (prefetched?: LeaderboardSnapshot | null) => {
    host.removeChildren().forEach((c) => c.destroy({ children: true }));
    const heading = getLevelHeading(currentLevelId);

    const shell = createCraftModal({
      title: heading.title,
      subtitle: heading.sub,
      width: 676,
      height: 1020,
      onClose,
    });

    // Striped linen awning trim across top of leaderboard plaque
    const awningTex = atlases.getCraftSprite('ui_awning_trim');
    if (awningTex) {
      const tileW = (676 - 24) / 4;
      const tileH = Math.round((tileW / awningTex.width) * awningTex.height * 0.62);
      for (let i = 0; i < 4; i++) {
        const sp = new Sprite(awningTex);
        sp.anchor.set(0, 0);
        sp.position.set(12 + i * tileW, -16);
        sp.width = tileW + 1;
        sp.height = tileH;
        shell.panel.addChild(sp);
      }
    }

    const contentW = 604;
    const curIdx = allIds.indexOf(currentLevelId);

    // 1. Top Stage Switcher + Chef Name Bar (`Y: 0..56`)
    const prevBtn = createCraftButton({
      label: '◀ 上一关',
      width: 130,
      height: 48,
      variant: 'linen',
      fontSize: 17,
      onTap: () => {
        const prevIdx = (curIdx - 1 + allIds.length) % allIds.length;
        currentLevelId = allIds[prevIdx] ?? '1-1';
        renderBoard();
      },
    });
    prevBtn.position.set(0, 4);

    const nextBtn = createCraftButton({
      label: '下一关 ▶',
      width: 130,
      height: 48,
      variant: 'linen',
      fontSize: 17,
      onTap: () => {
        const nextIdx = (curIdx + 1) % allIds.length;
        currentLevelId = allIds[nextIdx] ?? '1-1';
        renderBoard();
      },
    });
    nextBtn.position.set(140, 4);

    const profile = cloudSync.getProfile();
    const renameBtn = createCraftButton({
      label: `改名：${profile.playerName}`,
      width: 318,
      height: 48,
      variant: 'cork',
      fontSize: 17,
      onTap: () => {
        if (typeof window === 'undefined' || typeof window.prompt !== 'function') return;
        const next = window.prompt('请输入你的烤肉摊主昵称（最多 14 字）：', cloudSync.getProfile().playerName);
        if (next && next.trim().length > 0) {
          cloudSync.setPlayerName(next);
          audio.playSfx('SFX_UI_TOGGLE');
          renderBoard();
        }
      },
    });
    renameBtn.position.set(286, 4);

    shell.content.addChild(prevBtn, nextBtn, renameBtn);

    // 2. Column Header Strip (`Y: 66..100`)
    const colBg = new Graphics();
    colBg
      .roundRect(0, 66, contentW, 34, 8)
      .fill({ color: CRAFT_PALETTE.walnutMid })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 1.5 });
    shell.content.addChild(colBg);

    const cols: Array<{ text: string; x: number; anchorX: number }> = [
      { text: '名次', x: 38, anchorX: 0.5 },
      { text: '摊主昵称', x: 96, anchorX: 0 },
      { text: '星级', x: 348, anchorX: 0.5 },
      { text: '连击', x: 446, anchorX: 0.5 },
      { text: '最高得分', x: 586, anchorX: 1 },
    ];
    for (const c of cols) {
      const t = new Text({
        text: c.text,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 15,
          fontWeight: '800',
          fill: CRAFT_PALETTE.linenLight,
        },
      });
      t.anchor.set(c.anchorX, 0.5);
      t.position.set(c.x, 83);
      shell.content.addChild(t);
    }

    // 3. Scroll-Free Crisp Top-10 Ranked List Container (`Y: 110..730`)
    const listContainer = new Container();
    listContainer.position.set(0, 110);
    shell.content.addChild(listContainer);

    const summaryBar = new Container();
    summaryBar.position.set(0, 742);
    shell.content.addChild(summaryBar);

    const drawLoading = () => {
      listContainer.removeChildren().forEach((c) => c.destroy({ children: true }));
      const msg = new Text({
        text: '正在拉取本关云端英雄榜…',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 22,
          fontWeight: '800',
          fill: CRAFT_PALETTE.espressoMuted,
        },
      });
      msg.anchor.set(0.5);
      msg.position.set(contentW / 2, 260);
      listContainer.addChild(msg);
    };

    const drawSnapshot = (snap: LeaderboardSnapshot) => {
      if (host.destroyed) return;
      listContainer.removeChildren().forEach((c) => c.destroy({ children: true }));
      summaryBar.removeChildren().forEach((c) => c.destroy({ children: true }));

      const myId = cloudSync.getProfile().playerId;
      const shown = snap.top.slice(0, 10);
      const starLit = atlases.getCraftSprite('ui_star_lit');
      const starEmpty = atlases.getCraftSprite('ui_star_empty');

      if (shown.length === 0) {
        const empty = new Text({
          text: '本关尚无上榜记录，快去冲击榜首吧！',
          style: {
            fontFamily: CRAFT_FONT,
            fontSize: 20,
            fontWeight: '800',
            fill: CRAFT_PALETTE.espressoMuted,
          },
        });
        empty.anchor.set(0.5);
        empty.position.set(contentW / 2, 240);
        listContainer.addChild(empty);
      } else {
        const rowH = 56;
        const rowGap = 6;
        shown.forEach((entry, idx) => {
          const y = idx * (rowH + rowGap);
          const isMe = entry.playerId === myId;
          const rowBg = new Graphics();
          rowBg
            .roundRect(0, y, contentW, rowH, 10)
            .fill({
              color: isMe
                ? 0xfdf0cc
                : idx % 2 === 0
                  ? CRAFT_PALETTE.linenLight
                  : CRAFT_PALETTE.linen,
            })
            .stroke({
              color: isMe ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.kraft,
              width: isMe ? 2.6 : 1.4,
            });
          listContainer.addChild(rowBg);

          // Stitched rank medal badge (#1 gold/terracotta, #2 amber/brass, #3 sage, others walnut)
          const badgeColor =
            entry.rank === 1
              ? CRAFT_PALETTE.terracotta
              : entry.rank === 2
                ? CRAFT_PALETTE.amberGold
                : entry.rank === 3
                  ? CRAFT_PALETTE.sage
                  : CRAFT_PALETTE.walnutMid;
          const badge = new Graphics();
          badge
            .roundRect(14, y + 11, 48, 34, 8)
            .fill({ color: badgeColor })
            .stroke({ color: CRAFT_PALETTE.linenLight, width: 1.5 });
          listContainer.addChild(badge);

          const rkTxt = new Text({
            text: `#${entry.rank}`,
            style: {
              fontFamily: CRAFT_FONT,
              fontSize: 17,
              fontWeight: '900',
              fill: 0xfbf7ee,
            },
          });
          rkTxt.anchor.set(0.5);
          rkTxt.position.set(38, y + rowH / 2);
          listContainer.addChild(rkTxt);

          // Chef Name (+ "我" tag if current player)
          const nameTxt = new Text({
            text: isMe ? `${entry.playerName} (我)` : entry.playerName,
            style: {
              fontFamily: CRAFT_FONT,
              fontSize: 19,
              fontWeight: isMe ? '900' : '800',
              fill: isMe ? CRAFT_PALETTE.terracottaDark : CRAFT_PALETTE.espresso,
            },
          });
          nameTxt.anchor.set(0, 0.5);
          nameTxt.position.set(78, y + rowH / 2);
          if (nameTxt.width > 210) nameTxt.scale.set(210 / nameTxt.width);
          listContainer.addChild(nameTxt);

          // 3 Needle-Felted Wool Stars
          for (let s = 0; s < 3; s++) {
            const stTex = s < entry.stars ? starLit : starEmpty;
            if (!stTex) continue;
            const sp = new Sprite(stTex);
            sp.anchor.set(0.5);
            sp.width = 24;
            sp.height = 24;
            sp.position.set(324 + s * 24, y + rowH / 2);
            listContainer.addChild(sp);
          }

          // Max Combo
          const comboTxt = new Text({
            text: entry.maxCombo > 0 ? `x${entry.maxCombo}` : '-',
            style: {
              fontFamily: CRAFT_FONT,
              fontSize: 16,
              fontWeight: '800',
              fill: CRAFT_PALETTE.espressoMuted,
            },
          });
          comboTxt.anchor.set(0.5);
          comboTxt.position.set(446, y + rowH / 2);
          listContainer.addChild(comboTxt);

          // Score
          const scoreTxt = new Text({
            text: `${entry.score.toLocaleString('en-US')} 分`,
            style: {
              fontFamily: CRAFT_FONT,
              fontSize: 20,
              fontWeight: '900',
              fill: entry.rank === 1 ? CRAFT_PALETTE.terracottaDark : CRAFT_PALETTE.espresso,
            },
          });
          scoreTxt.anchor.set(1, 0.5);
          scoreTxt.position.set(588, y + rowH / 2);
          listContainer.addChild(scoreTxt);
        });
      }

      // 4. Bottom Personal Record Summary Bar (`Y: 742..834`)
      const sumBg = new Graphics();
      sumBg
        .roundRect(0, 0, contentW, 88, 12)
        .fill({ color: 0x3a2518 })
        .stroke({ color: CRAFT_PALETTE.kraft, width: 2.2 });
      drawDashedRect(sumBg, 6, 6, contentW - 12, 76, CRAFT_PALETTE.stitchCream, 6, 4, 1.2);
      summaryBar.addChild(sumBg);

      const rankDesc =
        snap.myRank !== null && snap.myBest !== null
          ? `我的本关最佳：${snap.myBest.toLocaleString('en-US')} 分  ·  当前排名 第 ${snap.myRank} 名`
          : '本关尚未提交云端战绩 · 通关结算后自动登榜！';
      const subDesc = snap.fromCache
        ? '当前展示离线缓存榜单，联网后自动同步最新全球排名'
        : `实时云端榜（${cloudSync.getProfile().playerName}） · 仅保留每关最高个人纪录`;

      const s1 = new Text({
        text: rankDesc,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 19,
          fontWeight: '900',
          fill: 0xfef08a,
        },
      });
      s1.anchor.set(0.5, 0);
      s1.position.set(contentW / 2, 16);

      const s2 = new Text({
        text: subDesc,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 14,
          fontWeight: '700',
          fill: CRAFT_PALETTE.linen,
        },
      });
      s2.anchor.set(0.5, 0);
      s2.position.set(contentW / 2, 50);

      summaryBar.addChild(s1, s2);
    };

    host.addChild(shell.overlay);

    const myReq = ++requestSeq;
    if (prefetched && prefetched.levelId === currentLevelId) {
      drawSnapshot(prefetched);
    } else {
      drawLoading();
      void cloudSync.fetchLevelLeaderboard(currentLevelId).then((snap) => {
        if (myReq !== requestSeq || host.destroyed) return;
        drawSnapshot(snap);
      });
    }
  };

  renderBoard(opts.initialSnapshot);
  return host;
}
