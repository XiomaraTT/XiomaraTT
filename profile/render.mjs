import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const CONFIG_PATH = resolve(ROOT, 'profile/config.json');
const DATA_PATH = resolve(ROOT, 'profile/data/github.json');
const CARDS_DIR = resolve(ROOT, 'profile/cards');
const README_PATH = resolve(ROOT, 'README.md');

const FONT_REGULAR_PATH = resolve(
  ROOT,
  'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'
);
const FONT_BOLD_PATH = resolve(
  ROOT,
  'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2'
);

// Build lookup map from simple-icons slug -> icon object
const SIMPLE_ICONS_BY_SLUG = new Map();
for (const icon of Object.values(simpleIcons)) {
  if (icon && typeof icon === 'object' && icon.slug && icon.path) {
    SIMPLE_ICONS_BY_SLUG.set(icon.slug.toLowerCase(), icon);
  }
}

// Minimalist 24x24 stroke/line icon fallbacks when simple-icons does not have a logo
const FALLBACK_LINE_ICONS = {
  linkedin:
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="none" stroke="currentColor" stroke-width="1.9"/>' +
    '<line x1="8" y1="10.5" x2="8" y2="16.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
    '<circle cx="8" cy="7.5" r="1.1" fill="currentColor"/>' +
    '<path d="M12 16.5v-3.5a2.2 2.2 0 0 1 4.4 0v3.5M12 10.5v6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  mail:
    '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/>' +
    '<path d="M3.5 6.5L12 13l8.5-6.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  default:
    '<rect x="3" y="4" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/>' +
    '<path d="M8.5 10l-2.5 2 2.5 2M15.5 10l2.5 2-2.5 2M13 8.5l-2 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
};

// 5x7 Pixel Font (A-Z, 0-9, -, _, ., space)
const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

const LANG_PALETTES = {
  light: ['#084145', '#10676C', '#249FA6', '#56C4CA', '#2563EB', '#9AD8DC'],
  dark: ['#34D1D9', '#1CA1A8', '#10676C', '#5EEAD4', '#38BDF8', '#99F6E4'],
};

const PROJECT_LANG_COLORS = {
  JavaScript: { light: '#C79200', dark: '#F1E05A' },
  TypeScript: { light: '#2563EB', dark: '#60A5FA' },
  Go: { light: '#0284C7', dark: '#38BDF8' },
  Python: { light: '#2E7D32', dark: '#4ADE80' },
  Rust: { light: '#C2410C', dark: '#FB923C' },
  Java: { light: '#B45309', dark: '#F59E0B' },
  'Jupyter Notebook': { light: '#C2410C', dark: '#FB923C' },
  Dart: { light: '#0369A1', dark: '#38BDF8' },
  CSS: { light: '#7C3AED', dark: '#A78BFA' },
  HTML: { light: '#DC2626', dark: '#F87171' },
};

const MONTHS_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function seededRandom(seed) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shortHash(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 7);
}

function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text).trim().split(/\s+/);
  const lines = [];
  let current = '';
  let truncated = false;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      if (current) lines.push(current);
      current = word;
    } else {
      truncated = true;
      break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (truncated && lines.length > 0) {
    let last = lines[lines.length - 1];
    if (last.length > maxChars - 3) {
      last = last.slice(0, maxChars - 3).trimEnd();
    }
    lines[lines.length - 1] = `${last}...`;
  }
  return lines;
}

function formatDateEs(isoDate) {
  if (!isoDate) return '-';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${String(d).padStart(2, '0')} ${MONTHS_ES[m - 1]}`;
}

function formatDateRangeEs(start, end) {
  if (!start || !end) return 'Sin racha';
  if (start === end) return formatDateEs(start);
  const [sy] = start.split('-');
  const [ey] = end.split('-');
  if (sy !== ey) {
    return `${formatDateEs(start)} ${sy} - ${formatDateEs(end)} ${ey}`;
  }
  return `${formatDateEs(start)} - ${formatDateEs(end)}`;
}

function formatNumber(n) {
  return new Intl.NumberFormat('es-ES').format(Math.round(n));
}

function renderIconSvg(slug, x, y, size, color) {
  const key = String(slug || '').toLowerCase();
  const si = SIMPLE_ICONS_BY_SLUG.get(key);
  const scale = (size / 24).toFixed(4);
  if (si) {
    return `<g transform="translate(${x}, ${y}) scale(${scale})"><path d="${si.path}" fill="${color}"/></g>`;
  }
  const fallback = FALLBACK_LINE_ICONS[key] ?? FALLBACK_LINE_ICONS.default;
  return `<g transform="translate(${x}, ${y}) scale(${scale})" style="color:${color}">${fallback}</g>`;
}

// Extract unique characters present in SVG <text>/<tspan> nodes for tight font subsetting
function extractUsedChars(svgBody) {
  const chars = new Set([' ']);
  const textRegex = /<(?:text|tspan)\b[^>]*>([\s\S]*?)<\/(?:text|tspan)>/g;
  // Strip nested tags inside text blocks and unescape entities
  let match;
  while ((match = textRegex.exec(svgBody)) !== null) {
    const raw = match[1]
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
    for (const ch of raw) {
      chars.add(ch);
    }
  }
  return [...chars].sort().join('');
}

let fontRegularBuf;
let fontBoldBuf;

async function buildFontFaceCss(chars, includeBold = true) {
  const subsetReg = await subsetFont(fontRegularBuf, chars, { targetFormat: 'woff2' });
  let css =
    `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;src:url('data:font/woff2;base64,${subsetReg.toString('base64')}') format('woff2');}`;
  if (includeBold) {
    const subsetBold = await subsetFont(fontBoldBuf, chars, { targetFormat: 'woff2' });
    css +=
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;src:url('data:font/woff2;base64,${subsetBold.toString('base64')}') format('woff2');}`;
  }
  return css;
}

async function wrapSvg({ width, height, title, desc, css, body, includeBold = true }) {
  const chars = extractUsedChars(body);
  const fontCss = await buildFontFaceCss(chars, includeBold);
  const baseCss =
    `text{font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;}` +
    `@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;}}`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">` +
    `<title>${esc(title)}</title>` +
    `<desc>${esc(desc)}</desc>` +
    `<style>${fontCss}${baseCss}${css}</style>` +
    body +
    `</svg>\n`
  );
}

function cardFrame(width, height, theme) {
  return (
    `<rect x="0.6" y="0.6" width="${width - 1.2}" height="${height - 1.2}" rx="14" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>`
  );
}

