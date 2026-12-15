import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { AudioManager } from '@audio/AudioManager';
import type { CloudProfileService } from '@data/cloudSync';
import type { GameCatalog } from '@data/loader';
import {
  CoopNetworkSession,
  type CoopRoomState,
  type CoopSessionStatus,
} from '@net/CoopClient';
import type { AtlasRegistry } from '@render/AtlasRegistry';
import type { StageConfig } from '@sim/StageSimulation';
import {
  CRAFT_FONT,
  CRAFT_PALETTE,
  createCraftButton,
  createCraftModal,
  drawDashedRect,
  fitTextWidth,
} from './CraftComponents';

type LobbyScreen = 'home' | 'join' | 'waiting';

export interface CoopLobbyOptions {
  catalog: GameCatalog;
  atlases: AtlasRegistry;
  audio: AudioManager;
  cloudSync: CloudProfileService;
  autoJoinCode?: string;
  onStartStage: (cfg: StageConfig) => void;
  onClose: () => void;
}

/**
 * Stop-Motion Tactile 2P Online Co-op Lobby Modal:
 * - Quick Online Match (`POST /api/coop/quick-match`)
 * - Create Friend Room (`POST /api/coop/create`) + 1-Tap Copy Invite Link (`?room=XXXX`)
 * - Join 4-Digit Room via built-in stitched canvas numeric keypad (zero OS prompt popups!)
 * - Offline 9×7 Solo Dual-Chef Practice fallback
 */
export class CoopLobbyModal {
  public readonly overlay = new Container();

  private readonly opts: CoopLobbyOptions;
  private screen: LobbyScreen = 'home';
  private session: CoopNetworkSession | null = null;
  private handedOffToMatch = false;
  private destroyed = false;

  private enteredCode = '';
  private statusMessage = '选择匹配方式，或创建 4 位数字房间邀请好友同屏开灶';
  private isErrorStatus = false;
  private copySuccessHint = false;
  private copyHintTimer: number | null = null;

  constructor(opts: CoopLobbyOptions) {
    this.opts = opts;
    this.render();

    if (opts.autoJoinCode && /^\d{4}$/.test(opts.autoJoinCode)) {
      this.enteredCode = opts.autoJoinCode;
      void this.startJoinRoom(opts.autoJoinCode);
    }
  }

