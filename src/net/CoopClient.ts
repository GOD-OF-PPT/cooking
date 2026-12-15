import type { CoopFullSnapshot } from '@sim/StageSimulation';
import type { SimCommand, SimEvent } from '@sim/types';

export interface CoopPeerInfo {
  peerId: string;
  name: string;
  role: 'P1' | 'P2';
  ready: boolean;
}

export interface CoopRoomState {
  code: string;
  started: boolean;
  hostPeerId: string;
  peers: CoopPeerInfo[];
}

export interface CoopStartPayload {
  code: string;
  seed: number;
  hostPeerId: string;
  peers: CoopPeerInfo[];
}

export type CoopSessionStatus =
  | 'idle'
  | 'creating'
  | 'matching'
  | 'connecting'
  | 'lobby'
  | 'playing'
  | 'disconnected'
  | 'error';

export interface CoopLobbyHandlers {
  onStatus?: (status: CoopSessionStatus, detail?: string) => void;
  onRoomState?: (room: CoopRoomState) => void;
  onMatchStart?: (payload: CoopStartPayload) => void;
  onError?: (message: string) => void;
}

export interface CoopMatchHandlers {
  onRemoteCommand?: (cmd: SimCommand, fromRole: 'P1' | 'P2') => void;
  onSnapshot?: (snapshot: CoopFullSnapshot, events: SimEvent[]) => void;
  onEmote?: (fromRole: 'P1' | 'P2', name: string, text: string) => void;
  onPeerLeft?: (role: 'P1' | 'P2', name: string) => void;
  onDisconnected?: (reason: string) => void;
  onRoomState?: (room: CoopRoomState) => void;
  onMatchStart?: (payload: CoopStartPayload) => void;
}

