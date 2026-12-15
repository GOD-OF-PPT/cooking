export type CoopRole = 'P1_Kitchen_Runner' | 'P2_Front_Wrapper';

export interface CoopPeer {
  peerId: string;
  role: CoopRole;
  ready: boolean;
  send: (payload: string) => void;
}

export interface CoopRoom {
  code: string;
  hostPeerId: string;
  peers: Map<string, CoopPeer>;
  started: boolean;
  createdAtMs: number;
}

export type CoopClientMessage =
  | { type: 'CREATE_ROOM' }
  | { type: 'JOIN_ROOM'; code: string }
  | { type: 'SET_ROLE'; role: CoopRole }
  | { type: 'SET_READY'; ready: boolean }
  | { type: 'SIM_CMD'; cmd: Record<string, unknown> }
  | { type: 'SNAPSHOT'; state: Record<string, unknown> };

export type CoopServerMessage =
  | { type: 'ROOM_STATE'; code: string; peers: Array<{ peerId: string; role: CoopRole; ready: boolean }>; started: boolean }
  | { type: 'START_MATCH'; code: string; seed: number }
  | { type: 'SIM_CMD'; fromPeerId: string; cmd: Record<string, unknown> }
  | { type: 'SNAPSHOT'; state: Record<string, unknown> }
  | { type: 'ERROR'; message: string };

/**
 * Pure deterministic 4-digit room manager for 2P Chaotic Co-op.
 * Host (P1) runs authoritative StageSimulation and broadcasts 20Hz snapshots;
 * Guest (P2) streams SimCommands and renders synchronized diorama/workbench state.
 */
export class CoopRoomManager {
  private readonly rooms = new Map<string, CoopRoom>();
  private readonly peerToRoom = new Map<string, string>();
  private codeCounter = 1024;

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getRoom(code: string): CoopRoom | undefined {
    return this.rooms.get(code);
  }

  private allocateCode(): string {
    for (let attempt = 0; attempt < 9000; attempt++) {
      this.codeCounter = ((this.codeCounter * 73 + 17) % 9000) + 1000;
      const code = String(this.codeCounter);
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Room capacity exhausted');
  }

  public handleMessage(peerId: string, send: (payload: string) => void, raw: CoopClientMessage): void {
    switch (raw.type) {
      case 'CREATE_ROOM': {
        this.leaveRoom(peerId);
        const code = this.allocateCode();
        const room: CoopRoom = {
          code,
          hostPeerId: peerId,
          peers: new Map([
            [peerId, { peerId, role: 'P1_Kitchen_Runner', ready: false, send }],
          ]),
          started: false,
          createdAtMs: Date.now(),
        };
        this.rooms.set(code, room);
        this.peerToRoom.set(peerId, code);
        this.broadcastRoomState(room);
        break;
      }

      case 'JOIN_ROOM': {
        const cleanCode = raw.code.trim();
        const room = this.rooms.get(cleanCode);
        if (!room) {
          this.sendJson(send, { type: 'ERROR', message: `房间 ${cleanCode} 不存在` });
          return;
        }
        if (room.peers.size >= 2) {
          this.sendJson(send, { type: 'ERROR', message: `房间 ${cleanCode} 已满员（2/2）` });
          return;
        }
        this.leaveRoom(peerId);
        const existingRole = [...room.peers.values()][0]?.role;
        const guestRole: CoopRole =
          existingRole === 'P2_Front_Wrapper' ? 'P1_Kitchen_Runner' : 'P2_Front_Wrapper';
        room.peers.set(peerId, { peerId, role: guestRole, ready: false, send });
        this.peerToRoom.set(peerId, cleanCode);
        this.broadcastRoomState(room);
        break;
      }

      case 'SET_ROLE': {
        const room = this.getPeerRoom(peerId);
        if (!room) return;
        const peer = room.peers.get(peerId);
        if (!peer) return;
        peer.role = raw.role;
        this.broadcastRoomState(room);
        break;
      }

      case 'SET_READY': {
        const room = this.getPeerRoom(peerId);
        if (!room) return;
        const peer = room.peers.get(peerId);
        if (!peer) return;
        peer.ready = raw.ready;
        this.broadcastRoomState(room);

        if (room.peers.size === 2 && [...room.peers.values()].every((p) => p.ready) && !room.started) {
          room.started = true;
          const seed = Number(room.code) * 31;
          for (const p of room.peers.values()) {
            this.sendJson(p.send, { type: 'START_MATCH', code: room.code, seed });
          }
          this.broadcastRoomState(room);
        }
        break;
      }

      case 'SIM_CMD': {
        const room = this.getPeerRoom(peerId);
        if (!room) return;
        for (const p of room.peers.values()) {
          if (p.peerId !== peerId) {
            this.sendJson(p.send, { type: 'SIM_CMD', fromPeerId: peerId, cmd: raw.cmd });
          }
        }
        break;
      }

      case 'SNAPSHOT': {
        const room = this.getPeerRoom(peerId);
        if (!room || room.hostPeerId !== peerId) return;
        for (const p of room.peers.values()) {
          if (p.peerId !== peerId) {
            this.sendJson(p.send, { type: 'SNAPSHOT', state: raw.state });
          }
        }
        break;
      }
    }
  }

  public leaveRoom(peerId: string): void {
    const code = this.peerToRoom.get(peerId);
    if (!code) return;
    this.peerToRoom.delete(peerId);
    const room = this.rooms.get(code);
    if (!room) return;
    room.peers.delete(peerId);
    if (room.peers.size === 0) {
      this.rooms.delete(code);
    } else {
      if (room.hostPeerId === peerId) {
        const nextHost = [...room.peers.keys()][0];
        if (nextHost) room.hostPeerId = nextHost;
      }
      room.started = false;
      this.broadcastRoomState(room);
    }
  }

  private getPeerRoom(peerId: string): CoopRoom | undefined {
    const code = this.peerToRoom.get(peerId);
    return code ? this.rooms.get(code) : undefined;
  }

  private broadcastRoomState(room: CoopRoom): void {
    const msg: CoopServerMessage = {
      type: 'ROOM_STATE',
      code: room.code,
      started: room.started,
      peers: [...room.peers.values()].map((p) => ({
        peerId: p.peerId,
        role: p.role,
        ready: p.ready,
      })),
    };
    for (const p of room.peers.values()) {
      this.sendJson(p.send, msg);
    }
  }

  private sendJson(send: (payload: string) => void, msg: CoopServerMessage): void {
    send(JSON.stringify(msg));
  }
}
