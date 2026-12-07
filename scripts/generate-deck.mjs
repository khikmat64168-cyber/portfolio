// Generates output/portfolio.pptx (16:9) from build/content.json: intro slides, eight slides per project, closing slides.
// Every element is a native, editable PowerPoint shape or text box; screenshots are
// placed at their real aspect ratio (cropped or fitted, never stretched).
import fs from 'node:fs';
import path from 'node:path';
import PptxGenJS from 'pptxgenjs';
import { ROOT } from './lib/content.mjs';

const content = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/content.json'), 'utf8'));
const { tokens, profile, projects, assets, mode } = content;
const DRAFT = mode !== 'publish';

const hex = (c) => c.replace('#', '').toUpperCase();
const C = Object.fromEntries(Object.entries(tokens.color).map(([k, v]) => [k, hex(v)]));
const F = tokens.font.deck;
const W = tokens.deck.width;
const H = tokens.deck.height;
const M = tokens.deck.margin;
const R = W - M; // right edge of the content area
const TOP = 1.0; // first content baseline under the slide chrome

const isPh = (s) => typeof s === 'string' && /^\s*\[.*\]\s*$/.test(s);
const shown = (s) => Boolean(s) && (DRAFT || !isPh(s));
const P = Object.fromEntries(projects.map((p) => [p.id, p]));

// ---------------------------------------------------------------- slide plan
// Build the running order first so every cross-link knows its target number.
const plan = [{ kind: 'cover' }, { kind: 'about' }, { kind: 'skills' }, { kind: 'index' }];
for (const p of projects) for (const layout of p.deck || []) plan.push({ kind: 'project', layout, project: p });
plan.push({ kind: 'approach' }, { kind: 'contact' });
const TOTAL = plan.length;
const slideNo = (pred) => plan.findIndex(pred) + 1;
const firstSlideOf = (p) => slideNo((s) => s.project === p);
const NAV = {
  About: slideNo((s) => s.kind === 'about'),
  Skills: slideNo((s) => s.kind === 'skills'),
  Projects: slideNo((s) => s.kind === 'index'),
  Contact: slideNo((s) => s.kind === 'contact'),
};

// ---------------------------------------------------------------- primitives
const pptx = new PptxGenJS();
pptx.layout = 'LAYOUT_WIDE';
pptx.author = profile.name;
pptx.company = profile.name;
pptx.title = `${profile.name} — Portfolio`;
pptx.theme = { headFontFace: F.display, bodyFontFace: F.body };

// Rough text-height estimate (inches) so stacked blocks never collide.
function estH(text, size, w, lsm = 1.18, cw = 0.5) {
  const perLine = Math.max(1, Math.floor((w * 72) / (size * cw)));
  const lines = String(text).split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
  return (lines * size * lsm * 1.2) / 72;
}

function text(slide, value, o) {
  const { x, y, w, h, size = 12, font = F.body, color = C.text, align = 'left', valign = 'top', lsm, cs, bold, italic, link, para } = o;
  slide.addText(value, {
    x, y, w, h, fontSize: size, fontFace: font, color, align, valign, bold, italic,
    margin: 0, lineSpacingMultiple: lsm, charSpacing: cs, paraSpaceAfter: para, fit: 'none',
  });
  if (link) hotspot(slide, x, y, w, h, link);
}

// Invisible clickable area: links a region without PowerPoint's underlined hyperlink text.
function hotspot(slide, x, y, w, h, link) {
  const hyperlink = typeof link === 'number' ? { slide: String(link) } : { url: link };
  slide.addShape(pptx.ShapeType.rect, { x, y, w, h, fill: { color: 'FFFFFF', transparency: 100 }, line: { color: 'FFFFFF', transparency: 100 }, hyperlink });
}

function rule(slide, x, y, w, color = C.line, width = 0.75) {
  slide.addShape(pptx.ShapeType.line, { x, y, w, h: 0, line: { color, width } });
}

function statusOf(item) {
  const s = tokens.status[item.status] || tokens.status.pending;
  return { ...s, label: item.statusLabel || s.label };
}

function pill(slide, item, x, y, { size = 9 } = {}) {
  const s = statusOf(item);
  const w = 0.32 + s.label.length * size * 0.0072;
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w, h: 0.26, rectRadius: 0.13, fill: { color: hex(s.bg) }, line: { color: hex(s.border), width: 0.75 },
  });
  text(slide, s.label, { x, y, w, h: 0.26, size, font: F.semibold, color: hex(s.fg), align: 'center', valign: 'middle' });
  return w;
}

function dot(slide, status, x, y, d = 0.1) {
  const s = tokens.status[status] || tokens.status.pending;
  slide.addShape(pptx.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color: hex(s.fg) }, line: { color: hex(s.fg), width: 0 } });
}

