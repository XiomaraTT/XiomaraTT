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

const INTER_400_PATH = resolve(ROOT, 'node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2');
const INTER_600_PATH = resolve(ROOT, 'node_modules/@fontsource/inter/files/inter-latin-600-normal.woff2');
const INTER_700_PATH = resolve(ROOT, 'node_modules/@fontsource/inter/files/inter-latin-700-normal.woff2');
const MONO_400_PATH = resolve(
  ROOT,
  'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'
);
const MONO_700_PATH = resolve(
  ROOT,
  'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2'
);

const SIMPLE_ICONS_BY_SLUG = new Map();
for (const icon of Object.values(simpleIcons)) {
  if (icon && typeof icon === 'object' && icon.slug && icon.path) {
    SIMPLE_ICONS_BY_SLUG.set(icon.slug.toLowerCase(), icon);
  }
}

const FALLBACK_LINE_ICONS = {
  linkedin:
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
    '<line x1="8" y1="10.5" x2="8" y2="16.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '<circle cx="8" cy="7.5" r="1.1" fill="currentColor"/>' +
    '<path d="M12 16.5v-3.5a2.2 2.2 0 0 1 4.4 0v3.5M12 10.5v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  mail:
    '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
    '<path d="M3.5 6.5L12 13l8.5-6.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  default:
    '<rect x="3" y="4" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
    '<path d="M8.5 10l-2.5 2 2.5 2M15.5 10l2.5 2-2.5 2M13 8.5l-2 7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
};

// Restrained, editorial language bar colors anchored on #10676C + clean neutrals
const LANG_BAR_PALETTES = {
  light: ['#10676C', '#2B8A90', '#4F6D7A', '#64748B', '#94A3B8', '#CBD5E1'],
  dark: ['#1B8A90', '#10676C', '#4A7C82', '#6E8898', '#52606D', '#3B4552'],
};

const PROJECT_LANG_COLORS = {
  TypeScript: { light: '#2563EB', dark: '#60A5FA' },
  JavaScript: { light: '#B45309', dark: '#FBBF24' },
  Python: { light: '#15803D', dark: '#4ADE80' },
  Java: { light: '#B45309', dark: '#F59E0B' },
  'Jupyter Notebook': { light: '#C2410C', dark: '#FB923C' },
  Dart: { light: '#0284C7', dark: '#38BDF8' },
  Go: { light: '#0284C7', dark: '#38BDF8' },
  HTML: { light: '#DC2626', dark: '#F87171' },
  CSS: { light: '#7C3AED', dark: '#A78BFA' },
};

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

function extractUsedChars(svgBody) {
  const chars = new Set([' ']);
  const textRegex = /<(?:text|tspan)\b[^>]*>([\s\S]*?)<\/(?:text|tspan)>/g;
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

let fonts = {};

async function buildFontFaceCss(chars, { useInter = true, useMono = true } = {}) {
  let css = '';
  if (useInter) {
    const [i400, i600, i700] = await Promise.all([
      subsetFont(fonts.inter400, chars, { targetFormat: 'woff2' }),
      subsetFont(fonts.inter600, chars, { targetFormat: 'woff2' }),
      subsetFont(fonts.inter700, chars, { targetFormat: 'woff2' }),
    ]);
    css +=
      `@font-face{font-family:'Inter';font-style:normal;font-weight:400;src:url('data:font/woff2;base64,${i400.toString('base64')}') format('woff2');}` +
      `@font-face{font-family:'Inter';font-style:normal;font-weight:600;src:url('data:font/woff2;base64,${i600.toString('base64')}') format('woff2');}` +
      `@font-face{font-family:'Inter';font-style:normal;font-weight:700;src:url('data:font/woff2;base64,${i700.toString('base64')}') format('woff2');}`;
  }
  if (useMono) {
    const [m400, m700] = await Promise.all([
      subsetFont(fonts.mono400, chars, { targetFormat: 'woff2' }),
      subsetFont(fonts.mono700, chars, { targetFormat: 'woff2' }),
    ]);
    css +=
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;src:url('data:font/woff2;base64,${m400.toString('base64')}') format('woff2');}` +
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;src:url('data:font/woff2;base64,${m700.toString('base64')}') format('woff2');}`;
  }
  return css;
}

async function wrapSvg({ width, height, title, desc, css, body, useInter = true, useMono = true }) {
  const chars = extractUsedChars(body);
  const fontCss = await buildFontFaceCss(chars, { useInter, useMono });
  const baseCss =
    `text{font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;}` +
    `.mono{font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;}` +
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

function cardFrame(width, height, theme, radius = 12) {
  return `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${radius}" fill="${theme.card}" stroke="${theme.border}" stroke-width="1"/>`;
}

// ============================================================================
// AVATAR / PIXEL SILHOUETTE GRID (40x40 rounded squares in restrained tones)
// ============================================================================
async function loadPortraitGrid(config) {
  const SIZE = 40;
  const avatarRel = config.avatar?.path || 'profile/avatar.png';
  const avatarPath = resolve(ROOT, avatarRel);
  const bgThreshold = config.avatar?.bgThreshold ?? 36;
  const fitMode = config.avatar?.fit || 'contain';

  if (!existsSync(avatarPath)) {
    return Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => ({ isBg: true, lum: 1 })));
  }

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

  const grid = [];
  for (let y = 0; y < SIZE; y++) {
    const row = [];
    for (let x = 0; x < SIZE; x++) {
      const pos = y * SIZE + x;
      const idx = pos * 3;
      const lum = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
      row.push({ isBg: Boolean(isBg[pos]), lum });
    }
    grid.push(row);
  }
  return grid;
}

