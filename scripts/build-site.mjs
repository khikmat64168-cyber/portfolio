// Builds the static portfolio website from build/content.json into portfolio-website/dist.
// No runtime dependencies: every page is a template function over the shared content,
// and the same content drives the deck (scripts/generate-deck.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib/content.mjs';

const content = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/content.json'), 'utf8'));
const { profile, projects, assets, tokens } = content;
const DRAFT = content.mode !== 'publish';
const SRC = path.join(ROOT, 'portfolio-website/src');
const DIST = path.join(ROOT, 'portfolio-website/dist');

// ---------------------------------------------------------------- helpers
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const md = (s = '') => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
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
    const src = base + a.path.split(path.sep).join('/');
    const alt = a.alt || (caption ? caption.replace(/[`*]/g, '') : a.label.replace(/^\[ADD |\]$/g, ''));
    const img = `<img src="${esc(src)}" alt="${esc(alt)}" width="${a.width}" height="${a.height}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" sizes="${sizes}">`;
    return `<figure class="${cls('shot', className, fit && `shot--${fit}`)}"><a class="shot__frame" href="${esc(src)}" target="_blank" rel="noopener" aria-label="Open full-size image: ${esc(alt)}">${img}</a>${cap}</figure>`;
  }
  if (!DRAFT) return '';
  const [rw, rh] = a.ratio.split(':').map(Number);
  return `<figure class="${cls('shot shot--missing', className)}"><div class="slot" style="aspect-ratio:${rw}/${rh}"><span>${esc(a.label)}</span></div>${cap}</figure>`;
}

const stackItems = (p) => (p.stack || []).flatMap((g) => g.items);
const projectHref = (p, base) => `${base}projects/${p.id}/`;

// ---------------------------------------------------------------- page shell
function nav(base, current) {
  const links = [['About', `${base}#about`], ['Skills', `${base}#skills`], ['Projects', `${base}#work`], ['Contact', `${base}#contact`]];
  return `<header class="nav" data-nav>
  <div class="nav__inner wrap">
    <a class="nav__mark" href="${base}" aria-label="${esc(profile.name)} — home">${esc(profile.name)}</a>
    <button class="nav__toggle" type="button" aria-expanded="false" aria-controls="nav-links" data-nav-toggle>
      <span class="nav__toggle-label">Menu</span><span class="nav__toggle-bars" aria-hidden="true"></span>
    </button>
    <nav class="nav__links" id="nav-links" aria-label="Primary">
      ${links.map(([l, h]) => `<a href="${h}" data-nav-link="${h.split('#')[1]}"${current === l ? ' aria-current="page"' : ''}>${l}</a>`).join('\n      ')}
    </nav>
  </div>
</header>`;
}

function footer(base) {
  return `<footer class="footer">
  <div class="wrap footer__inner">
    <p>© ${profile.site.year} ${esc(profile.name)}</p>
    <nav aria-label="Footer">
      <a href="${base}#about">About</a><a href="${base}#skills">Skills</a><a href="${base}#work">Projects</a><a href="${base}#contact">Contact</a><a href="https://github.com/khikmat64168-cyber/portfolio" target="_blank" rel="noopener">Source on GitHub</a>
    </nav>
    <p class="footer__focus">${profile.focusLine.map(esc).join(' · ')}</p>
  </div>
</footer>`;
}

// The public origin comes from SITE_URL (set in CI) or content/profile.json → site.url.
// Without it, canonical and Open Graph tags are left out rather than pointing at a wrong host.
const SITE_URL = (process.env.SITE_URL || profile.site.url || '').replace(/\/+$/, '');
const abs = (p) => (SITE_URL ? `${SITE_URL}/${p.replace(/^\/+/, '')}` : '');

function page({ title, description, base, body, current, bodyClass = '', urlPath = '', robots = '' }) {
  const desc = description.length > 200 ? `${description.slice(0, 197).replace(/\s+\S*$/, '')}…` : description;
  const url = abs(urlPath);
  const ogImage = profile.site.ogImage ? abs(profile.site.ogImage) : '';
  const social = SITE_URL ? `<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(profile.name)}">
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
<html lang="${profile.site.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="author" content="${esc(profile.name)}">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="${tokens.color.ground}">
${DRAFT ? '<meta name="robots" content="noindex">' : robots ? `<meta name="robots" content="${robots}">` : ''}
${social}
<link rel="icon" href="${base}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${base}apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${tokens.font.web.googleFontsHref}">
<link rel="stylesheet" href="${base}styles.css">
<script src="${base}boot.js"></script>
<script src="${base}site.js" defer></script>
</head>
<body class="${cls(DRAFT && 'is-draft', bodyClass)}">
<a class="skip" href="#main">Skip to content</a>
${nav(base, current)}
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

function socialRow() {
  const items = ['github', 'linkedin', 'dreamhack', 'email'].map((k) => profile.contact[k]);
  const live = items.filter((c) => c && c.href);
  if (!live.length) {
    return DRAFT ? `<p class="hero__social"><span class="ph">[ADD GITHUB, LINKEDIN AND EMAIL LINKS]</span></p>` : '';
  }
  return `<p class="hero__social">${live.map((c) => `<a href="${esc(c.href)}"${c.href.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${esc(c.label)}</a>`).join('')}</p>`;
}

/** Work-row thumbnail: the hero image, or a typographic tile when a project has no real screenshot. */
function thumb(p) {
  const img = p.heroImage ? figure(p.heroImage, { sizes: '240px', className: 'shot--thumb' }) : '';
  if (img) return img.replace(/<a class="shot__frame"[^>]*>/, '<span class="shot__frame">').replace('</a>', '</span>');
  return `<span class="work__tile" aria-hidden="true"><span>${esc(p.number)}</span>${esc(p.category.split(' · ')[0])}</span>`;
}

function home() {
  const base = '';
  const study = profile.facts.find((f) => f.label === 'Study');
  const built = projects.filter((p) => ['implemented', 'in-progress'].includes(p.status)).length;

  const hero = `<section class="hero" aria-labelledby="hero-title">
  <div class="hero__portrait">${figure(profile.portrait, { eager: true, sizes: '(min-width: 1024px) 45vw, 100vw', className: 'shot--portrait' })}</div>
  <div class="hero__copy">
    <h1 class="hero__title" id="hero-title">${profile.headline.map((l) => `<span class="line"><span>${esc(l)}</span></span>`).join('')}</h1>
    <div class="hero__who">
      <p class="hero__name">${esc(profile.name)}</p>
      <p class="hero__roles">${profile.roles.map(esc).join('<span aria-hidden="true"> · </span>')}</p>
    </div>
    <p class="hero__intro">${md(profile.intro)}</p>
    <div class="hero__actions">
      <a class="btn btn--primary" href="#work">Explore my work</a>
      <a class="btn btn--ghost" href="#contact">Contact me</a>
    </div>
    ${socialRow()}
    <div class="hero__meta">
      <span>${profile.focusLine.map(esc).join(' · ')}</span>
      <span>${esc(study.value)} — ${esc(study.detail)}</span>
    </div>
  </div>
  <a class="hero__scroll" href="#about"><span>Scroll</span><i aria-hidden="true"></i></a>
</section>`;

  const about = `<section class="section about wrap" id="about" aria-labelledby="about-title">
  <div class="about__text">
    <h2 class="h2" id="about-title">${esc(profile.aboutHeadline)}</h2>
    ${profile.about.map((p) => `<p>${md(p)}</p>`).join('\n    ')}
  </div>
  <div class="about__side">
    <dl class="facts">
      ${profile.facts.filter((f) => shown(f.value)).map((f) => `<div class="facts__row"><dt>${esc(f.label)}</dt><dd><span class="facts__value">${t(f.value)}</span>${f.detail && shown(f.detail) ? `<span class="facts__detail">${t(f.detail)}</span>` : ''}${f.extra ? `<span class="facts__detail">${t(f.extra)}</span>` : ''}</dd></div>`).join('\n      ')}
    </dl>
    <div class="loop">
      <h3 class="loop__title">How I learn</h3>
      <ol class="loop__steps">${profile.learningLoop.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    </div>
  </div>
</section>`;

  const skills = `<section class="section skills wrap" id="skills" aria-labelledby="skills-title">
  <div class="section__head">
    <h2 class="h2" id="skills-title">What I work with</h2>
    <p class="section__note">Each group names where it shows up in the projects.</p>
  </div>
  <div class="skills__grid">
    ${profile.skills.map((g) => `<article class="skill">
      <h3>${esc(g.group)}</h3>
      <ul>${g.items.filter(shown).map((i) => `<li>${t(i)}</li>`).join('')}</ul>
      <p class="skill__evidence"><span>Evidence</span> ${esc(g.evidence)}</p>
    </article>`).join('\n    ')}
  </div>
</section>`;

  const row = (p) => `<li class="work__row accent-${p.id}">
      <a class="work__link" href="${projectHref(p, base)}">
        <span class="work__num">${esc(p.number)}</span>
        <span class="work__name"><span class="work__title">${esc(p.title)}</span><span class="work__sub">${esc(p.subtitle)}</span></span>
        <span class="work__stack">${esc(stackItems(p).filter((x) => !isPh(x)).slice(0, 6).join(' · '))}${p.availability ? `<span class="work__avail">${esc(p.availability)}</span>` : ''}</span>
        <span class="work__thumb">${thumb(p)}</span>
      </a>
    </li>`;
  const groups = [['product', 'Products'], ['ai', 'AI projects']]
    .map(([g, label]) => [label, projects.filter((p) => (p.group || 'product') === g)])
    .filter(([, list]) => list.length);
  const work = `<section class="section work wrap" id="work" aria-labelledby="work-title">
  <div class="section__head">
    <h2 class="h2" id="work-title">Selected work</h2>
    <p class="section__note">Three live products, then four AI projects.</p>
  </div>
  ${groups.map(([label, list]) => `<h3 class="work__group">${esc(label)}</h3>
  <ol class="work__list">
    ${list.map(row).join('\n    ')}
  </ol>`).join('\n  ')}
</section>`;

  const approach = `<section class="section approach wrap" id="approach" aria-labelledby="approach-title">
  <div class="approach__main">
    <h2 class="h2" id="approach-title">How I work</h2>
    <div class="approach__grid">
      ${profile.approach.map((a) => `<article><h3>${esc(a.title)}</h3><p>${md(a.text)}</p></article>`).join('\n      ')}
    </div>
  </div>
</section>`;

  const email = profile.contact.email;
  const contact = `<section class="section contact wrap" id="contact" aria-labelledby="contact-title">
  <div class="contact__main">
    <h2 class="contact__title" id="contact-title">${esc(profile.contactHeadline)}</h2>
    <p class="contact__text">${esc(profile.contactText)}</p>
    ${email.href ? `<a class="btn btn--primary" href="${esc(email.href)}">Email me</a>` : DRAFT ? '<p><span class="ph">[ADD YOUR EMAIL TO ENABLE THE “EMAIL ME” BUTTON]</span></p>' : ''}
  </div>
  ${contactList('contact__list')}
</section>`;

  return page({
    title: profile.site.title,
    description: `${profile.name} — ${profile.title}. ${profile.intro}`,
    base,
    body: [hero, about, skills, work, approach, contact].join('\n'),
    bodyClass: 'page-home',
    urlPath: '',
  });
}

// ---------------------------------------------------------------- case studies
function erSvg(dm) {
  const cols = 1 + Math.max(...dm.entities.map((e) => e.pos[0]));
  const rows = 1 + Math.max(...dm.entities.map((e) => e.pos[1]));
  const bw = 296;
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
      <rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="4"/>
      <text class="er__name" x="${x + 16}" y="${y + 27}">${esc(e.name)}</text>
      <line class="er__rule" x1="${x}" y1="${y + 40}" x2="${x + bw}" y2="${y + 40}"/>
      ${e.fields.map((f, i) => `<text class="er__field" x="${x + 16}" y="${y + 60 + i * lineH}">${esc(f)}</text>`).join('')}
    </g>`;
  }).join('');
  return `<div class="er" role="img" aria-label="Entity relationship diagram: ${esc(dm.entities.map((e) => e.name).join(', '))}">
  <svg viewBox="-2 -2 ${W + 4} ${Hh + 4}" width="${W}" height="${Hh}" xmlns="http://www.w3.org/2000/svg"><g class="er__lines">${rels}</g>${boxes}</svg>
</div>`;
}

function section(id, n, title, inner, note = '') {
  return `<section class="cs-section" id="${id}" aria-labelledby="${id}-title">
  <header class="cs-section__head"><span class="cs-section__n" aria-hidden="true">${String(n).padStart(2, '0')}</span><h2 class="cs-section__title" id="${id}-title">${esc(title)}</h2>${note}</header>
  ${inner}
</section>`;
}

function featuresBlock(p, base) {
  const rows = (p.features || []).filter((f) => f.inDeck !== false).map((f) => `<li class="feature">
      <span class="feature__dot" aria-hidden="true"></span>
      <div><h3>${t(f.title)}${f.command ? ` <code>${esc(f.command)}</code>` : ''}</h3><p>${t(f.short || f.text)}</p></div>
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
  const notes = (dm.notes || []).length ? `<div class="points-grid">${dm.notes.map(([h, x]) => `<article><h3>${esc(h)}</h3><p>${md(x)}</p></article>`).join('')}</div>` : '';
  if (img) {
    const names = dm.entities ? dm.entities.map((e) => e.name) : dm.flow || [];
    return `${img}${names.length ? `<p class="muted small">${esc(dm.kind)}. Main entities: ${names.map(esc).join(' · ')}.</p>` : ''}${notes}`;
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
  const links = (p.links || []).map((l) => (l.href
    ? `<a class="link-arrow" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>`
    : DRAFT && l.placeholder ? `<span class="ph">${esc(l.placeholder)}</span>` : '')).filter(Boolean).join('');
  const hero = p.heroImage ? figure(p.heroImage, { base, eager: true, caption: p.heroCaption || '', sizes: '(min-width: 1100px) 58vw, 100vw', className: 'shot--hero' }) : '';

  const cover = `<section class="${cls('cs-cover wrap', `accent-${p.id}`, !hero && 'cs-cover--text')}" aria-labelledby="cs-title">
  <div class="cs-cover__text">
    <p class="cs-cover__num" aria-hidden="true">${esc(p.number)}</p>
    <h1 class="cs-cover__title" id="cs-title">${esc(p.title)}</h1>
    <p class="cs-cover__sub">${esc(p.subtitle)}</p>
    <div class="cs-cover__meta"><span>${esc(p.category)}</span>${p.availability ? `<span class="cs-cover__avail">${esc(p.availability)}</span>` : ''}</div>
    <p class="cs-cover__summary">${md(p.summary)}</p>
    ${links ? `<p class="cs-cover__links">${links}</p>` : ''}
  </div>
  ${hero ? `<div class="cs-cover__media">${hero}</div>` : metricsBlock(p, 'cs-cover__metrics')}
</section>`;

  const S = [];
  for (const id of p.sections || PRODUCT_SECTIONS) {
    const [title, render] = SECTION_DEFS[id];
    const html = render(p, base);
    if (!html) continue;
    const label = p.sectionTitles?.[id] || (id === 'admin' && p.admin?.title) || title;
    S.push({ id, title: label, html: section(id, S.length + 1, label, html) });
  }

  const rail = `<nav class="cs-rail" aria-label="On this page"><ol>${S.map((s, k) => `<li><a href="#${s.id}" data-rail-link="${s.id}"><span>${String(k + 1).padStart(2, '0')}</span>${esc(s.title)}</a></li>`).join('')}</ol></nav>`;
  const pager = `<nav class="cs-pager wrap" aria-label="More projects">
  ${prev ? `<a class="cs-pager__prev" href="${base}projects/${prev.id}/"><span>Previous</span>${esc(prev.title)}</a>` : '<span></span>'}
  ${next ? `<a class="cs-pager__next" href="${base}projects/${next.id}/"><span>Next</span>${esc(next.title)}</a>` : `<a class="cs-pager__next" href="${base}#contact"><span>Next</span>Contact</a>`}
</nav>`;

  return page({
    title: `${p.title} — ${profile.name}`,
    description: `${p.title}: ${p.subtitle}. ${p.summary}`,
    base,
    current: 'Projects',
    bodyClass: 'page-case',
    urlPath: `projects/${p.id}/`,
    body: `${cover}
<div class="cs-body wrap accent-${p.id}">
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
  return `<div class="${cls('metrics', className)}">${p.metricsNote ? `<p class="metrics__note">${esc(p.metricsNote)}</p>` : ''}<dl>${p.metrics.map(([v, l]) => `<div><dt>${esc(v)}</dt><dd>${esc(l)}</dd></div>`).join('')}</dl></div>`;
}

function intro(p) {
  const rows = [
    ['What it is', md(p.summary)],
    ["Who it's for", p.audience && t(p.audience)],
    ['What problem it solves', p.problem && t(p.problem)],
    ['Why I built it', shown(p.why) && t(p.why)],
  ].filter(([, v]) => v);
  // Projects with a hero image show their key numbers here; text-only covers already show them.
  return `<dl class="intro">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd><p>${v}</p></dd></div>`).join('')}</dl>${p.heroImage ? metricsBlock(p) : ''}`;
}

function stackBlock(p) {
  const groups = (p.stack || []).map((g) => `<div class="stack__group"><h3>${esc(g.group)}</h3><ul class="chips">${g.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('');
  return groups ? `<div class="stack">${groups}</div>` : '';
}

function dataBlock(p) {
  const dm = p.dataModel;
  if (dm.flow) {
    return `<p class="lede">${esc(dm.kind)}.</p><ol class="flow">${dm.flow.map((s) => {
      const [a, ...b] = s.split(' · ');
      return `<li><strong>${esc(a)}</strong>${b.length ? `<span>${esc(b.join(' · '))}</span>` : ''}</li>`;
    }).join('')}</ol>${dm.note ? `<p class="muted">${md(dm.note)}</p>` : ''}`;
  }
  const refs = dm.entities.some((e) => e.fields.some((f) => f.includes('→')));
  return `<p class="lede">${esc(dm.kind)}.</p>${erSvg(dm)}${dm.note ? `<p class="muted">${md(dm.note)}${refs ? ' Arrows in field lists (→) are ObjectId references.' : ''}</p>` : ''}`;
}

function adminBlock(p, base) {
  const a = p.admin;
  if (!a) return '';
  return `<div class="split"><ul class="plain">${a.points.filter(shown).map((x) => `<li>${t(x)}</li>`).join('')}</ul>${shown(a.access) ? `<p class="muted"><strong>Access control.</strong> ${md(a.access)}</p>` : ''}</div>${gallery(a.images.map((k) => ({ asset: k, caption: '' })), base)}`;
}

function filteringBlock(p, base) {
  const f = p.filtering;
  if (!f) return '';
  return `<ul class="plain">${f.points.filter(shown).map((x) => `<li>${t(x)}</li>`).join('')}</ul>${f.asset ? figure(f.asset, { base, className: 'shot--wide' }) : ''}`;
}

function challengesBlock(items = [], lessons = []) {
  const ch = items.map((c) => `<li><h3>${t(c.challenge)}</h3><p>${t(c.short || c.solution)}</p></li>`).join('');
  if (!ch) return '';
  const les = (lessons || []).filter(shown);
  return `<ol class="challenges">${ch}</ol>${les.length ? `<p class="muted">${les.map((l) => t(l)).join(' ')}</p>` : ''}`;
}

/** Backend (products) and How it works (AI projects): a summary, numbered steps and short cards. */
function flowBlock(b) {
  if (!b) return '';
  const flow = (b.flow || []).length ? `<ol class="flow">${b.flow.map(([n, d]) => `<li><strong>${esc(n)}</strong><span>${esc(d)}</span></li>`).join('')}</ol>` : '';
  return `<p class="lede">${t(b.summary)}</p>${flow}${(b.points || []).length ? `<div class="points-grid">${b.points.map((x) => `<article><h3>${esc(x.title)}</h3><p>${md(x.text)}</p></article>`).join('')}</div>` : ''}`;
}

// ---------------------------------------------------------------- write
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="${tokens.color.ground}"/><text x="32" y="42" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="28" fill="${tokens.color.text}">K</text><rect x="20" y="48" width="24" height="3" fill="${tokens.color.accent}"/></svg>`;

const vars = `:root{
${Object.entries(tokens.color).map(([k, v]) => `  --c-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${v};`).join('\n')}
${Object.entries(tokens.status).map(([k, s]) => `  --s-${k}-fg: ${s.fg}; --s-${k}-bg: ${s.bg}; --s-${k}-border: ${s.border};`).join('\n')}
  --f-display: ${tokens.font.web.display};
  --f-body: ${tokens.font.web.body};
  --f-mono: ${tokens.font.web.mono};
}
`;

// Project accents as classes, so pages carry no inline style attributes (the CSP has no 'unsafe-inline').
const accents = projects.map((p) => `.accent-${p.id}{--accent-p:${p.accent}}`).join('\n');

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

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, 'index.html'), home());
projects.forEach((p, i) => {
  const dir = path.join(DIST, 'projects', p.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), caseStudy(p, i));
});
fs.writeFileSync(path.join(DIST, '404.html'), notFound());
fs.writeFileSync(path.join(DIST, 'styles.css'), `${vars}${accents}\n${fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8')}`);
for (const f of ['site.js', 'boot.js', 'staticwebapp.config.json', 'og-image.png', 'apple-touch-icon.png']) {
  if (fs.existsSync(path.join(SRC, f))) fs.copyFileSync(path.join(SRC, f), path.join(DIST, f));
}
fs.writeFileSync(path.join(DIST, 'favicon.svg'), favicon);

// Crawlers: everything is public; the sitemap needs the absolute origin.
const pages = ['', ...projects.map((p) => `projects/${p.id}/`)];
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
console.log(`ok    ${projects.length + 2} pages · ${usedAssets.size} images → portfolio-website/dist (mode=${content.mode}${SITE_URL ? `, ${SITE_URL}` : ', no SITE_URL'})`);