function placeholder(slide, label, x, y, w, h, { size = 9 } = {}) {
  if (!DRAFT) return;
  slide.addShape(pptx.ShapeType.rect, {
    x, y, w, h, fill: { color: C.placeholder }, line: { color: C.lineStrong, width: 1, dashType: 'dash' },
  });
  text(slide, label, { x: x + 0.15, y, w: w - 0.3, h, size, font: F.semibold, color: C.muted, align: 'center', valign: 'middle', lsm: 1.1 });
}

// Place an asset in a box. fit: 'cover' crops (anchored), 'contain' letterboxes inside the box.
// Returns the rectangle the picture actually occupies.
function picture(slide, key, x, y, w, h, { fit = 'cover', ax = 0.5, ay = 0, frame = true, label } = {}) {
  const a = assets[key];
  if (!a || !a.supplied) {
    placeholder(slide, label || a?.label || `[ADD ${key}]`, x, y, w, h);
    return { x, y, w, h, missing: true };
  }
  const file = path.join(ROOT, a.path);
  const ir = a.width / a.height;
  let box = { x, y, w, h };
  if (fit === 'contain') {
    const fw = Math.min(w, h * ir);
    const fh = fw / ir;
    box = { x: x + (w - fw) / 2, y: y + (h - fh) / 2, w: fw, h: fh };
    slide.addImage({ path: file, ...box });
  } else {
    const s = Math.max(w / a.width, h / a.height);
    const iw = a.width * s;
    const ih = a.height * s;
    slide.addImage({
      path: file, x, y, w: iw, h: ih,
      sizing: { type: 'crop', x: (iw - w) * ax, y: (ih - h) * ay, w, h },
    });
  }
  if (frame) slide.addShape(pptx.ShapeType.rect, { ...box, fill: { color: C.ground, transparency: 100 }, line: { color: C.line, width: 0.75 } });
  return box;
}

function chrome(slide, n, section) {
  slide.background = { color: C.ground };
  text(slide, profile.name, { x: M, y: 0.34, w: 3.2, h: 0.25, size: 9.5, font: F.semibold, color: C.textSoft, link: 1 });
  text(slide, `${section}   ${String(n).padStart(2, '0')} / ${TOTAL}`, { x: R - 4, y: 0.34, w: 4, h: 0.25, size: 9.5, color: C.faint, align: 'right' });
}

function heading(slide, value, { x = M, y = TOP, w = 8, size = 28 } = {}) {
  const h = estH(value, size, w, 1.0, 0.56) + 0.08;
  text(slide, value, { x, y, w, h, size, font: F.display, color: C.text, lsm: 0.95 });
  return y + h;
}

function label(slide, value, x, y, w = 3) {
  text(slide, value, { x, y, w, h: 0.22, size: 9.5, font: F.semibold, color: C.muted });
  return y + 0.28;
}

// A block of paragraphs; placeholders render muted in draft and vanish in publish.
function paras(slide, list, x, y, w, { size = 11.5, color = C.textSoft, gap = 0.12, lsm = 1.18 } = {}) {
  let cy = y;
  for (const t of list.filter(shown)) {
    const h = estH(t, size, w, lsm);
    text(slide, t, { x, y: cy, w, h, size, color: isPh(t) ? C.faint : color, lsm, italic: isPh(t) });
    cy += h + gap;
  }
  return cy;
}

const stackLine = (p) => (p.stack || []).flatMap((g) => g.items).slice(0, 7).join('  ·  ');

