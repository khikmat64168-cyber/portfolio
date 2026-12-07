// Builds the static portfolio website from build/content.json into portfolio-website/dist.
// No runtime dependencies: every page is a template function over the shared content,
// and the same content drives the deck (scripts/generate-deck.mjs).
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { ROOT } from './lib/content.mjs';

const content = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/content.json'), 'utf8'));
const { profile, projects, assets, tokens } = content;
const DRAFT = content.mode !== 'publish';
const SRC = path.join(ROOT, 'portfolio-website/src');
const DIST = path.join(ROOT, 'portfolio-website/dist');

// ---------------------------------------------------------------- language
// English pages live at the root, Korean ones under /ko/. Korean text comes from content/i18n/ko.json,
// keyed by the exact English string; anything without an entry (names, code, stack terms) stays as it is.
const KO = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/i18n/ko.json'), 'utf8'));
let LANG = 'en';
let UP = ''; // from a page's language root back to the site root, where the assets live
const MISSING = new Set();
const tr = (s) => {
  if (LANG !== 'ko' || typeof s !== 'string') return s;
  if (Object.hasOwn(KO, s)) return KO[s];
  if (/[A-Za-z]{2,}/.test(s) && !/[\uAC00-\uD7A3]/.test(s) && !/^(https?:|mailto:|\.\.?\/|\/)/.test(s)) MISSING.add(s);
  return s;
};

// ---------------------------------------------------------------- helpers
const raw = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const esc = (s = '') => raw(tr(s));
const md = (s = '') => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
const isPh = (s) => typeof s === 'string' && /^\s*\[[^\]]+\]\s*$/.test(s);
const cls = (...c) => c.filter(Boolean).join(' ');
const shown = (s) => Boolean(s) && (DRAFT || !isPh(s));

/** Text that may be a [PLACEHOLDER]: marked in draft, dropped in publish. */
const t = (s, tag = 'span') => {
  if (!s) return '';
  if (isPh(s)) return DRAFT ? `<${tag} class="ph">${esc(s)}</${tag}>` : '';
  return md(s);
};

if (!DRAFT) {
  const blockers = [profile.name, profile.title].filter(isPh);
  if (blockers.length) {
    console.error(`error publish mode needs real values for: ${blockers.join(', ')} (content/profile.json)`);
    process.exit(1);
  }
}

const statusOf = (item) => {
  const s = tokens.status[item.status] || tokens.status.pending;
  return { key: item.status, label: item.statusLabel || s.label };
};
const pill = (item, small = false) => {
  const s = statusOf(item);
  return `<span class="${cls('status', `status--${s.key}`, small && 'status--sm')}">${esc(s.label)}</span>`;
};

const usedAssets = new Set();

