# EMF Cloud website

Sources of [eclipse.dev/emfcloud](https://eclipse.dev/emfcloud/). The site is plain static HTML with a small Node build in `scripts/`. There is no framework and no client-side build step.

## Requirements

Node 22 or newer. `.nvmrc` is the one place that names the Node version: the workflows read it (`node-version-file`) and Netlify uses it too. Git is needed too, because the build fetches the Hydranium docs.

## Build and preview

```sh
npm ci            # install dependencies
npm run build     # build into public/, then run the checks
npm run serve     # serve public/ at http://localhost:8080/
npm test          # unit tests for the build and the checks
```

The style guide page (`src/pages/styleguide.html`, marked `dev: true`) is left out of production builds. Set `SITE_DEV=1` to build it, for example `SITE_DEV=1 npm run build`, then open `/styleguide/`.

`npm run serve` accepts `--base`, `--port` and `--dir`. The live site sits under `/emfcloud/`, so test with that prefix before you release a change that touches links:

```sh
node scripts/serve.mjs --base /emfcloud/
node scripts/check.mjs --serve /emfcloud/   # crawls every page and internal URL under that base
```

All links in the site are relative, so the same build works under any base path.

## Project structure

| Path | Content |
| --- | --- |
| `src/pages/` | One HTML file per page. `foo.html` becomes `foo/index.html`. |
| `src/layouts/` | `base.html` (page shell, header, footer) and `docs.html` (docs shell with sidebar and search). |
| `src/partials/` | Reusable HTML blocks, included with `<!-- include: name -->`. |
| `src/docs/` | Our own docs as Markdown (Model Hub, EMF Model Server) and `nav.json`. |
| `src/assets/` | CSS, JS, images and videos, copied to `public/assets/`. |
| `scripts/` | Build (`build.mjs`), checks (`check.mjs`), dev server (`serve.mjs`), `lib/`, `test/` and `capture/`. |
| `hydranium.ref` | The Hydranium commit the docs are taken from. |
| `docs/superpowers/` | Design and plan of the site. Not published. |

## Add a page

1. Create `src/pages/<name>.html`. Start it with a front matter block in an HTML comment:

   ```html
   <!---
   title: Page title
   description: One or two sentences for search results.
   nav: support
   --->
   ```

   Keys: `title` (shown as "Title | EMF Cloud"), `description`, `nav` (which header entry is marked current, or `home`), `noindex: true` to keep a page out of search engines, and `dev: true` to build a page only when `SITE_DEV=1` is set. The build fails with the file name when `title` or `description` is missing (a `noindex` page needs neither), when a key is unknown, or when `nav` names no header entry. Surrounding quotes around a value are removed.
2. Write the page body as HTML. Each page needs exactly one `h1`, and every image needs `alt` text.
3. Use relative links, for example `../support/`. Root-relative links such as `/support/` fail the checks.
4. To add the page to the header navigation, add an `<li>` to the nav in `src/layouts/base.html`. The entry reads `current.<key>` to set `aria-current`; the build finds the keys in the layout, so nothing else needs to change.

`src/pages/404.html` is the one page that is not written to `<name>/index.html`: it stays `404.html`, and because it is served at any depth its links are absolute (`https://eclipse.dev/emfcloud/`).

## The path-decision partial

`src/partials/path-decision.html` is the table that tells readers which component fits: Hydranium, Model Hub or the EMF Model Server. It appears on the home page, the architecture page and the docs index. Include it with `<!-- include: path-decision -->`. Edit the partial once and every page follows. `{{root}}` inside a partial is replaced by the relative path to the site root.

`src/partials/support-band.html` is the support band at the end of the home, AI and migration pages, with the "Get Support" button. Include it with `<!-- include: support-band -->`.

## Documentation

There are two sources.

- Own docs: Markdown in `src/docs/`. `index.md` is the docs landing page. Model Hub and EMF Model Server live in subfolders. Their sidebar order comes from `src/docs/nav.json`. Add every new page there: the build fails for a page in a doc set that is not listed, and for a listed page that does not exist. Images go in `src/assets/img/docs/` and are linked relatively.
- Hydranium docs: not stored here. The build does a shallow, sparse checkout of Hydranium's `docs/` at the commit in `hydranium.ref` into `.cache/hydranium/`. Only `adopting/`, `concepts/`, `guides/`, `ADOPTING.md` and the files of `img/` and `assets/` that a published page references are published. A cache that was edited by hand, or is partly gone, is fetched again. If the fetch fails (offline), the error says so and names `HYDRANIUM_DOCS_DIR`. The sidebar follows the link order in `ADOPTING.md`. Links to unpublished files are rewritten to GitHub at the pinned commit.

Code fences are highlighted at build time with Shiki. A `mermaid` fence is written as its source, marked `data-mermaid`. On a page that has one, `src/assets/js/diagrams.js` loads Mermaid and draws the diagram in the browser, in the current site theme, with the source folded below it. Mermaid is a dev dependency: the build copies its minified ES module build to `assets/vendor/mermaid/` and renames the files to `.js`, because not every server sends a JavaScript MIME type for `.mjs`. Without JavaScript the source stays visible.

To move to newer Hydranium docs, run the "Bump Hydranium docs" workflow from the Actions tab. Give a branch, tag or commit in `ref`, or leave it empty for `main`. It writes `hydranium.ref`, runs the build with the checks, and opens a pull request that links to the Hydranium compare view. Check the preview before you merge. Do not edit `hydranium.ref` by hand unless you also run the build.

A pull request opened with the default `GITHUB_TOKEN` does not start other workflows, so `ci.yml` does not run on the bump PR. The bump workflow therefore runs `npm test` and `npm run build` itself before it opens the PR. Two repository settings matter:

- "Allow GitHub Actions to create and approve pull requests" (Settings > Actions > General) must be enabled, or the PR step fails with "GitHub Actions is not permitted to create or approve pull requests". Eclipse repositories are managed with Otterdog, so a maintainer may need to change it there.
- If a required status check should also run on the bump PR, add a `BUMP_TOKEN` secret (a personal access token or GitHub App token with contents and pull-requests write access). The workflow uses it when present and falls back to `GITHUB_TOKEN`. Without it, close and reopen the PR to start CI.

For offline work, point the build at a local checkout:

```sh
HYDRANIUM_DOCS_DIR=/path/to/hydranium/docs npm run build
```

## Checks

`npm run build` runs `scripts/check.mjs` after the build. It fails on:

- broken internal links and fragments, and root-relative links, in `href`, `src`, `poster` and every `srcset` URL (single or double quoted attributes), and in the `url()` references of the built CSS files;
- a page without `<title>`, meta description, absolute `https://` canonical URL or exactly one `h1`;
- images without `alt` text;
- em dashes in titles, descriptions, alt text and `src/pages/`;
- banned marketing words in `src/pages/` (seamless, robust, unlock, empower, leverage, utilize, cutting-edge, game-changer, revolutionary, supercharge, delve).

The copy rules: plain language, concrete claims, no sales wording. The check enforces the banned-word list and the no-em-dash rule. Fix the text instead of working around the check. Redirect stubs and `noindex` pages are exempt from the SEO checks.

## Media capture

These scripts regenerate images and are run by hand. They are not part of the build. Playwright is not a dependency of the site, so CI, Netlify and the deploy never install it. Install it once for the scripts:

```sh
npm ci --prefix scripts/capture            # Playwright, in scripts/capture/node_modules
npx --prefix scripts/capture playwright install chromium
```

Output is committed under `src/assets/img/`.

- `node scripts/capture/demo.mjs [url]` takes the order-flow demo screenshots into `src/assets/img/shots/`. The URL defaults to the live Hydranium demo. Pass a local build URL to capture a different version. The header of the script explains how to build one.
- `node scripts/capture/video-frames.mjs` extracts posters and stills from the videos in `src/assets/video/`. Add `--contact <dir>` to write a contact sheet per video, which helps to pick new timestamps after replacing a video.
- `node scripts/capture/og.mjs` renders the social card `src/assets/img/og.png` (1200x630).
- `node scripts/capture/slim-svg.mjs <file.svg>` re-encodes the PNGs embedded in an SVG as WebP. It took `overviewModelAPI.svg` from 1.5 MB to 111 KB.
- `node scripts/capture/faststart.mjs <file.mp4>...` moves the `moov` atom to the front of an MP4 (no ffmpeg needed). Browsers then start playing without fetching the end of the file. Run it on every new video; with ffmpeg the same is `ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4`.
- `scripts/capture/encode.mjs` is the shared WebP encoder, not a command.

Video rules: new MP4s must be faststart, and a screen recording at 1280 px with `ffmpeg -crf 28 -preset slow` is usually 40 to 60 % smaller than the 1780 px originals. `src/assets/img/docs/coffeeeditordemo.gif` (1.2 MB) is still a GIF because no converter is installed here; with ffmpeg, `ffmpeg -i coffeeeditordemo.gif -movflags +faststart -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" coffeeeditordemo.mp4` and a `<video autoplay loop muted playsinline>` would cut it to a fraction.

## Deployment

- Production: `.github/workflows/publish.yml` runs on every push to `master` (and manually). It builds with the Node version of `.nvmrc` and pushes the contents of `public/` to the [eclipse-emfcloud/emfcloud-website](https://github.com/eclipse-emfcloud/emfcloud-website) repository using the `GH_ACTION_TOKEN` secret. That repository serves eclipse.dev/emfcloud.
- Pull requests: `.github/workflows/ci.yml` runs `npm ci`, `npm test`, `npm run build` and the crawl under the production base path (`node scripts/check.mjs --serve /emfcloud/`). Netlify builds a preview from `netlify.toml` (`npm run build`, publish `public`, Node from `.nvmrc`).
- Canonical URLs and the sitemap use `https://eclipse.dev/emfcloud/` in every build, previews included. The build writes no `robots.txt`: crawlers read it only at the root of a host, and the site lives under `/emfcloud/`. Submit `https://eclipse.dev/emfcloud/sitemap.xml` to the search engines' webmaster tools instead.
