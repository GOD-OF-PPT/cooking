/// <reference path="./worker-env.d.ts" />
import { DurableObject } from 'cloudflare:workers';

const LEVEL_ID_RE = /^(?:[1-4]-[1-5]|ENDLESS|COOP_2P)$/;
const PLAYER_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const PEER_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const ROOM_CODE_RE = /^\d{4}$/;
const SYNC_CODE_RE = /^[A-Z2-9]{6,10}$/;
const SYNC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_JSON_BYTES = 65536;
const MAX_WS_FRAME_BYTES = 49152;
const PUBLIC_ROOM_TTL_MS = 90_000;
const PUBLIC_ROOM_HANDSHAKE_GRACE_MS = 8_000;

interface CoopSocketAttachment {
  peerId: string;
  name: string;
  role: 'P1' | 'P2';
  ready: boolean;
  roomCode: string;
  joinedAt: number;
}

interface LevelScoreRow {
  level_id: string;
  player_id: string;
  player_name: string;
  score: number;
  stars: number;
  max_combo: number;
  perfect_orders: number;
  updated_at_ms: number;
}

interface PlayerSaveRow {
  player_id: string;
  sync_code: string;
  player_name: string;
  save_json: string;
  total_stars: number;
  wallet_gold: number;
  updated_at_ms: number;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return '街角摊主';
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 14);
  return cleaned.length > 0 ? cleaned : '街角摊主';
}

function generateSyncCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += SYNC_ALPHABET[(bytes[i] ?? 0) % SYNC_ALPHABET.length];
  }
  return out;
}

async function readBoundedJson(request: Request): Promise<Record<string, unknown> | null> {
  const contentLen = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLen) && contentLen > MAX_JSON_BYTES) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  if (!text.trim()) return null;
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return parsed as Record<string, unknown>;
}

async function queryLeaderboard(
  db: D1Database,
  levelId: string,
  playerId: string | null,
): Promise<{
  top: Array<{
    rank: number;
    playerId: string;
    playerName: string;
    score: number;
    stars: number;
    maxCombo: number;
    perfectOrders: number;
    updatedAtMs: number;
  }>;
  myRank: number | null;
  myBest: number | null;
}> {
  const topRes = await db
    .prepare(
      `SELECT level_id, player_id, player_name, score, stars, max_combo, perfect_orders, updated_at_ms
       FROM level_scores
       WHERE level_id = ?
       ORDER BY score DESC, updated_at_ms ASC
       LIMIT 20`,
    )
    .bind(levelId)
    .all<LevelScoreRow>();

  const rows = topRes.results ?? [];
  const top = rows.map((r, idx) => ({
    rank: idx + 1,
    playerId: r.player_id,
    playerName: r.player_name,
    score: Number(r.score),
    stars: Number(r.stars),
    maxCombo: Number(r.max_combo),
    perfectOrders: Number(r.perfect_orders),
    updatedAtMs: Number(r.updated_at_ms),
  }));

  let myRank: number | null = null;
  let myBest: number | null = null;

  if (playerId && PLAYER_ID_RE.test(playerId)) {
    const mine = await db
      .prepare(
        `SELECT score, updated_at_ms FROM level_scores WHERE level_id = ? AND player_id = ?`,
      )
      .bind(levelId, playerId)
      .first<{ score: number; updated_at_ms: number }>();

    if (mine) {
      myBest = Number(mine.score);
      const rankRow = await db
        .prepare(
          `SELECT COUNT(*) + 1 AS rk
           FROM level_scores
           WHERE level_id = ? AND (score > ? OR (score = ? AND updated_at_ms < ?))`,
        )
        .bind(levelId, mine.score, mine.score, mine.updated_at_ms)
        .first<{ rk: number }>();
      myRank = rankRow ? Number(rankRow.rk) : null;
    }
  }

  return { top, myRank, myBest };
}