/** An image slot. Supplied images keep their real ratio; missing ones render a labelled frame (draft only). */
function figure(key, { caption = '', base = '', eager = false, sizes = '100vw', className = '', fit } = {}) {
  const a = assets[key];
  if (!a) throw new Error(`unknown asset ${key}`);
  const cap = caption ? `<figcaption>${md(caption)}</figcaption>` : '';
  if (a.supplied) {
    usedAssets.add(a.path);
    const src = base + UP + a.path.split(path.sep).join('/');
    const alt = a.alt || (caption ? caption.replace(/[`*]/g, '') : a.label.replace(/^\[ADD |\]$/g, ''));
    const img = `<img src="${esc(src)}" alt="${esc(alt)}" width="${a.width}" height="${a.height}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" sizes="${sizes}">`;
    return `<figure class="${cls('shot', className, fit && `shot--${fit}`)}"><a class="shot__frame" href="${esc(src)}" target="_blank" rel="noopener" aria-label="${esc('Open full-size image')}: ${esc(alt)}">${img}</a>${cap}</figure>`;
  }
  if (!DRAFT) return '';
  const [rw, rh] = a.ratio.split(':').map(Number);
  return `<figure class="${cls('shot shot--missing', className)}"><div class="slot" style="aspect-ratio:${rw}/${rh}"><span>${esc(a.label)}</span></div>${cap}</figure>`;
}

const stackItems = (p) => (p.stack || []).flatMap((g) => g.items);
const projectHref = (p, base) => `${base}projects/${p.id}/`;

// ---------------------------------------------------------------- page shell
function nav(base, current, urlPath) {
  const links = [['About', `${base}#about`], ['Skills', `${base}#skills`], ['CTF', `${base}#ctf`], ['Projects', `${base}#work`], ['Contact', `${base}#contact`]];
  const other = LANG === 'en' ? { code: 'ko', label: '한국어', href: `${base}ko/${urlPath}` } : { code: 'en', label: 'English', href: `${base}${UP}${urlPath}` };
  const initials = profile.name.split(' ').map((w) => w[0]).join('').slice(0, 2);
  return `<header class="nav" data-nav>
  <div class="nav__inner wrap">
    <a class="nav__brand" href="${base}" aria-label="${esc(profile.name)} — home"><span class="mark" aria-hidden="true">${esc(initials)}</span><span class="nav__brandtext">${esc(profile.name)}<span class="nav__year"> · ${esc('Portfolio')} ${profile.site.year}</span></span></a>
    <button class="nav__toggle" type="button" aria-expanded="false" aria-controls="nav-links" data-nav-toggle>
      <span class="nav__toggle-label">${esc('Menu')}</span><span class="nav__toggle-bars" aria-hidden="true"></span>
    </button>
    <nav class="nav__links" id="nav-links" aria-label="${esc('Primary')}">
      ${links.map(([l, h]) => `<a href="${h}" data-nav-link="${h.split('#')[1]}"${current === l ? ' aria-current="page"' : ''}>${esc(l)}</a>`).join('\n      ')}
      <a class="nav__lang" href="${other.href}" hreflang="${other.code}" lang="${other.code}"><span aria-hidden="true">${LANG === 'en' ? 'EN' : 'KO'} / </span>${other.label}</a>
    </nav>
  </div>
</header>`;
}

function footer(base) {
  return `<footer class="footer">
  <div class="wrap footer__inner">
    <p>© ${profile.site.year} ${esc(profile.name)}${LANG === 'ko' ? ` (${raw(profile.name)})` : ''}</p>
    <nav aria-label="${esc('Footer')}">
      ${[['About', 'about'], ['Skills', 'skills'], ['CTF', 'ctf'], ['Projects', 'work'], ['Contact', 'contact']].map(([l, id]) => `<a href="${base}#${id}">${esc(l)}</a>`).join('')}<a href="https://github.com/khikmat64168-cyber/portfolio" target="_blank" rel="noopener">${esc('Source on GitHub')}</a>
    </nav>
    <p class="footer__focus">${profile.focusLine.map((x) => esc(x)).join(' · ')}</p>
  </div>
</footer>`;
}

// The public origin comes from SITE_URL (set in CI) or content/profile.json → site.url.
// Without it, canonical and Open Graph tags are left out rather than pointing at a wrong host.
const SITE_URL = (process.env.SITE_URL || profile.site.url || '').replace(/\/+$/, '');
const abs = (p) => (SITE_URL ? `${SITE_URL}/${p.replace(/^\/+/, '')}` : '');

function page({ title, description, base, body, current, bodyClass = '', urlPath = '', robots = '' }) {
  const desc = description.length > 200 ? `${description.slice(0, 197).replace(/\s+\S*$/, '')}…` : description;
  const prefix = LANG === 'ko' ? 'ko/' : '';
  const url = abs(prefix + urlPath);
  const alt = SITE_URL && !robots ? ['en', 'ko'].map((l) => `<link rel="alternate" hreflang="${l}" href="${esc(abs((l === 'ko' ? 'ko/' : '') + urlPath))}">`).join('\n') + `\n<link rel="alternate" hreflang="x-default" href="${esc(abs(urlPath))}">` : '';
  const ogImage = profile.site.ogImage ? abs(profile.site.ogImage) : '';
  const social = SITE_URL ? `<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(profile.name)}">
<meta property="og:locale" content="${LANG === 'ko' ? 'ko_KR' : 'en_US'}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(profile.name)} — ${esc(profile.title)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
${ogImage ? `<meta name="twitter:image" content="${esc(ogImage)}">` : ''}` : '';
  return `<!doctype html>
<html lang="${LANG === 'ko' ? 'ko' : profile.site.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="author" content="${esc(profile.name)}">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="${tokens.color.ground}">
${DRAFT ? '<meta name="robots" content="noindex">' : robots ? `<meta name="robots" content="${robots}">` : ''}
${social}
${alt}
<link rel="icon" href="${base}${UP}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${base}${UP}apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${tokens.font.web.googleFontsHref}">${LANG === 'ko' ? `
<link rel="stylesheet" href="${KO_FONTS}">` : ''}
<link rel="stylesheet" href="${base}${UP}styles.css?v=${VER}">
<script src="${base}${UP}boot.js?v=${VER}"></script>
<script src="${base}${UP}site.js?v=${VER}" defer></script>
</head>
<body class="${cls(DRAFT && 'is-draft', bodyClass)}">
<a class="skip" href="#main">${esc('Skip to content')}</a>
${nav(base, current, urlPath)}
<main id="main">
${body}
</main>
${footer(base)}
</body>
</html>
`;
}

// ---------------------------------------------------------------- home
function contactList(className = '') {
  const items = ['email', 'github', 'linkedin', 'dreamhack'].map((k) => profile.contact[k]).filter((c) => c && shown(c.value));
  return `<ul class="${cls('contact-list', className)}">${items.map((c) => {
    const value = c.href ? `<a href="${esc(c.href)}"${c.href.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${esc(c.value)}</a>` : t(c.value);
    return `<li><span class="contact-list__label">${esc(c.label)}</span><span class="contact-list__value">${value}</span></li>`;
  }).join('')}</ul>`;
}

/** Number tiles, as in Portfolio 3: k = indigo with a coral number, w = white card, b = violet. */
function tiles(list, className = '') {
  return `<dl class="${cls('tiles', className)}">${list.map(([k, v, l]) => `<div class="tile tile--${k}"><dt>${esc(v)}</dt><dd>${esc(l)}</dd></div>`).join('')}</dl>`;
}

const liveLink = (p) => (p.links || []).find((l) => l.href && /live/i.test(l.label));
const host = (href) => href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/** Availability pill: green for something people can use now, outlined for local projects. */
function availPill(p) {
  if (liveLink(p)) return `<span class="pill pill--live">${esc('Live')}</span>`;
  const a = p.availability || '';
  const label = /prototype/i.test(a) ? 'Working prototype' : a.split(' · ').filter((x) => !/private/i.test(x)).join(' · ').replace(/runs locally/, 'local');
  return `<span class="${cls('pill', /prototype/i.test(a) ? 'pill--live' : 'pill--local')}">${esc(label || 'Local')}</span>`;
}

/** Project card thumbnail: the hero image, or a typographic panel when a project has no real screenshot. */
function thumb(p) {
  const img = p.heroImage ? figure(p.heroImage, { sizes: '(min-width: 1100px) 33vw, 100vw', className: 'shot--thumb' }) : '';
  if (img) return img.replace(/<a class="shot__frame"[^>]*>/, '<span class="shot__frame">').replace('</a>', '</span>');
  return `<span class="card__panel" aria-hidden="true"><span>${esc(p.number)}</span>${esc(p.category.split(' · ').slice(-1)[0])}</span>`;
}

function home() {
  const base = '';
  const study = profile.facts.find((f) => f.label === 'Study');
  const studyDetail = LANG === 'ko' ? esc(study.detail) : esc(study.detail.replace(', South Korea', ''));
  const contact = profile.contact;
  const ext = (h) => (h.startsWith('http') ? ' target="_blank" rel="noopener"' : '');

  const [t1, t2, t3] = profile.coverTitle;
  const hero = `<section class="hero wrap" aria-labelledby="hero-title">
  <div class="hero__main">
    <h1 class="hero__title" id="hero-title"><span class="line"><span>${esc(t1)}</span></span><span class="line"><span>${esc(t2)}</span></span><span class="line line--accent"><span>${esc(t3)}</span></span></h1>
    <p class="hero__name">${esc(profile.name)} <span>(${esc(profile.nick)})</span></p>
    <p class="hero__intro">${md(profile.intro)}</p>
    <div class="hero__actions">
      <a class="btn btn--primary" href="#work">${esc('Explore my work')}</a>
      <a class="btn btn--ghost" href="#contact">${esc('Contact me')}</a>
    </div>
    <ol class="areas">
      ${profile.areas.map(([k, h, d], i) => `<li class="card card--hi"><span class="label">${String(i + 1).padStart(2, '0')} · ${esc(k)}</span><h2>${esc(h)}</h2><p>${esc(d)}</p></li>`).join('\n      ')}
    </ol>
  </div>
  <aside class="hero__side" aria-label="${esc('Photo and availability')}">
    ${profile.photo ? `<div class="photo">${figure(profile.photo, { eager: true, sizes: '(min-width: 1100px) 420px, 90vw' }).replace(/<a class="shot__frame"[^>]*>/, '<span class="shot__frame">').replace('</a>', '</span>')}</div>` : tiles(profile.tiles, 'tiles--2')}
    <div class="open">
      <span class="label">${esc(profile.openTo.label)}</span>
      <b>${esc(profile.openTo.value)}</b>
      <span>${esc(profile.openTo.detail)}</span>
    </div>
    <p class="hero__social">${['github', 'linkedin', 'dreamhack', 'email'].map((k) => contact[k]).filter((c) => c && c.href).map((c) => `<a href="${esc(c.href)}"${ext(c.href)}>${esc(c.label)}</a>`).join('')}</p>
  </aside>
</section>`;

  const [h1, h2, h3] = profile.aboutHeadline;
  const ids = [
    ['Full name', LANG === 'ko' ? `${tr(profile.name)} (${profile.name}, ${profile.nick})` : `${profile.name} (${profile.nick})`],
    ['Based in', 'Seongnam-si, South Korea'],
    ['Study', `${esc(study.value)}, ${studyDetail}`, '', true],
    ['GitHub', contact.github.value.replace('github.com/', ''), contact.github.href],
    ['LinkedIn', contact.linkedin.value, contact.linkedin.href],
    ['Dreamhack', contact.dreamhack.value, contact.dreamhack.href],
  ];
  const about = `<section class="section wrap" id="about" aria-labelledby="about-title">
  <span class="eyebrow">${esc('About me')}</span>
  <div class="about">
    <div class="about__text">
      <h2 class="h2" id="about-title">${esc(h1)}<br>${esc(h2)}<em>${esc(h3)}</em></h2>
      ${profile.about.map((p) => `<p>${md(p)}</p>`).join('\n      ')}
      <dl class="ids">${ids.map(([k, v, h, html]) => `<div class="card"><dt class="label">${esc(k)}</dt><dd>${h ? `<a href="${raw(h)}"${ext(h)}>${raw(v)}</a>` : html ? v : esc(v)}</dd></div>`).join('')}</dl>
    </div>
    <div class="about__side">
      ${profile.photo ? tiles(profile.tiles, 'tiles--4 tiles--compact') : ''}
      <div class="card about__areas">
      <h3 class="label">${esc('Three areas, one build')}</h3>
      ${profile.aboutAreas.map(([k, d, e]) => `<div class="area"><h4>${esc(k)}</h4><p>${esc(d)}</p><code>${esc(e)}</code></div>`).join('\n      ')}
      <div class="area area--loop"><h3 class="label">${esc('How I work')}</h3><ol class="loop">${profile.learningLoop.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>
      </div>
    </div>
  </div>
</section>`;

  const skills = `<section class="section wrap" id="skills" aria-labelledby="skills-title">
  <span class="eyebrow">${esc('Skills')}</span>
  <div class="section__head">
    <h2 class="h2" id="skills-title">${esc('What I work with')}</h2>
    <p class="section__note">${esc('Each group names where it shows up in the projects.')}</p>
  </div>
  <div class="skills">
    ${profile.skills.map((g) => `<article class="card card--top">
      <h3 class="label">${esc(g.group)}</h3>
      <ul class="chips chips--col">${g.items.filter(shown).map((i) => `<li>${t(i)}</li>`).join('')}</ul>
      <p class="evidence"><span class="label">${esc('Evidence')}</span>${esc(g.evidence)}</p>
    </article>`).join('\n    ')}
  </div>
</section>`;

  const c = profile.ctf;
  const ctf = c ? `<section class="section wrap" id="ctf" aria-labelledby="ctf-title">
  <span class="eyebrow">${esc('CTF & wargame')}</span>
  <div class="section__head">
    <h2 class="h2" id="ctf-title">${esc(c.title)}</h2>
    <p class="section__note"><span class="mono">${esc(c.note)}</span> <a class="ext" href="${esc(c.link.href)}" target="_blank" rel="noopener">${esc(c.link.label)}</a></p>
  </div>
  <div class="ctf">
    ${tiles(c.tiles, 'tiles--4')}
    <div class="card ctf__table">
      <table>
        <caption class="visually-hidden">${esc('Dreamhack results by category')}</caption>
        <thead><tr>${['Category', 'Solved', 'Points', 'Rank'].map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${c.rows.map(([k, n, pts, r]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(n)}</td><td>${esc(pts)}</td><td>${esc(r)}</td></tr>`).join('')}</tbody>
      </table>
      <p class="muted small">${esc(c.caption)}</p>
    </div>
    <div class="card ctf__event">
      <span class="label">${esc(c.event[0])}</span>
      <h3>${esc(c.event[1])}</h3>
      <p>${esc(c.event[2])}</p>
      <a class="link-arrow" href="${esc(c.solvedLink.href)}" target="_blank" rel="noopener">${esc(c.solvedLink.label)}</a>
    </div>
  </div>
</section>` : '';

  const card = (p) => {
    const live = liveLink(p);
    return `<li class="${cls('pcard', p.theme === 'dark' && 'pcard--dark', (p.group || 'product') === 'product' ? 'pcard--prod' : 'pcard--ai')}">
      <div class="pcard__thumb">${thumb(p)}</div>
      <div class="pcard__body">
        <span class="label">${esc(p.number)} · ${esc((p.group || 'product') === 'product' ? 'Product' : 'AI project')}</span>
        <h3><a class="pcard__link" href="${projectHref(p, base)}">${esc(p.title)}</a></h3>
        <p>${esc(p.subtitle)}</p>
      </div>
      <div class="pcard__foot">${availPill(p)}${live ? `<a class="pcard__url" href="${esc(live.href)}" target="_blank" rel="noopener">${esc(host(live.href))}</a>` : `<span class="pcard__more" aria-hidden="true">${esc('Case study')} →</span>`}</div>
    </li>`;
  };
  const groups = [['product', 'Products'], ['ai', 'AI projects']]
    .map(([g, label]) => [g, label, projects.filter((p) => (p.group || 'product') === g)])
    .filter(([, , list]) => list.length);
  const work = `<section class="section wrap" id="work" aria-labelledby="work-title">
  <span class="eyebrow">${esc('Projects')}</span>
  <div class="section__head">
    <h2 class="h2" id="work-title">${esc('Selected work')}</h2>
    <p class="section__note">${esc('Three live products, then four AI projects. Each card opens a case study.')}</p>
  </div>
  ${groups.map(([g, label, list]) => `<h3 class="work__group">${esc(label)}</h3>
  <ol class="${cls('work', `work--${g}`)}">
    ${list.map(card).join('\n    ')}
  </ol>`).join('\n  ')}
</section>`;

  const approach = `<section class="section wrap" id="approach" aria-labelledby="approach-title">
  <span class="eyebrow">${esc('Approach')}</span>
  <div class="section__head"><h2 class="h2" id="approach-title">${esc('How I work')}</h2></div>
  <ol class="lessons lessons--4">
    ${profile.approach.map((a, i) => `<li class="card"><span class="num">${String(i + 1).padStart(2, '0')}</span><h3>${esc(a.title)}</h3><p>${md(a.text)}</p></li>`).join('\n    ')}
  </ol>
</section>`;

  const contactSec = `<section class="section wrap" id="contact" aria-labelledby="contact-title">
  <div class="contact">
    <div class="contact__main">
      <span class="label">${esc('Contact')}</span>
      <h2 class="contact__title" id="contact-title">${esc(profile.contactHeadline)}</h2>
      <p class="contact__text">${esc(profile.contactText)}</p>
      ${contact.email.href ? `<a class="btn btn--primary" href="${esc(contact.email.href)}">${esc('Email me')}</a>` : ''}
    </div>
    ${contactList('contact__list')}
  </div>
</section>`;

  return page({
    title: tr(profile.site.title),
    description: `${tr(profile.name)} — ${tr(profile.title)}. ${tr(profile.intro)}`.replace(/\*\*|`/g, ''),
    base,
    body: [hero, about, skills, ctf, work, approach, contactSec].join('\n'),
    bodyClass: 'page-home',
    urlPath: '',
  });
}