// ---------------------------------------------------------------- intro slides
function slideCover(slide) {
  slide.background = { color: C.ground };
  const pw = 6.0;
  picture(slide, profile.portrait, 0, 0, pw, H, { frame: false, ay: 0.25, label: assets[profile.portrait].label });
  text(slide, profile.name, { x: M, y: 0.34, w: 3.4, h: 0.25, size: 10, font: F.semibold, color: C.text });

  const navX = [['About', NAV.About], ['Skills', NAV.Skills], ['Projects', NAV.Projects], ['Contact', NAV.Contact]];
  let nx = R;
  for (const [name, n] of navX.reverse()) {
    const w = 0.16 + name.length * 0.085;
    nx -= w;
    text(slide, name, { x: nx, y: 0.34, w, h: 0.25, size: 10, color: C.muted, align: 'right', link: n });
    nx -= 0.22;
  }

  const x = 6.75;
  const w = R - x;
  const hl = profile.headline.length;
  const hh = (hl * 40 * 0.95) / 72 + 0.15;
  text(slide, profile.headline.join('\n'), { x, y: 1.2, w: w + 0.2, h: hh, size: 40, font: F.display, color: C.text, lsm: 0.93 });
  const ny = 1.2 + hh + 0.25;
  text(slide, profile.name, { x, y: ny, w, h: 0.4, size: 20, font: F.semibold, color: C.text });
  text(slide, profile.roles.join('  ·  '), { x, y: ny + 0.43, w, h: 0.28, size: 11, color: C.muted });
  text(slide, profile.intro, { x, y: ny + 0.88, w: w - 0.25, h: 1.05, size: 12, color: C.textSoft, lsm: 1.2 });

  slide.addShape(pptx.ShapeType.rect, { x, y: 5.62, w: 1.95, h: 0.46, fill: { color: C.accent }, line: { color: C.accent, width: 0 } });
  text(slide, 'Explore my work', { x, y: 5.62, w: 1.95, h: 0.46, size: 11, font: F.semibold, color: C.accentInk, align: 'center', valign: 'middle', link: NAV.Projects });
  slide.addShape(pptx.ShapeType.rect, { x: x + 2.1, y: 5.62, w: 1.6, h: 0.46, fill: { color: C.ground, transparency: 100 }, line: { color: C.lineStrong, width: 1 } });
  text(slide, 'Contact me', { x: x + 2.1, y: 5.62, w: 1.6, h: 0.46, size: 11, font: F.semibold, color: C.text, align: 'center', valign: 'middle', link: NAV.Contact });

  rule(slide, x, 6.55, w);
  text(slide, profile.focusLine.join('  ·  '), { x, y: 6.7, w: 3.1, h: 0.25, size: 9.5, font: F.semibold, color: C.muted });
  const study = profile.facts.find((f) => f.label === 'Study');
  text(slide, `${study.value.replace(' (in progress)', '')} · ${study.detail.split(',')[0]}`, { x: x + 3.1, y: 6.7, w: w - 3.1, h: 0.25, size: 9.5, color: C.muted, align: 'right' });
}

function slideAbout(slide, n) {
  chrome(slide, n, 'About');
  const lw = 6.2;
  const y = heading(slide, profile.aboutHeadline, { w: lw, size: 32 });
  paras(slide, profile.about, M, y + 0.3, lw - 0.2, { size: 12 });

  const x = 7.55;
  const w = R - x;
  let cy = TOP + 0.05;
  for (const f of profile.facts.filter((f) => shown(f.value))) {
    rule(slide, x, cy, w);
    text(slide, f.label, { x, y: cy + 0.14, w: 1.4, h: 0.22, size: 9.5, font: F.semibold, color: C.muted });
    const ph = isPh(f.value);
    text(slide, f.value, { x: x + 1.45, y: cy + 0.1, w: w - 1.45, h: 0.32, size: ph ? 11 : 15, font: ph ? F.body : F.semibold, color: ph ? C.faint : C.text, italic: ph });
    if (shown(f.detail) && f.detail) {
      text(slide, f.detail, { x: x + 1.45, y: cy + 0.46, w: w - 1.45, h: 0.24, size: 10.5, color: isPh(f.detail) ? C.faint : C.muted, italic: isPh(f.detail) });
    }
    let extraH = 0;
    if (f.extra) {
      extraH = estH(f.extra, 10.5, w - 1.45, 1.15) + 0.06;
      text(slide, f.extra, { x: x + 1.45, y: cy + 0.74, w: w - 1.45, h: extraH, size: 10.5, color: C.textSoft, lsm: 1.15 });
    }
    cy += 0.92 + extraH;
  }
  rule(slide, x, cy, w);

  const ly = 5.75;
  label(slide, 'How I learn', x, ly, w);
  const runs = [];
  profile.learningLoop.forEach((s, i) => {
    if (i) runs.push({ text: '  →  ', options: { color: C.accent } });
    runs.push({ text: s, options: { color: C.text } });
  });
  slide.addText(runs, { x, y: ly + 0.32, w: w + 0.1, h: 0.36, fontSize: 12.5, fontFace: F.semibold, margin: 0, valign: 'top' });
}