function portraitShadeIndex(cell, mode, avatarMode = 'silhouette') {
  if (cell.isBg) return 0;
  if (avatarMode === 'silhouette') {
    const ink = 1 - cell.lum;
    if (ink < 0.16) return 0;
    if (mode === 'light') {
      return Math.min(6, Math.max(2, Math.round(1.2 + ink * 4.6)));
    }
    return Math.min(5, Math.max(2, Math.round(1.5 + ink * 3.6)));
  }
  const bucket = Math.min(5, Math.max(0, Math.floor(cell.lum * 6)));
  return mode === 'light' ? 6 - bucket : 1 + bucket;
}

// ============================================================================
// GITHUB DATA LOADER (used for Core Languages bar when github.json exists)
// ============================================================================
function buildSampleData(config) {
  return {
    isSample: true,
    username: config.username,
    languages: [
      { name: 'TypeScript', size: 380000 },
      { name: 'Python', size: 240000 },
      { name: 'HTML', size: 110000 },
      { name: 'Java', size: 70000 },
      { name: 'JavaScript', size: 60000 },
      { name: 'Otros', size: 140000 },
    ],
  };
}

async function loadGitHubData(config) {
  if (existsSync(DATA_PATH)) {
    try {
      const parsed = JSON.parse(await readFile(DATA_PATH, 'utf8'));
      if (parsed && Array.isArray(parsed.languages)) {
        return { ...parsed, isSample: false };
      }
    } catch {}
  }
  return buildSampleData(config);
}

function allocatePercentages(languages) {
  const valid = (languages || []).filter((l) => l.size > 0);
  if (valid.length === 0) return [{ name: 'TypeScript', pct: 100 }];
  const top = valid.slice(0, 5);
  const restSize = valid.slice(5).reduce((sum, l) => sum + l.size, 0);
  const combined = restSize > 0 ? [...top, { name: 'Otros', size: restSize }] : top;
  const total = combined.reduce((sum, l) => sum + l.size, 0);

  const exact = combined.map((l) => ({ name: l.name, raw: (l.size / total) * 100 }));
  const floored = exact.map((e) => ({ name: e.name, pct: Math.floor(e.raw), rem: e.raw - Math.floor(e.raw) }));
  let remaining = 100 - floored.reduce((s, e) => s + e.pct, 0);
  const byRem = [...floored].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < remaining; i++) {
    byRem[i % byRem.length].pct += 1;
  }
  return floored.filter((e) => e.pct > 0);
}