// ---------------------------------------------------------------- case studies
function erSvg(dm) {
  const cols = 1 + Math.max(...dm.entities.map((e) => e.pos[0]));
  const rows = 1 + Math.max(...dm.entities.map((e) => e.pos[1]));
  const bw = 330;
  const gx = 64;
  const gy = 52;
  const lineH = 19;
  const maxFields = Math.max(...dm.entities.map((e) => e.fields.length));
  const bh = 52 + maxFields * lineH;
  const W = cols * bw + (cols - 1) * gx;
  const Hh = rows * bh + (rows - 1) * gy;
  const box = {};
  for (const e of dm.entities) box[e.id] = { x: e.pos[0] * (bw + gx), y: e.pos[1] * (bh + gy) };
  const rels = dm.relations.map((r) => {
    const a = box[r.from];
    const b = box[r.to];
    if (!a || !b) return '';
    if (a.y === b.y) {
      const [l, rr] = a.x < b.x ? [a, b] : [b, a];
      const y = a.y + 26;
      return `<line x1="${l.x + bw}" y1="${y}" x2="${rr.x}" y2="${y}"/><text class="er__rel" x="${(l.x + bw + rr.x) / 2}" y="${y - 7}" text-anchor="middle">${esc(r.label)}</text>`;
    }
    if (a.x === b.x) {
      const [tp, bt] = a.y < b.y ? [a, b] : [b, a];
      const x = a.x + bw / 2;
      return `<line x1="${x}" y1="${tp.y + bh}" x2="${x}" y2="${bt.y}"/><text class="er__rel" x="${x + 8}" y="${(tp.y + bh + bt.y) / 2 + 4}">${esc(r.label)}</text>`;
    }
    return '';
  }).join('');
  const boxes = dm.entities.map((e) => {
    const { x, y } = box[e.id];
    return `<g class="${cls('er__entity', e.core && 'is-core')}">
      <rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="10"/>
      <text class="er__name" x="${x + 16}" y="${y + 27}">${raw(e.name)}</text>
      <line class="er__rule" x1="${x}" y1="${y + 40}" x2="${x + bw}" y2="${y + 40}"/>
      ${e.fields.map((f, i) => `<text class="er__field" x="${x + 16}" y="${y + 60 + i * lineH}">${raw(f)}</text>`).join('')}
    </g>`;
  }).join('');
  return `<div class="er" role="img" aria-label="${esc('Entity relationship diagram')}: ${raw(dm.entities.map((e) => e.name).join(', '))}">
  <svg viewBox="-2 -2 ${W + 4} ${Hh + 4}" width="${W}" height="${Hh}" xmlns="http://www.w3.org/2000/svg"><g class="er__lines">${rels}</g>${boxes}</svg>
</div>`;
}