function slideSkills(slide, n) {
  chrome(slide, n, 'Skills');
  heading(slide, 'What I work with', { size: 30 });
  text(slide, 'Each group names where it shows up in the projects.', { x: R - 5, y: TOP + 0.2, w: 5, h: 0.3, size: 11, color: C.muted, align: 'right' });
  const gap = 0.3;
  const cw = (R - M - gap * 4) / 5;
  const y0 = 2.15;
  profile.skills.forEach((g, i) => {
    const x = M + i * (cw + gap);
    rule(slide, x, y0, cw, i === 0 ? C.accent : C.lineStrong, i === 0 ? 1.5 : 0.75);
    text(slide, g.group, { x, y: y0 + 0.16, w: cw, h: 0.62, size: 15, font: F.semibold, color: C.text, lsm: 1.0 });
    let cy = y0 + 0.72;
    for (const it of g.items.filter(shown)) {
      const h = estH(it, 10.5, cw, 1.1);
      text(slide, it, { x, y: cy, w: cw, h, size: 10.5, color: isPh(it) ? C.faint : C.textSoft, italic: isPh(it), lsm: 1.1 });
      cy += h + 0.07;
    }
    text(slide, 'Evidence', { x, y: 6.3, w: cw, h: 0.2, size: 8.5, font: F.semibold, color: C.faint });
    text(slide, g.evidence, { x, y: 6.52, w: cw, h: 0.45, size: 9.5, color: C.muted, lsm: 1.1 });
  });
}

function slideIndex(slide, n) {
  chrome(slide, n, 'Projects');
  heading(slide, 'Selected work', { size: 30 });
  text(slide, 'Full-stack products, security tooling and AI.', { x: R - 6, y: TOP + 0.2, w: 6, h: 0.3, size: 11, color: C.muted, align: 'right' });
  const y0 = 1.95;
  const rh = 1.0;
  projects.forEach((p, i) => {
    const y = y0 + i * rh;
    const link = firstSlideOf(p);
    rule(slide, M, y, R - M);
    text(slide, p.number, { x: M, y: y + 0.17, w: 0.9, h: 0.55, size: 26, font: F.display, color: hex(p.accent) });
    text(slide, p.title, { x: 1.6, y: y + 0.16, w: 4.2, h: 0.38, size: 19, font: F.semibold, color: C.text });
    text(slide, p.subtitle, { x: 1.6, y: y + 0.55, w: 4.2, h: 0.26, size: 10.5, color: C.muted });
    const st = stackLine(p).split('  ·  ').filter((x) => !isPh(x)).join('  ·  ');
    text(slide, st || '', { x: 6.0, y: y + 0.2, w: 4.6, h: 0.6, size: 9, font: F.mono, color: C.muted, lsm: 1.15 });
    picture(slide, p.heroImage, R - 1.52, y + 0.1, 1.52, 0.8, { label: '[ADD]' });
    hotspot(slide, M, y + 0.02, R - M, rh - 0.04, link);
  });
  rule(slide, M, y0 + projects.length * rh, R - M);
}

// ---------------------------------------------------------------- project slides
// Every project runs the same eight slides, in this order:
// intro · main features · technologies · ER modeling · admin page · filtering · challenges · backend.
const SECTION = {
  intro: 'Intro', features: 'Main features', technologies: 'Technologies', er: 'ER modeling',
  admin: 'Admin page', filtering: 'Filtering system', lessons: 'Challenges and lessons', backend: 'Backend',
};

function projectChrome(slide, n, p, layout) {
  chrome(slide, n, `${p.number}  ${p.title}  ·  ${SECTION[layout]}`);
}

function bullets(slide, list, x, y, w, { size = 11.5, gap = 0.12, color = C.textSoft } = {}) {
  let cy = y;
  for (const t of list.filter(shown)) {
    const h = estH(t, size, w - 0.22, 1.15);
    slide.addShape(pptx.ShapeType.ellipse, { x, y: cy + size / 144 - 0.02, w: 0.07, h: 0.07, fill: { color: C.faint }, line: { color: C.faint, width: 0 } });
    text(slide, t, { x: x + 0.22, y: cy, w: w - 0.22, h, size, color: isPh(t) ? C.faint : color, italic: isPh(t), lsm: 1.15 });
    cy += h + gap;
  }
  return cy;
}