function sampleBadge(x, y, theme) {
  const w = 136;
  const h = 24;
  return (
    `<g transform="translate(${x - w}, ${y})">` +
    `<rect x="0" y="0" width="${w}" height="${h}" rx="6" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
    `<rect x="8" y="8" width="8" height="8" rx="2" fill="${theme.accent}"/>` +
    `<text x="22" y="16" font-size="11" font-weight="700" fill="${theme.muted}">Datos de muestra</text>` +
    `</g>`
  );
}

// ============================================================================
// PORTRAIT PROCESSING (40x40 grid of 7 shades, plain background = empty square)
// ============================================================================
async function loadPortraitGrid(config) {
  const SIZE = 40;
  const avatarRel = config.avatar?.path || 'profile/avatar.png';
  const avatarPath = resolve(ROOT, avatarRel);
  const bgThreshold = config.avatar?.bgThreshold ?? 28;
  const contrastBoost = config.avatar?.contrast ?? 1.18;

  if (!existsSync(avatarPath)) {
    // Graceful geometric fallback if user hasn't placed an avatar yet
    const grid = [];
    for (let y = 0; y < SIZE; y++) {
      const row = [];
      for (let x = 0; x < SIZE; x++) {
        const dx = (x - 19.5) / 11;
        const dy = (y - 16.5) / 13.5;
        const head = dx * dx + dy * dy;
        const body = Math.abs(x - 19.5) < 16 && y > 30 && ((x - 19.5) / 16) ** 2 + ((y - 42) / 13) ** 2 < 1;
        if (head < 1 || body) {
          const val = Math.max(0.08, Math.min(0.95, 0.72 - Math.abs(dx) * 0.25 - (y > 30 ? 0.35 : 0)));
          row.push({ isBg: false, lum: val });
        } else {
          row.push({ isBg: true, lum: 1 });
        }
      }
      grid.push(row);
    }
    return grid;
  }

  const fitMode = config.avatar?.fit || 'face';
  const avatarMode = config.avatar?.mode || 'photo';

  let data;
  if (fitMode === 'contain') {
    const res = await sharp(avatarPath)
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .resize(SIZE - 2, SIZE - 2, {
        fit: 'contain',
        background: { r: 255, g: 255, b: 255 },
        kernel: sharp.kernel.lanczos3,
      })
      .extend({
        top: 1,
        bottom: 1,
        left: 1,
        right: 1,
        background: { r: 255, g: 255, b: 255 },
      })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    data = res.data;
  } else {
    // Crop closely onto the face
    const img = sharp(avatarPath);
    const meta = await img.metadata();
    const minDim = Math.min(meta.width || 512, meta.height || 512);
    const cropSize = Math.round(minDim * 0.84);
    const left = Math.max(0, Math.round(((meta.width || minDim) - cropSize) / 2));
    const top = Math.max(0, Math.round(((meta.height || minDim) - cropSize) * 0.22));

    const res = await sharp(avatarPath)
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .extract({ left, top, width: cropSize, height: cropSize })
      .resize(SIZE, SIZE, { fit: 'cover', kernel: sharp.kernel.lanczos3 })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    data = res.data;
  }

  // Estimate plain background RGB from the top corners
  const cornerCoords = [
    [0, 0],
    [1, 0],
    [0, 1],
    [SIZE - 1, 0],
    [SIZE - 2, 0],
    [SIZE - 1, 1],
  ];
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * SIZE + cx) * 3;
    bgR += data[idx];
    bgG += data[idx + 1];
    bgB += data[idx + 2];
  }
  bgR /= cornerCoords.length;
  bgG /= cornerCoords.length;
  bgB /= cornerCoords.length;

  const isBg = new Uint8Array(SIZE * SIZE);
  const visited = new Uint8Array(SIZE * SIZE);
  const queue = [];

  function colorDist(pos) {
    const idx = pos * 3;
    const dr = data[idx] - bgR;
    const dg = data[idx + 1] - bgG;
    const db = data[idx + 2] - bgB;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  // Seed BFS flood-fill from image border pixels matching the plain background
  for (let x = 0; x < SIZE; x++) {
    for (const y of [0, SIZE - 1]) {
      const pos = y * SIZE + x;
      if (!visited[pos] && colorDist(pos) <= bgThreshold) {
        visited[pos] = 1;
        isBg[pos] = 1;
        queue.push(pos);
      }
    }
  }
  for (let y = 0; y < SIZE; y++) {
    for (const x of [0, SIZE - 1]) {
      const pos = y * SIZE + x;
      if (!visited[pos] && colorDist(pos) <= bgThreshold) {
        visited[pos] = 1;
        isBg[pos] = 1;
        queue.push(pos);
      }
    }
  }

  const dirs = [1, -1, SIZE, -SIZE];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    const cx = cur % SIZE;
    const cy = (cur - cx) / SIZE;
    for (const d of dirs) {
      const next = cur + d;
      if (next < 0 || next >= SIZE * SIZE) continue;
      const nx = next % SIZE;
      const ny = (next - nx) / SIZE;
      if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
      if (visited[next]) continue;
      if (colorDist(next) <= bgThreshold * 1.15) {
        visited[next] = 1;
        isBg[next] = 1;
        queue.push(next);
      }
    }
  }

  // Compute foreground luminance and defringe 1px anti-aliased edge halos against plain light/dark bg
  const bgLum = (0.299 * bgR + 0.587 * bgG + 0.114 * bgB) / 255;
  const rawLums = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const idx = i * 3;
    rawLums[i] = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
  }

  const cleanLums = new Float32Array(rawLums);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const pos = y * SIZE + x;
      if (isBg[pos]) continue;
      let touchesBg = false;
      let innerSum = 0;
      let innerCount = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) continue;
        const npos = ny * SIZE + nx;
        if (isBg[npos]) {
          touchesBg = true;
        } else {
          innerSum += rawLums[npos];
          innerCount++;
        }
      }
      // If boundary pixel blends strongly toward background luminance, pull toward interior neighbor
      if (touchesBg && innerCount > 0) {
        const innerAvg = innerSum / innerCount;
        if (Math.abs(rawLums[pos] - bgLum) < Math.abs(innerAvg - bgLum) * 0.75) {
          cleanLums[pos] = innerAvg * 0.8 + rawLums[pos] * 0.2;
        }
      }
    }
  }

  const fgLums = [];
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (!isBg[i]) fgLums.push(cleanLums[i]);
  }

  fgLums.sort((a, b) => a - b);
  const lo = fgLums[Math.floor(fgLums.length * 0.03)] ?? 0.05;
  const hi = fgLums[Math.floor(fgLums.length * 0.97)] ?? 0.95;
  const span = Math.max(0.15, hi - lo);

  const grid = [];
  for (let y = 0; y < SIZE; y++) {
    const row = [];
    for (let x = 0; x < SIZE; x++) {
      const pos = y * SIZE + x;
      if (isBg[pos]) {
        row.push({ isBg: true, lum: 1 });
      } else if (avatarMode === 'silhouette') {
        row.push({ isBg: false, lum: rawLums[pos] });
      } else {
        let norm = (cleanLums[pos] - lo) / span;
        norm = (norm - 0.5) * contrastBoost + 0.5;
        norm = Math.max(0, Math.min(1, norm));
        row.push({ isBg: false, lum: norm });
      }
    }
    grid.push(row);
  }
  return grid;
}

// Map normalized luminance (0=darkest, 1=brightest) to shade index 1..6 (0=empty bg)
function portraitShadeIndex(cell, mode, avatarMode = 'photo') {
  if (cell.isBg) return 0;
  if (avatarMode === 'silhouette') {
    const ink = 1 - cell.lum;
    if (ink < 0.16) return 0;
    if (mode === 'light') {
      return Math.min(6, Math.max(2, Math.round(1 + ink * 5)));
    }
    // Dark mode: dark silhouette ink renders as vivid glowing GitHub green (shades 2..5)
    return Math.min(5, Math.max(2, Math.round(1.5 + ink * 3.8)));
  }
  // Photo mode: light mode maps dark->6, bright->1; dark mode maps dark->1, bright->6
  const bucket = Math.min(5, Math.max(0, Math.floor(cell.lum * 6)));
  return mode === 'light' ? 6 - bucket : 1 + bucket;
}

// ============================================================================
// SAMPLE GITHUB DATA (used only when profile/data/github.json is absent)
// ============================================================================
function buildSampleData(config) {
  const rand = seededRandom(`sample-v1:${config.username}`);
  const totalDays = 53 * 7;
  // Use a deterministic reference end date so git diffs don't churn unnecessarily
  const endDate = new Date('2026-12-27T00:00:00Z');
  const startDate = new Date(endDate);
  startDate.setUTCDate(endDate.getUTCDate() - (totalDays - 1));

  // Align start to Sunday (weekday 0)
  const offsetToSun = startDate.getUTCDay();
  startDate.setUTCDate(startDate.getUTCDate() - offsetToSun);

  const days = [];
  // Embed a crisp 21-day longest streak around week 33..36, and a 9-day current streak at the end
  const longestStreakStartIdx = 33 * 7 + 2;
  const longestStreakLen = 21;
  const currentStreakLen = 9;

  for (let i = 0; i < totalDays; i++) {
    const d = new Date(startDate);
    d.setUTCDate(startDate.getUTCDate() + i);
    const iso = d.toISOString().slice(0, 10);
    const weekday = d.getUTCDay();

    let count = 0;
    if (i >= longestStreakStartIdx && i < longestStreakStartIdx + longestStreakLen) {
      count = 3 + Math.floor(rand() * 8);
    } else if (i >= totalDays - currentStreakLen) {
      count = 2 + Math.floor(rand() * 6);
    } else if (
      i === longestStreakStartIdx - 1 ||
      i === longestStreakStartIdx + longestStreakLen ||
      i === totalDays - currentStreakLen - 1
    ) {
      count = 0;
    } else {
      const r = rand();
      const weekdayBias = weekday === 0 || weekday === 6 ? 0.45 : 0.72;
      if (r < weekdayBias) {
        if (r < 0.28) count = 1 + Math.floor(rand() * 2);
        else if (r < 0.5) count = 3 + Math.floor(rand() * 3);
        else if (r < 0.65) count = 6 + Math.floor(rand() * 4);
        else count = 9 + Math.floor(rand() * 5);
      }
    }
    days.push({ date: iso, contributionCount: count, weekday });
  }

  const weeks = [];
  for (let w = 0; w < 53; w++) {
    weeks.push(days.slice(w * 7, w * 7 + 7));
  }

  // Recompute exact streaks & total from generated days
  let totalContributions = 0;
  let longest = 0;
  let longestStart = null;
  let longestEnd = null;
  let run = 0;
  let runStart = null;
  for (const day of days) {
    totalContributions += day.contributionCount;
    if (day.contributionCount > 0) {
      if (run === 0) runStart = day.date;
      run++;
      if (run >= longest) {
        longest = run;
        longestStart = runStart;
        longestEnd = day.date;
      }
    } else {
      run = 0;
      runStart = null;
    }
  }

  let current = 0;
  let currentStart = null;
  let currentEnd = null;
  for (let i = days.length - 1; i >= 0 && days[i].contributionCount > 0; i--) {
    if (current === 0) currentEnd = days[i].date;
    currentStart = days[i].date;
    current++;
  }

  return {
    isSample: true,
    username: config.username,
    stats: {
      commits: totalContributions,
      prs: 47,
      issues: 23,
      stars: 164,
      repos: 18,
      followers: 92,
    },
    languages: [
      { name: 'TypeScript', size: 420000 },
      { name: 'JavaScript', size: 240000 },
      { name: 'CSS', size: 140000 },
      { name: 'Go', size: 100000 },
      { name: 'Python', size: 60000 },
      { name: 'Shell', size: 40000 },
    ],
    calendar: {
      totalContributions,
      weeks,
      streaks: {
        longest: { count: longest, start: longestStart, end: longestEnd },
        current: { count: current, start: currentStart, end: currentEnd },
      },
    },
  };
}

async function loadGitHubData(config) {
  if (existsSync(DATA_PATH)) {
    try {
      const parsed = JSON.parse(await readFile(DATA_PATH, 'utf8'));
      if (parsed && parsed.stats && parsed.calendar) {
        return { ...parsed, isSample: false };
      }
    } catch (err) {
      console.warn('[profile/render] No se pudo leer profile/data/github.json, usando datos de muestra:', err.message);
    }
  }
  return buildSampleData(config);
}

// ============================================================================
// CARD 1: HEADER (1280 x 420)
// ============================================================================
async function renderHeaderCard(config, portraitGrid, mode) {
  const W = 1280;
  const H = 420;
  const theme = config.theme[mode];
  const shades = theme.portraitShades;
  const sq = theme.squares;

  // Left: 40x40 portrait grid
  const pX0 = 40;
  const pY0 = 40;
  const pStep = 8.5;
  const pSize = 7;
  const pBuckets = 24;

  const cssParts = [];
  // Portrait square wave keyframes (one-shot build, stays permanently visible)
  for (let b = 0; b < pBuckets; b++) {
    const s = (b * 2.8).toFixed(1);
    const e = Math.min(100, b * 2.8 + 16).toFixed(1);
    cssParts.push(
      `@keyframes pb${b}{0%,${s}%{opacity:.08;transform:scale(.45)}${e}%,100%{opacity:1;transform:scale(1)}}` +
        `.pb${b}{transform-box:fill-box;transform-origin:center;animation:pb${b} 2.6s cubic-bezier(.22,1,.36,1) 1 forwards;}`
    );
  }

  let portraitSvg =
    `<rect x="30" y="30" width="359" height="359" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>`;

  const avatarMode = config.avatar?.mode || 'photo';
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      const shadeIdx = portraitShadeIndex(portraitGrid[y][x], mode, avatarMode);
      const fill = shades[shadeIdx];
      const rx = (pX0 + x * pStep).toFixed(1);
      const ry = (pY0 + y * pStep).toFixed(1);
      if (shadeIdx === 0) {
        // Plain background empty squares stay subtle and steady
        portraitSvg += `<rect x="${rx}" y="${ry}" width="${pSize}" height="${pSize}" rx="1.6" fill="${fill}" opacity="0.72"/>`;
      } else {
        const diag = Math.floor(((x + y) / 78) * (pBuckets - 1));
        portraitSvg += `<rect class="pb${diag}" x="${rx}" y="${ry}" width="${pSize}" height="${pSize}" rx="1.6" fill="${fill}"/>`;
      }
    }
  }

  // Right: 5x7 Pixel Font Name Matrix on a contribution grid
  const rawName = String(config.headerName || config.username || 'DEV')
    .toUpperCase()
    .slice(0, 8);
  const letterCols = rawName.length * 5 + Math.max(0, rawName.length - 1);
  const gridCols = Math.max(35, letterCols + 4);
  const gridRows = 9;
  const colOffset = Math.floor((gridCols - letterCols) / 2);
  const rowOffset = 1;

  const isLetterCell = Array.from({ length: gridRows }, () => Array(gridCols).fill(false));
  for (let i = 0; i < rawName.length; i++) {
    const glyph = PIXEL_FONT_5X7[rawName[i]] || PIXEL_FONT_5X7[' '];
    const baseC = colOffset + i * 6;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] === '1' && baseC + c < gridCols) {
          isLetterCell[rowOffset + r][baseC + c] = true;
        }
      }
    }
  }

  const availW = 812;
  const nStep = Math.min(21, Math.floor(availW / gridCols));
  const nSize = nStep - 3;
  const nRx = Math.max(2, Math.round(nSize * 0.24));
  const gridW = gridCols * nStep - 3;
  const gridH = gridRows * nStep - 3;
  const nX0 = 426 + Math.floor((availW - gridW) / 2);
  const nY0 = 86;

  // Deterministic initial random contribution graph levels
  const rand = seededRandom(`header-grid:${rawName}`);
  const sheenColor = mode === 'dark' ? '#B2F7FA' : '#56D4DC';
  const letterFinalFill = mode === 'dark' ? sq[4] : sq[3];
  const letterBgFill = sq[0];

  // Column-based one-shot animation: random graph -> left-to-right name light-up -> soft sheen -> stays forever
  for (let c = 0; c < gridCols; c++) {
    const frac = c / Math.max(1, gridCols - 1);
    const litStart = (16 + frac * 34).toFixed(1);
    const litEnd = (24 + frac * 34).toFixed(1);
    const sheenIn = (60 + frac * 24).toFixed(1);
    const sheenPeak = (66 + frac * 24).toFixed(1);
    const sheenOut = Math.min(99, 73 + frac * 24).toFixed(1);

    cssParts.push(
      `@keyframes nl${c}{` +
        `0%,${litStart}%{fill:var(--i);opacity:.9}` +
        `${litEnd}%,${sheenIn}%{fill:${letterFinalFill};opacity:1}` +
        `${sheenPeak}%{fill:${sheenColor};opacity:1}` +
        `${sheenOut}%,100%{fill:${letterFinalFill};opacity:1}` +
        `}` +
        `.nl${c}{fill:${letterFinalFill};animation:nl${c} 3.2s ease-in-out 1 forwards;}`
    );

    cssParts.push(
      `@keyframes nb${c}{` +
        `0%,${litStart}%{fill:var(--i);opacity:.9}` +
        `${litEnd}%,100%{fill:${letterBgFill};opacity:.55}` +
        `}` +
        `.nb${c}{fill:${letterBgFill};opacity:.55;animation:nb${c} 3.2s ease-in-out 1 forwards;}`
    );
  }

  // Subtle one-shot fade-in for role & location
  cssParts.push(
    `@keyframes hMeta{0%,35%{opacity:0;transform:translateY(6px)}75%,100%{opacity:1;transform:translateY(0)}}` +
      `.hmeta{animation:hMeta 2.4s ease-out 1 forwards;}`
  );

  let nameGridSvg =
    `<rect x="426" y="${nY0 - 12}" width="${availW}" height="${gridH + 24}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>`;

  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const rv = rand();
      const lvl = rv < 0.34 ? 0 : rv < 0.58 ? 1 : rv < 0.78 ? 2 : rv < 0.92 ? 3 : 4;
      const initColor = sq[lvl];
      const cx = nX0 + c * nStep;
      const cy = nY0 + r * nStep;
      const cls = isLetterCell[r][c] ? `nl${c}` : `nb${c}`;
      nameGridSvg += `<rect class="${cls}" style="--i:${initColor}" x="${cx}" y="${cy}" width="${nSize}" height="${nSize}" rx="${nRx}"/>`;
    }
  }

  // Top meta bar above name grid
  const statusText = String(config.statusBadge || 'OPEN TO WORK');
  const statusW = Math.max(114, Math.round(statusText.length * 7.2 + 34));
  const statusX = 1238 - statusW;
  const topBarSvg =
    `<g>` +
    `<rect x="426" y="42" width="11" height="11" rx="2.5" fill="${sq[4]}"/>` +
    `<rect x="441" y="42" width="11" height="11" rx="2.5" fill="${sq[3]}"/>` +
    `<rect x="456" y="42" width="11" height="11" rx="2.5" fill="${sq[2]}"/>` +
    `<text x="478" y="52" font-size="13" font-weight="700" fill="${theme.muted}">@${esc(config.username)} · Portfolio</text>` +
    `<rect x="${statusX}" y="36" width="${statusW}" height="24" rx="6" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
    `<rect x="${statusX + 10}" y="44" width="8" height="8" rx="2" fill="${theme.accent}"/>` +
    `<text x="${statusX + 24}" y="52" font-size="11" font-weight="700" fill="${theme.text}">${esc(statusText)}</text>` +
    `</g>`;

  // Role + Location below name grid
  const roleLines = wrapText(config.role, 64, 2);
  const roleStartY = nY0 + gridH + 46;
  const roleSvg = roleLines
    .map(
      (line, idx) =>
        `<text x="428" y="${roleStartY + idx * 24}" font-size="16" font-weight="700" fill="${theme.text}">${esc(line)}</text>`
    )
    .join('');

  const locY = roleStartY + roleLines.length * 24 + 14;
  // Crisp pixel-square map pin icon
  const locationSvg =
    `<g transform="translate(428, ${locY - 13})">` +
    `<path d="M7 1.5C4.2 1.5 2 3.7 2 6.5c0 3.7 5 8.5 5 8.5s5-4.8 5-8.5C12 3.7 9.8 1.5 7 1.5z" fill="none" stroke="${theme.accent}" stroke-width="1.7"/>` +
    `<rect x="5.5" y="5" width="3" height="3" rx="0.8" fill="${theme.accent}"/>` +
    `</g>` +
    `<text x="448" y="${locY}" font-size="14" font-weight="400" fill="${theme.muted}">${esc(config.location)}</text>`;

  const body =
    cardFrame(W, H, theme) +
    portraitSvg +
    topBarSvg +
    nameGridSvg +
    `<g class="hmeta">${roleSvg}${locationSvg}</g>`;

  return wrapSvg({
    width: W,
    height: H,
    title: `${config.headerName} - ${config.role}`,
    desc: `Tarjeta de encabezado de ${config.headerName} (@${config.username}), ${config.role}, ${config.location}`,
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 2: ABOUT (git log --graph) (1280 x dynamic height)
// ============================================================================
async function renderAboutCard(config, mode) {
  const W = 1280;
  const items = (config.about || []).slice(0, 6);
  const rowH = 54;
  const topY = 86;
  const H = topY + items.length * rowH + 26;
  const theme = config.theme[mode];
  const sq = theme.squares;

  const lineTop = topY + 12;
  const lineBottom = topY + Math.max(0, items.length - 1) * rowH + 12;
  const lineLen = Math.max(1, lineBottom - lineTop);

  const cssParts = [
    `@keyframes drawBranch{0%,5%{stroke-dashoffset:${lineLen}}85%,100%{stroke-dashoffset:0}}`,
    `.branch-line{stroke-dasharray:${lineLen};stroke-dashoffset:0;animation:drawBranch 2.2s cubic-bezier(.22,1,.36,1) 1 forwards;}`,
  ];

  let rowsSvg = '';
  // Vertical git branch line
  rowsSvg += `<line class="branch-line" x1="56" y1="${lineTop}" x2="56" y2="${lineBottom}" stroke="${theme.accent}" stroke-width="3" stroke-linecap="round"/>`;

  items.forEach((item, idx) => {
    const y = topY + idx * rowH;
    const hash = shortHash(`${item.message}|${item.date}`);
    const s = (10 + idx * 18).toFixed(1);
    const e = Math.min(100, 32 + idx * 18).toFixed(1);

    cssParts.push(
      `@keyframes cRow${idx}{0%,${s}%{opacity:0;transform:translateX(-8px)}${e}%,100%{opacity:1;transform:translateX(0)}}` +
        `.crow${idx}{animation:cRow${idx} 2.2s cubic-bezier(.22,1,.36,1) 1 forwards;}`
    );

    const nodeColor = idx === 0 ? sq[4] : idx === 1 ? sq[3] : idx === 2 ? sq[2] : sq[1];
    const headPill =
      idx === 0
        ? `<rect x="156" y="${y - 1}" width="128" height="24" rx="5" fill="${theme.accent}" opacity="0.16" stroke="${theme.accent}" stroke-width="1"/>` +
          `<text x="166" y="${y + 15}" font-size="12" font-weight="700" fill="${theme.accent}">(HEAD -&gt; main)</text>`
        : '';

    const msgX = idx === 0 ? 298 : 158;
    const maxChars = idx === 0 ? 74 : 90;
    const msg = item.message.length > maxChars ? item.message.slice(0, maxChars - 3).trimEnd() + '...' : item.message;

    const dateText = String(item.date || '');
    const dateW = Math.max(76, dateText.length * 8.4 + 22);
    const dateX = W - 40 - dateW;

    rowsSvg +=
      `<g class="crow${idx}">` +
      `<rect x="48" y="${y + 4}" width="16" height="16" rx="4" fill="${nodeColor}" stroke="${theme.card}" stroke-width="2.5"/>` +
      `<text x="82" y="${y + 17}" font-size="14" font-weight="700" fill="${theme.accent}">${esc(hash)}</text>` +
      headPill +
      `<text x="${msgX}" y="${y + 17}" font-size="14" font-weight="400" fill="${theme.text}">${esc(msg)}</text>` +
      `<rect x="${dateX}" y="${y}" width="${dateW}" height="24" rx="6" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
      `<text x="${dateX + dateW / 2}" y="${y + 16}" text-anchor="middle" font-size="12" font-weight="400" fill="${theme.muted}">${esc(dateText)}</text>` +
      `</g>`;
  });

  const headerSvg =
    `<rect x="40" y="32" width="12" height="12" rx="3" fill="${sq[4]}"/>` +
    `<text x="62" y="43" font-size="14" font-weight="700" fill="${theme.text}">git log --graph --oneline</text>` +
    `<text x="${W - 40}" y="43" text-anchor="end" font-size="12" font-weight="400" fill="${theme.muted}">acerca de mí · ${items.length} commits</text>` +
    `<line x1="40" y1="60" x2="${W - 40}" y2="60" stroke="${theme.border}" stroke-width="1"/>`;

  const body = cardFrame(W, H, theme) + headerSvg + rowsSvg;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Acerca de mí - git log --graph',
    desc: items.map((i) => `${i.date}: ${i.message}`).join(' | '),
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 3: STACK (1280 x 352, 8 square tiles per row, flipping one by one)
// ============================================================================
async function renderStackCard(config, mode) {
  const W = 1280;
  const tools = (config.stack || []).slice(0, 16);
  const cols = 8;
  const rows = Math.max(1, Math.ceil(tools.length / cols));
  const padX = 40;
  const gap = 16;
  const tileW = Math.floor((W - padX * 2 - gap * (cols - 1)) / cols); // 136px
  const tileH = 114;
  const startY = 78;
  const H = startY + rows * tileH + Math.max(0, rows - 1) * gap + 32;
  const theme = config.theme[mode];
  const sq = theme.squares;

  const cssParts = [];
  let tilesSvg = '';

  tools.forEach((tool, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = padX + c * (tileW + gap);
    const y = startY + r * (tileH + gap);

    const s = (4 + idx * 4.8).toFixed(1);
    const mid = Math.min(100, 18 + idx * 4.8).toFixed(1);

    cssParts.push(
      `@keyframes flip${idx}{` +
        `0%,${s}%{opacity:0;transform:scaleX(0)}` +
        `${mid}%,100%{opacity:1;transform:scaleX(1)}` +
        `}` +
        `.st${idx}{transform-box:fill-box;transform-origin:center;animation:flip${idx} 2.6s cubic-bezier(.22,1,.36,1) 1 forwards;}`
    );

    const iconSvg = renderIconSvg(tool.icon, x + Math.floor((tileW - 34) / 2), y + 22, 34, theme.text);
    const label = String(tool.name).length > 13 ? String(tool.name).slice(0, 12) + '.' : String(tool.name);

    tilesSvg +=
      `<g class="st${idx}">` +
      `<rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
      `<rect x="${x + tileW - 15}" y="${y + 10}" width="5" height="5" rx="1.5" fill="${theme.accent}" opacity="0.55"/>` +
      iconSvg +
      `<text x="${x + tileW / 2}" y="${y + 92}" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.text}">${esc(label)}</text>` +
      `</g>`;
  });

  const headerSvg =
    `<rect x="40" y="30" width="12" height="12" rx="3" fill="${sq[4]}"/>` +
    `<text x="62" y="41" font-size="14" font-weight="700" fill="${theme.text}">STACK TECNOLÓGICO</text>` +
    `<text x="${W - 40}" y="41" text-anchor="end" font-size="12" font-weight="400" fill="${theme.muted}">${tools.length} tecnologías</text>` +
    `<line x1="40" y1="56" x2="${W - 40}" y2="56" stroke="${theme.border}" stroke-width="1"/>`;

  const body = cardFrame(W, H, theme) + headerSvg + tilesSvg;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Stack tecnológico',
    desc: `Herramientas principales: ${tools.map((t) => t.name).join(', ')}`,
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 4: STATS (Half width 630 x 360, stacked log-scale square bars)
// ============================================================================
async function renderStatsCard(config, data, mode) {
  const W = 630;
  const H = 360;
  const theme = config.theme[mode];
  const sq = theme.squares;
  const s = data.stats;

  const metrics = [
    { label: 'Commits', value: s.commits ?? 0 },
    { label: 'PRs', value: s.prs ?? 0 },
    { label: 'Issues', value: s.issues ?? 0 },
    { label: 'Estrellas', value: s.stars ?? 0 },
    { label: 'Repos', value: s.repos ?? 0 },
  ];

  // Logarithmic scale so small numbers remain visibly represented alongside large commit counts
  const maxBlocks = 10;
  const logVals = metrics.map((m) => Math.log10(Math.max(0, m.value) + 1));
  const maxLog = Math.max(...logVals, 1);
  const blockCounts = metrics.map((m, i) =>
    m.value <= 0 ? 0 : Math.max(1, Math.min(maxBlocks, Math.round((logVals[i] / maxLog) * maxBlocks)))
  );

  const cssParts = [];
  const colW = 108;
  const startX = 46;
  const baseBottomY = 296;
  const blockSize = 14;
  const blockGap = 4;
  const step = blockSize + blockGap; // 18px
  const barCols = 3; // 3 squares wide per stacked bar (50px wide)

  let barsSvg = '';
  metrics.forEach((m, colIdx) => {
    const bx = startX + colIdx * colW;
    const barCenterX = bx + (barCols * step - blockGap) / 2;
    const activeRows = blockCounts[colIdx];

    // Background empty square slots (all 10 rows)
    for (let r = 0; r < maxBlocks; r++) {
      const cy = baseBottomY - (r + 1) * step;
      for (let sc = 0; sc < barCols; sc++) {
        const cx = bx + sc * step;
        barsSvg += `<rect x="${cx}" y="${cy}" width="${blockSize}" height="${blockSize}" rx="3" fill="${sq[0]}" opacity="0.65"/>`;
      }
    }

    // Active stacked square blocks popping in bottom-to-top
    for (let r = 0; r < activeRows; r++) {
      const cy = baseBottomY - (r + 1) * step;
      const lvl = 1 + Math.min(3, Math.floor((r / Math.max(1, maxBlocks - 1)) * 4));
      const fill = sq[lvl];
      const key = `sb_${colIdx}_${r}`;
      const tStart = (6 + colIdx * 9.5 + r * 3.8).toFixed(1);
      const tEnd = Math.min(100, 18 + colIdx * 9.5 + r * 3.8).toFixed(1);

      cssParts.push(
        `@keyframes ${key}{0%,${tStart}%{opacity:0;transform:scale(.3)}${tEnd}%,100%{opacity:1;transform:scale(1)}}` +
          `.${key}{transform-box:fill-box;transform-origin:center;animation:${key} 2.6s cubic-bezier(.22,1,.36,1) 1 forwards;}`
      );

      for (let sc = 0; sc < barCols; sc++) {
        const cx = bx + sc * step;
        barsSvg += `<rect class="${key}" x="${cx}" y="${cy}" width="${blockSize}" height="${blockSize}" rx="3" fill="${fill}"/>`;
      }
    }

    // Numeric value sitting directly on top of the active stack
    const valY = baseBottomY - activeRows * step - 10;
    const vStart = Math.min(82, 18 + colIdx * 9.5 + activeRows * 3.8).toFixed(1);
    const vEnd = Math.min(100, Number(vStart) + 16).toFixed(1);
    cssParts.push(
      `@keyframes sv${colIdx}{0%,${vStart}%{opacity:0;transform:translateY(5px)}${vEnd}%,100%{opacity:1;transform:translateY(0)}}` +
        `.sv${colIdx}{animation:sv${colIdx} 2.6s ease-out 1 forwards;}`
    );

    barsSvg += `<text class="sv${colIdx}" x="${barCenterX}" y="${valY}" text-anchor="middle" font-size="14" font-weight="700" fill="${theme.text}">${esc(formatNumber(m.value))}</text>`;
    barsSvg += `<text x="${barCenterX}" y="${baseBottomY + 22}" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.muted}">${esc(m.label)}</text>`;
  });

  const headerSvg =
    `<rect x="30" y="28" width="12" height="12" rx="3" fill="${sq[4]}"/>` +
    `<text x="50" y="39" font-size="14" font-weight="700" fill="${theme.text}">ESTADÍSTICAS</text>` +
    (data.isSample
      ? sampleBadge(W - 28, 22, theme)
      : `<text x="${W - 30}" y="39" text-anchor="end" font-size="11" font-weight="400" fill="${theme.muted}">escala log10</text>`) +
    `<line x1="30" y1="56" x2="${W - 30}" y2="56" stroke="${theme.border}" stroke-width="1"/>` +
    `<text x="30" y="${H - 14}" font-size="10" font-weight="400" fill="${theme.muted}">escala logarítmica · ${formatNumber(s.followers ?? 0)} seguidores</text>`;

  const body = cardFrame(W, H, theme) + headerSvg + barsSvg;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Estadísticas de GitHub',
    desc: metrics.map((m) => `${m.label}: ${m.value}`).join(', '),
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 5: LANGUAGES (Half width 630 x 360, 10x10 grid = 1% per square)
// ============================================================================
function allocate100Squares(languages) {
  const valid = (languages || []).filter((l) => l.size > 0);
  if (valid.length === 0) {
    return [{ name: 'Sin datos', pct: 100 }];
  }
  const top = valid.slice(0, 5);
  const restSize = valid.slice(5).reduce((sum, l) => sum + l.size, 0);
  const combined = restSize > 0 ? [...top, { name: 'Otros', size: restSize }] : top;
  const total = combined.reduce((sum, l) => sum + l.size, 0);

  // Largest-remainder method so squares always sum to exactly 100
  const exact = combined.map((l) => ({
    name: l.name,
    raw: (l.size / total) * 100,
  }));
  const floored = exact.map((e) => ({
    name: e.name,
    pct: Math.floor(e.raw),
    rem: e.raw - Math.floor(e.raw),
  }));
  let remaining = 100 - floored.reduce((s, e) => s + e.pct, 0);
  const byRem = [...floored].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < remaining; i++) {
    byRem[i % byRem.length].pct += 1;
  }
  return floored.filter((e) => e.pct > 0);
}

