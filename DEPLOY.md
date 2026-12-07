# Deployment

Live: https://icy-pond-01f18bd00.4.azurestaticapps.net

## Architecture

```
content/*.json ─┐
assets/         ├─ npm run site ─→ portfolio-website/dist/ ─→ Azure Static Web Apps (Free, East Asia)
portfolio-website/src/ ┘                (static HTML)              global CDN, HTTPS, security headers
```

- The site is fully static: no server code, no database, no API, no environment secrets at runtime.
- Hosting: Azure Static Web Apps, **Free** plan, resource `khikmat-portfolio` in resource group `portfolio-rg` (region `eastasia`), subscription "Azure for Students".
- `portfolio-website/src/staticwebapp.config.json` is copied into the build. It sets the security headers, the custom 404 page and caching.
- It is a multi-page site, not a SPA, so there is no navigation fallback: an unknown path returns the real `404.html` with status 404.

### Security headers

| Header | Why |
|---|---|
| `Content-Security-Policy` | Only scripts and styles from this site run (plus Google Fonts CSS and font files). The pages contain no inline code, so `'unsafe-inline'` is not needed; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`. |
| `Strict-Transport-Security` | Browsers only use HTTPS for a year. |
| `X-Frame-Options: DENY` | No framing (clickjacking), for older browsers that ignore `frame-ancestors`. |
| `X-Content-Type-Options: nosniff` | No MIME sniffing. |
| `Referrer-Policy: strict-origin-when-cross-origin` | Other sites see only the origin, never the full path. |
| `Permissions-Policy` | Camera, microphone, geolocation, payment, USB and Topics are off. |
| `Cross-Origin-Opener-Policy: same-origin` | Isolates the page from windows it opens. |

`npm run check` fails the build if a page gains an inline script or `style=""`, a local link breaks, or a header disappears.

## CI/CD

Workflow: `.github/workflows/azure-static-web-apps.yml`

| Event | What happens |
|---|---|
| Push to `main` | Build → check → deploy to production. |
| Pull request to `main` (opened, updated) | Build → check → deploy to a preview URL; the action comments the URL on the PR. |
| Pull request closed or merged | The preview environment is deleted. |

Third-party actions are pinned to commit SHAs. The workflow token can only read the repository and write PR comments, and checkout does not keep Git credentials.

### Secrets and variables

| Name | Kind | Value |
|---|---|---|
| `AZURE_STATIC_WEB_APPS_API_TOKEN` | Actions **secret** | Deployment token of `khikmat-portfolio`. |
| `SITE_URL` | Actions **variable** | `https://icy-pond-01f18bd00.4.azurestaticapps.net`, used for canonical, Open Graph and sitemap URLs. |

Rotate the token (for example if it leaks):

```bash
az staticwebapp secrets reset-api-key --name khikmat-portfolio --resource-group portfolio-rg
```
```bash
az staticwebapp secrets list --name khikmat-portfolio --resource-group portfolio-rg --query properties.apiKey -o tsv | gh secret set AZURE_STATIC_WEB_APPS_API_TOKEN --repo khikmat64168-cyber/portfolio
```

## Roll back

Static Web Apps serves whatever was deployed last, so a rollback is a redeploy of an older commit.

1. Find the last good commit: `git log --oneline`.
2. Revert the bad one and push; CI deploys the result:

```bash
git revert <bad-commit-sha>
```
```bash
git push origin main
```

Or re-run the green "Deploy to Azure Static Web Apps" run of the good commit from the Actions tab (Re-run all jobs).

## Add a custom domain later

1. Buy a domain, for example `khikmat.dev`.
2. For `www.khikmat.dev`: add a CNAME record `www` → `icy-pond-01f18bd00.4.azurestaticapps.net`, then:

```bash
az staticwebapp hostname set --name khikmat-portfolio --resource-group portfolio-rg --hostname www.khikmat.dev
```

3. For the apex `khikmat.dev`: use TXT validation (`--validation-method dns-txt`), add the TXT record Azure shows, then an ALIAS/ANAME record if the DNS provider supports one.
4. Azure issues and renews the TLS certificate for free.
5. Set the `SITE_URL` variable to the new domain so canonical and sitemap URLs follow:

```bash
gh variable set SITE_URL --body https://www.khikmat.dev --repo khikmat64168-cyber/portfolio
```

## Delete everything

This removes the site and its resource group (cost is already $0). `woody-rg` is not affected.

```bash
az group delete --name portfolio-rg --yes
```
```bash
gh secret delete AZURE_STATIC_WEB_APPS_API_TOKEN --repo khikmat64168-cyber/portfolio
```

## Cost

| Resource | Plan | Monthly cost |
|---|---|---|
| Resource group `portfolio-rg` | — | $0 |
| Static Web App `khikmat-portfolio` | Free (100 GB bandwidth, 250 MB app size, 2 custom domains, free TLS) | $0 |

The subscription's $10/month budget alert stays in place.