function layoutIntro(slide, n, p) {
  projectChrome(slide, n, p, 'intro');
  const right = p.order % 2 === 1;
  const iw = 7.45;
  const ih = iw / 1.6;
  const ix = right ? R - iw : M;
  // Very wide heroes (e.g. a banner) are shown whole instead of cropped to 16:10.
  const wide = assets[p.heroImage]?.supplied && assets[p.heroImage].width / assets[p.heroImage].height > 2;
  picture(slide, p.heroImage, ix, 1.35, iw, ih, wide ? { fit: 'contain', frame: false } : {});
  const tx = right ? M : ix + iw + 0.45;
  const tw = right ? ix - M - 0.45 : R - tx;
  let y = 1.2;
  text(slide, p.number, { x: tx, y, w: tw, h: 0.95, size: 60, font: F.display, color: hex(p.accent), lsm: 0.9 });
  y += 1.05;
  const th = estH(p.title, 32, tw, 0.95, 0.58) + 0.05;
  text(slide, p.title, { x: tx, y, w: tw, h: th, size: 32, font: F.display, color: C.text, lsm: 0.92 });
  y += th + 0.08;
  text(slide, p.subtitle, { x: tx, y, w: tw, h: 0.3, size: 14, font: F.semibold, color: C.textSoft });
  y += 0.36;
  text(slide, p.category, { x: tx, y, w: tw, h: 0.24, size: 9.5, color: C.muted });
  y += 0.45;
  const sh = estH(p.summary, 12, tw, 1.22);
  text(slide, p.summary, { x: tx, y, w: tw, h: sh, size: 12, color: C.textSoft, lsm: 1.22 });
  y += sh + 0.22;
  if (shown(p.audience)) {
    y = label(slide, "Who it's for", tx, y, tw);
    const ah = estH(p.audience, 10.5, tw, 1.18);
    text(slide, p.audience, { x: tx, y: y - 0.03, w: tw, h: ah, size: 10.5, color: isPh(p.audience) ? C.faint : C.muted, italic: isPh(p.audience), lsm: 1.18 });
    y += ah + 0.2;
  }
  const links = (p.links || []).filter((l) => l.href);
  let lx = tx;
  for (const l of y < 6.8 ? links : []) {
    const lw = 0.3 + (l.label.length + 2) * 0.075;
    text(slide, `${l.label} ↗`, { x: lx, y, w: lw, h: 0.26, size: 10, font: F.semibold, color: C.accent, link: l.href });
    lx += lw + 0.2;
  }
}

function slideHeading(slide, value, sub) {
  heading(slide, value, { size: 28, w: 7.5 });
  if (sub) text(slide, sub, { x: 8.3, y: TOP + 0.12, w: R - 8.3, h: 0.5, size: 10.5, color: C.muted, align: 'right', lsm: 1.15 });
}

function layoutFeatures(slide, n, p) {
  projectChrome(slide, n, p, 'features');
  slideHeading(slide, 'Main features');
  const feats = p.features.filter((f) => f.inDeck !== false).slice(0, 8);
  const lw = 6.6;
  const cols = 2;
  const gap = 0.35;
  const cw = (lw - gap) / cols;
  const rowH = feats.length > 6 ? 1.12 : 1.4;
  feats.forEach((f, i) => {
    const x = M + (i % cols) * (cw + gap);
    const y = 1.95 + Math.floor(i / cols) * rowH;
    rule(slide, x, y, cw, i < 2 ? hex(p.accent) : C.lineStrong, i < 2 ? 1.25 : 0.75);
    text(slide, f.title, { x, y: y + 0.14, w: cw, h: 0.3, size: 13, font: F.semibold, color: isPh(f.title) ? C.faint : C.text, italic: isPh(f.title) });
    if (f.command) text(slide, f.command, { x, y: y + 0.17, w: cw, h: 0.24, size: 8.5, font: F.mono, color: hex(p.accent), align: 'right' });
    text(slide, f.short || f.text, { x, y: y + 0.48, w: cw, h: rowH - 0.55, size: 10.5, color: isPh(f.short) ? C.faint : C.muted, italic: isPh(f.short), lsm: 1.15 });
  });

  const x = M + lw + 0.45;
  const w = R - x;
  if (p.cli) return cliPanel(slide, p, x, 1.95, w, 4.95);
  const imgs = p.featureImages || [];
  if (imgs.length === 1) {
    const a1 = assets[imgs[0]];
    if (a1?.supplied && a1.width / a1.height < 1.1) picture(slide, imgs[0], x, 1.95, w, 4.95, { fit: 'contain' });
    else picture(slide, imgs[0], x, 1.95, w, w / 1.6);
  } else {
    const h1 = (4.95 - 0.25) / 2;
    imgs.slice(0, 2).forEach((k, i) => picture(slide, k, x, 1.95 + i * (h1 + 0.25), w, h1, { ay: 0 }));
  }
}

function cliPanel(slide, p, x, top, w, ph) {
  slide.addShape(pptx.ShapeType.rect, { x, y: top, w, h: ph, fill: { color: C.sunken }, line: { color: C.line, width: 0.75 } });
  text(slide, '$ nst --help', { x: x + 0.25, y: top + 0.22, w: w - 0.5, h: 0.24, size: 10, font: F.mono, color: C.text });
  let cy = top + 0.65;
  for (const [cmd, desc] of p.cli.commands) {
    text(slide, cmd, { x: x + 0.25, y: cy, w: 1.15, h: 0.22, size: 9.5, font: F.mono, color: hex(p.accent) });
    text(slide, desc, { x: x + 1.42, y: cy, w: w - 1.62, h: 0.4, size: 9, font: F.mono, color: C.muted, lsm: 1.08 });
    cy += estH(desc, 9, w - 1.62, 1.08, 0.6) + 0.1;
  }
  text(slide, `Real output of ${p.cli.source.replace(' (real output, trimmed)', '')}, trimmed.`, { x, y: top + ph + 0.08, w, h: 0.22, size: 8.5, color: C.faint });
}

