import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ATLAS_SRC_DIR = path.resolve(ROOT_DIR, 'assets/atlases');
const CRAFT_SRC_DIR = path.resolve(ROOT_DIR, 'assets/craft');
const HERO_SRC_FILE = path.resolve(ROOT_DIR, 'assets/hero/main-ui-final-boss-one-wrap.webp');
const LEVELS_FILE = path.resolve(ROOT_DIR, 'data/levels.json');

function mimeType(filePath: string): string {
  if (filePath.endsWith('.webp')) return 'image/webp';
  if (filePath.endsWith('.json')) return 'application/json; charset=utf-8';
  if (filePath.endsWith('.jpg') || filePath.endsWith('.jpeg')) return 'image/jpeg';
  if (filePath.endsWith('.png')) return 'image/png';
  if (filePath.endsWith('.svg')) return 'image/svg+xml';
  if (filePath.endsWith('.webmanifest')) return 'application/manifest+json; charset=utf-8';
  return 'application/octet-stream';
}

interface DevScoreRow {
  levelId: string;
  playerId: string;
  playerName: string;
  score: number;
  stars: number;
  maxCombo: number;
  perfectOrders: number;
  updatedAtMs: number;
}

interface DevSaveRow {
  playerId: string;
  syncCode: string;
  playerName: string;
  save: unknown;
  totalStars: number;
  walletGold: number;
  updatedAtMs: number;
}

function createDevApiStore() {
  const scoresByLevel = new Map<string, Map<string, DevScoreRow>>();
  const savesByPlayer = new Map<string, DevSaveRow>();
  const codeToPlayer = new Map<string, string>();

  // Pre-seed friendly bazaar benchmarks matching Cloudflare D1
  try {
    const raw = JSON.parse(fs.readFileSync(LEVELS_FILE, 'utf-8')) as {
      campaign_levels: Array<{ id: string; stars: { star1: number; star2: number; star3: number } }>;
    };
    const baseTs = 1765700000000;
    const allLevels = [
      ...raw.campaign_levels.map((l) => ({ id: l.id, s1: l.stars.star1, s2: l.stars.star2, s3: l.stars.star3 })),
      { id: 'ENDLESS', s1: 1200, s2: 2400, s3: 4200 },
      { id: 'COOP_2P', s1: 1800, s2: 2800, s3: 4000 },
    ];
    for (const lv of allLevels) {
      const m = new Map<string, DevScoreRow>();
      m.set('npc_bazaar_master', {
        levelId: lv.id,
        playerId: 'npc_bazaar_master',
        playerName: '巴扎食神老阿卜',
        score: Math.round(lv.s3 * 1.12),
        stars: 3,
        maxCombo: 9,
        perfectOrders: 16,
        updatedAtMs: baseTs + 1000,
      });
      m.set('npc_red_fez', {
        levelId: lv.id,
        playerId: 'npc_red_fez',
        playerName: '红帽卷饼老头',
        score: Math.round(lv.s2 * 1.06),
        stars: 2,
        maxCombo: 6,
        perfectOrders: 11,
        updatedAtMs: baseTs + 2000,
      });
      m.set('npc_street_rookie', {
        levelId: lv.id,
        playerId: 'npc_street_rookie',
        playerName: '街角见习小厨',
        score: Math.round(lv.s1 * 1.04),
        stars: 1,
        maxCombo: 3,
        perfectOrders: 7,
        updatedAtMs: baseTs + 3000,
      });
      scoresByLevel.set(lv.id, m);
    }
  } catch {
    // Ignore seed failure in dev
  }

  return { scoresByLevel, savesByPlayer, codeToPlayer };
}

function readReqBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

interface DevCoopPeer {
  peerId: string;
  name: string;
  role: 'P1' | 'P2';
  ready: boolean;
  send: (payload: Record<string, unknown>) => void;
  close: () => void;
}

interface DevCoopRoom {
  code: string;
  started: boolean;
  seed: number;
  peers: DevCoopPeer[];
}

