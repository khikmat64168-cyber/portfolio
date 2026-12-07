// Post-build checks for portfolio-website/dist, run in CI before every deploy:
// - no inline <script> or style="" (the CSP in staticwebapp.config.json allows neither),
// - every local href/src points at a file that exists,
// - staticwebapp.config.json parses and carries the security headers.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib/content.mjs';

const DIST = path.join(ROOT, 'portfolio-website/dist');
const errors = [];
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const pages = walk(DIST).filter((f) => f.endsWith('.html'));

for (const file of pages) {
  const rel = path.relative(DIST, file);
  const html = fs.readFileSync(file, 'utf8');
  if (/\sstyle="/.test(html)) errors.push(`${rel}: inline style attribute (blocked by the CSP)`);
  if (/<script(?![^>]*\ssrc=)[^>]*>/.test(html)) errors.push(`${rel}: inline <script> (blocked by the CSP)`);
  for (const [, url] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|#|data:)/.test(url)) continue;
    const clean = url.split(/[?#]/)[0];
    const target = clean.startsWith('/') ? path.join(DIST, clean) : path.resolve(path.dirname(file), clean);
    const exists = fs.existsSync(target) && (fs.statSync(target).isFile() || fs.existsSync(path.join(target, 'index.html')));
    if (!exists) errors.push(`${rel}: broken link ${url}`);
  }
}

const config = JSON.parse(fs.readFileSync(path.join(DIST, 'staticwebapp.config.json'), 'utf8'));
for (const h of ['Content-Security-Policy', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Strict-Transport-Security']) {
  if (!config.globalHeaders?.[h]) errors.push(`staticwebapp.config.json: missing ${h}`);
}
if (!fs.existsSync(path.join(DIST, '404.html'))) errors.push('404.html is missing');

if (errors.length) {
  errors.forEach((e) => console.error(`error ${e}`));
  process.exit(1);
}
console.log(`ok    ${pages.length} pages checked: no inline code, all local links resolve, security headers present`);