function section(id, n, title, inner, note = '') {
  return `<section class="cs-section" id="${id}" aria-labelledby="${id}-title">
  <header class="cs-section__head"><span class="label" aria-hidden="true">${String(n).padStart(2, '0')} · ${esc(title)}</span><h2 class="cs-section__title" id="${id}-title">${esc(title)}</h2>${note}</header>
  ${inner}
</section>`;
}

function featuresBlock(p, base) {
  const rows = (p.features || []).filter((f) => f.inDeck !== false).map((f) => `<li class="${cls('card feature', `feature--${f.status}`)}">
      <h3>${t(f.title)}${f.command ? ` <code>${esc(f.command)}</code>` : ''}</h3><p>${t(f.short || f.text)}</p>
    </li>`).join('');
  if (!rows) return '';
  const imgs = (p.featureImages || []).map((k) => ({ asset: k, caption: '' }));
  return `<ul class="features">${rows}</ul>${imgs.length ? `<div class="gallery">${imgs.map((i) => figure(i.asset, { base })).join('')}</div>` : ''}`;
}

/** Data model: a supplied diagram image, else the entity diagram drawn from the content, else the pipeline steps. */
function erBlock(p, base) {
  const dm = p.dataModel;
  if (!dm) return '';
  const img = p.erImage ? figure(p.erImage, { base, className: 'shot--wide' }) : '';
  const notes = (dm.notes || []).length ? `<div class="points-grid">${dm.notes.map(([h, x]) => `<article class="card"><h3>${esc(h)}</h3><p>${md(x)}</p></article>`).join('')}</div>` : '';
  if (img) {
    const names = dm.entities ? dm.entities.map((e) => e.name) : dm.flow || [];
    return `${img}${names.length ? `<p class="muted small">${esc(dm.kind)}. ${esc('Main entities')}: ${names.map((n) => raw(n)).join(' · ')}.</p>` : ''}${notes}`;
  }
  return `${dataBlock(p)}${notes}`;
}