function layoutTechnologies(slide, n, p) {
  projectChrome(slide, n, p, 'technologies');
  slideHeading(slide, 'Technologies used');
  const groups = (p.stack || []).slice(0, 5);
  const gap = 0.35;
  const cw = (R - M - gap * (groups.length - 1)) / groups.length;
  groups.forEach((g, i) => {
    const x = M + i * (cw + gap);
    rule(slide, x, 1.95, cw, i === 0 ? hex(p.accent) : C.lineStrong, i === 0 ? 1.5 : 0.75);
    text(slide, g.group, { x, y: 2.1, w: cw, h: 0.32, size: 14, font: F.semibold, color: C.text });
    let cy = 2.65;
    for (const it of g.items) {
      const ph = isPh(it);
      const h = estH(it, 11, cw - 0.3, 1.1, 0.52) + 0.2;
      slide.addShape(pptx.ShapeType.rect, { x, y: cy, w: cw, h, fill: { color: C.raised }, line: { color: C.line, width: 0.75 } });
      text(slide, it, { x: x + 0.15, y: cy, w: cw - 0.3, h, size: 11, color: ph ? C.faint : C.textSoft, italic: ph, valign: 'middle', lsm: 1.1 });
      cy += h + 0.1;
    }
  });
}

function layoutEr(slide, n, p) {
  projectChrome(slide, n, p, 'er');
  slideHeading(slide, 'ER modeling');
  const iw = 8.1;
  const ih = iw / 1.6;
  picture(slide, p.erImage, M, 1.85, iw, ih, { fit: 'contain', label: assets[p.erImage]?.label });
  const x = M + iw + 0.45;
  const w = R - x;
  const dm = p.dataModel;
  if (!dm) return;
  let y = label(slide, 'Main entities', x, 1.85, w);
  if (dm.entities) {
    for (const e of dm.entities.slice(0, 8)) {
      rule(slide, x, y, w);
      text(slide, e.name, { x, y: y + 0.08, w, h: 0.24, size: 11, font: F.semibold, color: C.text });
      text(slide, e.fields.find((fl) => !/^id \(PK\)$/.test(fl)) || e.fields[0], { x, y: y + 0.33, w, h: 0.22, size: 8.5, font: F.mono, color: C.muted });
      y += 0.6;
    }
  } else if (dm.flow) {
    y = bullets(slide, dm.flow, x, y, w, { size: 10.5 });
  }
  text(slide, dm.kind, { x, y: y + 0.1, w, h: 0.5, size: 9, color: C.faint, lsm: 1.15 });
}

function layoutAdmin(slide, n, p) {
  projectChrome(slide, n, p, 'admin');
  const a = p.admin;
  slideHeading(slide, a.title || 'Admin page');
  const imgs = a.images;
  const lw = 7.9;
  const ratio = (k) => (assets[k]?.supplied ? assets[k].width / assets[k].height : 1.6);
  const isTall = (k) => ratio(k) < 1.1;
  if (imgs.length === 1) {
    picture(slide, imgs[0], M, 1.95, lw, lw / 1.6, { ax: 0 }); // keep the app's left navigation in view
  } else if (imgs.some(isTall)) {
    const hh = 4.95;
    const ws = imgs.map((k) => hh * ratio(k));
    const scale = Math.min(1, (lw - 0.25 * (imgs.length - 1)) / ws.reduce((t, v) => t + v, 0));
    let cx = M;
    imgs.forEach((k, i) => {
      picture(slide, k, cx, 1.95, ws[i] * scale, hh * scale, { fit: 'contain' });
      cx += ws[i] * scale + 0.25;
    });
  } else {
    const mainH = 3.3;
    picture(slide, imgs[0], M, 1.95, lw, mainH);
    const rest = imgs.slice(1, 4);
    const sw = (lw - 0.2 * (rest.length - 1)) / rest.length;
    rest.forEach((k, i) => picture(slide, k, M + i * (sw + 0.2), 1.95 + mainH + 0.2, sw, 6.9 - (1.95 + mainH + 0.2)));
  }
  const x = M + lw + 0.45;
  const w = R - x;
  let y = label(slide, 'What it covers', x, 1.95, w);
  y = bullets(slide, a.points, x, y, w, { size: 12, gap: 0.16 });
  if (shown(a.access)) {
    y = label(slide, 'Access control', x, y + 0.25, w);
    text(slide, a.access, { x, y: y - 0.03, w, h: estH(a.access, 10.5, w, 1.18), size: 10.5, color: C.muted, lsm: 1.18 });
  }
}

