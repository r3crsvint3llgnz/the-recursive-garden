# the-recursive-garden

Eleventy-based digital garden serving Obsidian vault notes.
Live at `https://recursiveintelligence.xyz`.

## Commands

```bash
npm start        # Dev server (fetches theme, compiles SCSS, runs 11ty with watch)
npm run build    # Production build → dist/
npm test         # Vitest
```

`eslint.config.js` is orphaned — eslint is not a declared dependency (checked `package.json`/`node_modules`), there is no `lint` script, and no CI workflow lints. Running `npx eslint .` fails with `Cannot find package '@eslint/js'`. Linting requires installing `eslint`, `@eslint/js`, and `eslint-config-prettier` first.

Requires Node 22.x. Config in `.env` (site name, theme URL, feature flags).

## Stack

| Layer | Technology |
|-------|-----------|
| Framework | Eleventy (@11ty/eleventy) v3 |
| Templating | Nunjucks |
| Styling | SCSS (compiled via sass CLI) |
| Markdown | markdown-it + plugins (anchors, footnotes, MathJax3, PlantUML, task-checkboxes) |
| Deployment | AWS Amplify (see `amplify.yml`, `AMPLIFY_DEPLOYMENT_GUIDE.md`) |

## Key Files

- `.eleventy.js` — markdown-it plugins, image optimization, filters
- `.env` — feature flags (`dgShowBacklinks`, `dgShowLocalGraph`, etc.)
- `src/site/_data/` — site data files
- `src/site/_includes/` — Nunjucks templates and components

## Strategic Direction

One design system, two registers (Seth, 2026-12-06). recursiveintelligence.io is his
hobby LLC's site: the polished, published register. The garden is his raw blog and
working notes (the ectologx88 side): same foundation, rawer expression. Preserve full
Obsidian plugin compatibility.

- **Shared foundation:** black, `#e0e0e0` text, `#a5adbb` muted, one orange accent
  (`#ff8533` text / `#ff6600` fills), Space Grotesk headings, Inter prose, JetBrains Mono.
  Orange marks what is live or clickable, not decoration.
- **Garden register:** interface chrome in mono, `//` labels (no `##` marks on
  headings: Seth removed them 2026-12-06), square hairline panels, one caution-stripe band at the top of every page.
- **Light mode:** neutral near-white page `#fafafa` with white panels, text orange `#c2410c`
  (passes WCAG AA; bright `#ff6600` is too light for text here). Section banners stay black in
  both modes. Keep `color-scheme: only light`: plain `light` lets a browser's auto dark mode turn
  the page dark grey. Replaced the warm-paper palette 2026-12-30: Seth found it dated. Set by
  `html.rg-light` from `components/user/common/head/theme-init.njk` (saved choice, else
  the system setting); the button is `components/user/common/header/theme-toggle.njk`.
- All of it lives in `src/site/styles/custom.css` (loaded last) plus those two user
  components, which plugin updates don't overwrite. `custom-style.scss` is one line, `@use "custom";`, so the
  stylesheet name the stock plugin templates link (`404.njk`, and `pageheader.njk` if a template
  update reverts its hand edit) gets the same styles; it is plugin `filesToAdd`, never overwritten. Fonts are self-hosted in `src/site/img/rg-fonts/` (OFL, same files
  as the RI site) because `img/` is already a passthrough copy.
- **Site menu:** `components/user/filetree/afterTitle/rg-nav.njk`, entries in `_data/rgNav.json`, each
  with an `icon` named in `_data/rgIcons.json` (line icons like the RI site's, drawn by `components/user/common/rg-icon.njk`, which the light/dark button also uses). A page that isn't
  published is left out until it is. It replaces the hand-typed "Home · Reading Notes · …" rows, which
  `src/helpers/userSetup.js` strips at build time, so it needs `dgShowFileTree` on. Below 1000px it sits in the side
  panel, opened by `components/user/filetree/beforeTitle/rg-menu-button.njk`.
- **Home featured panel:** `components/user/index/beforeContent/rg-featured.njk`. Cards come from a `featured:` list of
  wikilinks on the home note, else from `_data/rgFeatured.json`.
- **Book tables become cover grids** at build time (`bookTablesToGrids` in `src/helpers/userSetup.js`), so notes keep
  their Dataview tables. The build prints an `[rg-…]` line for an
  unpublished menu, panel or shelf page, a finish date it can't read, and a book table where some rows fit and others don't.
- **Hover previews** are placed by `components/user/common/footer/rg-preview.njk`, which wraps the stock script.
- **Section banners are live text and line art, not images.** `components/user/common/beforeContent/rg-banner.njk`
  draws them from `src/site/_data/rgBanners.json` (page URL → kicker, title, subtitle words, scene); to add
  or reword one, edit the JSON. `scene` names an SVG in `components/user/scenes/`, which also becomes the page's
  thumbnail in tables with an unlabeled first column (`sectionThumbs` in `src/helpers/userSetup.js`). Such a table lists its sections in the JSON's order, then any other pages; renumber the kickers when it changes. The notes still embed the old PNG banners as their first paragraph;
  CSS hides that paragraph where a live banner exists, so the vault notes need no edits. Production
  renders the inline title (`dgShowInlineTitle` is on in Amplify, off in the local `.env`): build with
  `dgShowInlineTitle=true npm run build` to see what ships.

## Obsidian Plugin Constraints

This repo is managed by the Obsidian Digital Garden plugin. The plugin has structural
expectations that must not be broken:
- **Note files here are generated, not authored.** They are plugin-published mirrors of vault
  notes carrying `dg-publish: true` (121 files). Editing one is doubly wrong: the change is
  overwritten on the next publish, and it is live published content. Edit the vault note
  instead — and that note is itself read-only under the global `dg-publish` hard constraint,
  so it needs Seth's sign-off.
- Do not alter the note directory structure or frontmatter conventions
- Plugin-managed templates and layouts in `src/site/_includes/` may be overwritten
  on plugin updates — custom changes should be clearly isolated
- Functionality (backlinks, graph, local graph, search) must remain intact after
  any visual changes

## Notes

- `recursive-style-system` repo referenced in design notes does not exist under `~/code` (confirmed 2026-06-30). `tokens.json` also not present. This integration is either not implemented or was removed — do not rely on it until the repo is located or recreated.
- Output goes to `dist/` — gitignored
- Live domain: `https://recursiveintelligence.xyz`

## Related
- [README.md](README.md) — concept/vision
- [../CLAUDE.md](../CLAUDE.md) — RI workspace context
- [../recursiveintelligence-website/CLAUDE.md](../recursiveintelligence-website/CLAUDE.md) — sibling site this garden aligns design with
