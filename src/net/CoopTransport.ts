import type { SimCommand } from '@sim/types';

export type CoopTransportStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface CoopRoomStatePayload {
  code: string;
  started: boolean;
  peers: Array<{ peerId: string; role: string; ready: boolean }>;
}

export interface CoopTransportCallbacks {
  onStatus?: (status: CoopTransportStatus) => void;
  onRoomState?: (room: CoopRoomStatePayload) => void;
  onMatchStart?: (code: string, seed: number) => void;
  onRemoteCommand?: (cmd: SimCommand) => void;
  onSnapshot?: (snapshot: Record<string, unknown>) => void;
  onError?: (message: string) => void;
}

/**
 * Lightweight browser WebSocket client for 4-digit 2P Chaotic Co-op rooms.
 * Gracefully degrades if server is offline so single-player & local 2P preview always work.
 */
export class CoopTransport {
  private ws: WebSocket | null = null;
  private status: CoopTransportStatus = 'disconnected';
  private readonly callbacks: CoopTransportCallbacks;

  constructor(callbacks: CoopTransportCallbacks) {
    this.callbacks = callbacks;
  }

  public getStatus(): CoopTransportStatus {
    return this.status;
  }

  public connect(url: string): void {
    this.disconnect();
    this.setStatus('connecting');
    try {
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onopen = () => this.setStatus('connected');
      ws.onerror = () => {
        this.setStatus('error');
        this.callbacks.onError?.('无法连接 2P 联机房间服（可先使用本地 9×7 双厨试玩）');
      };
      ws.onclose = () => {
        if (this.status !== 'error') this.setStatus('disconnected');
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (msg['type'] === 'ROOM_STATE') {
            this.callbacks.onRoomState?.(msg as unknown as CoopRoomStatePayload);
          } else if (msg['type'] === 'START_MATCH') {
            this.callbacks.onMatchStart?.(String(msg['code']), Number(msg['seed']));
          } else if (msg['type'] === 'SIM_CMD') {
            this.callbacks.onRemoteCommand?.(msg['cmd'] as SimCommand);
          } else if (msg['type'] === 'SNAPSHOT') {
            this.callbacks.onSnapshot?.(msg['state'] as Record<string, unknown>);
          } else if (msg['type'] === 'ERROR') {
            this.callbacks.onError?.(String(msg['message'] ?? '房间错误'));
          }
        } catch {
          // Ignore malformed relay frames
        }
      };
    } catch {
      this.setStatus('error');
    }
  }

  public createRoom(): void {
    this.send({ type: 'CREATE_ROOM' });
  }

  public joinRoom(code: string): void {
    this.send({ type: 'JOIN_ROOM', code });
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'SET_READY', ready });
  }

  public sendCommand(cmd: SimCommand): void {
    this.send({ type: 'SIM_CMD', cmd });
  }

  public sendSnapshot(state: Record<string, unknown>): void {
    this.send({ type: 'SNAPSHOT', state });
  }

  public disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  private send(obj: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  private setStatus(next: CoopTransportStatus): void {
    this.status = next;
    this.callbacks.onStatus?.(next);
  }
}
