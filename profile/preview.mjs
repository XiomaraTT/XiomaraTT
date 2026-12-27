import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const README_PATH = resolve(ROOT, 'README.md');
const PORT = Number(process.env.PORT || 4173);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function renderModeHtml(readmeRaw, mode) {
  // Replace <picture> with a direct <img> pointing to the selected theme SVG
  // so the preview can force Light or Dark regardless of OS theme
  return readmeRaw.replace(
    /<picture><source media="\(prefers-color-scheme: dark\)" srcset="([^"]+)"><source media="\(prefers-color-scheme: light\)" srcset="([^"]+)"><img alt="([^"]*)" src="[^"]+" width="([^"]+)"><\/picture>/g,
    (_, darkSrc, lightSrc, alt, width) => {
      const target = mode === 'dark' ? darkSrc : lightSrc;
      return `<img alt="${alt}" src="/${target}" width="${width}" class="card-img">`;
    }
  );
}

async function buildPreviewPage() {
  const readmeRaw = await readFile(README_PATH, 'utf8');
  const lightBody = renderModeHtml(readmeRaw, 'light');
  const darkBody = renderModeHtml(readmeRaw, 'dark');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Vista previa · GitHub Profile README</title>
  <style>
    :root {
      --bar-bg: #161b22;
      --bar-border: #30363d;
      --bar-text: #e6edf3;
      --accent: #39d353;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #0d1117;
      color: #e6edf3;
      min-height: 100vh;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 24px;
      background: var(--bar-bg);
      border-bottom: 1px solid var(--bar-border);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 600;
      font-size: 14px;
    }
    .brand-dot {
      width: 12px;
      height: 12px;
      border-radius: 3px;
      background: var(--accent);
      display: inline-block;
    }
    .controls {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    button {
      border: 1px solid #30363d;
      background: #21262d;
      color: #e6edf3;
      padding: 6px 14px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    button.active {
      background: #238636;
      border-color: #2ea043;
      color: #ffffff;
    }
    .meta {
      font-size: 12px;
      color: #8b949e;
    }
    .stage {
      display: flex;
      justify-content: center;
      gap: 28px;
      padding: 28px 20px 64px;
      flex-wrap: wrap;
    }
    .gh-frame {
      width: 100%;
      max-width: 944px;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid #30363d;
    }
    .gh-frame.light {
      background: #ffffff;
      color: #1f2328;
      border-color: #d0d7de;
    }
    .gh-frame.dark {
      background: #0d1117;
      color: #e6edf3;
      border-color: #30363d;
    }
    .gh-header {
      padding: 10px 18px;
      font-size: 12px;
      font-weight: 600;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      border-bottom: 1px solid;
      display: flex;
      justify-content: space-between;
    }
    .gh-frame.light .gh-header {
      background: #f6f8fa;
      border-color: #d0d7de;
      color: #57606a;
    }
    .gh-frame.dark .gh-header {
      background: #161b22;
      border-color: #30363d;
      color: #8b949e;
    }
    /* Exact GitHub profile README markdown-body width (896px) */
    .markdown-body {
      max-width: 896px;
      margin: 0 auto;
      padding: 24px 24px 28px;
    }
    .markdown-body p {
      margin: 0 0 12px 0;
      line-height: 0;
    }
    .markdown-body a {
      text-decoration: none;
    }
    .card-img {
      display: inline-block;
      vertical-align: top;
      max-width: 100%;
      height: auto;
    }
    .hidden { display: none; }
    body.mode-light { background: #f6f8fa; }
    body.mode-dark { background: #010409; }
    body.mode-split .gh-frame { max-width: 720px; }
  </style>
</head>
<body class="mode-dark">
  <header class="toolbar">
    <div class="brand">
      <span class="brand-dot"></span>
      <span>GitHub Profile README · Vista previa local</span>
      <span class="meta">(ancho README: 896px)</span>
    </div>
    <div class="controls">
      <button id="btn-light" type="button">Claro</button>
      <button id="btn-dark" type="button" class="active">Oscuro</button>
      <button id="btn-split" type="button">Claro + Oscuro</button>
    </div>
  </header>

  <main class="stage">
    <section id="panel-light" class="gh-frame light hidden">
      <div class="gh-header">
        <span>README.md · Modo Claro</span>
        <span>prefers-color-scheme: light</span>
      </div>
      <article class="markdown-body">${lightBody}</article>
    </section>

    <section id="panel-dark" class="gh-frame dark">
      <div class="gh-header">
        <span>README.md · Modo Oscuro</span>
        <span>prefers-color-scheme: dark</span>
      </div>
      <article class="markdown-body">${darkBody}</article>
    </section>
  </main>

  <script>
    const body = document.body;
    const pLight = document.getElementById('panel-light');
    const pDark = document.getElementById('panel-dark');
    const btns = {
      light: document.getElementById('btn-light'),
      dark: document.getElementById('btn-dark'),
      split: document.getElementById('btn-split'),
    };
    function setMode(m) {
      body.className = 'mode-' + m;
      pLight.classList.toggle('hidden', m === 'dark');
      pDark.classList.toggle('hidden', m === 'light');
      Object.entries(btns).forEach(([k, el]) => el.classList.toggle('active', k === m));
    }
    btns.light.onclick = () => setMode('light');
    btns.dark.onclick = () => setMode('dark');
    btns.split.onclick = () => setMode('split');
  </script>
</body>
</html>`;
}

const server = createServer(async (req, res) => {
  try {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      const html = await buildPreviewPage();
      res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'], 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (urlPath.startsWith('/profile/cards/')) {
      const safePath = resolve(ROOT, '.' + urlPath);
      if (!safePath.startsWith(resolve(ROOT, 'profile/cards'))) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const data = await readFile(safePath);
      const mime = MIME_TYPES[extname(safePath)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
      res.end(data);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Error: ${err.message}`);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Vista previa disponible en http://localhost:${PORT}`);
});