// ============================================================================
// CARD 1: EXECUTIVE HERO HEADER (1280 x 304)
// ============================================================================
async function renderHeaderCard(config, portraitGrid, mode) {
  const W = 1280;
  const H = 304;
  const theme = config.theme[mode];
  const shades = theme.portraitShades;
  const avatarMode = config.avatar?.mode || 'silhouette';

  // Left: refined 232x232 minimalist avatar frame containing the 40x40 pixel Dino
  const frameX = 36;
  const frameY = 36;
  const frameSize = 232;
  const pX0 = frameX + 10;
  const pY0 = frameY + 10;
  const pStep = 5.3;
  const pSize = 4.3;
  const pBuckets = 16;

  const cssParts = [
    `@keyframes fadeUp{0%{opacity:0;transform:translateY(8px)}100%{opacity:1;transform:translateY(0)}}`,
    `.h1{animation:fadeUp 0.9s cubic-bezier(.22,1,.36,1) 1 both;}`,
    `.h2{animation:fadeUp 0.9s cubic-bezier(.22,1,.36,1) 0.14s 1 both;}`,
    `.h3{animation:fadeUp 0.9s cubic-bezier(.22,1,.36,1) 0.28s 1 both;}`,
  ];

  for (let b = 0; b < pBuckets; b++) {
    const s = (b * 3.5).toFixed(1);
    const e = Math.min(100, b * 3.5 + 24).toFixed(1);
    cssParts.push(
      `@keyframes dp${b}{0%,${s}%{opacity:.12;transform:scale(.6)}${e}%,100%{opacity:1;transform:scale(1)}}` +
        `.dp${b}{transform-box:fill-box;transform-origin:center;animation:dp${b} 1.5s cubic-bezier(.22,1,.36,1) 1 forwards;}`
    );
  }

  let avatarSvg =
    `<rect x="${frameX}" y="${frameY}" width="${frameSize}" height="${frameSize}" rx="12" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>`;

  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      const shadeIdx = portraitShadeIndex(portraitGrid[y][x], mode, avatarMode);
      const fill = shades[shadeIdx];
      const rx = (pX0 + x * pStep).toFixed(1);
      const ry = (pY0 + y * pStep).toFixed(1);
      if (shadeIdx === 0) {
        avatarSvg += `<rect x="${rx}" y="${ry}" width="${pSize}" height="${pSize}" rx="1" fill="${fill}" opacity="0.55"/>`;
      } else {
        const diag = Math.floor(((x + y) / 78) * (pBuckets - 1));
        avatarSvg += `<rect class="dp${diag}" x="${rx}" y="${ry}" width="${pSize}" height="${pSize}" rx="1" fill="${fill}"/>`;
      }
    }
  }

  // Right: Executive typography block (Linear / Vercel aesthetic)
  const rx0 = 312;
  const rightEdge = W - 40;

  // Top-right status badge
  const statusText = String(config.statusBadge || 'Open to Work');
  const statusW = Math.max(118, Math.round(statusText.length * 7.6 + 34));
  const statusX = rightEdge - statusW;

  const eyebrowSvg =
    `<g class="h1">` +
    `<rect x="${rx0}" y="44" width="8" height="8" rx="2" fill="${theme.accent}"/>` +
    `<text class="mono" x="${rx0 + 18}" y="52" font-size="13" font-weight="400" fill="${theme.muted}">@${esc(config.username)}  ·  ${esc(config.location)}</text>` +
    `<rect x="${statusX}" y="36" width="${statusW}" height="26" rx="13" fill="${theme.accentSoft}" stroke="${theme.accentBorder}" stroke-width="1"/>` +
    `<circle cx="${statusX + 14}" cy="49" r="3.5" fill="${theme.accent}"/>` +
    `<text x="${statusX + 25}" y="53" font-size="12" font-weight="600" fill="${theme.accent}">${esc(statusText)}</text>` +
    `</g>`;

  const fullName = String(config.fullName || config.headerName || config.username);
  const roleLines = wrapText(config.role || '', 78, 2);
  const roleSvg = roleLines
    .map(
      (line, idx) =>
        `<text x="${rx0}" y="${152 + idx * 24}" font-size="16" font-weight="400" fill="${theme.muted}">${esc(line)}</text>`
    )
    .join('');

  const dividerY = roleLines.length > 1 ? 204 : 186;

  // Focus Pillars along bottom
  const focusAreas = (config.focusAreas || []).slice(0, 3);
  let pillarX = rx0;
  const pillarY = dividerY + 26;
  let pillarsSvg = '';
  for (const area of focusAreas) {
    const label = String(area);
    const pw = Math.round(label.length * 7.5 + 34);
    pillarsSvg +=
      `<rect x="${pillarX}" y="${pillarY}" width="${pw}" height="32" rx="8" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
      `<rect x="${pillarX + 12}" y="${pillarY + 12.5}" width="7" height="7" rx="1.8" fill="${theme.accent}"/>` +
      `<text x="${pillarX + 26}" y="${pillarY + 20.5}" font-size="12.5" font-weight="600" fill="${theme.text}">${esc(label)}</text>`;
    pillarX += pw + 12;
  }

  // Subtle top accent hairline (2px x 64px) on the card's left edge for quiet signature branding
  const accentBar = `<rect x="0.5" y="40" width="3" height="56" rx="1.5" fill="${theme.accent}"/>`;

  const body =
    cardFrame(W, H, theme) +
    accentBar +
    avatarSvg +
    eyebrowSvg +
    `<g class="h2">` +
    `<text x="${rx0}" y="114" font-size="38" font-weight="700" letter-spacing="-0.8" fill="${theme.text}">${esc(fullName)}</text>` +
    roleSvg +
    `</g>` +
    `<line x1="${rx0}" y1="${dividerY}" x2="${rightEdge}" y2="${dividerY}" stroke="${theme.border}" stroke-width="1"/>` +
    `<g class="h3">${pillarsSvg}</g>`;

  return wrapSvg({
    width: W,
    height: H,
    title: `${fullName} — ${config.role}`,
    desc: `Perfil profesional de ${fullName} (@${config.username}), ${config.role}, ${config.location}`,
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 2: TECH STACK (1280 x 284, clean monochrome Swiss-grid tiles)
// ============================================================================
async function renderStackCard(config, mode) {
  const W = 1280;
  const tools = (config.stack || []).slice(0, 16);
  const cols = 8;
  const rows = Math.max(1, Math.ceil(tools.length / cols));
  const padX = 36;
  const gap = 14;
  const tileW = Math.floor((W - padX * 2 - gap * (cols - 1)) / cols); // 138px
  const tileH = 92;
  const startY = 74;
  const H = startY + rows * tileH + Math.max(0, rows - 1) * gap + 28;
  const theme = config.theme[mode];

  const cssParts = [
    `@keyframes tileIn{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:translateY(0)}}`,
  ];

  let tilesSvg = '';
  tools.forEach((tool, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = padX + c * (tileW + gap);
    const y = startY + r * (tileH + gap);
    const delay = (idx * 0.045).toFixed(3);
    cssParts.push(`.st${idx}{animation:tileIn 0.55s cubic-bezier(.22,1,.36,1) ${delay}s 1 both;}`);

    const iconSvg = renderIconSvg(tool.icon, x + Math.floor((tileW - 28) / 2), y + 18, 28, theme.text);
    const label = String(tool.name);

    tilesSvg +=
      `<g class="st${idx}">` +
      `<rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
      iconSvg +
      `<text x="${x + tileW / 2}" y="${y + 72}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${theme.muted}">${esc(label)}</text>` +
      `</g>`;
  });

  const headerSvg =
    `<rect x="36" y="29" width="8" height="8" rx="2" fill="${theme.accent}"/>` +
    `<text x="54" y="38" font-size="15" font-weight="700" fill="${theme.text}">Tech Stack</text>` +
    `<text class="mono" x="${W - 36}" y="37" text-anchor="end" font-size="12" font-weight="400" fill="${theme.muted}">Full-Stack · AI &amp; Data · Cloud</text>` +
    `<line x1="36" y1="54" x2="${W - 36}" y2="54" stroke="${theme.border}" stroke-width="1"/>`;

  const body = cardFrame(W, H, theme) + headerSvg + tilesSvg;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Tech Stack',
    desc: `Tecnologías principales: ${tools.map((t) => t.name).join(', ')}`,
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 3A: CORE LANGUAGES DONUT CHART (Half width 630 x 304)
// ============================================================================
async function renderLanguagesCard(config, data, mode) {
  const W = 630;
  const H = 304;
  const theme = config.theme[mode];
  const palette = LANG_BAR_PALETTES[mode];
  const alloc = allocatePercentages(data.languages);

  const cx = 142;
  const cy = 180;
  const r = 74;
  const strokeW = 22;
  const C = 2 * Math.PI * r; // ~464.96

  const cssParts = [
    `@keyframes arcIn{0%{opacity:0;transform:scale(.94)}100%{opacity:1;transform:scale(1)}}`,
    `@keyframes legIn{0%{opacity:0;transform:translateX(6px)}100%{opacity:1;transform:translateX(0)}}`,
    `.donut-ring{transform-box:fill-box;transform-origin:center;animation:arcIn 0.9s cubic-bezier(.22,1,.36,1) 1 both;}`,
  ];

  // Build crisp segmented donut arcs starting cleanly at 12 o'clock (-90deg)
  let offset = 0;
  let arcsSvg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${theme.surfaceAlt}" stroke-width="${strokeW}"/>`;
  alloc.forEach((lang, idx) => {
    const rawLen = (lang.pct / 100) * C;
    const gap = alloc.length > 1 ? Math.min(3.2, rawLen * 0.35) : 0;
    const segLen = Math.max(1.5, rawLen - gap);
    const dashArray = `${segLen.toFixed(2)} ${(C - segLen).toFixed(2)}`;
    const dashOffset = (-offset).toFixed(2);
    const color = palette[idx % palette.length];
    const delay = (0.08 + idx * 0.08).toFixed(2);
    cssParts.push(
      `@keyframes seg${idx}{0%{stroke-dasharray:0 ${C.toFixed(2)};opacity:.4}100%{stroke-dasharray:${dashArray};opacity:1}}` +
        `.seg${idx}{animation:seg${idx} 0.95s cubic-bezier(.22,1,.36,1) ${delay}s 1 both;}`
    );
    arcsSvg += `<circle class="seg${idx}" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-dasharray="${dashArray}" stroke-dashoffset="${dashOffset}" transform="rotate(-90 ${cx} ${cy})"/>`;
    offset += rawLen;
  });

  // Center focus stat (top language percentage + name)
  const topLang = alloc[0] || { name: 'Code', pct: 100 };
  const centerSvg =
    `<g class="donut-ring">` +
    `<text x="${cx}" y="${cy + 2}" text-anchor="middle" font-size="28" font-weight="700" letter-spacing="-0.8" fill="${theme.text}">${topLang.pct}%</text>` +
    `<text class="mono" x="${cx}" y="${cy + 22}" text-anchor="middle" font-size="11" font-weight="400" fill="${theme.muted}">${esc(topLang.name)}</text>` +
    `</g>`;

  // Clean vertical legend on the right
  const legX = 264;
  const legRight = W - 28;
  const rowCount = alloc.length;
  const rowStep = rowCount <= 5 ? 36 : 31;
  const legStartY = Math.round(cy - ((rowCount - 1) * rowStep) / 2 + 4);
  let legendSvg = '';

  alloc.forEach((lang, idx) => {
    const y = legStartY + idx * rowStep;
    const color = palette[idx % palette.length];
    const delay = (0.14 + idx * 0.06).toFixed(2);
    cssParts.push(`.ll${idx}{animation:legIn 0.55s ease-out ${delay}s 1 both;}`);

    legendSvg +=
      `<g class="ll${idx}">` +
      `<rect x="${legX}" y="${y - 9.5}" width="10" height="10" rx="3" fill="${color}"/>` +
      `<text x="${legX + 18}" y="${y}" font-size="13.5" font-weight="600" fill="${theme.text}">${esc(lang.name)}</text>` +
      `<text class="mono" x="${legRight}" y="${y}" text-anchor="end" font-size="12.5" font-weight="400" fill="${theme.muted}">${lang.pct}%</text>` +
      (idx < rowCount - 1
        ? `<line x1="${legX}" y1="${y + Math.round(rowStep * 0.48)}" x2="${legRight}" y2="${y + Math.round(rowStep * 0.48)}" stroke="${theme.border}" stroke-width="1" opacity="0.55"/>`
        : '') +
      `</g>`;
  });

  const rightLabel = data.isSample ? 'Datos de muestra' : 'Repositorios públicos';
  const headerSvg =
    `<rect x="28" y="25" width="8" height="8" rx="2" fill="${theme.accent}"/>` +
    `<text x="44" y="34" font-size="15" font-weight="700" fill="${theme.text}">Lenguajes Principales</text>` +
    `<text class="mono" x="${W - 28}" y="33" text-anchor="end" font-size="11.5" font-weight="400" fill="${theme.muted}">${esc(rightLabel)}</text>` +
    `<line x1="28" y1="52" x2="${W - 28}" y2="52" stroke="${theme.border}" stroke-width="1"/>`;

  const body = cardFrame(W, H, theme) + headerSvg + arcsSvg + centerSvg + legendSvg;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Lenguajes Principales',
    desc: alloc.map((l) => `${l.name} ${l.pct}%`).join(', '),
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 3B: TECHNICAL FOCUS CARD (Half width 630 x 304)
// ============================================================================
async function renderFocusCard(config, mode) {
  const W = 630;
  const H = 304;
  const theme = config.theme[mode];
  const areas = (config.technicalFocus || []).slice(0, 4);

  const cssParts = [
    `@keyframes rowIn{0%{opacity:0;transform:translateY(5px)}100%{opacity:1;transform:translateY(0)}}`,
    `@keyframes barFill{0%{transform:scaleX(0);opacity:.4}100%{transform:scaleX(1);opacity:1}}`,
  ];

  const startY = 82;
  const rowStep = 55;
  const x0 = 28;
  const rightX = W - 28;
  const barW = rightX - x0; // 574px
  const segCount = 24;
  const segGap = 4;
  const segW = (barW - segGap * (segCount - 1)) / segCount;

  let rowsSvg = '';
  areas.forEach((item, idx) => {
    const y = startY + idx * rowStep;
    const delay = (0.08 + idx * 0.09).toFixed(2);
    const barDelay = (0.16 + idx * 0.09).toFixed(2);
    cssParts.push(
      `.fr${idx}{animation:rowIn 0.55s ease-out ${delay}s 1 both;}` +
        `.fb${idx}{transform-box:fill-box;transform-origin:left center;animation:barFill 0.85s cubic-bezier(.22,1,.36,1) ${barDelay}s 1 both;}`
    );

    const pct = Math.max(10, Math.min(100, Number(item.level) || 80));
    const filledSegs = Math.round((pct / 100) * segCount);
    const barY = y + 14;

    let trackSvg = '';
    let fillSvg = '';
    for (let s = 0; s < segCount; s++) {
      const sx = (x0 + s * (segW + segGap)).toFixed(1);
      const sw = segW.toFixed(1);
      trackSvg += `<rect x="${sx}" y="${barY}" width="${sw}" height="8" rx="2" fill="${theme.surfaceAlt}"/>`;
      if (s < filledSegs) {
        // Subtle restrained depth gradient across blocks: deep teal to accent
        const fill =
          mode === 'dark'
            ? s < filledSegs * 0.45
              ? theme.accentDeep || '#10676C'
              : theme.accent
            : s < filledSegs * 0.5
              ? '#2B8A90'
              : theme.accent;
        fillSvg += `<rect x="${sx}" y="${barY}" width="${sw}" height="8" rx="2" fill="${fill}"/>`;
      }
    }

    rowsSvg +=
      `<g class="fr${idx}">` +
      `<text x="${x0}" y="${y}" font-size="13.5" font-weight="600" fill="${theme.text}">${esc(item.area)}</text>` +
      `<text class="mono" x="${rightX}" y="${y}" text-anchor="end" font-size="11" font-weight="400" fill="${theme.muted}">${esc(item.tools)}</text>` +
      trackSvg +
      `<g class="fb${idx}">${fillSvg}</g>` +
      `</g>`;
  });

  const headerSvg =
    `<rect x="28" y="25" width="8" height="8" rx="2" fill="${theme.accent}"/>` +
    `<text x="44" y="34" font-size="15" font-weight="700" fill="${theme.text}">Enfoque Técnico</text>` +
    `<text class="mono" x="${W - 28}" y="33" text-anchor="end" font-size="11.5" font-weight="400" fill="${theme.muted}">Core Engineering</text>` +
    `<line x1="28" y1="52" x2="${W - 28}" y2="52" stroke="${theme.border}" stroke-width="1"/>`;

  const body = cardFrame(W, H, theme) + headerSvg + rowsSvg;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Enfoque Técnico',
    desc: areas.map((a) => `${a.area}: ${a.tools}`).join(' | '),
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 4A: PROJECTS HEADER (1280 x 62)
// ============================================================================
async function renderProjectsHeaderCard(config, mode) {
  const W = 1280;
  const H = 62;
  const theme = config.theme[mode];
  const count = (config.projects || []).slice(0, 4).length;

  const cssParts = [
    `@keyframes secIn{0%{opacity:0}100%{opacity:1}}`,
    `.sec{animation:secIn 0.6s ease-out 1 forwards;}`,
  ];

  const body =
    cardFrame(W, H, theme) +
    `<g class="sec">` +
    `<rect x="36" y="27" width="8" height="8" rx="2" fill="${theme.accent}"/>` +
    `<text x="54" y="36" font-size="15" font-weight="700" fill="${theme.text}">Proyectos Destacados</text>` +
    `<text class="mono" x="${W - 36}" y="35" text-anchor="end" font-size="12" font-weight="400" fill="${theme.muted}">${count} repositorios seleccionados</text>` +
    `</g>`;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Proyectos Destacados',
    desc: 'Sección de proyectos destacados',
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 4B: INDIVIDUAL PROJECT CARD (Half width 630 x 198, Linear/Vercel style)
// ============================================================================
async function renderProjectCard(config, project, index, mode) {
  const W = 630;
  const H = 198;
  const theme = config.theme[mode];

  const delay = (index * 0.08).toFixed(2);
  const cssParts = [
    `@keyframes pFade{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:translateY(0)}}`,
    `.pcard{animation:pFade 0.65s cubic-bezier(.22,1,.36,1) ${delay}s 1 both;}`,
  ];

  // Top-right crisp vector arrow-up-right icon
  const arrowIcon =
    `<g transform="translate(${W - 46}, 26)" stroke="${theme.subtle}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M4 12L12 4M6 4h6v6"/>` +
    `</g>`;

  const descLines = wrapText(project.description, 62, 2);
  const descSvg = descLines
    .map(
      (line, i) =>
        `<text x="28" y="${90 + i * 22}" font-size="14" font-weight="400" fill="${theme.muted}">${esc(line)}</text>`
    )
    .join('');

  const langColorEntry = PROJECT_LANG_COLORS[project.language];
  const langColor = langColorEntry ? langColorEntry[mode] : theme.accent;

  // Minimalist neutral pill tags bottom-right
  const tags = (project.tags || []).slice(0, 3);
  let tagCursorX = W - 28;
  let tagsSvg = '';
  for (let i = tags.length - 1; i >= 0; i--) {
    const label = String(tags[i]);
    const pillW = Math.max(54, Math.round(label.length * 7.2 + 20));
    tagCursorX -= pillW;
    tagsSvg +=
      `<rect x="${tagCursorX}" y="150" width="${pillW}" height="24" rx="6" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
      `<text class="mono" x="${tagCursorX + pillW / 2}" y="166" text-anchor="middle" font-size="11" font-weight="400" fill="${theme.muted}">${esc(label)}</text>`;
    tagCursorX -= 8;
  }

  const body =
    cardFrame(W, H, theme) +
    `<g class="pcard">` +
    `<rect x="28" y="24" width="24" height="3" rx="1.5" fill="${theme.accent}"/>` +
    arrowIcon +
    `<text x="28" y="56" font-size="18" font-weight="700" letter-spacing="-0.3" fill="${theme.text}">${esc(project.name)}</text>` +
    descSvg +
    `<line x1="28" y1="136" x2="${W - 28}" y2="136" stroke="${theme.border}" stroke-width="1"/>` +
    `<circle cx="34" cy="162" r="4.5" fill="${langColor}"/>` +
    `<text x="46" y="166" font-size="13" font-weight="600" fill="${theme.text}">${esc(project.language)}</text>` +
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
// CARD 4C: PROJECTS "VER MÁS" CTA BAR (1280 x 62)
// ============================================================================
async function renderProjectsMoreCard(config, mode) {
  const W = 1280;
  const H = 62;
  const theme = config.theme[mode];
  const more = config.projectsMore || {};
  const label = more.label || 'Todos los repositorios';
  const sublabel = more.sublabel || `github.com/${config.username}`;
  const buttonText = more.buttonText || 'Ver más';

  const cssParts = [
    `@keyframes mIn{0%{opacity:0;transform:translateY(4px)}100%{opacity:1;transform:translateY(0)}}`,
    `.mbar{animation:mIn 0.65s ease-out 1 forwards;}`,
  ];

  const btnW = 112;
  const btnX = W - 28 - btnW;
  const body =
    cardFrame(W, H, theme) +
    `<g class="mbar">` +
    `<text x="36" y="36" font-size="14" font-weight="600" fill="${theme.text}">${esc(label)}</text>` +
    `<text class="mono" x="218" y="36" font-size="12.5" font-weight="400" fill="${theme.muted}">${esc(sublabel)}</text>` +
    `<rect x="${btnX}" y="15" width="${btnW}" height="32" rx="8" fill="${theme.accentSoft}" stroke="${theme.accentBorder}" stroke-width="1"/>` +
    `<text x="${btnX + 18}" y="35" font-size="13" font-weight="600" fill="${theme.accent}">${esc(buttonText)}</text>` +
    `<path d="M${btnX + 82} 31h12m-4.5-4.5L94 31l-4.5 4.5" transform="translate(${btnX + 82 - 82}, 0)" fill="none" stroke="${theme.accent}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</g>`;

  // Fix arrow path coordinates directly (no offset math ambiguity)
  const cleanBody =
    cardFrame(W, H, theme) +
    `<g class="mbar">` +
    `<text x="36" y="36" font-size="14" font-weight="600" fill="${theme.text}">${esc(label)}</text>` +
    `<text class="mono" x="218" y="36" font-size="12.5" font-weight="400" fill="${theme.muted}">${esc(sublabel)}</text>` +
    `<rect x="${btnX}" y="15" width="${btnW}" height="32" rx="8" fill="${theme.accentSoft}" stroke="${theme.accentBorder}" stroke-width="1"/>` +
    `<text x="${btnX + 18}" y="35" font-size="13" font-weight="600" fill="${theme.accent}">${esc(buttonText)}</text>` +
    `<path d="M${btnX + 82} 31h12m-4.5-4.5l4.5 4.5-4.5 4.5" fill="none" stroke="${theme.accent}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</g>`;

  return wrapSvg({
    width: W,
    height: H,
    title: `${label} - ${buttonText}`,
    desc: `${label} (${sublabel})`,
    css: cssParts.join(''),
    body: cleanBody,
  });
}

// ============================================================================
// CARD 5: CONTACT & SOCIAL LINK BUTTONS (Row 1: 416x82 x3 | Row 2: 630x76 x2)
// ============================================================================
async function renderLinkCard(config, link, { width, height, index, mode }) {
  const W = width;
  const H = height;
  const theme = config.theme[mode];
  const delay = (index * 0.06).toFixed(2);

  const cssParts = [
    `@keyframes lkIn{0%{opacity:0;transform:translateY(5px)}100%{opacity:1;transform:translateY(0)}}`,
    `.lk{animation:lkIn 0.55s ease-out ${delay}s 1 both;}`,
  ];

  const badgeSize = 44;
  const badgeX = 18;
  const badgeY = Math.round((H - badgeSize) / 2);
  const iconSize = 21;
  const iconX = badgeX + Math.round((badgeSize - iconSize) / 2);
  const iconY = badgeY + Math.round((badgeSize - iconSize) / 2);
  const textX = badgeX + badgeSize + 16;

  const rawHandle = String(link.handle || '');
  const maxHandle = W >= 500 ? 38 : 32;
  const handle = rawHandle.length > maxHandle ? rawHandle.slice(0, maxHandle - 1) + '.' : rawHandle;

  const tagPill = link.tag
    ? (() => {
        const tw = Math.round(link.tag.length * 7 + 20);
        const tx = W - 44 - tw;
        return (
          `<rect x="${tx}" y="${Math.round((H - 22) / 2)}" width="${tw}" height="22" rx="6" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
          `<text class="mono" x="${tx + tw / 2}" y="${Math.round(H / 2 + 4)}" text-anchor="middle" font-size="10.5" fill="${theme.muted}">${esc(link.tag)}</text>`
        );
      })()
    : '';

  const arrowIcon =
    `<g transform="translate(${W - 32}, ${Math.round((H - 14) / 2)})" stroke="${theme.subtle}" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M3 11L11 3M5 3h6v6"/>` +
    `</g>`;

  const body =
    cardFrame(W, H, theme) +
    `<g class="lk">` +
    `<rect x="${badgeX}" y="${badgeY}" width="${badgeSize}" height="${badgeSize}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>` +
    renderIconSvg(link.icon, iconX, iconY, iconSize, theme.accent) +
    `<text x="${textX}" y="${Math.round(H / 2 - 4)}" font-size="14.5" font-weight="700" fill="${theme.text}">${esc(link.label)}</text>` +
    `<text class="mono" x="${textX}" y="${Math.round(H / 2 + 15)}" font-size="12" font-weight="400" fill="${theme.muted}">${esc(handle)}</text>` +
    tagPill +
    arrowIcon +
    `</g>`;

  return wrapSvg({
    width: W,
    height: H,
    title: `${link.label} - ${link.handle}`,
    desc: `Enlace de contacto: ${link.label} (${link.handle})`,
    css: cssParts.join(''),
    body,
  });
}

// ============================================================================
// CARD 6: MINIMALIST FOOTER (1280 x 56)
// ============================================================================
async function renderFooterCard(config, mode) {
  const W = 1280;
  const H = 56;
  const theme = config.theme[mode];
  const leftText = config.footer?.left || `${config.fullName || config.username} · Software Engineering`;
  const rightText = config.footer?.right || config.location || '';

  const body =
    cardFrame(W, H, theme) +
    `<rect x="36" y="24" width="8" height="8" rx="2" fill="${theme.accent}"/>` +
    `<text x="54" y="32" font-size="13" font-weight="600" fill="${theme.muted}">${esc(leftText)}</text>` +
    `<text class="mono" x="${W - 36}" y="32" text-anchor="end" font-size="12" font-weight="400" fill="${theme.subtle}">${esc(rightText)}</text>`;

  return wrapSvg({
    width: W,
    height: H,
    title: leftText,
    desc: `${leftText} - ${rightText}`,
    css: '',
    body,
  });
}

// ============================================================================
// README.md GENERATOR (<picture> with prefers-color-scheme + hashed filenames)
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

function linkedPictureTag(url, name, alt, width, filesMap) {
  return `<a href="${url}">${pictureTag(name, alt, width, filesMap)}</a>`;
}

function buildReadme(config, filesMap) {
  const projects = (config.projects || []).slice(0, 4);
  const primaryLinks = (config.primaryLinks || []).slice(0, 3);
  const socialLinks = (config.socialLinks || []).slice(0, 2);
  const showLanguages = config.sections?.languages !== false;
  const showFocus = config.sections?.focus !== false && Array.isArray(config.technicalFocus) && config.technicalFocus.length > 0;
  const hasProjectsMore = Boolean(config.projectsMore && config.projectsMore.url);

  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2).map((p, offset) => {
      const idx = i + offset + 1;
      return linkedPictureTag(
        p.url,
        `project-${idx}`,
        `Proyecto ${p.name} (${p.language}): ${p.description}`,
        '49%',
        filesMap
      );
    });
    projectRows.push(`<p align="center">\n  ${pair.join('&nbsp;\n  ')}\n</p>`);
  }

  const primaryWidth = primaryLinks.length <= 2 ? '49%' : '32%';
  const primaryLinkRow = primaryLinks
    .map((l, idx) =>
      linkedPictureTag(l.url, `contact-${idx + 1}`, `${l.label} (${l.handle})`, primaryWidth, filesMap)
    )
    .join('&nbsp;\n  ');

  const socialLinkRow = socialLinks
    .map((l, idx) =>
      linkedPictureTag(l.url, `social-${idx + 1}`, `${l.label} (${l.handle})`, '49%', filesMap)
    )
    .join('&nbsp;\n  ');

  return [
    `<p align="center">`,
    `  ${pictureTag('header', `${config.fullName || config.headerName} — ${config.role}`, '100%', filesMap)}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('stack', `Tech Stack de ${config.fullName || config.headerName}`, '100%', filesMap)}`,
    `</p>`,
    ``,
    ...(showLanguages && showFocus
      ? [
          `<p align="center">`,
          `  ${pictureTag('languages', `Lenguajes principales de ${config.username}`, '49%', filesMap)}&nbsp;`,
          `  ${pictureTag('focus', `Enfoque técnico de ${config.fullName || config.headerName}`, '49%', filesMap)}`,
          `</p>`,
          ``,
        ]
      : showLanguages
        ? [
            `<p align="center">`,
            `  ${pictureTag('languages', `Lenguajes principales de ${config.username}`, '100%', filesMap)}`,
            `</p>`,
            ``,
          ]
        : []),
    `<p align="center">`,
    `  ${pictureTag('projects-header', `Proyectos destacados de ${config.fullName || config.headerName}`, '100%', filesMap)}`,
    `</p>`,
    ``,
    ...projectRows.flatMap((row) => [row, ``]),
    ...(hasProjectsMore
      ? [
          `<p align="center">`,
          `  ${linkedPictureTag(config.projectsMore.url, 'projects-more', `${config.projectsMore.label || 'Ver más proyectos'} en GitHub`, '100%', filesMap)}`,
          `</p>`,
          ``,
        ]
      : []),
    `<p align="center">`,
    `  ${primaryLinkRow}`,
    `</p>`,
    ``,
    ...(socialLinks.length > 0
      ? [`<p align="center">`, `  ${socialLinkRow}`, `</p>`, ``]
      : []),
    `<p align="center">`,
    `  ${pictureTag('footer', config.footer?.left || config.fullName || config.username, '100%', filesMap)}`,
    `</p>`,
    ``,
  ].join('\n');
}

// ============================================================================
// MAIN
// ============================================================================
async function main() {
  const [configRaw, inter400, inter600, inter700, mono400, mono700] = await Promise.all([
    readFile(CONFIG_PATH, 'utf8'),
    readFile(INTER_400_PATH),
    readFile(INTER_600_PATH),
    readFile(INTER_700_PATH),
    readFile(MONO_400_PATH),
    readFile(MONO_700_PATH),
  ]);
  fonts = { inter400, inter600, inter700, mono400, mono700 };

  const config = JSON.parse(configRaw);
  const [portraitGrid, ghData] = await Promise.all([
    loadPortraitGrid(config),
    loadGitHubData(config),
  ]);

  await mkdir(CARDS_DIR, { recursive: true });

  const showLanguages = config.sections?.languages !== false;
  const showFocus = config.sections?.focus !== false && Array.isArray(config.technicalFocus) && config.technicalFocus.length > 0;
  const projects = (config.projects || []).slice(0, 4);
  const primaryLinks = (config.primaryLinks || []).slice(0, 3);
  const socialLinks = (config.socialLinks || []).slice(0, 2);

  const jobs = [];
  for (const mode of ['light', 'dark']) {
    jobs.push(['header', mode, () => renderHeaderCard(config, portraitGrid, mode)]);
    jobs.push(['stack', mode, () => renderStackCard(config, mode)]);
    if (showLanguages) {
      jobs.push(['languages', mode, () => renderLanguagesCard(config, ghData, mode)]);
    }
    if (showFocus) {
      jobs.push(['focus', mode, () => renderFocusCard(config, mode)]);
    }
    jobs.push(['projects-header', mode, () => renderProjectsHeaderCard(config, mode)]);

    projects.forEach((proj, idx) => {
      jobs.push([`project-${idx + 1}`, mode, () => renderProjectCard(config, proj, idx, mode)]);
    });

    if (config.projectsMore && config.projectsMore.url) {
      jobs.push(['projects-more', mode, () => renderProjectsMoreCard(config, mode)]);
    }

    const primaryCardW = primaryLinks.length <= 2 ? 630 : 416;
    const primaryCardH = primaryLinks.length <= 2 ? 74 : 82;
    primaryLinks.forEach((link, idx) => {
      jobs.push([
        `contact-${idx + 1}`,
        mode,
        () => renderLinkCard(config, link, { width: primaryCardW, height: primaryCardH, index: idx, mode }),
      ]);
    });

    socialLinks.forEach((link, idx) => {
      jobs.push([
        `social-${idx + 1}`,
        mode,
        () => renderLinkCard(config, link, { width: 630, height: 74, index: idx + primaryLinks.length, mode }),
      ]);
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

  // Clean up old hashed SVG files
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