function gallery(items, base, { lead = true } = {}) {
  const list = items.filter((i) => assets[i.asset] && (assets[i.asset].supplied || DRAFT));
  if (!list.length) return '';
  const [first, ...rest] = list;
  const head = lead ? figure(first.asset, { caption: first.caption, base, sizes: '(min-width: 1100px) 900px, 100vw', className: 'shot--wide' }) : '';
  const tail = (lead ? rest : list).map((i) => figure(i.asset, { caption: i.caption, base, sizes: '(min-width: 1100px) 440px, 100vw', fit: i.asset.includes('mobile') ? 'phone' : undefined })).join('');
  return `${head}${tail ? `<div class="gallery">${tail}</div>` : ''}`;
}

// Section order. Products use the eight-part case study; AI projects list their own (content: "sections").
const PRODUCT_SECTIONS = ['introduction', 'features', 'technologies', 'er', 'admin', 'filtering', 'challenges', 'backend'];
const SECTION_DEFS = {
  introduction: ['Project introduction', (p) => intro(p)],
  features: ['Main features', (p, base) => featuresBlock(p, base)],
  technologies: ['Technologies used', (p) => stackBlock(p)],
  how: ['How it works', (p) => flowBlock(p.how)],
  er: ['ER modeling', (p, base) => erBlock(p, base)],
  admin: ['Admin page', (p, base) => adminBlock(p, base)],
  filtering: ['Filtering system', (p, base) => filteringBlock(p, base)],
  challenges: ['Challenges and lessons learned', (p) => challengesBlock(p.challenges, p.lessons)],
  results: ['Results and limits', (p) => challengesBlock(p.results)],
  backend: ['Backend', (p) => flowBlock(p.backend)],
};