function encodeWsTextFrame(text: string): Buffer {
  const payload = Buffer.from(text, 'utf-8');
  if (payload.length < 126) {
    const out = Buffer.allocUnsafe(2 + payload.length);
    out[0] = 0x81;
    out[1] = payload.length;
    payload.copy(out, 2);
    return out;
  }
  if (payload.length < 65536) {
    const out = Buffer.allocUnsafe(4 + payload.length);
    out[0] = 0x81;
    out[1] = 126;
    out.writeUInt16BE(payload.length, 2);
    payload.copy(out, 4);
    return out;
  }
  const out = Buffer.allocUnsafe(10 + payload.length);
  out[0] = 0x81;
  out[1] = 127;
  out.writeBigUInt64BE(BigInt(payload.length), 2);
  payload.copy(out, 10);
  return out;
}

function createDevCoopHub() {
  const rooms = new Map<string, DevCoopRoom>();
  const openPublicRooms = new Map<string, number>(); // code -> createdAtMs

  const allocCode = (): string => {
    for (let i = 0; i < 30; i++) {
      const code = String(1000 + crypto.randomInt(0, 9000));
      if (!rooms.has(code) && !openPublicRooms.has(code)) return code;
    }
    return String(1000 + crypto.randomInt(0, 9000));
  };

  const getOrCreateRoom = (code: string): DevCoopRoom => {
    let r = rooms.get(code);
    if (!r) {
      r = { code, started: false, seed: 20261215, peers: [] };
      rooms.set(code, r);
    }
    return r;
  };

  const broadcastRoomState = (room: DevCoopRoom) => {
    const hostPeerId = room.peers.find((p) => p.role === 'P1')?.peerId ?? '';
    const payload = {
      type: 'ROOM_STATE',
      code: room.code,
      started: room.started,
      hostPeerId,
      peers: room.peers.map((p) => ({
        peerId: p.peerId,
        name: p.name,
        role: p.role,
        ready: p.ready,
      })),
    };
    for (const p of room.peers) p.send(payload);
  };

  const startMatch = (room: DevCoopRoom) => {
    room.started = true;
    room.seed = 100000 + crypto.randomInt(0, 899999);
    openPublicRooms.delete(room.code);
    const hostPeerId = room.peers.find((p) => p.role === 'P1')?.peerId ?? '';
    const payload = {
      type: 'START_MATCH',
      code: room.code,
      seed: room.seed,
      hostPeerId,
      peers: room.peers.map((p) => ({
        peerId: p.peerId,
        name: p.name,
        role: p.role,
        ready: p.ready,
      })),
    };
    for (const p of room.peers) p.send(payload);
  };

  const createPrivate = () => allocCode();

  const quickMatch = (): { code: string; matched: boolean } => {
    const now = Date.now();
    for (const [code, ts] of openPublicRooms.entries()) {
      if (now - ts > 90_000) {
        openPublicRooms.delete(code);
        continue;
      }
      const room = rooms.get(code);
      const count = room?.peers.length ?? 0;
      const withinGrace = now - ts < 8_000;
      if ((count === 1 || (count === 0 && withinGrace)) && !room?.started) {
        openPublicRooms.delete(code);
        return { code, matched: true };
      }
      if (count >= 2 || room?.started) openPublicRooms.delete(code);
    }
    const code = allocCode();
    openPublicRooms.set(code, now);
    return { code, matched: false };
  };

  const attachWebSocket = (req: IncomingMessage, socket: Duplex) => {
    const parsedUrl = new URL(req.url ?? '', 'http://localhost');
    const code = (parsedUrl.searchParams.get('room') ?? '').trim();
    const peerId =
      (parsedUrl.searchParams.get('peerId') ?? '').trim() ||
      `dev_${crypto.randomBytes(4).toString('hex')}`;
    const name = (parsedUrl.searchParams.get('name') ?? '街角摊主').trim().slice(0, 14) || '街角摊主';

    if (!/^\d{4}$/.test(code)) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    const wsKey = req.headers['sec-websocket-key'];
    if (typeof wsKey !== 'string') {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    const room = getOrCreateRoom(code);
    const dupIdx = room.peers.findIndex((p) => p.peerId === peerId);
    if (dupIdx !== -1) {
      room.peers[dupIdx]!.close();
      room.peers.splice(dupIdx, 1);
    }
    if (room.peers.length >= 2) {
      socket.write('HTTP/1.1 409 Conflict\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(`${wsKey}258EAFA5-E914-47FA-95CA-C5AB0DC85B11`)
      .digest('base64');

    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    const hasP1 = room.peers.some((p) => p.role === 'P1');
    const role: 'P1' | 'P2' = hasP1 ? 'P2' : 'P1';
    let closed = false;

    const peer: DevCoopPeer = {
      peerId,
      name,
      role,
      ready: role === 'P1',
      send: (payload) => {
        if (closed || socket.destroyed) return;
        try {
          socket.write(encodeWsTextFrame(JSON.stringify(payload)));
        } catch {
          // Ignore broken pipe
        }
      },
      close: () => {
        if (closed) return;
        closed = true;
        try {
          socket.end();
        } catch {
          // Ignore
        }
      },
    };

    room.peers.push(peer);
    if (room.peers.length >= 2) openPublicRooms.delete(code);

    peer.send({ type: 'WELCOME', code, peerId, role, name });
    broadcastRoomState(room);

    const handleText = (raw: string) => {
      if (raw === 'PING') {
        try {
          socket.write(encodeWsTextFrame('PONG'));
        } catch {
          // Ignore
        }
        return;
      }
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }
      const t = String(msg['type'] ?? '');
      if (t === 'PING') {
        peer.send({ type: 'PONG', ts: Date.now() });
      } else if (t === 'SET_READY') {
        peer.ready = Boolean(msg['ready']);
        broadcastRoomState(room);
        if (!room.started && room.peers.length === 2 && room.peers.every((p) => p.ready)) {
          startMatch(room);
        }
      } else if (t === 'HOST_START') {
        if (peer.role === 'P1' && room.peers.length >= 2) {
          startMatch(room);
        } else {
          peer.send({ type: 'ERROR', message: '等待 2P 搭档加入房间后再开战！' });
        }
      } else if (t === 'REMATCH') {
        room.started = false;
        for (const p of room.peers) p.ready = p.role === 'P1';
        broadcastRoomState(room);
      } else if (t === 'SIM_CMD') {
        for (const p of room.peers) {
          if (p !== peer) {
            p.send({ type: 'SIM_CMD', fromPeerId: peer.peerId, fromRole: peer.role, cmd: msg['cmd'] });
          }
        }
      } else if (t === 'SNAPSHOT' && peer.role === 'P1') {
        for (const p of room.peers) {
          if (p !== peer) {
            p.send({ type: 'SNAPSHOT', state: msg['state'], events: msg['events'] ?? [] });
          }
        }
      } else if (t === 'PING_EMOTE') {
        const text = String(msg['text'] ?? '').trim().slice(0, 16);
        if (text) {
          for (const p of room.peers) {
            p.send({ type: 'PING_EMOTE', fromRole: peer.role, name: peer.name, text });
          }
        }
      }
    };

    const onDisconnect = () => {
      if (closed) return;
      closed = true;
      const idx = room.peers.indexOf(peer);
      if (idx !== -1) room.peers.splice(idx, 1);
      if (room.peers.length === 0) {
        rooms.delete(code);
        openPublicRooms.delete(code);
        return;
      }
      if (!room.started && peer.role === 'P1') {
        const survivor = room.peers[0]!;
        survivor.role = 'P1';
        survivor.ready = true;
        survivor.send({
          type: 'WELCOME',
          code,
          peerId: survivor.peerId,
          role: 'P1',
          name: survivor.name,
        });
      }
      for (const p of room.peers) {
        p.send({ type: 'PEER_LEFT', peerId: peer.peerId, role: peer.role, name: peer.name });
      }
      broadcastRoomState(room);
    };

    let buf = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 2) {
        const b0 = buf[0]!;
        const b1 = buf[1]!;
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;
        if (payloadLen === 126) {
          if (buf.length < 4) return;
          payloadLen = buf.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (buf.length < 10) return;
          payloadLen = Number(buf.readBigUInt64BE(2));
          offset = 10;
        }
        const maskLen = masked ? 4 : 0;
        if (buf.length < offset + maskLen + payloadLen) return;
        const mask = masked ? buf.subarray(offset, offset + 4) : null;
        const payload = Buffer.from(buf.subarray(offset + maskLen, offset + maskLen + payloadLen));
        buf = buf.subarray(offset + maskLen + payloadLen);

        if (mask) {
          for (let i = 0; i < payload.length; i++) {
            payload[i] = payload[i]! ^ mask[i % 4]!;
          }
        }
        if (opcode === 0x8) {
          onDisconnect();
          socket.end();
          return;
        }
        if (opcode === 0x9) {
          // Pong
          const pong = Buffer.allocUnsafe(2 + payload.length);
          pong[0] = 0x8a;
          pong[1] = payload.length & 0x7f;
          payload.copy(pong, 2);
          socket.write(pong);
        } else if (opcode === 0x1) {
          handleText(payload.toString('utf-8'));
        }
      }
    });
    socket.on('close', onDisconnect);
    socket.on('error', onDisconnect);
  };

  return { createPrivate, quickMatch, attachWebSocket };
}