function layoutFiltering(slide, n, p) {
  projectChrome(slide, n, p, 'filtering');
  slideHeading(slide, 'Filtering system');
  const lw = 7.9;
  const k = p.filtering.asset;
  const a = assets[k];
  const tall = a?.supplied && a.height / a.width > 0.8;
  picture(slide, k, M, 1.95, lw, lw / 1.6, { fit: tall ? 'contain' : 'cover' });
  const x = M + lw + 0.45;
  const w = R - x;
  const y = label(slide, 'How it works', x, 1.95, w);
  bullets(slide, p.filtering.points, x, y, w, { size: 12, gap: 0.18 });
}

function layoutLessons(slide, n, p) {
  projectChrome(slide, n, p, 'lessons');
  slideHeading(slide, 'Challenges and lessons learned');
  const list = p.challenges.slice(0, 4);
  const cols = 2;
  const gap = 0.45;
  const cw = (R - M - gap) / cols;
  list.forEach((c, i) => {
    const x = M + (i % cols) * (cw + gap);
    const y = 2.0 + Math.floor(i / cols) * 2.35;
    rule(slide, x, y, cw, i === 0 ? hex(p.accent) : C.lineStrong, i === 0 ? 1.5 : 0.75);
    text(slide, String(i + 1).padStart(2, '0'), { x, y: y + 0.18, w: 0.6, h: 0.3, size: 11, font: F.mono, color: hex(p.accent) });
    const ph = isPh(c.challenge);
    const th = estH(c.challenge, 16, cw - 0.6, 1.05, 0.55);
    text(slide, c.challenge, { x: x + 0.6, y: y + 0.14, w: cw - 0.6, h: th, size: 16, font: F.semibold, color: ph ? C.faint : C.text, italic: ph, lsm: 1.05 });
    const s = c.short || c.solution;
    text(slide, s, { x: x + 0.6, y: y + 0.26 + th, w: cw - 0.6, h: 1.2, size: 12, color: isPh(s) ? C.faint : C.muted, italic: isPh(s), lsm: 1.22 });
  });
  const lesson = (p.lessons || []).find(shown);
  if (lesson) text(slide, `What I learned: ${lesson}`, { x: M, y: 6.75, w: R - M, h: 0.25, size: 9.5, color: isPh(lesson) ? C.faint : C.muted, italic: isPh(lesson) });
}

function layoutBackend(slide, n, p) {
  projectChrome(slide, n, p, 'backend');
  slideHeading(slide, 'Backend');
  const b = p.backend;
  const sh = estH(b.summary, 13, 9.5, 1.2);
  text(slide, b.summary, { x: M, y: 1.85, w: 9.5, h: sh, size: 13, color: isPh(b.summary) ? C.faint : C.textSoft, italic: isPh(b.summary), lsm: 1.2 });
  let y = 1.85 + sh + 0.35;
  const flow = b.flow || [];
  if (flow.length) {
    const gap = 0.32;
    const bw = (R - M - gap * (flow.length - 1)) / flow.length;
    flow.forEach(([name, detail], i) => {
      const x = M + i * (bw + gap);
      slide.addShape(pptx.ShapeType.rect, { x, y, w: bw, h: 0.95, fill: { color: C.raised }, line: { color: i === 1 ? hex(p.accent) : C.lineStrong, width: i === 1 ? 1.25 : 0.75 } });
      text(slide, name, { x: x + 0.14, y: y + 0.12, w: bw - 0.28, h: 0.3, size: 11.5, font: F.semibold, color: C.text });
      text(slide, detail, { x: x + 0.14, y: y + 0.46, w: bw - 0.28, h: 0.42, size: 9, font: F.mono, color: C.muted, lsm: 1.1 });
      if (i < flow.length - 1) text(slide, '→', { x: x + bw, y: y + 0.3, w: gap, h: 0.3, size: 13, color: C.accent, align: 'center' });
    });
    y += 1.35;
  }
  const pts = (b.points || []).slice(0, 4);
  if (pts.length) {
    const gap = 0.35;
    const cw = (R - M - gap * (pts.length - 1)) / pts.length;
    pts.forEach((pt, i) => {
      const x = M + i * (cw + gap);
      rule(slide, x, y, cw, C.lineStrong);
      text(slide, pt.title, { x, y: y + 0.14, w: cw, h: 0.28, size: 12, font: F.semibold, color: C.text });
      text(slide, pt.text, { x, y: y + 0.48, w: cw, h: 1.0, size: 10, color: C.muted, lsm: 1.18 });
    });
    y += 1.6;
  }
}

