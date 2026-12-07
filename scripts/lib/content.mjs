// Loads, validates and resolves the shared portfolio content.
// Both the website build and the deck generator consume the bundle this produces,
// so validation and image resolution live in exactly one place.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const EXPECTED_ORDER = ['oasis-space', 'woody', 'network-security-toolkit', 'agrovision-ai', 'classvision-ai', 'yhq-assistant', 'roadvision-ai'];
const STATUSES = ['implemented', 'in-progress', 'planned', 'pending'];
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp'];

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

// Minimal PNG / JPEG / WebP dimension reader (no dependencies).
export function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
  }
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = b.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

function resolveAsset(key, def) {
  const declared = path.join(ROOT, def.file);
  const base = declared.slice(0, declared.length - path.extname(declared).length);
  const candidates = [declared, ...IMAGE_EXTS.map((e) => base + e)];
  const found = candidates.find((c) => fs.existsSync(c));
  const [rw, rh] = def.ratio.split(':').map(Number);
  const out = { key, ...def, ratioValue: rw / rh, supplied: Boolean(found) };
  if (found) {
    out.path = path.relative(ROOT, found);
    const size = imageSize(found);
    if (size) Object.assign(out, size);
  }
  return out;
}

export function loadContent() {
  const errors = [];
  const warnings = [];
  const tokens = readJson('design/tokens.json');
  const profile = readJson('content/profile.json');
  const assetDefs = readJson('content/assets.json').assets;

  const projectFiles = fs.readdirSync(path.join(ROOT, 'content/projects')).filter((f) => f.endsWith('.json')).sort();
  const projects = projectFiles.map((f) => readJson(`content/projects/${f}`)).sort((a, b) => a.order - b.order);

  const ids = projects.map((p) => p.id);
  if (JSON.stringify(ids) !== JSON.stringify(EXPECTED_ORDER)) {
    errors.push(`Projects must be exactly, in order: ${EXPECTED_ORDER.join(', ')} — found: ${ids.join(', ')}`);
  }

  const assets = Object.fromEntries(Object.entries(assetDefs).map(([k, d]) => [k, resolveAsset(k, d)]));

  const checkAsset = (key, where) => {
    if (key && !assets[key]) errors.push(`${where}: unknown asset key "${key}" (add it to content/assets.json)`);
  };
  const checkStatus = (s, where) => {
    if (!STATUSES.includes(s)) errors.push(`${where}: invalid status "${s}" (use ${STATUSES.join(' | ')})`);
  };

  checkAsset(profile.portrait, 'profile.portrait');
  checkAsset(profile.workspacePhoto, 'profile.workspacePhoto');

  for (const p of projects) {
    const where = `projects/${p.id}`;
    checkStatus(p.status, `${where}.status`);
    for (const f of p.features || []) checkStatus(f.status, `${where}.features["${f.title}"]`);
    for (const f of p.future || []) checkStatus(f.status, `${where}.future`);
    [p.heroImage, p.cardImage, p.logo, p.architecture?.diagram, ...(p.spotlight?.images || [])].forEach((k) => checkAsset(k, where));
    for (const g of p.gallery || []) checkAsset(g.asset, `${where}.gallery`);
    for (const s of p.showcase || []) checkAsset(s.asset, `${where}.showcase`);
    for (const d of p.deck || []) {
      [d.image, d.asset, ...(d.images || [])].forEach((k) => checkAsset(k, `${where}.deck`));
    }
    for (const l of p.links || []) {
      if (l.href && !/^(https?:|mailto:)/.test(l.href)) errors.push(`${where}: link "${l.label}" must be an absolute URL`);
    }
  }

  for (const [k, c] of Object.entries(profile.contact)) {
    if (k === 'other') continue;
    if (c.href && !/^(https?:|mailto:)/.test(c.href)) errors.push(`profile.contact.${k}.href must start with https:// or mailto:`);
  }

  const missing = Object.values(assets).filter((a) => !a.supplied && !a.optional).map((a) => a.key);
  if (missing.length) warnings.push(`${missing.length} required image slot(s) still use placeholders: ${missing.join(', ')}`);

  return { tokens, profile, projects, assets, mode: profile.site.mode, errors, warnings, generatedAt: new Date().toISOString() };
}
