#!/usr/bin/env python3
"""Generate Stop-Motion Wool & Clay Favicon, Apple Touch Icon, PWA Icons (any + maskable),
content-hashed manifest.webmanifest, and auto-updating sw.js for 《老板来一卷》.
"""
import hashlib
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
CRAFT_SHEET = ROOT / "assets" / "craft" / "craft_sprites.webp"
CRAFT_JSON = ROOT / "assets" / "craft" / "craft_sprites.json"
PUBLIC_DIR = ROOT / "public"
ICONS_DIR = PUBLIC_DIR / "icons"


def load_sprite(sheet: Image.Image, frames: dict, name: str) -> Image.Image:
    f = frames[name]["frame"]
    return sheet.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"])).convert("RGBA")


def draw_dashed_rounded_rect(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    radius: int,
    color: tuple[int, int, int, int],
    width: int = 6,
    dash: int = 18,
    gap: int = 12,
) -> None:
    x0, y0, x1, y1 = box
    # Top & bottom straight segments
    for y in (y0, y1):
        x = x0 + radius
        while x < x1 - radius:
            draw.line([(x, y), (min(x + dash, x1 - radius), y)], fill=color, width=width)
            x += dash + gap
    # Left & right straight segments
    for x in (x0, x1):
        y = y0 + radius
        while y < y1 - radius:
            draw.line([(x, y), (x, min(y + dash, y1 - radius))], fill=color, width=width)
            y += dash + gap
    # Subtle corner arcs
    d = radius * 2
    draw.arc([x0, y0, x0 + d, y0 + d], 180, 270, fill=color, width=width)
    draw.arc([x1 - d, y0, x1, y0 + d], 270, 360, fill=color, width=width)
    draw.arc([x0, y1 - d, x0 + d, y1], 90, 180, fill=color, width=width)
    draw.arc([x1 - d, y1 - d, x1, y1], 0, 90, fill=color, width=width)