function caseStudy(p, i) {
  const base = '../../';
  const prev = projects[i - 1];
  const next = projects[i + 1];
  const links = (p.links || []).filter((l) => l !== liveLink(p)).map((l) => (l.href
    ? `<a class="ext" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>`
    : DRAFT && l.placeholder ? `<span class="ph">${esc(l.placeholder)}</span>` : '')).filter(Boolean).join('');
  const hero = p.heroImage ? figure(p.heroImage, { base, eager: true, caption: p.heroCaption || '', sizes: '(min-width: 1100px) 58vw, 100vw', className: 'shot--hero' }) : '';

  const live = liveLink(p);
  const cover = `<section class="${cls('cs-cover wrap', !hero && 'cs-cover--text')}" aria-labelledby="cs-title">
  <div class="cs-cover__text">
    <div class="cs-cover__top"><span class="ntile" aria-hidden="true">${esc(p.number)}</span><span class="label">${esc(p.category)}</span></div>
    <h1 class="cs-cover__title" id="cs-title">${esc(p.title)}</h1>
    <p class="cs-cover__sub">${esc(p.subtitle)}</p>
    <div class="pills">${availPill(p)}</div>
    <p class="cs-cover__summary">${md(p.summary)}</p>
    ${links ? `<p class="cs-cover__links">${links}</p>` : ''}
    ${live ? `<a class="site" href="${esc(live.href)}" target="_blank" rel="noopener"><span class="label">${esc('Live site')}</span><b>${esc(live.href.replace(/\/$/, ''))}</b></a>` : ''}
  </div>
  ${hero ? `<div class="cs-cover__media">${hero}</div>` : metricsBlock(p, 'cs-cover__metrics')}
</section>`;

  const S = [];
  for (const id of p.sections || PRODUCT_SECTIONS) {
    const [title, render] = SECTION_DEFS[id];
    const html = render(p, base);
    if (!html) continue;
    const label = tr(p.sectionTitles?.[id] || (id === 'admin' && p.admin?.title) || title);
    S.push({ id, title: label, html: section(id, S.length + 1, label, html) });
  }

  const rail = `<nav class="cs-rail" aria-label="${esc('On this page')}"><ol>${S.map((s, k) => `<li><a href="#${s.id}" data-rail-link="${s.id}"><span>${String(k + 1).padStart(2, '0')}</span>${esc(s.title)}</a></li>`).join('')}</ol></nav>`;
  const pager = `<nav class="cs-pager wrap" aria-label="${esc('More projects')}">
  ${prev ? `<a class="cs-pager__prev" href="${base}projects/${prev.id}/"><span>${esc('Previous')}</span>${esc(prev.title)}</a>` : '<span></span>'}
  ${next ? `<a class="cs-pager__next" href="${base}projects/${next.id}/"><span>${esc('Next')}</span>${esc(next.title)}</a>` : `<a class="cs-pager__next" href="${base}#contact"><span>${esc('Next')}</span>${esc('Contact')}</a>`}
</nav>`;

  return page({
    title: `${tr(p.title)} — ${tr(profile.name)}`,
    description: `${tr(p.title)}: ${tr(p.subtitle)}. ${tr(p.summary)}`.replace(/\*\*|`/g, ''),
    base,
    current: 'Projects',
    bodyClass: cls('page-case', p.theme === 'dark' && 'theme-dark'),
    urlPath: `projects/${p.id}/`,
    body: `${cover}
<div class="cs-body wrap">
${rail}
<div class="cs-content">
${S.map((s) => s.html).join('\n')}
</div>
</div>
${pager}`,
  });
}

function metricsBlock(p, className = '') {
  if (!(p.metrics || []).length) return '';
  const n = p.metrics.length;
  const kinds = p.metrics.map((_, i) => (i === 0 ? 'k' : i === n - 1 && n > 2 ? 'b' : 'w'));
  return `<div class="${cls('metrics', className)}">${p.metricsNote ? `<p class="metrics__note label">${esc(p.metricsNote)}</p>` : ''}${tiles(p.metrics.map(([v, l], i) => [kinds[i], v, l]), n === 4 ? 'tiles--4' : 'tiles--2')}</div>`;
}

function intro(p) {
  const rows = [
    ['What it is', md(p.summary)],
    ["Who it's for", p.audience && t(p.audience)],
    ['What problem it solves', p.problem && t(p.problem)],
    ['Why I built it', shown(p.why) && t(p.why)],
  ].filter(([, v]) => v);
  // Projects with a hero image show their key numbers here; text-only covers already show them.
  return `<dl class="intro">${rows.map(([k, v]) => `<div class="card"><dt class="label">${esc(k)}</dt><dd><p>${v}</p></dd></div>`).join('')}</dl>${p.heroImage ? metricsBlock(p) : ''}`;
}

function stackBlock(p) {
  const groups = (p.stack || []).map((g) => `<div class="card card--top"><h3 class="label">${esc(g.group)}</h3><ul class="chips">${g.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('');
  return groups ? `<div class="stack">${groups}</div>` : '';
}

function dataBlock(p) {
  const dm = p.dataModel;
  if (dm.flow) {
    return `<p class="lede">${esc(dm.kind)}.</p>${band(dm.flow.map((s) => { const [a, ...b] = s.split(' · '); return [a, b.join(' · ')]; }))}${dm.note ? `<p class="muted">${md(dm.note)}</p>` : ''}`;
  }
  const refs = dm.entities.some((e) => e.fields.some((f) => f.includes('→')));
  return `<p class="lede">${esc(dm.kind)}.</p>${erSvg(dm)}${dm.note ? `<p class="muted">${md(dm.note)}${refs ? ` ${esc('Arrows in field lists (→) are ObjectId references.')}` : ''}</p>` : ''}`;
}

function adminBlock(p, base) {
  const a = p.admin;
  if (!a) return '';
  return `<div class="split"><div class="card"><h3 class="label">${esc('What it covers')}</h3><ul class="ticks">${a.points.filter(shown).map((x) => `<li>${t(x)}</li>`).join('')}</ul></div>${shown(a.access) ? `<div class="darktile"><span class="label">${esc('Access control')}</span><p>${md(a.access)}</p></div>` : ''}</div>${gallery(a.images.map((k) => ({ asset: k, caption: '' })), base)}`;
}

function filteringBlock(p, base) {
  const f = p.filtering;
  if (!f) return '';
  return `<div class="card"><h3 class="label">${esc('How it works')}</h3><ol class="steps">${f.points.filter(shown).map((x, i) => `<li><span>${String(i + 1).padStart(2, '0')}</span>${t(x)}</li>`).join('')}</ol></div>${f.asset ? figure(f.asset, { base, className: 'shot--wide' }) : ''}`;
}

function challengesBlock(items = [], lessons = []) {
  const ch = items.map((c, i) => `<li class="card"><span class="num">${String(i + 1).padStart(2, '0')}</span><h3>${t(c.challenge)}</h3><p>${t(c.short || c.solution)}</p></li>`).join('');
  if (!ch) return '';
  const les = (lessons || []).filter(shown);
  return `<ol class="lessons">${ch}</ol>${les.length ? `<p class="muted lessons__note">${les.map((l) => t(l)).join(' ')}</p>` : ''}`;
}

/** Backend (products) and How it works (AI projects): a summary, numbered steps and short cards. */
function flowBlock(b) {
  if (!b) return '';
  const flow = (b.flow || []).length ? band(b.flow) : '';
  return `<p class="lede">${t(b.summary)}</p>${flow}${(b.points || []).length ? `<div class="points-grid">${b.points.map((x) => `<article class="card"><h3>${esc(x.title)}</h3><p>${md(x.text)}</p></article>`).join('')}</div>` : ''}`;
}

/** A pipeline as Portfolio 3 draws it: an indigo band of steps, the middle step in violet. */
function band(steps) {
  const hot = Math.floor((steps.length - 1) / 2);
  return `<ol class="band">${steps.map(([n, d], i) => `<li class="${cls('band__box', i === hot && 'is-hot')}"><b>${esc(n)}</b>${d ? `<code>${esc(d)}</code>` : ''}</li>`).join('')}</ol>`;
}

// ---------------------------------------------------------------- write
// Korean pages add Noto Sans KR from Google Fonts, which the CSP already allows.
const KO_FONTS = 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;600;700&display=swap';
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${tokens.color.accent}"/><text x="32" y="42" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="26" fill="#FFFFFF">KK</text></svg>`;

const vars = `:root{
${Object.entries(tokens.color).map(([k, v]) => `  --c-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${v};`).join('\n')}
${Object.entries(tokens.status).map(([k, s]) => `  --s-${k}-fg: ${s.fg}; --s-${k}-bg: ${s.bg}; --s-${k}-border: ${s.border};`).join('\n')}
  --f-display: ${tokens.font.web.display};
  --f-body: ${tokens.font.web.body};
  --f-mono: ${tokens.font.web.mono};
}
`;


function notFound() {
  const base = '/';
  return page({
    title: `Page not found — ${profile.name}`,
    description: 'This page does not exist.',
    base,
    robots: 'noindex',
    bodyClass: 'page-404',
    body: `<section class="notfound wrap" aria-labelledby="nf-title">
  <p class="notfound__code" aria-hidden="true">404</p>
  <h1 class="h2" id="nf-title">This page does not exist.</h1>
  <p class="notfound__text">The link may be old, or the address may have a typo.</p>
  <div class="hero__actions">
    <a class="btn btn--primary" href="${base}">Back to the homepage</a>
    <a class="btn btn--ghost" href="${base}#work">See the projects</a>
  </div>
</section>`,
  });
}

// Cache busting: CSS and JS are cached for an hour, so their URLs carry a hash of what they contain.
const CSS = `${vars}${fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8')}`;
const VER = crypto.createHash('sha256').update(CSS).update(fs.readFileSync(path.join(SRC, 'site.js'))).update(fs.readFileSync(path.join(SRC, 'boot.js'))).digest('hex').slice(0, 10);

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
for (const lang of ['en', 'ko']) {
  LANG = lang;
  UP = lang === 'ko' ? '../' : '';
  const root = lang === 'ko' ? path.join(DIST, 'ko') : DIST;
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'index.html'), home());
  projects.forEach((p, i) => {
    const dir = path.join(root, 'projects', p.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), caseStudy(p, i));
  });
}
LANG = 'en';
UP = '';
fs.writeFileSync(path.join(DIST, '404.html'), notFound());
if (MISSING.size) {
  fs.writeFileSync(path.join(ROOT, 'build/ko-missing.json'), JSON.stringify([...MISSING], null, 1));
  console.log(`info  ${MISSING.size} strings stay in English on the Korean pages, mostly names and stack terms (build/ko-missing.json)`);
}
fs.writeFileSync(path.join(DIST, 'styles.css'), CSS);
for (const f of ['site.js', 'boot.js', 'staticwebapp.config.json', 'og-image.png', 'apple-touch-icon.png']) {
  if (fs.existsSync(path.join(SRC, f))) fs.copyFileSync(path.join(SRC, f), path.join(DIST, f));
}
fs.writeFileSync(path.join(DIST, 'favicon.svg'), favicon);

// Crawlers: everything is public; the sitemap needs the absolute origin.
const pages = ['', ...projects.map((p) => `projects/${p.id}/`)].flatMap((u) => [u, `ko/${u}`]);
fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n${SITE_URL ? `\nSitemap: ${abs('sitemap.xml')}\n` : ''}`);
if (SITE_URL) {
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((u) => `  <url><loc>${esc(abs(u))}</loc></url>`).join('\n')}
</urlset>
`);
}

for (const rel of usedAssets) {
  const dest = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(ROOT, rel), dest);
}
console.log(`ok    ${2 * (projects.length + 1) + 1} pages · ${usedAssets.size} images → portfolio-website/dist (mode=${content.mode}${SITE_URL ? `, ${SITE_URL}` : ', no SITE_URL'})`);