function resolveWsOrigin(): string {
  if (typeof window === 'undefined' || !window.location) {
    return 'ws://localhost:5173';
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}

/**
 * Real online 2-Player Co-op WebSocket client backed by Cloudflare Durable Objects
 * (`/api/coop/create`, `/api/coop/quick-match`, `/api/coop/ws`).
 */
export class CoopNetworkSession {
  public readonly peerId: string;
  public readonly playerName: string;

  public roomCode = '';
  public localRole: 'P1' | 'P2' = 'P1';
  public status: CoopSessionStatus = 'idle';
  public roomState: CoopRoomState | null = null;
  public matchSeed: number | null = null;

  private ws: WebSocket | null = null;
  private heartbeatId: number | null = null;
  private lobbyHandlers: CoopLobbyHandlers = {};
  private matchHandlers: CoopMatchHandlers = {};
  private closedManually = false;

  constructor(peerId: string, playerName: string) {
    this.peerId = peerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || `p_${Date.now()}`;
    this.playerName = playerName.trim().slice(0, 14) || '街角摊主';
  }

  public setLobbyHandlers(handlers: CoopLobbyHandlers): void {
    this.lobbyHandlers = handlers;
  }

  public setMatchHandlers(handlers: CoopMatchHandlers): void {
    this.matchHandlers = handlers;
  }

  public isHost(): boolean {
    return this.localRole === 'P1';
  }

  public isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  public getPartner(): CoopPeerInfo | null {
    return this.roomState?.peers.find((p) => p.peerId !== this.peerId) ?? null;
  }

  public getInviteUrl(): string {
    if (typeof window === 'undefined' || !window.location) {
      return `https://boss-one-wrap.cici.asia/?room=${this.roomCode}`;
    }
    return `${window.location.origin}/?room=${this.roomCode}`;
  }

  public async createPrivateRoom(): Promise<string> {
    this.setStatus('creating', '正在创建好友联机房…');
    try {
      const res = await fetch('/api/coop/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json()) as { ok?: boolean; code?: string; error?: string };
      if (!res.ok || !data.ok || !data.code) {
        throw new Error(data.error ?? '创建房间失败');
      }
      await this.connectToRoom(data.code);
      return data.code;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '网络异常，无法创建联机房';
      this.setStatus('error', msg);
      this.lobbyHandlers.onError?.(msg);
      throw err;
    }
  }

  public async quickMatch(): Promise<{ code: string; matched: boolean }> {
    this.setStatus('matching', '正在全网寻找在线大厨搭档…');
    try {
      const res = await fetch('/api/coop/quick-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        matched?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.code) {
        throw new Error(data.error ?? '匹配服务暂不可用');
      }
      await this.connectToRoom(data.code);
      return { code: data.code, matched: Boolean(data.matched) };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '匹配失败，请稍后重试';
      this.setStatus('error', msg);
      this.lobbyHandlers.onError?.(msg);
      throw err;
    }
  }

  public async joinRoom(code: string): Promise<void> {
    const clean = code.trim();
    if (!/^\d{4}$/.test(clean)) {
      const msg = '请输入 4 位数字房间号';
      this.setStatus('error', msg);
      this.lobbyHandlers.onError?.(msg);
      throw new Error(msg);
    }
    await this.connectToRoom(clean);
  }

  public connectToRoom(code: string): Promise<void> {
    this.closeSocketOnly();
    this.closedManually = false;
    this.roomCode = code;
    this.setStatus('connecting', `正在连接房间 ${code}…`);

    return new Promise((resolve, reject) => {
      let settled = false;
      const wsUrl =
        `${resolveWsOrigin()}/api/coop/ws?room=${encodeURIComponent(code)}` +
        `&peerId=${encodeURIComponent(this.peerId)}` +
        `&name=${encodeURIComponent(this.playerName)}`;

      try {
        const ws = new WebSocket(wsUrl);
        this.ws = ws;

        ws.onopen = () => {
          this.startHeartbeat();
          this.setStatus('lobby', `已连入房间 ${code}`);
          if (!settled) {
            settled = true;
            resolve();
          }
        };

        ws.onerror = () => {
          const msg = `房间 ${code} 连接失败（可能房间已满或网络中断）`;
          this.setStatus('error', msg);
          this.lobbyHandlers.onError?.(msg);
          if (!settled) {
            settled = true;
            reject(new Error(msg));
          }
        };

        ws.onclose = (ev) => {
          this.stopHeartbeat();
          if (this.ws === ws) this.ws = null;
          if (!this.closedManually) {
            const reason = ev.reason || '联机连接已断开';
            this.setStatus('disconnected', reason);
            this.matchHandlers.onDisconnected?.(reason);
          }
          if (!settled) {
            settled = true;
            reject(new Error('连接已关闭'));
          }
        };

        ws.onmessage = (ev) => {
          this.handleMessage(String(ev.data));
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '浏览器不支持 WebSocket';
        this.setStatus('error', msg);
        this.lobbyHandlers.onError?.(msg);
        if (!settled) {
          settled = true;
          reject(err);
        }
      }
    });
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'SET_READY', ready });
  }

  public hostStart(): void {
    this.send({ type: 'HOST_START' });
  }

  public requestRematch(): void {
    this.send({ type: 'REMATCH' });
  }

  public sendCommand(cmd: SimCommand): void {
    this.send({ type: 'SIM_CMD', cmd });
  }

  public sendSnapshot(state: CoopFullSnapshot, events: SimEvent[]): void {
    this.send({ type: 'SNAPSHOT', state, events });
  }

  public sendEmote(text: string): void {
    this.send({ type: 'PING_EMOTE', text });
  }

  public close(): void {
    this.closedManually = true;
    this.closeSocketOnly();
    this.roomState = null;
    this.roomCode = '';
    this.status = 'idle';
  }

  private closeSocketOnly(): void {
    this.stopHeartbeat();
    if (this.ws) {
      try {
        this.ws.close(1000, 'client_closed');
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    if (typeof window === 'undefined') return;
    this.heartbeatId = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send('PING');
      }
    }, 20_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.heartbeatId);
      this.heartbeatId = null;
    }
  }

  private handleMessage(raw: string): void {
    if (raw === 'PONG') return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = String(msg['type'] ?? '');
    if (type === 'WELCOME') {
      const role = msg['role'] === 'P2' ? 'P2' : 'P1';
      this.localRole = role;
      if (typeof msg['code'] === 'string') this.roomCode = msg['code'];
      return;
    }

    if (type === 'ROOM_STATE') {
      const room: CoopRoomState = {
        code: String(msg['code'] ?? this.roomCode),
        started: Boolean(msg['started']),
        hostPeerId: String(msg['hostPeerId'] ?? ''),
        peers: Array.isArray(msg['peers']) ? (msg['peers'] as CoopPeerInfo[]) : [],
      };
      this.roomCode = room.code;
      this.roomState = room;
      const mine = room.peers.find((p) => p.peerId === this.peerId);
      if (mine) this.localRole = mine.role;
      this.lobbyHandlers.onRoomState?.(room);
      this.matchHandlers.onRoomState?.(room);
      return;
    }

    if (type === 'START_MATCH') {
      const payload: CoopStartPayload = {
        code: String(msg['code'] ?? this.roomCode),
        seed: Number(msg['seed'] ?? 20261215),
        hostPeerId: String(msg['hostPeerId'] ?? ''),
        peers: Array.isArray(msg['peers']) ? (msg['peers'] as CoopPeerInfo[]) : [],
      };
      this.matchSeed = payload.seed;
      const mine = payload.peers.find((p) => p.peerId === this.peerId);
      if (mine) this.localRole = mine.role;
      this.setStatus('playing', `联机房 ${payload.code} 已开灶`);
      this.lobbyHandlers.onMatchStart?.(payload);
      this.matchHandlers.onMatchStart?.(payload);
      return;
    }

    if (type === 'SIM_CMD') {
      const cmd = msg['cmd'] as SimCommand | undefined;
      const fromRole = msg['fromRole'] === 'P2' ? 'P2' : 'P1';
      if (cmd) {
        this.matchHandlers.onRemoteCommand?.(cmd, fromRole);
      }
      return;
    }

    if (type === 'SNAPSHOT') {
      const state = msg['state'] as CoopFullSnapshot | undefined;
      const events = Array.isArray(msg['events']) ? (msg['events'] as SimEvent[]) : [];
      if (state) {
        this.matchHandlers.onSnapshot?.(state, events);
      }
      return;
    }

    if (type === 'PING_EMOTE') {
      const fromRole = msg['fromRole'] === 'P2' ? 'P2' : 'P1';
      this.matchHandlers.onEmote?.(
        fromRole,
        String(msg['name'] ?? '搭档'),
        String(msg['text'] ?? ''),
      );
      return;
    }

    if (type === 'PEER_LEFT') {
      const role = msg['role'] === 'P1' ? 'P1' : 'P2';
      this.matchHandlers.onPeerLeft?.(role, String(msg['name'] ?? '搭档'));
      return;
    }

    if (type === 'ERROR') {
      const errMsg = String(msg['message'] ?? '房间操作异常');
      this.lobbyHandlers.onError?.(errMsg);
    }
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private setStatus(status: CoopSessionStatus, detail?: string): void {
    this.status = status;
    this.lobbyHandlers.onStatus?.(status, detail);
  }
}