const LAYOUTS = { intro: layoutIntro, features: layoutFeatures, technologies: layoutTechnologies, er: layoutEr, admin: layoutAdmin, filtering: layoutFiltering, lessons: layoutLessons, backend: layoutBackend };

// ---------------------------------------------------------------- closing slides
function slideApproach(slide, n) {
  chrome(slide, n, 'Approach');
  heading(slide, 'How I work', { size: 30 });
  const gap = 0.45;
  const cw = (R - M - gap * 3) / 4;
  profile.approach.forEach((a, i) => {
    const x = M + i * (cw + gap);
    rule(slide, x, 2.1, cw, i === 0 ? C.accent : C.lineStrong, i === 0 ? 1.5 : 0.75);
    text(slide, a.title, { x, y: 2.3, w: cw, h: 0.62, size: 16, font: F.semibold, color: C.text, lsm: 1.05 });
    text(slide, a.text, { x, y: 3.0, w: cw, h: 2.2, size: 11, color: C.muted, lsm: 1.22 });
  });
  label(slide, 'How I learn', M, 5.7, 4);
  const runs = [];
  profile.learningLoop.forEach((s, i) => {
    if (i) runs.push({ text: '  →  ', options: { color: C.accent } });
    runs.push({ text: s, options: { color: C.text } });
  });
  slide.addText(runs, { x: M, y: 6.02, w: 8, h: 0.36, fontSize: 13, fontFace: F.semibold, margin: 0, valign: 'top' });
}

function slideContact(slide, n) {
  chrome(slide, n, 'Contact');
  const lw = 7.0;
  text(slide, profile.contactHeadline, { x: M, y: 1.55, w: lw, h: 2.2, size: 46, font: F.display, color: C.text, lsm: 0.95 });
  text(slide, profile.contactText, { x: M, y: 3.95, w: lw - 0.8, h: 0.8, size: 13, color: C.textSoft, lsm: 1.25 });
  const email = profile.contact.email;
  slide.addShape(pptx.ShapeType.rect, { x: M, y: 5.0, w: 1.8, h: 0.46, fill: { color: C.accent }, line: { color: C.accent, width: 0 } });
  text(slide, 'Email me', { x: M, y: 5.0, w: 1.8, h: 0.46, size: 11, font: F.semibold, color: C.accentInk, align: 'center', valign: 'middle', link: email.href || undefined });

  const x = 8.35;
  const w = R - x;
  let y = 1.65;
  for (const k of ['email', 'github', 'linkedin']) {
    const c = profile.contact[k];
    rule(slide, x, y, w);
    text(slide, c.label, { x, y: y + 0.16, w, h: 0.22, size: 9.5, font: F.semibold, color: C.muted });
    const ph = isPh(c.value);
    if (shown(c.value)) {
      text(slide, c.value, { x, y: y + 0.44, w, h: 0.34, size: ph ? 12 : 15, font: ph ? F.body : F.semibold, color: ph ? C.faint : C.text, italic: ph, link: c.href || undefined });
    }
    y += 1.05;
  }
  rule(slide, x, y, w);
  rule(slide, M, 6.55, R - M);
  text(slide, `© ${profile.site.year} ${profile.name}`, { x: M, y: 6.7, w: 4, h: 0.25, size: 9.5, color: C.muted });
  text(slide, profile.focusLine.join('  ·  '), { x: R - 4, y: 6.7, w: 4, h: 0.25, size: 9.5, color: C.muted, align: 'right' });
}

// ---------------------------------------------------------------- render
plan.forEach((s, i) => {
  const slide = pptx.addSlide();
  slide.background = { color: C.ground };
  const n = i + 1;
  if (s.kind === 'cover') slideCover(slide, n);
  else if (s.kind === 'about') slideAbout(slide, n);
  else if (s.kind === 'skills') slideSkills(slide, n);
  else if (s.kind === 'index') slideIndex(slide, n);
  else if (s.kind === 'approach') slideApproach(slide, n);
  else if (s.kind === 'contact') slideContact(slide, n);
  else LAYOUTS[s.layout](slide, n, s.project);
  if (s.project?.verification) slide.addNotes(`Source: ${s.project.verification}`);
});

const out = path.join(ROOT, 'output/portfolio.pptx');
fs.mkdirSync(path.dirname(out), { recursive: true });
await pptx.writeFile({ fileName: out });
console.log(`ok    ${TOTAL} slides → ${path.relative(ROOT, out)} (mode=${mode})`);
