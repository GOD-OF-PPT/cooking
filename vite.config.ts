import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ATLAS_SRC_DIR = path.resolve(ROOT_DIR, 'assets/atlases');
const CRAFT_SRC_DIR = path.resolve(ROOT_DIR, 'assets/craft');
const HERO_SRC_FILE = path.resolve(ROOT_DIR, 'assets/hero/main-ui-final-boss-one-wrap.webp');

function mimeType(filePath: string): string {
  if (filePath.endsWith('.webp')) return 'image/webp';
  if (filePath.endsWith('.json')) return 'application/json; charset=utf-8';
  if (filePath.endsWith('.jpg') || filePath.endsWith('.jpeg')) return 'image/jpeg';
  if (filePath.endsWith('.png')) return 'image/png';
  return 'application/octet-stream';
}

function gameStaticAssetsPlugin(): Plugin {
  return {
    name: 'boss-one-wrap-static-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url ?? '').split('?')[0] ?? '';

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
    },
  };
}

export default defineConfig({
  base: './',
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