function gameStaticAssetsPlugin(): Plugin {
  const devStore = createDevApiStore();
  const coopHub = createDevCoopHub();

  return {
    name: 'boss-one-wrap-static-assets',
    configureServer(server) {
      server.httpServer?.on('upgrade', (req, socket) => {
        const cleanUrl = (req.url ?? '').split('?')[0] ?? '';
        if (cleanUrl === '/api/coop/ws') {
          coopHub.attachWebSocket(req, socket);
        }
      });

      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '';
        const cleanUrl = rawUrl.split('?')[0] ?? '';

        if (cleanUrl === '/manifest.webmanifest' || cleanUrl === '/sw.js') {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }

        // Local dev mirror of Cloudflare Worker /api/* routes so leaderboard & cloud save work seamlessly in vite dev
        if (cleanUrl === '/api/health' && req.method === 'GET') {
          sendJson(res, 200, { ok: true, service: 'boss-one-wrap-dev', ts: Date.now() });
          return;
        }

        if (cleanUrl === '/api/leaderboard') {
          const parsedUrl = new URL(rawUrl, 'http://localhost');
          if (req.method === 'GET') {
            const levelId = (parsedUrl.searchParams.get('level') ?? '').trim();
            const playerId = parsedUrl.searchParams.get('playerId')?.trim() ?? null;
            const bucket = devStore.scoresByLevel.get(levelId) ?? new Map<string, DevScoreRow>();
            const sorted = Array.from(bucket.values()).sort(
              (a, b) => b.score - a.score || a.updatedAtMs - b.updatedAtMs,
            );
            const top = sorted.slice(0, 20).map((r, i) => ({ rank: i + 1, ...r }));
            const myIdx = playerId ? sorted.findIndex((r) => r.playerId === playerId) : -1;
            sendJson(res, 200, {
              ok: true,
              levelId,
              top,
              myRank: myIdx >= 0 ? myIdx + 1 : null,
              myBest: myIdx >= 0 ? sorted[myIdx]!.score : null,
            });
            return;
          }
          if (req.method === 'POST') {
            void readReqBody(req)
              .then((text) => {
                const body = JSON.parse(text) as Record<string, unknown>;
                const levelId = String(body['levelId'] ?? '').trim();
                const playerId = String(body['playerId'] ?? '').trim();
                const playerName = String(body['playerName'] ?? '街角摊主').trim().slice(0, 14) || '街角摊主';
                const score = Math.floor(Number(body['score'] ?? 0));
                const stars = Math.max(0, Math.min(3, Math.floor(Number(body['stars'] ?? 0))));
                const maxCombo = Math.floor(Number(body['maxCombo'] ?? 0));
                const perfectOrders = Math.floor(Number(body['perfectOrders'] ?? 0));

                let bucket = devStore.scoresByLevel.get(levelId);
                if (!bucket) {
                  bucket = new Map();
                  devStore.scoresByLevel.set(levelId, bucket);
                }
                const prev = bucket.get(playerId);
                const isNewRecord = !prev || score > prev.score;
                bucket.set(playerId, {
                  levelId,
                  playerId,
                  playerName,
                  score: prev ? Math.max(prev.score, score) : score,
                  stars: prev ? Math.max(prev.stars, stars) : stars,
                  maxCombo: isNewRecord ? maxCombo : (prev?.maxCombo ?? maxCombo),
                  perfectOrders: isNewRecord ? perfectOrders : (prev?.perfectOrders ?? perfectOrders),
                  updatedAtMs: isNewRecord ? Date.now() : (prev?.updatedAtMs ?? Date.now()),
                });

                const sorted = Array.from(bucket.values()).sort(
                  (a, b) => b.score - a.score || a.updatedAtMs - b.updatedAtMs,
                );
                const top = sorted.slice(0, 20).map((r, i) => ({ rank: i + 1, ...r }));
                const myIdx = sorted.findIndex((r) => r.playerId === playerId);
                sendJson(res, 200, {
                  ok: true,
                  levelId,
                  isNewRecord,
                  top,
                  myRank: myIdx >= 0 ? myIdx + 1 : null,
                  myBest: myIdx >= 0 ? sorted[myIdx]!.score : null,
                });
              })
              .catch(() => sendJson(res, 400, { ok: false, error: 'INVALID_JSON' }));
            return;
          }
        }

        if (cleanUrl === '/api/progress') {
          const parsedUrl = new URL(rawUrl, 'http://localhost');
          if (req.method === 'GET') {
            const syncCode = (parsedUrl.searchParams.get('syncCode') ?? '').trim().toUpperCase();
            const pid = syncCode
              ? (devStore.codeToPlayer.get(syncCode) ?? '')
              : (parsedUrl.searchParams.get('playerId') ?? '').trim();
            const row = pid ? devStore.savesByPlayer.get(pid) : undefined;
            if (!row) {
              sendJson(res, 200, { ok: true, found: false });
              return;
            }
            sendJson(res, 200, { ok: true, found: true, ...row });
            return;
          }
          if (req.method === 'POST') {
            void readReqBody(req)
              .then((text) => {
                const body = JSON.parse(text) as Record<string, unknown>;
                const playerId = String(body['playerId'] ?? '').trim();
                const playerName = String(body['playerName'] ?? '街角摊主').trim().slice(0, 14) || '街角摊主';
                const prev = devStore.savesByPlayer.get(playerId);
                const syncCode =
                  prev?.syncCode ??
                  crypto.randomBytes(4).toString('hex').toUpperCase().replace(/[01OI]/g, '7').slice(0, 6);
                const now = Date.now();
                devStore.savesByPlayer.set(playerId, {
                  playerId,
                  syncCode,
                  playerName,
                  save: body['save'],
                  totalStars: Math.floor(Number(body['totalStars'] ?? 0)),
                  walletGold: Math.floor(Number(body['walletGold'] ?? 0)),
                  updatedAtMs: now,
                });
                devStore.codeToPlayer.set(syncCode, playerId);
                sendJson(res, 200, { ok: true, syncCode, updatedAtMs: now });
              })
              .catch(() => sendJson(res, 400, { ok: false, error: 'INVALID_JSON' }));
            return;
          }
        }

        if (cleanUrl === '/api/coop/create' && req.method === 'POST') {
          sendJson(res, 200, { ok: true, code: coopHub.createPrivate(), mode: 'private' });
          return;
        }

        if (cleanUrl === '/api/coop/quick-match' && req.method === 'POST') {
          const matched = coopHub.quickMatch();
          sendJson(res, 200, { ok: true, ...matched });
          return;
        }

        if (cleanUrl === '/assets/hero/main-ui-final-boss-one-wrap.webp') {
          if (fs.existsSync(HERO_SRC_FILE)) {
            res.setHeader('Content-Type', 'image/webp');
            res.setHeader('Cache-Control', 'no-cache');
            fs.createReadStream(HERO_SRC_FILE).pipe(res);
            return;
          }
        }

        if (cleanUrl.startsWith('/assets/craft/')) {
          const filename = path.basename(cleanUrl);
          const candidate = path.resolve(CRAFT_SRC_DIR, filename);
          if (candidate.startsWith(CRAFT_SRC_DIR) && fs.existsSync(candidate)) {
            res.setHeader('Content-Type', mimeType(candidate));
            res.setHeader('Cache-Control', 'no-cache');
            fs.createReadStream(candidate).pipe(res);
            return;
          }
        }

        if (cleanUrl.startsWith('/assets/atlases/')) {
          const filename = path.basename(cleanUrl);
          const candidate = path.resolve(ATLAS_SRC_DIR, filename);
          if (candidate.startsWith(ATLAS_SRC_DIR) && fs.existsSync(candidate)) {
            res.setHeader('Content-Type', mimeType(candidate));
            res.setHeader('Cache-Control', 'no-cache');
            fs.createReadStream(candidate).pipe(res);
            return;
          }
        }

        next();
      });
    },
    closeBundle() {
      const distDir = path.resolve(ROOT_DIR, 'dist');
      if (!fs.existsSync(distDir)) return;

      const outAtlases = path.resolve(distDir, 'assets/atlases');
      fs.mkdirSync(outAtlases, { recursive: true });
      for (const file of fs.readdirSync(ATLAS_SRC_DIR)) {
        if (file.endsWith('.webp') || file.endsWith('.json')) {
          fs.copyFileSync(path.join(ATLAS_SRC_DIR, file), path.join(outAtlases, file));
        }
      }

      const outCraft = path.resolve(distDir, 'assets/craft');
      if (fs.existsSync(CRAFT_SRC_DIR)) {
        fs.mkdirSync(outCraft, { recursive: true });
        for (const file of fs.readdirSync(CRAFT_SRC_DIR)) {
          if (file.endsWith('.webp') || file.endsWith('.json')) {
            fs.copyFileSync(path.join(CRAFT_SRC_DIR, file), path.join(outCraft, file));
          }
        }
      }

      const outHeroDir = path.resolve(distDir, 'assets/hero');
      fs.mkdirSync(outHeroDir, { recursive: true });
      if (fs.existsSync(HERO_SRC_FILE)) {
        fs.copyFileSync(HERO_SRC_FILE, path.join(outHeroDir, 'main-ui-final-boss-one-wrap.webp'));
      }

      // Stamp unique build hash into dist/sw.js so installed PWAs always detect updates & refresh icons!
      const swPath = path.resolve(distDir, 'sw.js');
      if (fs.existsSync(swPath)) {
        const buildTag = crypto
          .createHash('sha256')
          .update(fs.readFileSync(path.resolve(distDir, 'index.html')))
          .digest('hex')
          .slice(0, 8);
        const swContent = fs.readFileSync(swPath, 'utf-8');
        fs.writeFileSync(
          swPath,
          `${swContent}\n// build-rev: ${buildTag}\n`,
          'utf-8',
        );
      }
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [gameStaticAssetsPlugin()],
  resolve: {
    alias: {
      '@data': path.resolve(ROOT_DIR, 'src/data'),
      '@rawdata': path.resolve(ROOT_DIR, 'data'),
      '@platform': path.resolve(ROOT_DIR, 'src/platform'),
      '@audio': path.resolve(ROOT_DIR, 'src/audio'),
      '@render': path.resolve(ROOT_DIR, 'src/render'),
      '@ui': path.resolve(ROOT_DIR, 'src/ui'),
      '@sim': path.resolve(ROOT_DIR, 'src/sim'),
      '@net': path.resolve(ROOT_DIR, 'src/net'),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          pixi: ['pixi.js'],
        },
      },
    },
  },
});
