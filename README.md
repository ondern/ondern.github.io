# nuray.io

Static personal portfolio for [nuray.io](https://nuray.io), served by GitHub Pages from the `main` branch root. No framework and no build step. Languages: English (default), German, Turkish.

## Structure

| Path | Purpose |
|---|---|
| `index.html` | The page. English text is the no-JS fallback; translations are applied by JS. |
| `css/styles.css` | Design tokens (light/dark), layout, components. |
| `js/` | ES modules: `i18n`, `ui` (theme, nav, reveal), `credentials`, `github`, `config`. |
| `i18n/{en,de,tr}.json` | All interface text, including the short footer notice. |
| `data/credentials.json`, `data/projects.json` | Owner-maintained data. |
| `CNAME` | Custom domain. Do not remove. |
| `de/`, `tr/` | Generated localized entry pages (own URL, title, description, canonical and the page text translated in the HTML itself, so crawlers see German/Turkish without running JavaScript; dynamic lists such as credentials and projects are still filled by JS). Do not edit by hand: change `index.html` or `i18n/*.json`, then run `npm run build:lang` in the private dev repository. Its `npm run test:lang` fails if they are out of date. |
| `_config.yml` | Keeps development-only entries out of the published site. |

## Development tooling
Tests, the page generator (`npm run build:lang`) and the contact-form Worker are kept in a separate private repository, so this repository contains only the published site. Clone both repositories side by side (or set `SITE_DIR`) and run the npm scripts from the private one. Because the site is static, you can also preview it with any local web server (ES modules need `http://`, not `file://`).
## Editing content

- **Text and translations:** edit the matching key in all three `i18n/*.json` files. `npm run test:i18n` fails on missing keys, mismatched `{placeholders}`, and if the static English footer notice in `index.html` differs from `en.json`. To add new entries, use `data-i18n` keys.
- **Portrait:** `assets/img/portrait-640.webp`, `portrait-480.webp` and `portrait-320.webp` (optimized from the LinkedIn profile photo; the `srcset` in `index.html` lists all three). To change it, replace all three files (keep square) and update the `alt` text key `hero.photo` in all three `i18n` files.
- **Featured projects and recent activity:** both come from `data/projects.json`, which is stored on the site; visitors' browsers never call the GitHub API. Each entry has `name` (a repo under github.com/ondern), optional `fork: true`, `upstream` (`fullName`, `url`, `language`) and a `snapshot` (`description`, `pushedAt`, `retrieved`). To refresh, run `gh api repos/ondern/<name> --jq "{description, pushed_at}"` on your computer and copy the values; do not rewrite them as your own claims.
- **Experience and education:** the homepage is a short introduction; full history lives on LinkedIn. Edit the `exp.*` and `edu.*` keys in the three `i18n/*.json` files, and organization names in `index.html`. Employers are intentionally not named on the site; each position uses a neutral description.
- **Maintaining credentials:** add one object per distinct credential to `data/credentials.json` `items`:
  ```json
  {
    "title": "Exact official title",
    "issuer": "Issuing organisation",
    "type": "certification | badge | learning",
    "issuedOn": "YYYY-MM",
    "expiresOn": "YYYY-MM",
    "credentialUrl": "https://… (verification or public badge page)",
    "credentialId": "only if it is needed to verify and is fine to publish",
    "documentImage": { "src": "assets/img/credentials/name.webp", "width": 800, "height": 600 },
    "source": "Credly"
  }
  ```
  Add `"featured": true` to the few credentials that should appear by default; visitors can switch to the full list, and searching or filtering always covers all of them. Only `title`, `issuer` and `type` are required. Dates have month precision; an `expiresOn` in the past is shown as "Expired". Credly's API is for issuing organisations, so there is no authorised automated route for a badge holder; entries come from the owner's profile text and public badge pages. `npm run test:i18n` validates the file, requires every image to exist, rejects unreferenced images under `assets/img`, and flags birth-data patterns in public text files.
- **Certificate images:** only add documents that carry no birth data, home address or similar personal details (some language certificates do), resize them to about 800 px (WebP), and never copy source folders into the repository.
## Contact
The Contact section has a working form next to the LinkedIn, GitHub and Credly links. `js/contact.js` validates the fields, loads Cloudflare Turnstile only when the visitor starts using the form, and sends the message as JSON to the Worker behind `api.nuray.io` (`CONTACT_API_URL` and the public `TURNSTILE_SITE_KEY` are set in `js/config.js`; the site key is still a placeholder). The Worker verifies the token, limits abuse, and sends the email through Resend; all secrets and the recipient live only in the Worker (documented in the private dev repository). The CSP allows only Turnstile (`script-src`, `frame-src`) and the API host (`connect-src`); `form-action` stays `'none'`. The site shows no email address. The tests mock Turnstile and the API, so they do not prove real email delivery.

### Local contact-form development
The local mock API (`npm run dev:contact` in the private dev repository) serves this site and runs the real Worker code with mocked Turnstile, Resend and rate limiting. It is available only on `localhost` / `127.0.0.1` with `?contactDev=1`, uses fixed local values and is ignored on nuray.io.

## Design system
The look is inspired by Material 3 Expressive and kept deliberately calm: tonal surfaces and container colours, pill-shaped controls that morph to a rounded rectangle when pressed, larger corner radii, and short motion that respects `prefers-reduced-motion`. All values are CSS custom properties at the top of `css/styles.css` (colour roles for light and dark, type scale, spacing, radii, easing). `npm run test:contrast` checks the colour pairs against WCAG 2.2 AA (4.5:1 for text, 3:1 for control borders and focus rings, including hover mixes); axe-core in the e2e tests checks the rendered pages.

Typography uses Google Sans (SIL Open Font License 1.1), self-hosted in `assets/fonts/` with its licence text and a README that records the verification and where the files came from. Fallbacks are Inter and Source Sans 3 (only if installed on the visitor's device), then Arial and Helvetica. Body text is 16-18 px with a 1.65 line height. Google Sans is about as wide as Arial, so a failed font load does not shift the layout.

## Security notes
GitHub Pages cannot set HTTP headers or rate-limit requests. Implemented: a CSP via `<meta>` (no inline scripts or styles; `img-src` limited to the site itself, `script-src` allowing Cloudflare Turnstile and the Cloudflare Web Analytics beacon (`static.cloudflareinsights.com`), `connect-src` allowing the contact API host and `cloudflareinsights.com`), DOM text APIs only (no `innerHTML`), `rel="noopener"` on external links, and no third-party fonts or APIs. The only third-party script on page load is the cookieless Cloudflare Web Analytics beacon (aggregate visitor counts and countries; disclosed in the footer); Turnstile loads only after the visitor starts using the contact form. Apart from the beacon, a normal page load contacts no host other than the site's own (a test enforces this and stubs the beacon hosts locally). `<meta>` CSP cannot enforce `frame-ancestors`, so clickjacking protection is not available on this host. Public content can always be copied or scraped; `robots.txt` is a preference, not protection. The sitemap is served by the Worker at `https://api.nuray.io/sitemap.xml` (source in the private dev repository) because GitHub Pages cannot send `X-Robots-Tag: noindex`; `robots.txt` references it, so search engines still read it but it stays out of the results. Stronger controls (WAF, rate limiting, headers) need a CDN such as Cloudflare in front of the site and a DNS change, which requires owner approval.

## Known limitations

- Each language has its own crawlable URL (`/`, `/de/`, `/tr/`) with its own canonical and `hreflang` links (`x-default` is `/`), also listed in the sitemap. The `?lang=` switch on the base page is rendered by JavaScript and is not a separate URL for search engines. Dynamic lists (credentials, projects) are still filled by JavaScript on every page.
- There is no legal or privacy page. A short footer notice (three languages) states what the site does and does not do; whether this suffices for your situation is a question for local legal advice.
- Tested in Chromium (Edge) only. Firefox, WebKit/Safari, physical devices and screen readers are untested.

## Deployment

Pages serves `main` directly; there is no workflow. Merging to `main` publishes. Rollback: `git revert` the commit and push.

## Recent GitHub activity

The list shows the saved snapshot from `data/projects.json`, newest first, and hides repositories named in `GITHUB_EXCLUDE` (`js/config.js`), currently the website repository. This is display-only: the repository stays public on GitHub. Making it private is a separate GitHub decision that would also stop GitHub Pages on a Free plan.

## Copyright and copying

No licence file exists, so the original text, design and code are "all rights reserved" and this is the default when no licence is chosen. No reuse licence is granted and none was invented. Text stays selectable on purpose: blocking selection, right-click or copy cannot stop copying and would harm accessibility, so the site does not do it (`npm run test:i18n` fails if copy-blocking code is added). Third-party material (issuer and university names and logos, certificate documents, GitHub descriptions) belongs to its owners.

## Optional local privacy denylist

Create `tests/.private-denylist.txt` in the private dev repository (git-ignored, one word per line) with words that must never appear on the site, such as a name that must stay private. The tests then fail if one shows up. Keeping the words in that file, not in the tests, stops them from being published. Without the file the check is skipped.
