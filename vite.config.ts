import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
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

function gameStaticAssetsPlugin(): Plugin {
  const devStore = createDevApiStore();

  return {
    name: 'boss-one-wrap-static-assets',
    configureServer(server) {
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
