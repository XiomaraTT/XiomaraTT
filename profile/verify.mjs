import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const CARDS_DIR = resolve(ROOT, 'profile/cards');
const README_PATH = resolve(ROOT, 'README.md');

// Strict lightweight XML balance + syntax checker
function checkXmlWellFormed(xml, filename) {
  const errors = [];
  if (!xml.trim().startsWith('<svg ')) {
    errors.push('No comienza con <svg ...>');
  }
  if (!xml.trim().endsWith('</svg>')) {
    errors.push('No termina con </svg>');
  }
  // Check raw unescaped ampersands outside valid entities
  const badAmp = xml.replace(/<style>[\s\S]*?<\/style>/g, '').match(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/);
  if (badAmp) {
    errors.push(`Entidad "&" sin escapar detectada`);
  }

  // Strip style content and verify balanced tag stack
  const stripped = xml.replace(/<style>[\s\S]*?<\/style>/g, '<style/>');
  const tagRegex = /<\/?([a-zA-Z_][\w:.-]*)(?:\s[^<>]*?)?\s*(\/?)>/g;
  const stack = [];
  let match;
  while ((match = tagRegex.exec(stripped)) !== null) {
    const full = match[0];
    const name = match[1];
    const selfClosing = match[2] === '/';
    if (full.startsWith('</')) {
      const top = stack.pop();
      if (top !== name) {
        errors.push(`Etiqueta de cierre </${name}> no coincide con <${top || 'ninguna'}>`);
        break;
      }
    } else if (!selfClosing) {
      stack.push(name);
    }
  }
  if (stack.length > 0) {
    errors.push(`Etiquetas sin cerrar: ${stack.join(', ')}`);
  }
  return errors;
}

async function main() {
  const files = (await readdir(CARDS_DIR)).filter((f) => f.endsWith('.svg')).sort();
  if (files.length === 0) {
    throw new Error('No se encontraron archivos SVG en profile/cards/');
  }

  let failed = 0;
  for (const file of files) {
    const fullPath = resolve(CARDS_DIR, file);
    const content = await readFile(fullPath, 'utf8');
    const errs = checkXmlWellFormed(content, file);

    if (/<script\b/i.test(content) || /javascript:/i.test(content)) {
      errs.push('Contiene JavaScript prohibido por las reglas de GitHub');
    }

    // Check external URLs (allow standard XML namespace only)
    const withoutXmlns = content.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
    if (/https?:\/\//i.test(withoutXmlns)) {
      errs.push('Contiene una URL externa http(s):// dentro del SVG');
    }

    if (!content.includes("url('data:font/woff2;base64,")) {
      errs.push('No contiene la fuente JetBrains Mono incrustada en base64');
    }

    if (!content.includes('prefers-reduced-motion:reduce')) {
      errs.push('Falta la regla @media (prefers-reduced-motion: reduce)');
    }

    // Also validate with sharp's librsvg SVG parser (ensures real SVG renderer parses it cleanly)
    try {
      const meta = await sharp(Buffer.from(content)).metadata();
      if (!meta.width || !meta.height) {
        errs.push('sharp/librsvg no detectó dimensiones válidas');
      }
    } catch (e) {
      errs.push(`Error de parseo SVG en librsvg: ${e.message}`);
    }

    const kb = (Buffer.byteLength(content, 'utf8') / 1024).toFixed(1);
    if (errs.length > 0) {
      failed++;
      console.error(`FAIL ${file} (${kb} KB): ${errs.join(' | ')}`);
    } else {
      console.log(`OK   ${file} (${kb} KB)`);
    }
  }

  // Validate README.md references every generated card and has alt text
  const readme = await readFile(README_PATH, 'utf8');
  const readmeErrors = [];
  for (const file of files) {
    if (!readme.includes(`profile/cards/${file}`)) {
      readmeErrors.push(`README.md no referencia profile/cards/${file}`);
    }
  }
  const imgs = [...readme.matchAll(/<img\b[^>]*>/g)];
  for (const [imgTag] of imgs) {
    if (!/\balt="[^"]+"/.test(imgTag)) {
      readmeErrors.push(`Etiqueta <img> sin texto alt: ${imgTag}`);
    }
  }
  if (!readme.includes('prefers-color-scheme: dark') || !readme.includes('prefers-color-scheme: light')) {
    readmeErrors.push('README.md debe usar <picture> con prefers-color-scheme dark y light');
  }

  if (readmeErrors.length > 0) {
    failed += readmeErrors.length;
    for (const err of readmeErrors) {
      console.error(`FAIL README.md: ${err}`);
    }
  } else {
    console.log(`OK   README.md (${imgs.length} imágenes <picture> verificadas con alt y modo claro/oscuro)`);
  }

  if (failed > 0) {
    process.exit(1);
  }
  console.log(`\nVerificación completa: ${files.length} tarjetas SVG válidas y listas para GitHub.`);
}

main().catch((err) => {
  console.error('[profile/verify] Error:', err);
  process.exit(1);
});