async function handleGetLeaderboard(url: URL, env: Env): Promise<Response> {
  const levelId = (url.searchParams.get('level') ?? '').trim();
  if (!LEVEL_ID_RE.test(levelId)) {
    return jsonResponse({ ok: false, error: 'INVALID_LEVEL_ID' }, 400);
  }
  const playerId = url.searchParams.get('playerId')?.trim() ?? null;
  const board = await queryLeaderboard(env.DB, levelId, playerId);
  return jsonResponse({ ok: true, levelId, ...board });
}

async function handlePostLeaderboard(request: Request, env: Env): Promise<Response> {
  const body = await readBoundedJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'INVALID_JSON' }, 400);

  const levelId = typeof body['levelId'] === 'string' ? body['levelId'].trim() : '';
  const playerId = typeof body['playerId'] === 'string' ? body['playerId'].trim() : '';
  const playerName = sanitizePlayerName(body['playerName']);
  const score = Math.floor(Number(body['score'] ?? 0));
  const stars = Math.max(0, Math.min(3, Math.floor(Number(body['stars'] ?? 0))));
  const maxCombo = Math.max(0, Math.min(999, Math.floor(Number(body['maxCombo'] ?? 0))));
  const perfectOrders = Math.max(0, Math.min(999, Math.floor(Number(body['perfectOrders'] ?? 0))));

  if (!LEVEL_ID_RE.test(levelId) || !PLAYER_ID_RE.test(playerId)) {
    return jsonResponse({ ok: false, error: 'INVALID_FIELDS' }, 400);
  }
  if (!Number.isFinite(score) || score <= 0 || score > 250000) {
    return jsonResponse({ ok: false, error: 'INVALID_SCORE' }, 400);
  }

  const prev = await env.DB.prepare(
    `SELECT score FROM level_scores WHERE level_id = ? AND player_id = ?`,
  )
    .bind(levelId, playerId)
    .first<{ score: number }>();

  const isNewRecord = !prev || score > Number(prev.score);
  const now = Date.now();

  await env.DB.prepare(
    `INSERT INTO level_scores (level_id, player_id, player_name, score, stars, max_combo, perfect_orders, updated_at_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(level_id, player_id) DO UPDATE SET
       player_name = excluded.player_name,
       score = CASE WHEN excluded.score > level_scores.score THEN excluded.score ELSE level_scores.score END,
       stars = MAX(level_scores.stars, excluded.stars),
       max_combo = CASE WHEN excluded.score >= level_scores.score THEN excluded.max_combo ELSE level_scores.max_combo END,
       perfect_orders = CASE WHEN excluded.score >= level_scores.score THEN excluded.perfect_orders ELSE level_scores.perfect_orders END,
       updated_at_ms = CASE WHEN excluded.score > level_scores.score THEN excluded.updated_at_ms ELSE level_scores.updated_at_ms END`,
  )
    .bind(levelId, playerId, playerName, score, stars, maxCombo, perfectOrders, now)
    .run();

  const board = await queryLeaderboard(env.DB, levelId, playerId);
  console.log(
    JSON.stringify({
      event: 'leaderboard_submit',
      levelId,
      score,
      stars,
      isNewRecord,
      myRank: board.myRank,
    }),
  );

  return jsonResponse({ ok: true, levelId, isNewRecord, ...board });
}

async function handleGetProgress(url: URL, env: Env): Promise<Response> {
  const playerId = url.searchParams.get('playerId')?.trim() ?? '';
  const syncCode = url.searchParams.get('syncCode')?.trim().toUpperCase() ?? '';

  let row: PlayerSaveRow | null = null;
  if (syncCode && SYNC_CODE_RE.test(syncCode)) {
    row = await env.DB.prepare(
      `SELECT player_id, sync_code, player_name, save_json, total_stars, wallet_gold, updated_at_ms
       FROM player_saves WHERE sync_code = ?`,
    )
      .bind(syncCode)
      .first<PlayerSaveRow>();
  } else if (playerId && PLAYER_ID_RE.test(playerId)) {
    row = await env.DB.prepare(
      `SELECT player_id, sync_code, player_name, save_json, total_stars, wallet_gold, updated_at_ms
       FROM player_saves WHERE player_id = ?`,
    )
      .bind(playerId)
      .first<PlayerSaveRow>();
  } else {
    return jsonResponse({ ok: false, error: 'MISSING_IDENTIFIER' }, 400);
  }

  if (!row) {
    return jsonResponse({ ok: true, found: false });
  }

  let parsedSave: unknown = null;
  try {
    parsedSave = JSON.parse(row.save_json);
  } catch {
    parsedSave = null;
  }

  return jsonResponse({
    ok: true,
    found: true,
    playerId: row.player_id,
    syncCode: row.sync_code,
    playerName: row.player_name,
    save: parsedSave,
    totalStars: Number(row.total_stars),
    walletGold: Number(row.wallet_gold),
    updatedAtMs: Number(row.updated_at_ms),
  });
}

