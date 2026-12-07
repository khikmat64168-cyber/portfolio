// Validates content/*.json and writes the resolved bundle to build/content.json.
// The website build and scripts/generate_presentation.py both read that bundle.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadContent } from './lib/content.mjs';

const content = loadContent();
for (const w of content.warnings) console.warn(`warn  ${w}`);
if (content.errors.length) {
  for (const e of content.errors) console.error(`error ${e}`);
  process.exit(1);
}

const outDir = path.join(ROOT, 'build');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'content.json'), JSON.stringify(content, null, 2));

const supplied = Object.values(content.assets).filter((a) => a.supplied).length;
console.log(`ok    ${content.projects.length} projects · ${supplied}/${Object.keys(content.assets).length} images supplied · mode=${content.mode} → build/content.json`);