  public dispose(closeUnstartedSession = true): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.copyHintTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.copyHintTimer);
      this.copyHintTimer = null;
    }
    if (closeUnstartedSession && this.session && !this.handedOffToMatch) {
      this.session.close();
      this.session = null;
    }
  }

  private createFreshSession(): CoopNetworkSession {
    if (this.session && !this.handedOffToMatch) {
      this.session.close();
    }
    const profile = this.opts.cloudSync.getProfile();
    const session = new CoopNetworkSession(profile.playerId, profile.playerName);
    session.setLobbyHandlers({
      onStatus: (status: CoopSessionStatus, detail?: string) => {
        if (this.destroyed) return;
        if (detail) {
          this.statusMessage = detail;
          this.isErrorStatus = status === 'error';
        }
        if (status === 'lobby' && this.screen !== 'waiting') {
          this.screen = 'waiting';
        }
        this.render();
      },
      onRoomState: (_room: CoopRoomState) => {
        if (this.destroyed) return;
        this.screen = 'waiting';
        this.isErrorStatus = false;
        this.render();
      },
      onMatchStart: (payload) => {
        if (this.destroyed || this.handedOffToMatch) return;
        this.handedOffToMatch = true;
        this.opts.audio.playSfx('SFX_SERVE_COMBO', 3);
        this.opts.audio.pulseHaptic('heavy');
        this.opts.onStartStage({
          mode: 'coop_2p',
          seed: payload.seed,
          coopSession: session,
        });
      },
      onError: (msg) => {
        if (this.destroyed) return;
        this.opts.audio.playSfx('SFX_UI_LOCKED');
        this.statusMessage = msg;
        this.isErrorStatus = true;
        this.render();
      },
    });
    this.session = session;
    return session;
  }

  private async startQuickMatch(): Promise<void> {
    this.opts.audio.playSfx('SFX_UI_PATCH_TAP');
    const session = this.createFreshSession();
    this.screen = 'waiting';
    this.statusMessage = '正在全网寻找在线搭档…';
    this.isErrorStatus = false;
    this.render();
    try {
      const res = await session.quickMatch();
      if (this.destroyed) return;
      this.statusMessage = res.matched
        ? `已匹配到在线房间 ${res.code}，准备开灶!`
        : `已开放公开房 ${res.code}，等待在线大厨加入（也可复制链接邀好友）`;
      this.isErrorStatus = false;
      this.render();
    } catch {
      // Handled by onError callback
    }
  }

  private async startCreateRoom(): Promise<void> {
    this.opts.audio.playSfx('SFX_UI_PATCH_TAP');
    const session = this.createFreshSession();
    this.screen = 'waiting';
    this.statusMessage = '正在向云端申请 4 位联机房号…';
    this.isErrorStatus = false;
    this.render();
    try {
      const code = await session.createPrivateRoom();
      if (this.destroyed) return;
      this.statusMessage = `房间 ${code} 已开启！点击下方复制链接发给好友即可进房`;
      this.isErrorStatus = false;
      this.render();
    } catch {
      // Handled by onError callback
    }
  }

  private async startJoinRoom(code: string): Promise<void> {
    const clean = code.trim();
    if (!/^\d{4}$/.test(clean)) {
      this.statusMessage = '请先输入完整的 4 位数字房间号';
      this.isErrorStatus = true;
      this.opts.audio.playSfx('SFX_UI_LOCKED');
      this.render();
      return;
    }
    this.opts.audio.playSfx('SFX_UI_PATCH_TAP');
    const session = this.createFreshSession();
    this.screen = 'waiting';
    this.statusMessage = `正在连入房间 ${clean}…`;
    this.isErrorStatus = false;
    this.render();
    try {
      await session.joinRoom(clean);
      if (this.destroyed) return;
      this.statusMessage = `已连入房间 ${clean}！点击下方准备即可开战`;
      this.isErrorStatus = false;
      this.render();
    } catch {
      // Stay on join view if failed so player can re-enter code cleanly
      if (!this.destroyed) {
        this.screen = 'join';
        this.render();
      }
    }
  }

  private copyInviteLink(): void {
    if (!this.session || !this.session.roomCode) return;
    const url = this.session.getInviteUrl();
    const onCopied = () => {
      this.copySuccessHint = true;
      this.statusMessage = `邀请链接已复制（房号 ${this.session?.roomCode ?? ''}）！发给好友点开即进房`;
      this.isErrorStatus = false;
      this.opts.audio.playSfx('SFX_COIN_SWEEP');
      this.render();
      if (this.copyHintTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(this.copyHintTimer);
      }
      if (typeof window !== 'undefined') {
        this.copyHintTimer = window.setTimeout(() => {
          this.copySuccessHint = false;
          if (!this.destroyed) this.render();
        }, 2800);
      }
    };

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(url)
        .then(onCopied)
        .catch(() => {
          this.statusMessage = `请手动分享链接：${url}`;
          this.render();
        });
    } else {
      this.statusMessage = `请手动分享链接：${url}`;
      this.render();
    }
  }

  private addModalAwning(panel: Container, width: number): void {
    const tex = this.opts.atlases.getCraftSprite('ui_awning_trim');
    if (!tex) return;
    const strip = new Container();
    strip.position.set(16, -24);
    const tileW = 148;
    const count = Math.max(1, Math.ceil((width - 32) / tileW));
    for (let i = 0; i < count; i++) {
      const sp = new Sprite(tex);
      sp.anchor.set(0, 0);
      sp.position.set(i * tileW, 0);
      sp.width = Math.min(tileW, width - 32 - i * tileW);
      sp.height = 42;
      strip.addChild(sp);
    }
    panel.addChild(strip);
  }

  private render(): void {
    this.overlay.removeChildren().forEach((c) => c.destroy({ children: true }));

    const modalW = 668;
    const modalH = this.screen === 'home' ? 880 : this.screen === 'join' ? 910 : 880;
    const subtitle =
      this.screen === 'waiting' && this.session?.roomCode
        ? `联机房间 ${this.session.roomCode} · 云端实时双厨协作`
        : `${this.opts.catalog.coopMode.name_cn} · 真实在线双人联机`;

    const shell = createCraftModal({
      title: '双厨联机大箱庭',
      subtitle,
      width: modalW,
      height: modalH,
      onClose: () => {
        this.dispose(true);
        this.opts.onClose();
      },
    });
    this.addModalAwning(shell.panel, modalW);

    const contentW = modalW - 72; // 596

    if (this.screen === 'home') {
      this.renderHomeContent(shell.content, contentW);
    } else if (this.screen === 'join') {
      this.renderJoinKeypad(shell.content, contentW);
    } else {
      this.renderWaitingRoom(shell.content, contentW);
    }

    this.overlay.addChild(shell.overlay);
  }

  private renderHomeContent(content: Container, contentW: number): void {
    // 1. Dual Wool Chef Hero Banner
    const banner = new Graphics();
    banner
      .roundRect(0, 6, contentW, 162, 14)
      .fill({ color: CRAFT_PALETTE.linenLight })
      .stroke({ color: CRAFT_PALETTE.kraftEdge, width: 2.2 });
    drawDashedRect(banner, 6, 12, contentW - 12, 150, CRAFT_PALETTE.stitchRed, 6, 4, 1.1);
    content.addChild(banner);

    const p1Tex = this.opts.atlases.getCraftSprite('char_chef_main');
    const p2Tex = this.opts.atlases.getCraftSprite('char_oldman');
    if (p1Tex) {
      const sp = new Sprite(p1Tex);
      sp.anchor.set(0.5);
      sp.height = 114;
      sp.width = Math.round((114 * p1Tex.width) / Math.max(1, p1Tex.height));
      sp.position.set(126, 74);
      content.addChild(sp);
    }
    if (p2Tex) {
      const sp = new Sprite(p2Tex);
      sp.anchor.set(0.5);
      sp.height = 110;
      sp.width = Math.round((110 * p2Tex.width) / Math.max(1, p2Tex.height));
      sp.position.set(contentW - 126, 76);
      content.addChild(sp);
    }

    const p1Tag = new Text({
      text: '1P 白帽主厨 · 左岛',
      style: { fontFamily: CRAFT_FONT, fontSize: 14, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
    });
    p1Tag.anchor.set(0.5);
    p1Tag.position.set(126, 146);
    fitTextWidth(p1Tag, 190);
    content.addChild(p1Tag);

    const p2Tag = new Text({
      text: '2P 红帽搭档 · 右岛',
      style: { fontFamily: CRAFT_FONT, fontSize: 14, fontWeight: '900', fill: CRAFT_PALETTE.terracottaDark },
    });
    p2Tag.anchor.set(0.5);
    p2Tag.position.set(contentW - 126, 146);
    fitTextWidth(p2Tag, 190);
    content.addChild(p2Tag);

    const midTag = new Text({
      text: '实时双厨\n云端联机',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 22,
        lineHeight: 28,
        fontWeight: '900',
        fill: CRAFT_PALETTE.terracotta,
        align: 'center',
      },
    });
    midTag.anchor.set(0.5);
    midTag.position.set(contentW / 2, 86);
    content.addChild(midTag);

    // 2. Concise Co-op Rules Card
    const desc = new Text({
      text:
        '• 手机 / 电脑跨端实时联机：1P 主厨与 2P 搭档分守左右厨房岛，共享出餐窗口与收益\n' +
        '• 支持一键全网匹配，或创建 4 位房号复制链接发给好友点开即进房\n' +
        '• 局内若搭档意外掉线，红帽厨师将自动接管，永不卡死！',
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 16,
        lineHeight: 26,
        fill: CRAFT_PALETTE.espresso,
        wordWrap: true,
        wordWrapWidth: contentW - 12,
        breakWords: true,
      },
    });
    desc.position.set(6, 186);
    content.addChild(desc);

    // 3. Primary Online Actions
    const quickBtn = createCraftButton({
      label: '快速在线匹配 · 自动寻找搭档',
      width: contentW,
      height: 78,
      variant: 'terracotta',
      fontSize: 23,
      onTap: () => void this.startQuickMatch(),
    });
    quickBtn.position.set(0, 314);
    content.addChild(quickBtn);

    const halfW = Math.floor((contentW - 16) / 2);
    const createBtn = createCraftButton({
      label: '创建好友房间',
      width: halfW,
      height: 72,
      variant: 'cork',
      fontSize: 21,
      onTap: () => void this.startCreateRoom(),
    });
    createBtn.position.set(0, 408);
    content.addChild(createBtn);

    const joinBtn = createCraftButton({
      label: '输入房号加入',
      width: halfW,
      height: 72,
      variant: 'sage',
      fontSize: 21,
      onTap: () => {
        this.opts.audio.playSfx('SFX_UI_CLICK');
        this.enteredCode = '';
        this.isErrorStatus = false;
        this.statusMessage = '请输入好友分享的 4 位数字房间号';
        this.screen = 'join';
        this.render();
      },
    });
    joinBtn.position.set(halfW + 16, 408);
    content.addChild(joinBtn);

    // 4. Offline Solo Practice Button
    const soloBtn = createCraftButton({
      label: '单人双厨练习（离线试玩 9×7 大箱庭）',
      width: contentW,
      height: 62,
      variant: 'linen',
      fontSize: 18,
      onTap: () => {
        this.opts.audio.playSfx('SFX_SERVE_COMBO', 2);
        this.dispose(true);
        this.opts.onStartStage({ mode: 'coop_2p' });
      },
    });
    soloBtn.position.set(0, 498);
    content.addChild(soloBtn);

    // 5. Status Banner
    this.renderStatusBar(content, contentW, 582);
  }

  private renderJoinKeypad(content: Container, contentW: number): void {
    const titleTxt = new Text({
      text: '输入 4 位数字房间号',
      style: { fontFamily: CRAFT_FONT, fontSize: 22, fontWeight: '900', fill: CRAFT_PALETTE.espresso },
    });
    titleTxt.anchor.set(0.5, 0);
    titleTxt.position.set(contentW / 2, 10);
    content.addChild(titleTxt);

    // 4 Stitched Digit Display Boxes
    const boxW = 92;
    const boxGap = 18;
    const totalW = boxW * 4 + boxGap * 3;
    const startX = Math.round((contentW - totalW) / 2);
    for (let i = 0; i < 4; i++) {
      const ch = this.enteredCode[i] ?? '';
      const bx = startX + i * (boxW + boxGap);
      const box = new Graphics();
      box
        .roundRect(bx, 52, boxW, 86, 12)
        .fill({ color: ch ? 0xfcf2d6 : CRAFT_PALETTE.linenLight })
        .stroke({
          color: ch ? CRAFT_PALETTE.terracotta : CRAFT_PALETTE.kraftEdge,
          width: ch ? 3 : 2,
        });
      content.addChild(box);

      const dTxt = new Text({
        text: ch || '·',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 40,
          fontWeight: '900',
          fill: ch ? CRAFT_PALETTE.espresso : CRAFT_PALETTE.espressoMuted,
        },
      });
      dTxt.anchor.set(0.5);
      dTxt.position.set(bx + boxW / 2, 95);
      content.addChild(dTxt);
    }

    // 3×4 Tactile Numeric Keypad (zero browser prompt needed on mobile!)
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清空', '0', '退格'];
    const keyW = 148;
    const keyH = 68;
    const kGapX = 16;
    const kGapY = 12;
    const padTotalW = keyW * 3 + kGapX * 2;
    const padStartX = Math.round((contentW - padTotalW) / 2);
    const padStartY = 162;

    keys.forEach((k, idx) => {
      const row = Math.floor(idx / 3);
      const col = idx % 3;
      const isAction = k === '清空' || k === '退格';
      const btn = createCraftButton({
        label: k,
        width: keyW,
        height: keyH,
        variant: isAction ? 'cork' : 'linen',
        fontSize: isAction ? 20 : 28,
        onTap: () => {
          this.opts.audio.playSfx('SFX_UI_CLICK');
          if (k === '清空') {
            this.enteredCode = '';
          } else if (k === '退格') {
            this.enteredCode = this.enteredCode.slice(0, -1);
          } else if (this.enteredCode.length < 4) {
            this.enteredCode += k;
          }
          this.isErrorStatus = false;
          this.render();
        },
      });
      btn.position.set(padStartX + col * (keyW + kGapX), padStartY + row * (keyH + kGapY));
      content.addChild(btn);
    });

    const canJoin = this.enteredCode.length === 4;
    const joinBtn = createCraftButton({
      label: canJoin ? `加入房间 ${this.enteredCode}` : '请输入完整 4 位房号',
      width: contentW,
      height: 70,
      variant: canJoin ? 'terracotta' : 'muted',
      fontSize: 22,
      disabled: !canJoin,
      onTap: () => void this.startJoinRoom(this.enteredCode),
    });
    joinBtn.position.set(0, 496);
    content.addChild(joinBtn);

    const backBtn = createCraftButton({
      label: '返回联机大厅',
      width: contentW,
      height: 56,
      variant: 'linen',
      fontSize: 18,
      onTap: () => {
        this.screen = 'home';
        this.isErrorStatus = false;
        this.statusMessage = '选择匹配方式，或创建 4 位数字房间邀请好友同屏开灶';
        this.render();
      },
    });
    backBtn.position.set(0, 580);
    content.addChild(backBtn);

    this.renderStatusBar(content, contentW, 650);
  }

  private renderWaitingRoom(content: Container, contentW: number): void {
    const code = this.session?.roomCode || '----';
    const room = this.session?.roomState;
    const peers = room?.peers ?? [];
    const p1 = peers.find((p) => p.role === 'P1') ?? null;
    const p2 = peers.find((p) => p.role === 'P2') ?? null;
    const isHost = this.session?.isHost() ?? true;
    const mine = peers.find((p) => p.peerId === this.session?.peerId) ?? null;

    // 1. Stitched Room Code Plaque + Copy Invite Link
    const codeCard = new Graphics();
    codeCard
      .roundRect(0, 6, contentW, 134, 14)
      .fill({ color: 0xfbf0d4 })
      .stroke({ color: 0xc98b2c, width: 2.6 });
    drawDashedRect(codeCard, 6, 12, contentW - 12, 122, CRAFT_PALETTE.stitchRed, 6, 4, 1.2);
    content.addChild(codeCard);

    const codeLbl = new Text({
      text: '4 位联机房间号',
      style: { fontFamily: CRAFT_FONT, fontSize: 15, fontWeight: '800', fill: CRAFT_PALETTE.espressoMuted },
    });
    codeLbl.position.set(22, 22);
    content.addChild(codeLbl);

    const codeNum = new Text({
      text: code,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 52,
        fontWeight: '900',
        letterSpacing: 8,
        fill: CRAFT_PALETTE.terracottaDark,
      },
    });
    codeNum.position.set(22, 46);
    content.addChild(codeNum);

    const copyBtn = createCraftButton({
      label: this.copySuccessHint ? '已复制链接 ✓' : '复制邀请链接',
      width: 210,
      height: 62,
      variant: this.copySuccessHint ? 'sage' : 'cork',
      fontSize: 19,
      disabled: !this.session?.roomCode,
      onTap: () => this.copyInviteLink(),
    });
    copyBtn.position.set(contentW - 228, 42);
    content.addChild(copyBtn);

    // 2. Two Live Peer Slot Cards (`1P` Left Island / `2P` Right Island)
    const slotW = Math.floor((contentW - 18) / 2);
    const slots: Array<{
      role: 'P1' | 'P2';
      title: string;
      spriteKey: string;
      peer: typeof p1;
      x: number;
    }> = [
      { role: 'P1', title: '1P 房主 · 左岛白帽主厨', spriteKey: 'char_chef_main', peer: p1, x: 0 },
      {
        role: 'P2',
        title: '2P 搭档 · 右岛红帽厨师',
        spriteKey: 'char_oldman',
        peer: p2,
        x: slotW + 18,
      },
    ];

    for (const s of slots) {
      const joined = Boolean(s.peer);
      const isMe = Boolean(s.peer && s.peer.peerId === this.session?.peerId);
      const card = new Graphics();
      card
        .roundRect(s.x, 160, slotW, 248, 14)
        .fill({ color: joined ? CRAFT_PALETTE.linenLight : 0xe9e1d2 })
        .stroke({
          color: isMe ? CRAFT_PALETTE.terracotta : joined ? CRAFT_PALETTE.sage : CRAFT_PALETTE.kraftEdge,
          width: isMe ? 3 : 2,
        });
      content.addChild(card);

      const headerTxt = new Text({
        text: s.title,
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 15,
          fontWeight: '900',
          fill: s.role === 'P1' ? CRAFT_PALETTE.espresso : CRAFT_PALETTE.terracottaDark,
        },
      });
      headerTxt.anchor.set(0.5, 0);
      headerTxt.position.set(s.x + slotW / 2, 174);
      fitTextWidth(headerTxt, slotW - 20);
      content.addChild(headerTxt);

      const tex = this.opts.atlases.getCraftSprite(s.spriteKey);
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5);
        sp.height = 110;
        sp.width = Math.round((110 * tex.width) / Math.max(1, tex.height));
        sp.position.set(s.x + slotW / 2, 260);
        sp.alpha = joined ? 1 : 0.35;
        content.addChild(sp);
      }

      const nameTxt = new Text({
        text: s.peer ? `${s.peer.name}${isMe ? '（我）' : ''}` : '等待搭档加入…',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 18,
          fontWeight: '900',
          fill: joined ? CRAFT_PALETTE.espresso : CRAFT_PALETTE.espressoMuted,
        },
      });
      nameTxt.anchor.set(0.5, 0);
      nameTxt.position.set(s.x + slotW / 2, 326);
      fitTextWidth(nameTxt, slotW - 20);
      content.addChild(nameTxt);

      const readyBg = new Graphics();
      const readyColor = !joined ? 0xd6cab8 : s.peer!.ready ? CRAFT_PALETTE.sage : CRAFT_PALETTE.amberGold;
      readyBg
        .roundRect(s.x + 28, 360, slotW - 56, 32, 8)
        .fill({ color: readyColor });
      content.addChild(readyBg);

      const readyTxt = new Text({
        text: !joined ? '空位待接入' : s.peer!.ready ? '已就绪 ✓' : '待准备…',
        style: {
          fontFamily: CRAFT_FONT,
          fontSize: 14,
          fontWeight: '900',
          fill: !joined ? CRAFT_PALETTE.espressoMuted : 0xfbf7ee,
        },
      });
      readyTxt.anchor.set(0.5);
      readyTxt.position.set(s.x + slotW / 2, 376);
      content.addChild(readyTxt);
    }

    // 3. Primary Start / Ready Button
    const bothPresent = peers.length >= 2;
    if (isHost) {
      const startBtn = createCraftButton({
        label: bothPresent ? '立即开战 · 双厨上灶!' : '等待 2P 搭档进房中…',
        width: contentW,
        height: 76,
        variant: bothPresent ? 'terracotta' : 'muted',
        fontSize: 23,
        disabled: !bothPresent,
        onTap: () => {
          this.opts.audio.playSfx('SFX_SERVE_COMBO', 2);
          this.session?.hostStart();
        },
      });
      startBtn.position.set(0, 428);
      content.addChild(startBtn);
    } else {
      const isReady = Boolean(mine?.ready);
      const readyBtn = createCraftButton({
        label: isReady ? '已就绪 · 取消准备' : '我已准备好 · 立即开战!',
        width: contentW,
        height: 76,
        variant: isReady ? 'sage' : 'terracotta',
        fontSize: 23,
        onTap: () => {
          this.opts.audio.playSfx('SFX_UI_TOGGLE');
          this.session?.setReady(!isReady);
        },
      });
      readyBtn.position.set(0, 428);
      content.addChild(readyBtn);
    }

    // 4. Leave Room Button
    const leaveBtn = createCraftButton({
      label: '离开房间 · 返回大厅',
      width: contentW,
      height: 58,
      variant: 'linen',
      fontSize: 18,
      onTap: () => {
        this.opts.audio.playSfx('SFX_UI_MODAL_CLOSE');
        this.session?.close();
        this.session = null;
        this.screen = 'home';
        this.isErrorStatus = false;
        this.statusMessage = '已离开联机房，可重新匹配或创建房间';
        this.render();
      },
    });
    leaveBtn.position.set(0, 518);
    content.addChild(leaveBtn);

    this.renderStatusBar(content, contentW, 594);
  }

  private renderStatusBar(content: Container, contentW: number, y: number): void {
    const bar = new Graphics();
    bar
      .roundRect(0, y, contentW, 64, 12)
      .fill({ color: this.isErrorStatus ? 0xfee2e2 : 0xf2e7d3 })
      .stroke({ color: this.isErrorStatus ? 0xb91c1c : CRAFT_PALETTE.kraftEdge, width: 1.8 });
    content.addChild(bar);

    const txt = new Text({
      text: this.statusMessage,
      style: {
        fontFamily: CRAFT_FONT,
        fontSize: 15,
        lineHeight: 21,
        fontWeight: '800',
        fill: this.isErrorStatus ? 0x991b1b : CRAFT_PALETTE.espresso,
        wordWrap: true,
        wordWrapWidth: contentW - 28,
        breakWords: true,
      },
    });
    txt.position.set(14, y + 12);
    if (txt.height > 44) txt.scale.set(44 / txt.height);
    content.addChild(txt);
  }
}