async function handlePostProgress(request: Request, env: Env): Promise<Response> {
  const body = await readBoundedJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'INVALID_JSON' }, 400);

  const playerId = typeof body['playerId'] === 'string' ? body['playerId'].trim() : '';
  if (!PLAYER_ID_RE.test(playerId)) {
    return jsonResponse({ ok: false, error: 'INVALID_PLAYER_ID' }, 400);
  }

  const playerName = sanitizePlayerName(body['playerName']);
  const saveObj = body['save'];
  if (!saveObj || typeof saveObj !== 'object' || Array.isArray(saveObj)) {
    return jsonResponse({ ok: false, error: 'INVALID_SAVE' }, 400);
  }

  const saveJson = JSON.stringify(saveObj);
  if (saveJson.length > 48000) {
    return jsonResponse({ ok: false, error: 'SAVE_TOO_LARGE' }, 413);
  }

  const totalStars = Math.max(0, Math.min(100, Math.floor(Number(body['totalStars'] ?? 0))));
  const walletGold = Math.max(0, Math.min(9999999, Math.floor(Number(body['walletGold'] ?? 0))));
  const now = Date.now();

  const existing = await env.DB.prepare(
    `SELECT sync_code, total_stars, updated_at_ms FROM player_saves WHERE player_id = ?`,
  )
    .bind(playerId)
    .first<{ sync_code: string; total_stars: number; updated_at_ms: number }>();

  const forceReplace = Boolean(body['forceReplace']);
  if (existing) {
    // Protect against an accidental empty browser boot overwriting richer cloud progress
    if (!forceReplace && totalStars < Number(existing.total_stars) && totalStars === 0) {
      return jsonResponse({
        ok: true,
        skippedRegression: true,
        syncCode: existing.sync_code,
        updatedAtMs: Number(existing.updated_at_ms),
      });
    }

    await env.DB.prepare(
      `UPDATE player_saves
       SET player_name = ?, save_json = ?, total_stars = ?, wallet_gold = ?, updated_at_ms = ?
       WHERE player_id = ?`,
    )
      .bind(playerName, saveJson, totalStars, walletGold, now, playerId)
      .run();

    // Keep player's display name fresh across their existing leaderboard entries!
    await env.DB.prepare(`UPDATE level_scores SET player_name = ? WHERE player_id = ?`)
      .bind(playerName, playerId)
      .run();

    return jsonResponse({
      ok: true,
      syncCode: existing.sync_code,
      updatedAtMs: now,
    });
  }

  // First-time cloud save: allocate unique 6-character sync code
  let syncCode = generateSyncCode();
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await env.DB.prepare(
        `INSERT INTO player_saves (player_id, sync_code, player_name, save_json, total_stars, wallet_gold, updated_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(playerId, syncCode, playerName, saveJson, totalStars, walletGold, now)
        .run();
      return jsonResponse({ ok: true, syncCode, updatedAtMs: now });
    } catch {
      syncCode = generateSyncCode();
    }
  }

  return jsonResponse({ ok: false, error: 'SYNC_CODE_COLLISION' }, 500);
}

function generateRoomCode(): string {
  const arr = new Uint16Array(1);
  crypto.getRandomValues(arr);
  const n = 1000 + ((arr[0] ?? 0) % 9000);
  return String(n);
}

/**
 * Cloudflare Durable Object with WebSocket Hibernation API for real 2-Player Online Co-op:
 * - Room instances (`getByName("room:" + code)`): 2-peer authoritative relay (P1 Host / P2 Guest).
 * - Singleton Matchmaker instance (`getByName("matchmaker")`): SQLite-backed public quick-match pool.
 */
export class CoopRoomDurableObject extends DurableObject<Env> {
  private matchmakerInitDone = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('PING', 'PONG'));
  }

  private ensureMatchmakerTable(): void {
    if (this.matchmakerInitDone) return;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS open_rooms (
        code TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        players INTEGER NOT NULL
      )
    `);
    this.matchmakerInitDone = true;
  }

  public async createPrivateRoom(): Promise<string> {
    this.ensureMatchmakerTable();
    for (let i = 0; i < 12; i++) {
      const code = generateRoomCode();
      const existing = this.ctx.storage.sql
        .exec<{ code: string }>(`SELECT code FROM open_rooms WHERE code = ?`, code)
        .toArray();
      if (existing.length > 0) continue;
      const stub = this.env.COOP_ROOMS.getByName(`room:${code}`);
      const occ = await stub.getRoomOccupancy();
      if (occ.count === 0) return code;
    }
    return generateRoomCode();
  }

  public async quickMatch(): Promise<{ code: string; matched: boolean }> {
    this.ensureMatchmakerTable();
    const now = Date.now();
    this.ctx.storage.sql.exec(
      `DELETE FROM open_rooms WHERE created_at < ?`,
      now - PUBLIC_ROOM_TTL_MS,
    );

    const candidates = this.ctx.storage.sql
      .exec<{ code: string; created_at: number; players: number }>(
        `SELECT code, created_at, players FROM open_rooms WHERE players = 1 ORDER BY created_at ASC LIMIT 8`,
      )
      .toArray();

    for (const row of candidates) {
      const stub = this.env.COOP_ROOMS.getByName(`room:${row.code}`);
      const occ = await stub.getRoomOccupancy();
      const withinGrace = now - Number(row.created_at) < PUBLIC_ROOM_HANDSHAKE_GRACE_MS;
      if ((occ.count === 1 || (occ.count === 0 && withinGrace)) && !occ.started) {
        this.ctx.storage.sql.exec(`DELETE FROM open_rooms WHERE code = ?`, row.code);
        return { code: row.code, matched: true };
      }
      // Stale or already started/full -> prune
      this.ctx.storage.sql.exec(`DELETE FROM open_rooms WHERE code = ?`, row.code);
    }

    const code = await this.createPrivateRoom();
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO open_rooms (code, created_at, players) VALUES (?, ?, 1)`,
      code,
      now,
    );
    return { code, matched: false };
  }

  public async markRoomClosed(code: string): Promise<void> {
    if (!ROOM_CODE_RE.test(code)) return;
    this.ensureMatchmakerTable();
    this.ctx.storage.sql.exec(`DELETE FROM open_rooms WHERE code = ?`, code);
  }

  public async getRoomOccupancy(): Promise<{ count: number; started: boolean }> {
    const sockets = this.ctx.getWebSockets();
    const started = Boolean(await this.ctx.storage.get<boolean>('started'));
    return { count: sockets.length, started: sockets.length > 0 && started };
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return jsonResponse({ ok: false, error: 'EXPECTED_WEBSOCKET' }, 426);
    }

    const url = new URL(request.url);
    const roomCode = (url.searchParams.get('room') ?? '').trim();
    const rawPeerId = (url.searchParams.get('peerId') ?? '').trim();
    const peerId = PEER_ID_RE.test(rawPeerId)
      ? rawPeerId
      : `p_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const name = sanitizePlayerName(url.searchParams.get('name'));

    if (!ROOM_CODE_RE.test(roomCode)) {
      return jsonResponse({ ok: false, error: 'INVALID_ROOM_CODE' }, 400);
    }

    // Close any stale socket belonging to the exact same peerId (reconnect safety)
    for (const sock of this.ctx.getWebSockets()) {
      const att = this.readAttachment(sock);
      if (att && att.peerId === peerId) {
        try {
          sock.close(1000, 'reconnected');
        } catch {
          // Ignore close errors
        }
      }
    }

    const active = this.ctx.getWebSockets().filter((s) => {
      const att = this.readAttachment(s);
      return att !== null && att.peerId !== peerId;
    });

    if (active.length >= 2) {
      return jsonResponse({ ok: false, error: 'ROOM_FULL' }, 409);
    }

    if (active.length === 0) {
      await this.ctx.storage.put('started', false);
    }
    await this.ctx.storage.put('roomCode', roomCode);

    const hasP1 = active.some((s) => this.readAttachment(s)?.role === 'P1');
    const role: 'P1' | 'P2' = hasP1 ? 'P2' : 'P1';

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);
    const attachment: CoopSocketAttachment = {
      peerId,
      name,
      role,
      ready: role === 'P1',
      roomCode,
      joinedAt: Date.now(),
    };
    server.serializeAttachment(attachment);

    // Send direct welcome payload so client immediately knows its role & room
    this.safeSend(server, {
      type: 'WELCOME',
      code: roomCode,
      peerId,
      role,
      name,
    });

    await this.broadcastRoomState(roomCode);

    // Once 2 peers are present, remove from open quick-match pool immediately
    if (this.ctx.getWebSockets().length >= 2) {
      this.ctx.waitUntil(
        this.env.COOP_ROOMS.getByName('matchmaker').markRoomClosed(roomCode).catch(() => undefined),
      );
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string' || message.length > MAX_WS_FRAME_BYTES) return;
    if (message === 'PING') {
      ws.send('PONG');
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      const raw: unknown = JSON.parse(message);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      parsed = raw as Record<string, unknown>;
    } catch {
      return;
    }

    const att = this.readAttachment(ws);
    if (!att) return;
    const msgType = String(parsed['type'] ?? '');

    if (msgType === 'PING') {
      this.safeSend(ws, { type: 'PONG', ts: Date.now() });
      return;
    }

    if (msgType === 'SET_READY') {
      att.ready = Boolean(parsed['ready']);
      ws.serializeAttachment(att);
      await this.broadcastRoomState(att.roomCode);

      const peers = this.collectPeers();
      const started = Boolean(await this.ctx.storage.get<boolean>('started'));
      if (!started && peers.length === 2 && peers.every((p) => p.ready)) {
        await this.startMatch(att.roomCode);
      }
      return;
    }

    if (msgType === 'HOST_START') {
      if (att.role !== 'P1') {
        this.safeSend(ws, { type: 'ERROR', message: '仅房主（1P）可开始联机对局' });
        return;
      }
      const peers = this.collectPeers();
      if (peers.length < 2) {
        this.safeSend(ws, { type: 'ERROR', message: '等待 2P 搭档加入房间后再开战！' });
        return;
      }
      await this.startMatch(att.roomCode);
      return;
    }

    if (msgType === 'REMATCH') {
      await this.ctx.storage.put('started', false);
      for (const sock of this.ctx.getWebSockets()) {
        const a = this.readAttachment(sock);
        if (!a) continue;
        a.ready = a.role === 'P1';
        sock.serializeAttachment(a);
      }
      await this.broadcastRoomState(att.roomCode);
      return;
    }

    if (msgType === 'SIM_CMD') {
      const cmd = parsed['cmd'];
      if (!cmd || typeof cmd !== 'object') return;
      this.broadcastExcept(ws, {
        type: 'SIM_CMD',
        fromPeerId: att.peerId,
        fromRole: att.role,
        cmd,
      });
      return;
    }

    if (msgType === 'SNAPSHOT') {
      if (att.role !== 'P1') return;
      const state = parsed['state'];
      if (!state || typeof state !== 'object') return;
      this.broadcastExcept(ws, {
        type: 'SNAPSHOT',
        state,
        events: Array.isArray(parsed['events']) ? parsed['events'] : [],
      });
      return;
    }

    if (msgType === 'PING_EMOTE') {
      const text = String(parsed['text'] ?? '').trim().slice(0, 16);
      if (!text) return;
      this.broadcastAll({
        type: 'PING_EMOTE',
        fromRole: att.role,
        name: att.name,
        text,
      });
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    await this.handleDisconnect(ws, code, reason);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleDisconnect(ws, 1011, 'socket_error');
  }

  private async handleDisconnect(ws: WebSocket, code: number, reason: string): Promise<void> {
    const att = this.readAttachment(ws);
    try {
      ws.close(code >= 1000 && code <= 4999 ? code : 1000, reason || 'closed');
    } catch {
      // Ignore already-closed sockets
    }

    const roomCode = att?.roomCode ?? (await this.ctx.storage.get<string>('roomCode')) ?? '';
    const remaining = this.ctx.getWebSockets().filter((s) => s !== ws);

    if (remaining.length === 0) {
      await this.ctx.storage.put('started', false);
      if (roomCode) {
        this.ctx.waitUntil(
          this.env.COOP_ROOMS.getByName('matchmaker').markRoomClosed(roomCode).catch(() => undefined),
        );
      }
      return;
    }

    const started = Boolean(await this.ctx.storage.get<boolean>('started'));
    if (!started && att?.role === 'P1') {
      // Promote remaining peer to P1 Host while still in lobby
      const survivor = remaining[0]!;
      const sAtt = this.readAttachment(survivor);
      if (sAtt) {
        sAtt.role = 'P1';
        sAtt.ready = true;
        survivor.serializeAttachment(sAtt);
        this.safeSend(survivor, {
          type: 'WELCOME',
          code: roomCode,
          peerId: sAtt.peerId,
          role: 'P1',
          name: sAtt.name,
        });
      }
    }

    for (const peerSock of remaining) {
      this.safeSend(peerSock, {
        type: 'PEER_LEFT',
        peerId: att?.peerId ?? '',
        role: att?.role ?? 'P2',
        name: att?.name ?? '搭档',
      });
    }
    if (roomCode) {
      await this.broadcastRoomState(roomCode, remaining);
    }
  }

  private async startMatch(roomCode: string): Promise<void> {
    const seedArr = new Uint32Array(1);
    crypto.getRandomValues(seedArr);
    const seed = (seedArr[0] ?? 20261215) % 900000 + 100000;
    await this.ctx.storage.put('started', true);
    await this.ctx.storage.put('seed', seed);

    const peers = this.collectPeers();
    const hostPeerId = peers.find((p) => p.role === 'P1')?.peerId ?? peers[0]?.peerId ?? '';
    this.ctx.waitUntil(
      this.env.COOP_ROOMS.getByName('matchmaker').markRoomClosed(roomCode).catch(() => undefined),
    );
    this.broadcastAll({
      type: 'START_MATCH',
      code: roomCode,
      seed,
      hostPeerId,
      peers,
    });
  }

  private readAttachment(ws: WebSocket): CoopSocketAttachment | null {
    try {
      const raw = ws.deserializeAttachment() as CoopSocketAttachment | null;
      return raw && typeof raw.peerId === 'string' ? raw : null;
    } catch {
      return null;
    }
  }

  private collectPeers(sockets?: WebSocket[]): Array<{
    peerId: string;
    name: string;
    role: 'P1' | 'P2';
    ready: boolean;
  }> {
    const list = sockets ?? this.ctx.getWebSockets();
    const out: Array<{ peerId: string; name: string; role: 'P1' | 'P2'; ready: boolean }> = [];
    for (const s of list) {
      const a = this.readAttachment(s);
      if (a) {
        out.push({ peerId: a.peerId, name: a.name, role: a.role, ready: a.ready });
      }
    }
    out.sort((a, b) => (a.role === 'P1' ? -1 : b.role === 'P1' ? 1 : 0));
    return out;
  }

  private async broadcastRoomState(roomCode: string, sockets?: WebSocket[]): Promise<void> {
    const list = sockets ?? this.ctx.getWebSockets();
    const peers = this.collectPeers(list);
    const started = Boolean(await this.ctx.storage.get<boolean>('started'));
    const hostPeerId = peers.find((p) => p.role === 'P1')?.peerId ?? '';
    const payload = {
      type: 'ROOM_STATE',
      code: roomCode,
      started,
      hostPeerId,
      peers,
    };
    for (const sock of list) {
      this.safeSend(sock, payload);
    }
  }

  private broadcastAll(payload: Record<string, unknown>): void {
    const raw = JSON.stringify(payload);
    for (const sock of this.ctx.getWebSockets()) {
      try {
        sock.send(raw);
      } catch {
        // Ignore stale socket
      }
    }
  }

  private broadcastExcept(sender: WebSocket, payload: Record<string, unknown>): void {
    const raw = JSON.stringify(payload);
    for (const sock of this.ctx.getWebSockets()) {
      if (sock === sender) continue;
      try {
        sock.send(raw);
      } catch {
        // Ignore stale socket
      }
    }
  }

  private safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore closed socket
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;

    try {
      // Ensure PWA manifest and Service Worker always revalidate so installed user icons auto-update!
      if (pathname === '/manifest.webmanifest' || pathname === '/sw.js') {
        const assetRes = await env.ASSETS.fetch(request);
        const headers = new Headers(assetRes.headers);
        headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        if (pathname === '/manifest.webmanifest') {
          headers.set('Content-Type', 'application/manifest+json; charset=utf-8');
        } else if (pathname === '/sw.js') {
          headers.set('Content-Type', 'application/javascript; charset=utf-8');
          headers.set('Service-Worker-Allowed', '/');
        }
        return new Response(assetRes.body, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers,
        });
      }

      if (pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse({
          ok: true,
          service: 'boss-one-wrap',
          ts: Date.now(),
        });
      }

      if (pathname === '/api/leaderboard') {
        if (request.method === 'GET') return await handleGetLeaderboard(url, env);
        if (request.method === 'POST') return await handlePostLeaderboard(request, env);
        return jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
      }

      if (pathname === '/api/progress') {
        if (request.method === 'GET') return await handleGetProgress(url, env);
        if (request.method === 'POST') return await handlePostProgress(request, env);
        return jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
      }

      if (pathname === '/api/coop/create') {
        if (request.method !== 'POST') {
          return jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
        }
        const matchmaker = env.COOP_ROOMS.getByName('matchmaker');
        const code = await matchmaker.createPrivateRoom();
        console.log(JSON.stringify({ event: 'coop_create_room', code }));
        return jsonResponse({ ok: true, code, mode: 'private' });
      }

      if (pathname === '/api/coop/quick-match') {
        if (request.method !== 'POST') {
          return jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
        }
        const matchmaker = env.COOP_ROOMS.getByName('matchmaker');
        const res = await matchmaker.quickMatch();
        console.log(JSON.stringify({ event: 'coop_quick_match', code: res.code, matched: res.matched }));
        return jsonResponse({ ok: true, code: res.code, matched: res.matched });
      }

      if (pathname === '/api/coop/ws') {
        if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
          return jsonResponse({ ok: false, error: 'EXPECTED_WEBSOCKET' }, 426);
        }
        const code = (url.searchParams.get('room') ?? '').trim();
        if (!ROOM_CODE_RE.test(code)) {
          return jsonResponse({ ok: false, error: 'INVALID_ROOM_CODE' }, 400);
        }
        const roomStub = env.COOP_ROOMS.getByName(`room:${code}`);
        return await roomStub.fetch(request);
      }

      if (pathname.startsWith('/api/')) {
        return jsonResponse({ ok: false, error: 'NOT_FOUND' }, 404);
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'PAYLOAD_TOO_LARGE') {
        return jsonResponse({ ok: false, error: 'PAYLOAD_TOO_LARGE' }, 413);
      }
      console.error(JSON.stringify({ event: 'worker_error', pathname, error: msg }));
      return jsonResponse({ ok: false, error: 'INTERNAL_ERROR' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