def build_master_icon(size: int = 512, maskable: bool = False) -> Image.Image:
    sheet = Image.open(CRAFT_SHEET).convert("RGBA")
    frames = json.loads(CRAFT_JSON.read_text(encoding="utf-8"))["frames"]

    # Rich matte roasted-walnut background with warm terracotta-linen central medallion
    canvas = Image.new("RGBA", (size, size), (35, 23, 16, 255))
    draw = ImageDraw.Draw(canvas)

    # Soft radial warmth vignette (hand-painted craft backdrop, zero plastic shine)
    cx, cy = size // 2, size // 2
    for step in range(28, 0, -1):
        t = step / 28.0
        r_rad = int(size * 0.54 * t)
        col = (
            int(35 + (92 - 35) * (1 - t)),
            int(23 + (52 - 23) * (1 - t)),
            int(16 + (31 - 16) * (1 - t)),
            255,
        )
        draw.ellipse([cx - r_rad, cy - r_rad, cx + r_rad, cy + r_rad], fill=col)

    # Outer terracotta & kraft frame (inset further on maskable icon so 80% safe circle keeps everything intact!)
    pad = int(size * (0.11 if maskable else 0.045))
    rad = int(size * (0.20 if not maskable else 0.16))
    # Subtle outer kraft rim
    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=rad,
        fill=(186, 90, 60, 255),
        outline=(201, 174, 132, 255),
        width=max(4, size // 42),
    )

    # Inner stitched warm cream-linen patch
    inner_pad = pad + int(size * 0.055)
    inner_rad = max(12, rad - int(size * 0.04))
    draw.rounded_rectangle(
        [inner_pad, inner_pad, size - inner_pad, size - inner_pad],
        radius=inner_rad,
        fill=(242, 231, 210, 255),
        outline=(143, 63, 38, 255),
        width=max(3, size // 96),
    )

    # Crimson striped bazaar awning header cleanly clipped inside the inner rounded linen card!
    awning_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    adraw = ImageDraw.Draw(awning_layer)
    stripe_h = int(size * (0.115 if not maskable else 0.095))
    stripe_y0 = inner_pad
    stripe_x0 = inner_pad
    stripe_x1 = size - inner_pad
    stripe_count = 7
    sw = (stripe_x1 - stripe_x0) / stripe_count
    for i in range(stripe_count):
        sx0 = int(stripe_x0 + i * sw)
        sx1 = int(stripe_x0 + (i + 1) * sw) + 1
        scol = (168, 77, 58, 255) if i % 2 == 0 else (246, 236, 218, 255)
        adraw.rectangle([sx0, stripe_y0, sx1, stripe_y0 + stripe_h - int(size * 0.025)], fill=scol)
        # Scalloped awning valance drops
        adraw.ellipse(
            [sx0, stripe_y0 + stripe_h - int(size * 0.052), sx1, stripe_y0 + stripe_h],
            fill=scol,
        )
    inner_mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(inner_mask).rounded_rectangle(
        [inner_pad + 2, inner_pad + 2, size - inner_pad - 2, size - inner_pad - 2],
        radius=max(10, inner_rad - 2),
        fill=255,
    )
    canvas.paste(awning_layer, (0, 0), Image.composite(awning_layer.split()[3], Image.new("L", (size, size), 0), inner_mask))

    # Re-stroke inner border cleanly over awning edges
    draw.rounded_rectangle(
        [inner_pad, inner_pad, size - inner_pad, size - inner_pad],
        radius=inner_rad,
        outline=(143, 63, 38, 255),
        width=max(3, size // 96),
    )

    # Hand-stitched dashed thread around inner linen card
    stitch_pad = inner_pad + int(size * 0.03)
    draw_dashed_rounded_rect(
        draw,
        (stitch_pad, stitch_pad + stripe_h // 2, size - stitch_pad, size - stitch_pad),
        max(10, inner_rad - 10),
        (168, 77, 58, 185),
        width=max(2, size // 115),
        dash=max(8, size // 28),
        gap=max(6, size // 40),
    )

    # Real stop-motion clay Shawarma Wrap (hero focal silhouette) + smiling Wool Chef!
    wrap_sp = load_sprite(sheet, frames, "food_wrap_sleeved")
    chef_sp = load_sprite(sheet, frames, "char_chef_main")
    star_sp = load_sprite(sheet, frames, "ui_star_lit")

    scale = 0.80 if maskable else 0.98

    # Soft walnut contact shadow beneath centerpiece
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow)
    sdraw.ellipse(
        [
            int(cx - size * 0.30 * scale),
            int(cy + size * 0.21 * scale),
            int(cx + size * 0.30 * scale),
            int(cy + size * 0.31 * scale),
        ],
        fill=(38, 22, 12, 95),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=max(3, size // 48)))
    canvas.alpha_composite(shadow)

    # Place smiling wool chef on the left-center
    chef_h = int(size * 0.54 * scale)
    chef_w = int(chef_h * chef_sp.width / chef_sp.height)
    chef_resized = chef_sp.resize((chef_w, chef_h), Image.Resampling.LANCZOS)
    chef_x = int(cx - chef_w * 0.95)
    chef_y = int(cy - chef_h * 0.44 + size * 0.04)
    canvas.alpha_composite(chef_resized, (chef_x, chef_y))

    # Place hero tilted golden sleeved shawarma wrap right-of-center!
    wrap_h = int(size * 0.62 * scale)
    wrap_w = int(wrap_h * wrap_sp.width / wrap_sp.height)
    wrap_resized = wrap_sp.resize((wrap_w, wrap_h), Image.Resampling.LANCZOS).rotate(
        -12, resample=Image.Resampling.BICUBIC, expand=True
    )
    wrap_x = int(cx - wrap_resized.width * 0.24)
    wrap_y = int(cy - wrap_resized.height * 0.49 + size * 0.04)
    canvas.alpha_composite(wrap_resized, (wrap_x, wrap_y))

    # Plump wool gold star badge perched top-right
    star_s = int(size * 0.17 * scale)
    star_resized = star_sp.resize((star_s, star_s), Image.Resampling.LANCZOS)
    canvas.alpha_composite(
        star_resized,
        (int(cx + size * 0.19 * scale), int(cy - size * 0.28 * scale)),
    )

    # Antique brass corner brads on non-maskable plaque
    if not maskable:
        brad_r = max(4, size // 52)
        for bx, by in [
            (pad + int(size * 0.06), size - pad - int(size * 0.06)),
            (size - pad - int(size * 0.06), size - pad - int(size * 0.06)),
        ]:
            draw.ellipse(
                [bx - brad_r, by - brad_r, bx + brad_r, by + brad_r],
                fill=(196, 158, 86, 255),
                outline=(92, 72, 36, 255),
                width=max(2, size // 160),
            )

    return canvas


def write_svg_favicon(path: Path) -> None:
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <radialGradient id="bg" cx="50%" cy="45%" r="60%">
      <stop offset="0%" stop-color="#5c341f"/>
      <stop offset="100%" stop-color="#231710"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#bg)"/>
  <rect x="7" y="7" width="114" height="114" rx="23" fill="#ba5a3c" stroke="#c9ae84" stroke-width="3.5"/>
  <rect x="15" y="15" width="98" height="98" rx="18" fill="#f2e7d2" stroke="#8f3f26" stroke-width="2"/>
  <rect x="19" y="19" width="90" height="90" rx="14" fill="none" stroke="#a84d3a" stroke-width="2" stroke-dasharray="6 4"/>
  <!-- Red & Cream Awning Strip -->
  <g clip-path="inset(0 round 6px)">
    <rect x="22" y="21" width="14" height="12" rx="4" fill="#a84d3a"/>
    <rect x="36" y="21" width="14" height="12" rx="4" fill="#f7eedd"/>
    <rect x="50" y="21" width="14" height="12" rx="4" fill="#a84d3a"/>
    <rect x="64" y="21" width="14" height="12" rx="4" fill="#f7eedd"/>
    <rect x="78" y="21" width="14" height="12" rx="4" fill="#a84d3a"/>
    <rect x="92" y="21" width="14" height="12" rx="4" fill="#f7eedd"/>
  </g>
  <!-- Tilted Stop-Motion Sleeved Shawarma Wrap -->
  <g transform="translate(65 73) rotate(-14)">
    <ellipse cx="0" cy="30" rx="28" ry="8" fill="#3b2416" opacity="0.22"/>
    <!-- Roasted Flatbread Top -->
    <ellipse cx="0" cy="-21" rx="19" ry="12" fill="#e6b775" stroke="#6b3e1f" stroke-width="3"/>
    <!-- Juicy Meat & Pickles peeking out -->
    <circle cx="-8" cy="-22" r="5" fill="#7c381a"/>
    <circle cx="4" cy="-24" r="5.5" fill="#8f4321"/>
    <circle cx="10" cy="-19" r="4" fill="#5d7a4f"/>
    <circle cx="-1" cy="-18" r="3.5" fill="#f4e6c2"/>
    <!-- Crispy Grilled Body -->
    <path d="M-19 -20 L-16 24 Q0 32 16 24 L19 -20 Z" fill="#d9a15c" stroke="#6b3e1f" stroke-width="3"/>
    <!-- Red-and-White Paper Sleeve -->
    <path d="M-17 0 L-15 24 Q0 31 15 24 L17 0 Q0 6 -17 0 Z" fill="#f7f1e3" stroke="#6b3e1f" stroke-width="2.5"/>
    <path d="M-16 8 Q0 14 16 8 L15 16 Q0 22 -15 16 Z" fill="#c04731"/>
  </g>
  <!-- Plump Felt Gold Star -->
  <path d="M98 37 L101 44 L109 45 L103 50 L105 58 L98 54 L91 58 L93 50 L87 45 L95 44 Z" fill="#eab308" stroke="#7c4a12" stroke-width="2" stroke-linejoin="round"/>
</svg>
"""
    path.write_text(svg.strip() + "\n", encoding="utf-8")


def main() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)

    master_any = build_master_icon(512, maskable=False)
    master_maskable = build_master_icon(512, maskable=True)

    icon_512 = ICONS_DIR / "icon-512.png"
    icon_192 = ICONS_DIR / "icon-192.png"
    mask_512 = ICONS_DIR / "icon-maskable-512.png"
    mask_192 = ICONS_DIR / "icon-maskable-192.png"
    apple_180 = ICONS_DIR / "apple-touch-icon.png"
    fav_32 = ICONS_DIR / "favicon-32x32.png"
    fav_ico = PUBLIC_DIR / "favicon.ico"
    fav_svg = PUBLIC_DIR / "favicon.svg"

    master_any.save(icon_512, format="PNG", optimize=True)
    master_any.resize((192, 192), Image.Resampling.LANCZOS).save(icon_192, format="PNG", optimize=True)
    master_any.resize((180, 180), Image.Resampling.LANCZOS).save(apple_180, format="PNG", optimize=True)
    master_any.resize((32, 32), Image.Resampling.LANCZOS).save(fav_32, format="PNG", optimize=True)
    master_maskable.save(mask_512, format="PNG", optimize=True)
    master_maskable.resize((192, 192), Image.Resampling.LANCZOS).save(mask_192, format="PNG", optimize=True)
    master_any.save(fav_ico, format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])
    write_svg_favicon(fav_svg)

    # Compute deterministic content hash across all generated icons so PWA clients auto-detect icon changes!
    hasher = hashlib.sha256()
    for p in (icon_512, mask_512, apple_180, fav_svg):
        hasher.update(p.read_bytes())
    icon_ver = hasher.hexdigest()[:8]

    manifest = {
        "id": "/",
        "name": "老板来一卷 · Boss, One Wrap!",
        "short_name": "老板来一卷",
        "description": "毛毡手作微缩沙威玛与胡闹厨房双核烹饪小游戏",
        "start_url": "/?source=pwa",
        "scope": "/",
        "display": "standalone",
        "orientation": "portrait",
        "background_color": "#231710",
        "theme_color": "#231710",
        "lang": "zh-CN",
        "icons": [
            {
                "src": f"/icons/icon-192.png?v={icon_ver}",
                "sizes": "192x192",
                "type": "image/png",
                "purpose": "any",
            },
            {
                "src": f"/icons/icon-512.png?v={icon_ver}",
                "sizes": "512x512",
                "type": "image/png",
                "purpose": "any",
            },
            {
                "src": f"/icons/icon-maskable-192.png?v={icon_ver}",
                "sizes": "192x192",
                "type": "image/png",
                "purpose": "maskable",
            },
            {
                "src": f"/icons/icon-maskable-512.png?v={icon_ver}",
                "sizes": "512x512",
                "type": "image/png",
                "purpose": "maskable",
            },
        ],
    }
    (PUBLIC_DIR / "manifest.webmanifest").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    sw_js = f"""// Auto-updating Service Worker for 《老板来一卷》 (Icon/Shell Version: {icon_ver})
const CACHE_NAME = 'boss-one-wrap-pwa-{icon_ver}';
const CORE_ICONS = [
  '/favicon.svg?v={icon_ver}',
  '/favicon.ico?v={icon_ver}',
  '/icons/apple-touch-icon.png?v={icon_ver}',
  '/icons/icon-192.png?v={icon_ver}',
  '/icons/icon-512.png?v={icon_ver}',
];

self.addEventListener('install', (event) => {{
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ICONS)).catch(() => undefined)
  );
}});

self.addEventListener('activate', (event) => {{
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('boss-one-wrap-pwa-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
}});

self.addEventListener('fetch', (event) => {{
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API calls, manifest, or service worker — always fetch fresh so PWA icons & scores stay current!
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/sw.js'
  ) {{
    event.respondWith(fetch(req, {{ cache: 'no-store' }}));
    return;
  }}

  // Network-first for HTML navigation so updated index.html / favicon links take effect immediately
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {{
    event.respondWith(
      fetch(req)
        .then((res) => {{
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => undefined);
          return res;
        }})
        .catch(() => caches.match(req))
    );
    return;
  }}

  // Stale-while-revalidate for versioned icons and static bundles
  if (url.pathname.startsWith('/icons/') || url.pathname.startsWith('/assets/')) {{
    event.respondWith(
      caches.match(req).then((cached) => {{
        const networkPromise = fetch(req)
          .then((res) => {{
            if (res && res.ok) {{
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => undefined);
            }}
            return res;
          }})
          .catch(() => cached);
        return cached || networkPromise;
      }})
    );
  }}
}});
"""
    (PUBLIC_DIR / "sw.js").write_text(sw_js, encoding="utf-8")

    # Also keep index.html icon ?v= query strings synchronized automatically!
    index_html = ROOT / "index.html"
    if index_html.exists():
        import re
        html_src = index_html.read_text(encoding="utf-8")
        html_updated = re.sub(r"\?v=[0-9a-f]{8}", f"?v={icon_ver}", html_src)
        if html_updated != html_src:
            index_html.write_text(html_updated, encoding="utf-8")

    print(f"Generated PWA favicon & icons (hash={icon_ver}) in {PUBLIC_DIR}")


if __name__ == "__main__":
    main()