async function renderLanguagesCard(config, data, mode) {
  const W = 630;
  const H = 360;
  const theme = config.theme[mode];
  const sq = theme.squares;
  const langColors = LANG_PALETTES[mode];
  const alloc = allocate100Squares(data.languages);

  // Build 100-square flat array
  const cells = [];
  alloc.forEach((lang, idx) => {
    const color = langColors[idx % langColors.length];
    for (let k = 0; k < lang.pct; k++) {
      cells.push({ color, langIdx: idx });
    }
  });

  const cssParts = [];
  const gridX0 = 34;
  const gridY0 = 84;
  const sqSize = 20;
  const gap = 4;
  const step = sqSize + gap; // 24px -> 10*24 - 4 = 236px

  // 25 staggered one-shot animation buckets across the 100 squares
  const buckets = 25;
  for (let b = 0; b < buckets; b++) {
    const tS = (4 + b * 3.1).toFixed(1);
    const tE = Math.min(100, 18 + b * 3.1).toFixed(1);
    cssParts.push(
      `@keyframes lg${b}{0%,${tS}%{opacity:.12;transform:scale(.45)}${tE}%,100%{opacity:1;transform:scale(1)}}` +
        `.lg${b}{transform-box:fill-box;transform-origin:center;animation:lg${b} 2.6s cubic-bezier(.22,1,.36,1) 1 forwards;}`
    );
  }

  let gridSvg =
    `<rect x="${gridX0 - 10}" y="${gridY0 - 10}" width="256" height="256" rx="12" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>`;

  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gridX0 + c * step;
    const y = gridY0 + r * step;
    const cell = cells[i] || { color: sq[0] };
    const b = Math.min(buckets - 1, Math.floor((i / 100) * buckets));
    gridSvg += `<rect class="lg${b}" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="4" fill="${cell.color}"/>`;
  }

  // Right-side legend
  const legX = 308;
  const legY0 = 92;
  const legRowH = 40;
  let legendSvg = '';

  alloc.forEach((lang, idx) => {
    const y = legY0 + idx * legRowH;
    const color = langColors[idx % langColors.length];
    const tS = (18 + idx * 10).toFixed(1);
    const tE = Math.min(100, 38 + idx * 10).toFixed(1);
    cssParts.push(
      `@keyframes ll${idx}{0%,${tS}%{opacity:0;transform:translateX(8px)}${tE}%,100%{opacity:1;transform:translateX(0)}}` +
        `.ll${idx}{animation:ll${idx} 2.6s ease-out 1 forwards;}`
    );

    const miniTotal = 10;
    const miniFilled = Math.max(1, Math.round((lang.pct / 100) * miniTotal));
    let miniSquares = '';
    for (let m = 0; m < miniTotal; m++) {
      miniSquares += `<rect x="${legX + 24 + m * 11}" y="${y + 18}" width="8" height="6" rx="1.5" fill="${m < miniFilled ? color : sq[0]}"/>`;
    }

    legendSvg +=
      `<g class="ll${idx}">` +
      `<rect x="${legX}" y="${y}" width="16" height="16" rx="4" fill="${color}"/>` +
      `<text x="${legX + 24}" y="${y + 12}" font-size="13" font-weight="700" fill="${theme.text}">${esc(lang.name)}</text>` +
      `<text x="${W - 32}" y="${y + 12}" text-anchor="end" font-size="13" font-weight="700" fill="${theme.muted}">${lang.pct}%</text>` +
      miniSquares +
      `</g>`;
  });

  const headerSvg =
    `<rect x="30" y="28" width="12" height="12" rx="3" fill="${sq[4]}"/>` +
    `<text x="50" y="39" font-size="14" font-weight="700" fill="${theme.text}">LENGUAJES</text>` +
    (data.isSample
      ? sampleBadge(W - 28, 22, theme)
      : `<text x="${W - 30}" y="39" text-anchor="end" font-size="11" font-weight="400" fill="${theme.muted}">1 cuadrado = 1%</text>`) +
    `<line x1="30" y1="56" x2="${W - 30}" y2="56" stroke="${theme.border}" stroke-width="1"/>` +
    `<text x="34" y="${H - 14}" font-size="10" font-weight="400" fill="${theme.muted}">distribución de código · 1% por cuadrado</text>`;

  const body = cardFrame(W, H, theme) + headerSvg + gridSvg + legendSvg;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Lenguajes más usados',
    desc: alloc.map((l) => `${l.name} ${l.pct}%`).join(', '),
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 6: STREAK & FULL-YEAR GRAPH (1280 x 372)
// ============================================================================
async function renderStreakCard(config, data, mode) {
  const W = 1280;
  const H = 372;
  const theme = config.theme[mode];
  const sq = theme.squares;

  const weeks = data.calendar.weeks || [];
  const allDays = weeks.flat();
  const maxDayCount = Math.max(1, ...allDays.map((d) => d.contributionCount || 0));
  const streaks = data.calendar.streaks;

  function levelForCount(c) {
    if (c <= 0) return 0;
    const ratio = c / maxDayCount;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  }

  // Identify dates belonging to the longest streak in chronological order
  const longestDates = new Map();
  if (streaks.longest.start && streaks.longest.end) {
    let idx = 0;
    for (const d of allDays) {
      if (d.date >= streaks.longest.start && d.date <= streaks.longest.end && d.contributionCount > 0) {
        longestDates.set(d.date, idx++);
      }
    }
  }
  const longestLen = Math.max(1, longestDates.size);

  const numWeeks = Math.max(1, weeks.length);
  const sqSize = 17;
  const gap = 4.5;
  const step = sqSize + gap; // 21.5px -> 53*21.5 = 1139.5px
  const gridW = numWeeks * step - gap;
  const x0 = Math.round((W - gridW) / 2) + 12;
  const y0 = 92;

  const cssParts = [];
  // Stage 1: Full-year graph builds week-by-week in 18 buckets (0% -> 42% of 3.4s)
  const weekBuckets = 18;
  for (let b = 0; b < weekBuckets; b++) {
    const tS = (b * 2.0).toFixed(1);
    const tE = (b * 2.0 + 10).toFixed(1);
    cssParts.push(
      `@keyframes wk${b}{0%,${tS}%{opacity:0;transform:scale(.4)}${tE}%,100%{opacity:1;transform:scale(1)}}` +
        `.wk${b}{transform-box:fill-box;transform-origin:center;animation:wk${b} 3.4s cubic-bezier(.22,1,.36,1) 1 forwards;}`
    );
  }

  // Stage 2: Longest streak squares light up day-by-day (46% -> 94%) and remain highlighted permanently
  const streakFill = mode === 'dark' ? '#7EF0F5' : '#062B2E';
  const streakStroke = mode === 'dark' ? '#FFFFFF' : '#249FA6';
  const maxAnimDays = Math.min(longestLen, 36);
  for (let i = 0; i < maxAnimDays; i++) {
    const frac = i / Math.max(1, maxAnimDays - 1);
    const litStart = (46 + frac * 42).toFixed(1);
    const litPeak = Math.min(96, 51 + frac * 42).toFixed(1);
    const litHold = Math.min(100, 56 + frac * 42).toFixed(1);
    cssParts.push(
      `@keyframes sr${i}{` +
        `0%,24%{opacity:0;transform:scale(.4);fill:var(--base);stroke:none}` +
        `34%,${litStart}%{opacity:1;transform:scale(1);fill:var(--base);stroke:none}` +
        `${litPeak}%{opacity:1;transform:scale(1.18);fill:${streakFill};stroke:${streakStroke};stroke-width:1.6}` +
        `${litHold}%,100%{opacity:1;transform:scale(1);fill:${streakFill};stroke:${streakStroke};stroke-width:1.4}` +
        `}` +
        `.sr${i}{fill:${streakFill};stroke:${streakStroke};stroke-width:1.4;transform-box:fill-box;transform-origin:center;animation:sr${i} 3.4s ease-in-out 1 forwards;}`
    );
  }

  // Month labels along top of graph
  let monthsSvg = '';
  let lastMonth = -1;
  weeks.forEach((week, wIdx) => {
    const firstDay = week[0];
    if (!firstDay) return;
    const m = Number(firstDay.date.split('-')[1]) - 1;
    if (m !== lastMonth && wIdx < numWeeks - 1) {
      lastMonth = m;
      const mx = (x0 + wIdx * step).toFixed(1);
      monthsSvg += `<text x="${mx}" y="${y0 - 10}" font-size="11" font-weight="400" fill="${theme.muted}">${MONTHS_ES[m]}</text>`;
    }
  });

  // Weekday hints on left
  const weekdayHints = [
    { row: 1, label: 'L' },
    { row: 3, label: 'X' },
    { row: 5, label: 'V' },
  ];
  let daysAxisSvg = '';
  for (const h of weekdayHints) {
    daysAxisSvg += `<text x="${x0 - 12}" y="${(y0 + h.row * step + 13).toFixed(1)}" text-anchor="end" font-size="10" fill="${theme.muted}">${h.label}</text>`;
  }

  // Contribution squares
  let cellsSvg = '';
  weeks.forEach((week, wIdx) => {
    const wb = Math.min(weekBuckets - 1, Math.floor((wIdx / numWeeks) * weekBuckets));
    week.forEach((day) => {
      const r = day.weekday ?? 0;
      const cx = (x0 + wIdx * step).toFixed(1);
      const cy = (y0 + r * step).toFixed(1);
      const baseFill = sq[levelForCount(day.contributionCount)];
      if (longestDates.has(day.date)) {
        const sIdx = longestDates.get(day.date);
        const animBucket = Math.min(maxAnimDays - 1, Math.floor((sIdx / longestLen) * maxAnimDays));
        cellsSvg += `<rect class="sr${animBucket}" style="--base:${baseFill}" x="${cx}" y="${cy}" width="${sqSize}" height="${sqSize}" rx="3.5"/>`;
      } else {
        cellsSvg += `<rect class="wk${wb}" x="${cx}" y="${cy}" width="${sqSize}" height="${sqSize}" rx="3.5" fill="${baseFill}"/>`;
      }
    });
  });

  // 3 Summary Stat Panels along bottom
  const panelY = 264;
  const panelH = 84;
  const panelGap = 18;
  const panelW = Math.floor((W - 80 - panelGap * 2) / 3); // 388px

  const firstIso = allDays[0]?.date;
  const lastIso = allDays[allDays.length - 1]?.date;

  const summaryItems = [
    {
      title: 'CONTRIBUCIONES TOTALES',
      value: formatNumber(data.calendar.totalContributions),
      sub: formatDateRangeEs(firstIso, lastIso),
      highlight: false,
    },
    {
      title: 'RACHA ACTUAL',
      value: `${streaks.current.count} días`,
      sub: formatDateRangeEs(streaks.current.start, streaks.current.end),
      highlight: false,
    },
    {
      title: 'RACHA MÁS LARGA',
      value: `${streaks.longest.count} días`,
      sub: formatDateRangeEs(streaks.longest.start, streaks.longest.end),
      highlight: true,
    },
  ];

  let summarySvg = '';
  summaryItems.forEach((item, idx) => {
    const px = 40 + idx * (panelW + panelGap);
    const stroke = item.highlight ? theme.accent : theme.border;
    const valColor = item.highlight ? theme.accent : theme.text;
    const tS = (38 + idx * 14).toFixed(1);
    const tE = Math.min(100, 62 + idx * 14).toFixed(1);
    cssParts.push(
      `@keyframes sp${idx}{0%,${tS}%{opacity:0;transform:translateY(6px)}${tE}%,100%{opacity:1;transform:translateY(0)}}` +
        `.sp${idx}{animation:sp${idx} 3.4s ease-out 1 forwards;}`
    );

    summarySvg +=
      `<g class="sp${idx}">` +
      `<rect x="${px}" y="${panelY}" width="${panelW}" height="${panelH}" rx="12" fill="${theme.surface}" stroke="${stroke}" stroke-width="${item.highlight ? '1.8' : '1.2'}"/>` +
      `<rect x="${px + 18}" y="${panelY + 16}" width="8" height="8" rx="2" fill="${item.highlight ? streakFill : sq[3]}"/>` +
      `<text x="${px + 34}" y="${panelY + 24}" font-size="11" font-weight="700" fill="${theme.muted}">${esc(item.title)}</text>` +
      `<text x="${px + 18}" y="${panelY + 56}" font-size="24" font-weight="700" fill="${valColor}">${esc(item.value)}</text>` +
      `<text x="${px + panelW - 18}" y="${panelY + 56}" text-anchor="end" font-size="12" font-weight="400" fill="${theme.muted}">${esc(item.sub)}</text>` +
      `</g>`;
  });

  // Legend top right (Menos [][][][][] Más)
  const legendX = data.isSample ? W - 340 : W - 196;
  let legendSvg = `<text x="${legendX}" y="40" font-size="11" fill="${theme.muted}">Menos</text>`;
  for (let i = 0; i < 5; i++) {
    legendSvg += `<rect x="${legendX + 42 + i * 16}" y="30" width="12" height="12" rx="2.5" fill="${sq[i]}"/>`;
  }
  legendSvg += `<text x="${legendX + 128}" y="40" font-size="11" fill="${theme.muted}">Más</text>`;

  const headerSvg =
    `<rect x="40" y="30" width="12" height="12" rx="3" fill="${sq[4]}"/>` +
    `<text x="62" y="41" font-size="14" font-weight="700" fill="${theme.text}">ACTIVIDAD Y RACHA ANUAL</text>` +
    legendSvg +
    (data.isSample ? sampleBadge(W - 40, 24, theme) : '') +
    `<line x1="40" y1="58" x2="${W - 40}" y2="58" stroke="${theme.border}" stroke-width="1"/>`;

  const body = cardFrame(W, H, theme) + headerSvg + monthsSvg + daysAxisSvg + cellsSvg + summarySvg;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Gráfico anual de contribuciones y racha',
    desc: `Total: ${data.calendar.totalContributions}, racha actual: ${streaks.current.count} días, racha más larga: ${streaks.longest.count} días`,
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 7A: PROJECTS HEADER (1280 x 84)
// ============================================================================
async function renderProjectsHeaderCard(config, mode) {
  const W = 1280;
  const H = 84;
  const theme = config.theme[mode];
  const sq = theme.squares;

  const cssParts = [];
  let squaresSvg = '';
  const count = 16;
  for (let i = 0; i < count; i++) {
    const tS = (5 + i * 4.5).toFixed(1);
    const tE = Math.min(100, 22 + i * 4.5).toFixed(1);
    cssParts.push(
      `@keyframes ph${i}{0%,${tS}%{opacity:.15;transform:scale(.5)}${tE}%,100%{opacity:1;transform:scale(1)}}` +
        `.ph${i}{transform-box:fill-box;transform-origin:center;animation:ph${i} 2.0s ease-out 1 forwards;}`
    );
    const fill = sq[1 + (i % 4)];
    squaresSvg += `<rect class="ph${i}" x="${W - 40 - (count - i) * 18}" y="35" width="13" height="13" rx="3" fill="${fill}"/>`;
  }

  const body =
    cardFrame(W, H, theme) +
    `<rect x="38" y="28" width="28" height="28" rx="7" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1.2"/>` +
    `<rect x="44" y="34" width="7" height="7" rx="1.5" fill="${sq[4]}"/>` +
    `<rect x="53" y="34" width="7" height="7" rx="1.5" fill="${sq[2]}"/>` +
    `<rect x="44" y="43" width="7" height="7" rx="1.5" fill="${sq[3]}"/>` +
    `<rect x="53" y="43" width="7" height="7" rx="1.5" fill="${sq[1]}"/>` +
    `<text x="80" y="47" font-size="16" font-weight="700" fill="${theme.text}">PROYECTOS DESTACADOS</text>` +
    `<text x="310" y="47" font-size="13" font-weight="400" fill="${theme.muted}">// selección destacada · clic para abrir</text>` +
    squaresSvg;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Proyectos destacados',
    desc: 'Encabezado de la sección de proyectos',
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 7B: INDIVIDUAL PROJECT CARD (Half width 630 x 216)
// ============================================================================
async function renderProjectCard(config, project, index, mode) {
  const W = 630;
  const H = 216;
  const theme = config.theme[mode];
  const sq = theme.squares;
  const rand = seededRandom(`proj:${project.name}`);

  const cssParts = [];
  // Decorative 4x2 mini contribution matrix in top-right corner
  let matrixSvg = '';
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      const idx = r * 4 + c;
      const tS = (8 + idx * 9).toFixed(1);
      const tE = Math.min(100, 28 + idx * 9).toFixed(1);
      cssParts.push(
        `@keyframes pm${idx}{0%,${tS}%{opacity:.12;transform:scale(.4)}${tE}%,100%{opacity:1;transform:scale(1)}}` +
          `.pm${idx}{transform-box:fill-box;transform-origin:center;animation:pm${idx} 2.0s cubic-bezier(.22,1,.36,1) 1 forwards;}`
      );
      const lvl = 1 + Math.floor(rand() * 4);
      matrixSvg += `<rect class="pm${idx}" x="${W - 102 + c * 17}" y="${28 + r * 17}" width="13" height="13" rx="3" fill="${sq[lvl]}"/>`;
    }
  }

  cssParts.push(
    `@keyframes pcIn{0%,10%{opacity:0;transform:translateY(6px)}55%,100%{opacity:1;transform:translateY(0)}}` +
      `.pcin{animation:pcIn 2.0s ease-out 1 forwards;}`
  );

  // Repo icon (square-styled folder/book glyph)
  const repoIcon =
    `<rect x="30" y="28" width="34" height="34" rx="8" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1.2"/>` +
    `<path d="M40 39h14v12H40z" fill="none" stroke="${theme.accent}" stroke-width="1.8" stroke-linejoin="round"/>` +
    `<line x1="44" y1="39" x2="44" y2="51" stroke="${theme.accent}" stroke-width="1.8"/>`;

  const descLines = wrapText(project.description, 56, 2);
  const descSvg = descLines
    .map((line, i) => `<text x="32" y="${102 + i * 23}" font-size="14" font-weight="400" fill="${theme.muted}">${esc(line)}</text>`)
    .join('');

  // Language dot + label
  const langColorEntry = PROJECT_LANG_COLORS[project.language];
  const langColor = langColorEntry ? langColorEntry[mode] : theme.accent;

  // Tags on bottom right
  const tags = (project.tags || []).slice(0, 3);
  let tagCursorX = W - 30;
  let tagsSvg = '';
  for (let i = tags.length - 1; i >= 0; i--) {
    const label = `#${tags[i]}`;
    const pillW = Math.max(60, label.length * 7.8 + 18);
    tagCursorX -= pillW;
    tagsSvg +=
      `<rect x="${tagCursorX}" y="162" width="${pillW}" height="24" rx="6" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
      `<text x="${tagCursorX + pillW / 2}" y="178" text-anchor="middle" font-size="11" font-weight="700" fill="${theme.muted}">${esc(label)}</text>`;
    tagCursorX -= 8;
  }

  const body =
    cardFrame(W, H, theme) +
    repoIcon +
    matrixSvg +
    `<g class="pcin">` +
    `<text x="76" y="44" font-size="11" font-weight="700" fill="${theme.muted}">0${index + 1} / REPOSITORIO</text>` +
    `<text x="76" y="64" font-size="18" font-weight="700" fill="${theme.text}">${esc(project.name)}</text>` +
    descSvg +
    `<line x1="30" y1="146" x2="${W - 30}" y2="146" stroke="${theme.border}" stroke-width="1"/>` +
    `<rect x="32" y="167" width="12" height="12" rx="3" fill="${langColor}"/>` +
    `<text x="52" y="178" font-size="13" font-weight="700" fill="${theme.text}">${esc(project.language)}</text>` +
    tagsSvg +
    `</g>`;

  return wrapSvg({
    width: W,
    height: H,
    title: `Proyecto ${project.name}`,
    desc: `${project.name} (${project.language}): ${project.description}`,
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 7C: PROJECTS "VER MÁS" CTA BUTTON (1280 x 72)
// ============================================================================
async function renderProjectsMoreCard(config, mode) {
  const W = 1280;
  const H = 72;
  const theme = config.theme[mode];
  const sq = theme.squares;
  const more = config.projectsMore || {};
  const label = more.label || 'Todos los repositorios';
  const sublabel = more.sublabel || `Explorar el portafolio completo en @${config.username}`;
  const buttonText = more.buttonText || 'Ver más';

  const cssParts = [];
  const dots = 8;
  for (let i = 0; i < dots; i++) {
    const tS = (8 + i * 7).toFixed(1);
    const tE = Math.min(100, 26 + i * 7).toFixed(1);
    cssParts.push(
      `@keyframes pmr${i}{0%,${tS}%{opacity:.15;transform:scale(.5)}${tE}%,100%{opacity:1;transform:scale(1)}}` +
        `.pmr${i}{transform-box:fill-box;transform-origin:center;animation:pmr${i} 2.0s ease-out 1 forwards;}`
    );
  }
  cssParts.push(
    `@keyframes pmrIn{0%,12%{opacity:0;transform:translateX(-6px)}60%,100%{opacity:1;transform:translateX(0)}}` +
      `.pmrin{animation:pmrIn 2.0s ease-out 1 forwards;}`
  );

  let trailSvg = '';
  for (let i = 0; i < dots; i++) {
    trailSvg += `<rect class="pmr${i}" x="${W - 310 + i * 16}" y="30" width="11" height="11" rx="2.5" fill="${sq[1 + (i % 4)]}"/>`;
  }

  const ctaX = W - 166;
  const body =
    cardFrame(W, H, theme) +
    `<g class="pmrin">` +
    `<rect x="38" y="22" width="28" height="28" rx="7" fill="${theme.surface}" stroke="${theme.accent}" stroke-width="1.4"/>` +
    `<line x1="52" y1="29" x2="52" y2="43" stroke="${theme.accent}" stroke-width="2" stroke-linecap="round"/>` +
    `<line x1="45" y1="36" x2="59" y2="36" stroke="${theme.accent}" stroke-width="2" stroke-linecap="round"/>` +
    `<text x="80" y="41" font-size="15" font-weight="700" fill="${theme.text}">${esc(label)}</text>` +
    `<text x="308" y="41" font-size="13" font-weight="400" fill="${theme.muted}">// ${esc(sublabel)}</text>` +
    `</g>` +
    trailSvg +
    `<g class="pmrin">` +
    `<rect x="${ctaX}" y="19" width="128" height="34" rx="8" fill="${theme.surface}" stroke="${theme.accent}" stroke-width="1.4"/>` +
    `<text x="${ctaX + 18}" y="41" font-size="13" font-weight="700" fill="${theme.accent}">${esc(buttonText)}</text>` +
    `<path d="M${ctaX + 94} 36h14m-5-5l5 5-5 5" fill="none" stroke="${theme.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</g>`;

  return wrapSvg({
    width: W,
    height: H,
    title: `${label} - ${buttonText}`,
    desc: `${label} - ${sublabel}`,
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 8: LINK BUTTON CARD (248 x 86 for 5 links, 304 x 96 for <=4 links)
// ============================================================================
async function renderLinkCard(config, link, index, totalLinks, mode) {
  const compact = totalLinks >= 5;
  const W = compact ? 248 : 304;
  const H = compact ? 86 : 96;
  const theme = config.theme[mode];
  const sq = theme.squares;

  const cssParts = [];
  const tS = (10 + index * 12).toFixed(1);
  const tE = Math.min(100, 38 + index * 12).toFixed(1);
  cssParts.push(
    `@keyframes lkDot{0%,${tS}%{opacity:.15;transform:scale(.45)}${tE}%,100%{opacity:1;transform:scale(1)}}` +
      `.lkdot{transform-box:fill-box;transform-origin:center;animation:lkDot 1.8s ease-out 1 forwards;}` +
      `@keyframes lBody{0%,10%{opacity:0;transform:translateX(-5px)}55%,100%{opacity:1;transform:translateX(0)}}` +
      `.lbody{animation:lBody 1.8s ease-out 1 forwards;}`
  );

  const badgeSize = compact ? 48 : 56;
  const badgeX = compact ? 16 : 18;
  const badgeY = Math.round((H - badgeSize) / 2);
  const iconSize = compact ? 24 : 28;
  const iconX = badgeX + Math.round((badgeSize - iconSize) / 2);
  const iconY = badgeY + Math.round((badgeSize - iconSize) / 2);
  const textX = badgeX + badgeSize + (compact ? 14 : 16);

  const iconBadge =
    `<rect x="${badgeX}" y="${badgeY}" width="${badgeSize}" height="${badgeSize}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
    renderIconSvg(link.icon, iconX, iconY, iconSize, theme.accent);

  const cornerDot =
    `<rect class="lkdot" x="${W - 22}" y="14" width="7" height="7" rx="1.8" fill="${sq[3]}"/>`;

  const maxHandle = compact ? 21 : 22;
  const rawHandle = String(link.handle || '');
  const handle = rawHandle.length > maxHandle ? rawHandle.slice(0, maxHandle - 1) + '.' : rawHandle;
  const handleFontSize = compact && handle.length > 16 ? 10.5 : compact ? 11.5 : 12;

  const body =
    cardFrame(W, H, theme) +
    iconBadge +
    cornerDot +
    `<g class="lbody">` +
    `<text x="${textX}" y="${compact ? 40 : 45}" font-size="${compact ? 14.5 : 16}" font-weight="700" fill="${theme.text}">${esc(link.label)}</text>` +
    `<text x="${textX}" y="${compact ? 59 : 66}" font-size="${handleFontSize}" font-weight="400" fill="${theme.muted}">${esc(handle)}</text>` +
    `</g>`;

  return wrapSvg({
    width: W,
    height: H,
    title: `${link.label} - ${link.handle}`,
    desc: `Botón de enlace a ${link.label} (${link.handle})`,
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 9: FOOTER (1280 x 118, git push origin main -> square bar -> Todo actualizado)
// ============================================================================
async function renderFooterCard(config, mode) {
  const W = 1280;
  const H = 118;
  const theme = config.theme[mode];
  const sq = theme.squares;
  const command = config.footer?.command || 'git push origin main';
  const doneText = config.footer?.doneText || 'Todo actualizado';

  const barCount = 30;
  const sqSize = 18;
  const gap = 5;
  const step = sqSize + gap; // 23px -> 30*23 - 5 = 685px
  const barX0 = 330;
  const barY = 50;

  const cssParts = [];
  for (let i = 0; i < barCount; i++) {
    const frac = i / (barCount - 1);
    const tS = (6 + frac * 68).toFixed(1);
    const tE = Math.min(82, 14 + frac * 68).toFixed(1);
    const activeFill = sq[1 + Math.min(3, Math.floor(frac * 4))];
    cssParts.push(
      `@keyframes fb${i}{` +
        `0%,${tS}%{fill:${sq[0]};transform:scale(.85)}` +
        `${tE}%,100%{fill:${activeFill};transform:scale(1)}` +
        `}` +
        `.fb${i}{fill:${activeFill};transform-box:fill-box;transform-origin:center;animation:fb${i} 2.8s ease-out 1 forwards;}`
    );
  }

  // "Todo actualizado" pops in right as the progress bar finishes and stays permanently
  cssParts.push(
    `@keyframes fDone{0%,78%{opacity:0;transform:translateX(-6px)}96%,100%{opacity:1;transform:translateX(0)}}` +
      `.fdone{animation:fDone 2.8s ease-out 1 forwards;}`
  );

  let barSvg = '';
  for (let i = 0; i < barCount; i++) {
    barSvg += `<rect class="fb${i}" x="${barX0 + i * step}" y="${barY}" width="${sqSize}" height="${sqSize}" rx="4"/>`;
  }

  const doneX = barX0 + barCount * step + 22;
  const doneBadge =
    `<g class="fdone">` +
    `<rect x="${doneX}" y="42" width="198" height="34" rx="8" fill="${theme.surface}" stroke="${theme.accent}" stroke-width="1.4"/>` +
    `<rect x="${doneX + 12}" y="51" width="16" height="16" rx="4" fill="${theme.accent}"/>` +
    `<path d="M${doneX + 16} 59l2.6 2.8 5.2-5.4" fill="none" stroke="${theme.card}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<text x="${doneX + 38}" y="64" font-size="13" font-weight="700" fill="${theme.text}">${esc(doneText)}</text>` +
    `</g>`;

  const body =
    cardFrame(W, H, theme) +
    `<rect x="38" y="42" width="270" height="34" rx="8" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1.2"/>` +
    `<text x="54" y="64" font-size="14" font-weight="700" fill="${theme.accent}">$</text>` +
    `<text x="72" y="64" font-size="14" font-weight="700" fill="${theme.text}">${esc(command)}</text>` +
    barSvg +
    doneBadge;

  return wrapSvg({
    width: W,
    height: H,
    title: `${command} - ${doneText}`,
    desc: `Pie de página: ${command}, ${doneText}`,
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// README.md GENERATOR (<picture> with prefers-color-scheme, 100% / 49% / 23%)
// Uses content-hashed filenames so GitHub CDN/Camo updates immediately on change
// ============================================================================
function pictureTag(name, alt, width, filesMap) {
  const darkFile = filesMap.get(`${name}-dark`) || `${name}-dark.svg`;
  const lightFile = filesMap.get(`${name}-light`) || `${name}-light.svg`;
  return (
    `<picture>` +
    `<source media="(prefers-color-scheme: dark)" srcset="profile/cards/${darkFile}">` +
    `<source media="(prefers-color-scheme: light)" srcset="profile/cards/${lightFile}">` +
    `<img alt="${alt.replace(/"/g, '&quot;')}" src="profile/cards/${lightFile}" width="${width}">` +
    `</picture>`
  );
}

function linkedPictureTag(url, name, alt, width, versions) {
  return `<a href="${url}">${pictureTag(name, alt, width, versions)}</a>`;
}

function buildReadme(config, versions) {
  const projects = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 5);
  const linkWidth = links.length >= 5 ? '19%' : '23%';

  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2).map((p, offset) => {
      const idx = i + offset + 1;
      return linkedPictureTag(
        p.url,
        `project-${idx}`,
        `Proyecto ${p.name} (${p.language}): ${p.description}`,
        '49%',
        versions
      );
    });
    projectRows.push(`<p align="center">\n  ${pair.join('&nbsp;\n  ')}\n</p>`);
  }

  const linkRow = links
    .map((l, idx) =>
      linkedPictureTag(l.url, `link-${idx + 1}`, `${l.label} (${l.handle})`, linkWidth, versions)
    )
    .join('&nbsp;\n  ');

  const hasAbout = Array.isArray(config.about) && config.about.length > 0;
  const hasProjectsMore = Boolean(config.projectsMore && config.projectsMore.url);
  return [
    `<p align="center">`,
    `  ${pictureTag('header', `${config.headerName} — ${config.role} (${config.location})`, '100%', versions)}`,
    `</p>`,
    ``,
    ...(hasAbout
      ? [
          `<p align="center">`,
          `  ${pictureTag('about', `Acerca de ${config.headerName} en formato git log`, '100%', versions)}`,
          `</p>`,
          ``,
        ]
      : []),
    `<p align="center">`,
    `  ${pictureTag('stack', `Stack tecnológico de ${config.headerName}`, '100%', versions)}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('stats', `Estadísticas de GitHub de ${config.username}`, '49%', versions)}&nbsp;`,
    `  ${pictureTag('languages', `Lenguajes más usados por ${config.username}`, '49%', versions)}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('streak', `Calendario anual de contribuciones y racha más larga de ${config.username}`, '100%', versions)}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('projects-header', `Proyectos destacados de ${config.headerName}`, '100%', versions)}`,
    `</p>`,
    ``,
    ...projectRows.flatMap((row) => [row, ``]),
    ...(hasProjectsMore
      ? [
          `<p align="center">`,
          `  ${linkedPictureTag(config.projectsMore.url, 'projects-more', `${config.projectsMore.label || 'Ver más proyectos'} en GitHub`, '100%', versions)}`,
          `</p>`,
          ``,
        ]
      : []),
    `<p align="center">`,
    `  ${linkRow}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('footer', `${config.footer?.command || 'git push origin main'} — ${config.footer?.doneText || 'Todo actualizado'}`, '100%', versions)}`,
    `</p>`,
    ``,
  ].join('\n');
}

// ============================================================================
// MAIN
// ============================================================================
async function main() {
  const [configRaw, regFont, boldFont] = await Promise.all([
    readFile(CONFIG_PATH, 'utf8'),
    readFile(FONT_REGULAR_PATH),
    readFile(FONT_BOLD_PATH),
  ]);
  fontRegularBuf = regFont;
  fontBoldBuf = boldFont;

  const config = JSON.parse(configRaw);
  const [portraitGrid, ghData] = await Promise.all([
    loadPortraitGrid(config),
    loadGitHubData(config),
  ]);

  await mkdir(CARDS_DIR, { recursive: true });

  const hasAbout = Array.isArray(config.about) && config.about.length > 0;
  const jobs = [];
  for (const mode of ['light', 'dark']) {
    jobs.push(['header', mode, () => renderHeaderCard(config, portraitGrid, mode)]);
    if (hasAbout) {
      jobs.push(['about', mode, () => renderAboutCard(config, mode)]);
    }
    jobs.push(['stack', mode, () => renderStackCard(config, mode)]);
    jobs.push(['stats', mode, () => renderStatsCard(config, ghData, mode)]);
    jobs.push(['languages', mode, () => renderLanguagesCard(config, ghData, mode)]);
    jobs.push(['streak', mode, () => renderStreakCard(config, ghData, mode)]);
    jobs.push(['projects-header', mode, () => renderProjectsHeaderCard(config, mode)]);

    (config.projects || []).slice(0, 4).forEach((proj, idx) => {
      jobs.push([`project-${idx + 1}`, mode, () => renderProjectCard(config, proj, idx, mode)]);
    });

    if (config.projectsMore && config.projectsMore.url) {
      jobs.push(['projects-more', mode, () => renderProjectsMoreCard(config, mode)]);
    }

    const linkList = (config.links || []).slice(0, 5);
    linkList.forEach((link, idx) => {
      jobs.push([`link-${idx + 1}`, mode, () => renderLinkCard(config, link, idx, linkList.length, mode)]);
    });

    jobs.push(['footer', mode, () => renderFooterCard(config, mode)]);
  }

  let totalBytes = 0;
  const filesMap = new Map();
  const writtenFiles = new Set();
  for (const [name, mode, renderFn] of jobs) {
    const svg = await renderFn();
    const hash = shortHash(svg);
    const filename = `${name}-${hash}-${mode}.svg`;
    const outPath = resolve(CARDS_DIR, filename);
    await writeFile(outPath, svg, 'utf8');
    totalBytes += Buffer.byteLength(svg, 'utf8');
    filesMap.set(`${name}-${mode}`, filename);
    writtenFiles.add(filename);
  }

  // Remove stale SVG files from previous builds so profile/cards/ stays clean
  for (const existing of await readdir(CARDS_DIR)) {
    if (existing.endsWith('.svg') && !writtenFiles.has(existing)) {
      await unlink(resolve(CARDS_DIR, existing));
    }
  }

  const readme = buildReadme(config, filesMap);
  await writeFile(README_PATH, readme, 'utf8');

  console.log(
    `[profile/render] ${jobs.length} tarjetas SVG generadas en profile/cards/ (${(totalBytes / 1024).toFixed(1)} KB total)` +
      ` · modo datos: ${ghData.isSample ? 'muestra' : 'GitHub API'}.`
  );
  console.log('[profile/render] README.md actualizado.');
}

main().catch((err) => {
  console.error('[profile/render] Error:', err);
  process.exit(1);
});
