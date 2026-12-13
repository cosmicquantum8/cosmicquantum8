import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp, { type Sharp } from 'sharp';
import { latLngToTileCoords } from '../src/utils/studioLogic';

export const CACHE_ROOT = path.resolve(process.cwd(), '.studio-cache');
export const FILES_CACHE_DIR = path.join(CACHE_ROOT, 'files');
export const CUTOUTS_CACHE_DIR = path.join(CACHE_ROOT, 'cutouts');
export const AUDIO_CACHE_DIR = path.join(CACHE_ROOT, 'audio');
export const RENDERS_CACHE_DIR = path.join(CACHE_ROOT, 'renders');

for (const dir of [
  CACHE_ROOT,
  FILES_CACHE_DIR,
  CUTOUTS_CACHE_DIR,
  AUDIO_CACHE_DIR,
  RENDERS_CACHE_DIR,
]) {
  fs.mkdirSync(dir, { recursive: true });
}

const ALLOWED_PROXY_HOSTS = new Set([
  'commons.wikimedia.org',
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'server.arcgisonline.com',
]);

export function isAllowedMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_PROXY_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export async function fetchAndCacheRemoteMedia(rawUrl: string): Promise<{
  filePath: string;
  contentType: string;
}> {
  if (!isAllowedMediaUrl(rawUrl)) {
    throw new Error('URL host not allowed for media proxy');
  }

  const hash = crypto.createHash('sha256').update(rawUrl).digest('hex').slice(0, 24);
  const metaPath = path.join(FILES_CACHE_DIR, `${hash}.json`);
  const dataPath = path.join(FILES_CACHE_DIR, `${hash}.bin`);

  if (fs.existsSync(metaPath) && fs.existsSync(dataPath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    return { filePath: dataPath, contentType: meta.contentType || 'image/jpeg' };
  }

  const res = await fetch(rawUrl, {
    headers: {
      'User-Agent': 'FinBioStudio/1.0 (https://github.com/finbio-studio; contact@finbiostudio.local)',
      Accept: 'image/*,video/*,*/*',
    },
  });

  if (!res.ok) {
    throw new Error(`Upstream media fetch failed: ${res.status}`);
  }

  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  fs.writeFileSync(dataPath, buffer);
  fs.writeFileSync(metaPath, JSON.stringify({ url: rawUrl, contentType }));

  return { filePath: dataPath, contentType };
}

export interface SubjectBounds {
  cx: number; // 0..1
  cy: number; // 0..1
  rx: number; // 0..0.6
  ry: number; // 0..0.7
}

/**
 * Generates a transparent PNG cutout of a portrait using edge-color distance
 * combined with an elliptical saliency prior (guided by Gemini Vision bounds when available).
 */
export async function createSubjectCutout(
  sourceUrl: string,
  cutoutId: string,
  bounds?: SubjectBounds,
  rimColor = '#F59E0B',
  featherPx = 3
): Promise<string> {
  const safeId = cutoutId.replace(/[^a-zA-Z0-9_-]/g, '');
  const outFile = path.join(CUTOUTS_CACHE_DIR, `${safeId}.png`);

  let inputBuffer: Buffer;
  try {
    const cached = await fetchAndCacheRemoteMedia(sourceUrl);
    inputBuffer = fs.readFileSync(cached.filePath);
  } catch {
    // Fallback clean editorial silhouette SVG if source download fails
    const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="900" viewBox="0 0 720 900">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#334155"/>
          <stop offset="100%" stop-color="#0F172A"/>
        </linearGradient>
      </defs>
      <circle cx="360" cy="280" r="145" fill="url(#g)" stroke="${rimColor}" stroke-width="6"/>
      <path d="M120 880 C130 560 220 480 360 480 C500 480 590 560 600 880 Z" fill="url(#g)" stroke="${rimColor}" stroke-width="6"/>
    </svg>`;
    await sharp(Buffer.from(fallbackSvg)).png().toFile(outFile);
    return outFile;
  }

  const targetW = 720;
  const targetH = 900;

  const { data, info } = await sharp(inputBuffer)
    .rotate()
    .resize(targetW, targetH, { fit: 'cover', position: 'attention' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const rgba = new Uint8Array(data);

  // Collect a representative palette of background colors along the outer edges
  const bgSamples: Array<[number, number, number]> = [];
  for (let x = 0; x < w; x += 12) {
    for (const y of [4, 16]) {
      const idx = (y * w + x) * 4;
      bgSamples.push([rgba[idx], rgba[idx + 1], rgba[idx + 2]]);
    }
  }
  for (let y = 0; y < Math.floor(h * 0.72); y += 16) {
    for (const x of [4, 14, w - 15, w - 5]) {
      const idx = (y * w + x) * 4;
      bgSamples.push([rgba[idx], rgba[idx + 1], rgba[idx + 2]]);
    }
  }

  const minBgColorDistance = (r: number, g: number, b: number) => {
    let minD = 9999;
    for (let i = 0; i < bgSamples.length; i++) {
      const [sr, sg, sb] = bgSamples[i];
      const dr = r - sr;
      const dg = g - sg;
      const db = b - sb;
      const d = dr * dr + dg * dg + db * db;
      if (d < minD) minD = d;
    }
    return Math.sqrt(minD);
  };

  const cx = (bounds?.cx ?? 0.5) * w;
  const cy = (bounds?.cy ?? 0.4) * h;
  const rx = (bounds?.rx ?? 0.28) * w;
  const ry = (bounds?.ry ?? 0.44) * h;

  const mask = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];

      // Head-and-shoulders anatomical silhouette prior
      const normY = y / h;
      const dynamicRx =
        normY < 0.48
          ? rx * 0.84
          : rx * (0.84 + Math.min(0.62, (normY - 0.48) * 1.65));
      const dx = (x - cx) / dynamicRx;
      const dy = (y - cy) / ry;
      const ellipDist = Math.sqrt(dx * dx + dy * dy);

      const bgDist = minBgColorDistance(r, g, b);

      let alpha = 1;
      if (ellipDist > 1.04) {
        alpha = 0;
      } else if (ellipDist > 0.72) {
        const geoFade = 1 - (ellipDist - 0.72) / 0.32;
        const colorKeep = Math.min(1, Math.max(0, (bgDist - 24) / 42));
        alpha = Math.max(0, Math.min(1, geoFade * 0.55 + colorKeep * 0.55 - 0.1));
      } else if (ellipDist > 0.5 && bgDist < 22) {
        alpha = Math.max(0.15, bgDist / 22);
      }

      // Soft bottom fade for clean lower-third anchoring
      if (y > h - 28) {
        alpha *= (h - y) / 28;
      }

      mask[y * w + x] = alpha;
    }
  }

  // Smooth alpha mask with separable box blur
  const radius = Math.max(1, Math.min(6, Math.round(featherPx)));
  const blurredMask = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let kx = -radius; kx <= radius; kx++) {
        const nx = x + kx;
        if (nx >= 0 && nx < w) {
          sum += mask[y * w + nx];
          count++;
        }
      }
      blurredMask[y * w + x] = sum / count;
    }
  }

  const finalAlpha = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let ky = -radius; ky <= radius; ky++) {
        const ny = y + ky;
        if (ny >= 0 && ny < h) {
          sum += blurredMask[ny * w + x];
          count++;
        }
      }
      const a = Math.max(0, Math.min(255, Math.round((sum / count) * 255)));
      rgba[(y * w + x) * 4 + 3] = a;
      finalAlpha[y * w + x] = a;
    }
  }

  const cutoutPng = await sharp(Buffer.from(rgba), {
    raw: { width: w, height: h, channels: 4 },
  })
    .png()
    .toBuffer();

  // Build an accurate alpha-only blurred rim aura (zero background rectangle!)
  const hex = rimColor.replace('#', '');
  const rr = parseInt(hex.slice(0, 2) || 'F5', 16);
  const gg = parseInt(hex.slice(2, 4) || '9E', 16);
  const bb = parseInt(hex.slice(4, 6) || '0B', 16);

  const { data: blurredAlphaBuf, info: blurInfo } = await sharp(
    Buffer.from(finalAlpha),
    {
      raw: { width: w, height: h, channels: 1 },
    }
  )
    .blur(7)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rimRgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = blurredAlphaBuf[i * blurInfo.channels];
    rimRgba[i * 4] = rr;
    rimRgba[i * 4 + 1] = gg;
    rimRgba[i * 4 + 2] = bb;
    rimRgba[i * 4 + 3] = Math.round(a * 0.72);
  }

  const tintedRim = await sharp(Buffer.from(rimRgba), {
    raw: { width: w, height: h, channels: 4 },
  })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: w,
      height: h,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: tintedRim, top: 0, left: 0 },
      { input: cutoutPng, top: 0, left: 0 },
    ])
    .png()
    .toFile(outFile);

  return outFile;
}

/**
 * Fetches a 3x3 Esri World Imagery satellite tile grid centered on (lat, lng, zoom)
 * and stitches it into a clean PNG with tactical coordinate reticle overlay.
 */
export async function generateSatelliteImage(
  lat: number,
  lng: number,
  zoom: number,
  label: string
): Promise<Buffer> {
  const safeZoom = Math.max(3, Math.min(16, Math.round(zoom)));
  const cacheKey = crypto
    .createHash('md5')
    .update(`${lat.toFixed(4)}_${lng.toFixed(4)}_${safeZoom}_${label}`)
    .digest('hex')
    .slice(0, 16);
  const cachePath = path.join(FILES_CACHE_DIR, `sat_${cacheKey}.jpg`);

  if (fs.existsSync(cachePath)) {
    return fs.readFileSync(cachePath);
  }

  const { tileX, tileY, maxTileIndex } = latLngToTileCoords(lat, lng, safeZoom);
  const tiles: { input: Buffer; left: number; top: number }[] = [];

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = Math.max(0, Math.min(maxTileIndex, tileX + dx));
      const ty = Math.max(0, Math.min(maxTileIndex, tileY + dy));
      const tileUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${safeZoom}/${ty}/${tx}`;
      try {
        const cached = await fetchAndCacheRemoteMedia(tileUrl);
        const buf = fs.readFileSync(cached.filePath);
        tiles.push({
          input: buf,
          left: (dx + 1) * 256,
          top: (dy + 1) * 256,
        });
      } catch {
        // Fallback tile if one fails
      }
    }
  }

  const size = 768;
  const hudSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs>
      <radialGradient id="vig" cx="50%" cy="50%" r="70%">
        <stop offset="55%" stop-color="#000000" stop-opacity="0"/>
        <stop offset="100%" stop-color="#05080F" stop-opacity="0.72"/>
      </radialGradient>
    </defs>
    <rect width="${size}" height="${size}" fill="url(#vig)"/>
    <g stroke="#F59E0B" stroke-opacity="0.45" stroke-width="1">
      <line x1="0" y1="384" x2="768" y2="384" stroke-dasharray="6 8"/>
      <line x1="384" y1="0" x2="384" y2="768" stroke-dasharray="6 8"/>
    </g>
    <circle cx="384" cy="384" r="64" fill="none" stroke="#F59E0B" stroke-width="2" stroke-opacity="0.85"/>
    <circle cx="384" cy="384" r="14" fill="#F59E0B" fill-opacity="0.28" stroke="#F59E0B" stroke-width="2.5"/>
    <circle cx="384" cy="384" r="4" fill="#FFFFFF"/>
    <rect x="264" y="462" width="240" height="36" rx="6" fill="#0B0D11" fill-opacity="0.86" stroke="#F59E0B" stroke-opacity="0.6" stroke-width="1"/>
    <text x="384" y="485" font-family="Noto Sans Thai, sans-serif" font-size="15" font-weight="700" fill="#F8FAFC" text-anchor="middle">${escapeXml(
      label.slice(0, 28)
    )}</text>
    <text x="384" y="518" font-family="monospace" font-size="12" fill="#FBBF24" text-anchor="middle">${lat.toFixed(
      4
    )}° N, ${lng.toFixed(4)}° E · Z${safeZoom}</text>
  </svg>`;

  let baseCanvas: Sharp;
  if (tiles.length >= 4) {
    baseCanvas = sharp({
      create: {
        width: size,
        height: size,
        channels: 3,
        background: { r: 12, g: 22, b: 36 },
      },
    }).composite([
      ...tiles,
      { input: Buffer.from(hudSvg), top: 0, left: 0 },
    ]);
  } else {
    // Rich vector topographic fallback
    const topoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
      <rect width="${size}" height="${size}" fill="#0B1622"/>
      <circle cx="384" cy="384" r="240" fill="none" stroke="#1E3A5F" stroke-width="1.5"/>
      <circle cx="384" cy="384" r="160" fill="none" stroke="#1E3A5F" stroke-width="1.5"/>
    </svg>`;
    baseCanvas = sharp(Buffer.from(topoSvg)).composite([
      { input: Buffer.from(hudSvg), top: 0, left: 0 },
    ]);
  }

  const outBuf = await baseCanvas.jpeg({ quality: 90 }).toBuffer();
  fs.writeFileSync(cachePath, outBuf);
  return outBuf;
}

export function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
