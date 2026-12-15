/// <reference path="./worker-env.d.ts" />

const LEVEL_ID_RE = /^(?:[1-4]-[1-5]|ENDLESS|COOP_2P)$/;
const PLAYER_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const SYNC_CODE_RE = /^[A-Z2-9]{6,10}$/;
const SYNC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_JSON_BYTES = 65536;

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
