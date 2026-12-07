# Khikmat Khamdamov — Portfolio

[![Deploy to Azure Static Web Apps](https://github.com/khikmat64168-cyber/portfolio/actions/workflows/azure-static-web-apps.yml/badge.svg?branch=main)](https://github.com/khikmat64168-cyber/portfolio/actions/workflows/azure-static-web-apps.yml)

**Live:** [icy-pond-01f18bd00.4.azurestaticapps.net](https://icy-pond-01f18bd00.4.azurestaticapps.net)

Personal portfolio of a full-stack, AI and cybersecurity developer: three live products (Oasis Space, Woody, Network Security Toolkit) and four AI projects (AgroVision, ClassVision, YHQ Assistant, RoadVision).

The site is plain HTML, CSS and a little JavaScript, generated from JSON content by a small Node script. It has no runtime dependencies, no framework and no server code.

## How it is built

```
content/
  profile.json          name, intro, about, skills, contact
  projects/*.json       one file per project (order enforced in scripts/lib/content.mjs)
  assets.json           every image: file, ratio, alt text, where it came from
  i18n/ko.json          Korean text for the /ko/ pages, keyed by the exact English string
design/tokens.json      colours and fonts
assets/                 images
scripts/
  lib/content.mjs       loads and validates content, resolves images
  build-content.mjs     → build/content.json
  build-site.mjs        → portfolio-website/dist (static pages, 404, robots.txt, sitemap.xml)
  check-site.mjs        post-build checks: no inline code (CSP), no broken local links, headers present
  serve.mjs             local preview server
portfolio-website/src/  styles, scripts, staticwebapp.config.json, Open Graph image
```

## Two languages

Every page is built twice: English at `/` and Korean at `/ko/` (for example `/ko/projects/woody/`). A switch in the top bar links each page to its counterpart, and the pages declare each other with `hreflang`.

Korean text lives in `content/i18n/ko.json`. Each key is an English string exactly as it appears in `content/`, and its value is the Korean text. Names, code and stack terms have no entry and stay in English. When English text changes, its old key stops matching, so add the new string to `ko.json`. After `npm run site`, `build/ko-missing.json` lists every English string that the Korean pages still show.

## Run it locally

Requirements: Node 20 or newer. Nothing to install.

```bash
npm run site     # build into portfolio-website/dist
npm run check    # the same checks CI runs
npm run serve    # http://127.0.0.1:4173
```

The same content also drives an editable PowerPoint deck and its PDF, built locally only (not part of CI): `npm run deck` (pptxgenjs, needs `npm install`), `npm run pdf` (Microsoft PowerPoint for macOS) and `npm run pages` (Python 3 with `pymupdf` and `Pillow`, page previews). The deck generator has not been updated for the seven-project layout yet.

To publish a change, edit `content/` (or `portfolio-website/src/`) and push to `main`. GitHub Actions builds, checks and deploys it to Azure Static Web Apps. Pull requests get their own preview URL. See [DEPLOY.md](DEPLOY.md).

## Security

The site is served with a strict Content-Security-Policy (no inline scripts or styles), HSTS, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a Permissions-Policy that turns off camera, microphone and location. All of this lives in `portfolio-website/src/staticwebapp.config.json`. The deployment token is stored only as a GitHub Actions secret.
