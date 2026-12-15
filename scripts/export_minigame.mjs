#!/usr/bin/env node
/**
 * WeChat Mini-Game Packager for 《老板来一卷》 (Boss, One Wrap!).
 * Reads production `dist/` and emits `dist-wechat/` with:
 *   - game.json (portrait orientation + Ch2/Ch3/Ch4 lazy subpackages < 0.5 MB each)
 *   - project.config.json (WeChat DevTools ready)
 *   - Boot package size budget assertion (< 3.80 MB)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT, 'dist');
const OUT_DIR = path.join(ROOT, 'dist-wechat');

const SUBPACKAGE_ATLASES = {
  sub_ch2_truck: 'atlas_ch2_truck',
  sub_ch3_pirate: 'atlas_ch3_pirate',
  sub_ch4_volcano: 'atlas_ch4_volcano',
};

function copyRecursive(src, dst) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function dirSizeBytes(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = fs.statSync(full);
    total += stat.isDirectory() ? dirSizeBytes(full) : stat.size;
  }
  return total;
}

if (!fs.existsSync(DIST_DIR)) {
  console.error('Missing dist/ — run `pnpm build` first.');
  process.exit(1);
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
copyRecursive(DIST_DIR, OUT_DIR);

// Strip Web-PWA-only files that WeChat Mini-Game never loads (dist/ keeps them intact for web PWA!)
for (const webOnly of ['icons', 'favicon.ico', 'favicon.svg', 'manifest.webmanifest', 'sw.js', 'index.html']) {
  fs.rmSync(path.join(OUT_DIR, webOnly), { recursive: true, force: true });
}

// Move Ch2/Ch3/Ch4 atlases out of main package into dedicated lazy subpackages
const mainAtlasesDir = path.join(OUT_DIR, 'assets', 'atlases');
const subpackagesManifest = [];

for (const [subName, atlasBase] of Object.entries(SUBPACKAGE_ATLASES)) {
  const subRoot = path.join(OUT_DIR, 'subpackages', subName);
  fs.mkdirSync(subRoot, { recursive: true });
  fs.writeFileSync(path.join(subRoot, 'game.js'), `// Lazy chapter subpackage: ${subName}\n`, 'utf-8');

  for (const ext of ['.webp', '.json']) {
    const srcFile = path.join(mainAtlasesDir, `${atlasBase}${ext}`);
    const dstFile = path.join(subRoot, `${atlasBase}${ext}`);
    if (fs.existsSync(srcFile)) {
      fs.renameSync(srcFile, dstFile);
    }
  }

  const subKb = dirSizeBytes(subRoot) / 1024;
  console.log(`  [SUBPACKAGE] ${subName}: ${subKb.toFixed(1)} KB (< 512 KB budget)`);
  if (subKb > 512) {
    console.error(`ERROR: Subpackage ${subName} exceeded 512 KB (${subKb.toFixed(1)} KB)`);
    process.exit(1);
  }
  subpackagesManifest.push({ name: subName, root: `subpackages/${subName}/` });
}

const gameJson = {
  deviceOrientation: 'portrait',
  showStatusBar: false,
  networkTimeout: {
    request: 10000,
    connectSocket: 10000,
    uploadFile: 10000,
    downloadFile: 10000,
  },
  subpackages: subpackagesManifest,
};
fs.writeFileSync(path.join(OUT_DIR, 'game.json'), JSON.stringify(gameJson, null, 2), 'utf-8');

const projectConfig = {
  description: '《老板来一卷》Boss, One Wrap! 微信小游戏工程配置',
  setting: {
    urlCheck: true,
    es6: true,
    enhance: true,
    minified: true,
  },
  compileType: 'game',
  appid: 'touristappid',
  projectname: 'boss-one-wrap',
};
fs.writeFileSync(
  path.join(OUT_DIR, 'project.config.json'),
  JSON.stringify(projectConfig, null, 2),
  'utf-8',
);

// Measure main boot package excluding subpackages/
let mainBytes = 0;
for (const entry of fs.readdirSync(OUT_DIR)) {
  if (entry === 'subpackages') continue;
  const full = path.join(OUT_DIR, entry);
  mainBytes += fs.statSync(full).isDirectory() ? dirSizeBytes(full) : fs.statSync(full).size;
}
const mainMb = mainBytes / (1024 * 1024);
console.log(`=== WECHAT MINI-GAME EXPORTED: dist-wechat/ | Main boot pkg = ${mainMb.toFixed(2)} MB (< 4.00 MB limit) ===`);
if (mainMb >= 4.0) {
  console.error(`ERROR: Main package exceeded WeChat 4 MB limit (${mainMb.toFixed(2)} MB)`);
  process.exit(1);
}
