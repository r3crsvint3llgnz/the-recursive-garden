// Plugin "filesToAdd": Digital Garden template updates never overwrite this file.
const fs = require("node:fs");
const path = require("node:path");
const { parse } = require("node-html-parser");
const rgBanners = require("../site/_data/rgBanners.json");

// When a DataviewJS query fails at publish time, the Digital Garden plugin writes the error into the
// note as a raw <pre class="dataview dataview-error"> block. Inside a callout the blockquote closes
// partway through that block, the tags end up unbalanced, and the site's HTML transforms
// (node-html-parser) drop the page's <main> element, so the whole note renders outside the layout.
// Strip those blocks from the source before rendering; the fix for the query itself is in the vault.
const DATAVIEW_ERROR = /<pre class="dataview dataview-error">[\s\S]*?<\/pre>/g;

// Published Dataview tables need three repairs before rendering:
// - A query with no results is published as a header row and a separator row only. markdown-it
//   renders that as raw "| | Book | Author |" text, so it becomes a short "Nothing here yet." line.
// - The plugin ends each query with a "{ .block-language-dataview}" line. When the note's next line
//   is a "---" divider, the pair reads as a setext heading and renders an empty <h2>. There the
//   line has no block to attach its class to, so it is dropped and the "---" stays a divider.
// - A query that builds an <img> from a note with no cover publishes src='\-', a broken picture; the
//   tag is dropped (anywhere outside fenced code), which leaves the cell empty.
const EMPTY_TABLE = /^((?:>[ \t]?)*)([ \t]*)\|.*\|[ \t]*\n\1[ \t]*\|[ \t:|-]*-[ \t:|-]*\|[ \t]*(?:\n|(?![\s\S]))(?!\1[ \t]*\|)/gm;
const DATAVIEW_ATTR_BEFORE_RULE = /^\{ ?\.block-language-dataview ?\}[ \t]*\n(?=[ \t]*-{3,}[ \t]*$)/gm;
const PLACEHOLDER_IMG = /<img\b[^>]*\ssrc=(['"])\\?-?\1[^>]*>/gi;

// Notes carry a hand-typed "🏠 Home · 📚 Reading Notes · …" link row (some without the emoji). The
// site menu (components/user/filetree/afterTitle/rg-nav.njk) replaces it, so the row is dropped here
// instead of in every note. Only a line that is nothing but links, starting with Home, goes; it
// leaves a blank line, so a "---" below it stays a divider.
const NAV_ROW = /^[ \t]*\[\[[^\]\n]*\|(?:🏠[ \t]*)?Home\]\](?:[ \t]*·[ \t]*\[\[[^\]\n]*\]\])+[ \t]*$/gmu;
const FENCE = /^((?:>[ \t]?)*)[ \t]{0,3}(`{3,}|~{3,})(.*)$/;

function repairTables(text) {
  return text
    .replace(NAV_ROW, "")
    .replace(PLACEHOLDER_IMG, "")
    .replace(EMPTY_TABLE, (m, quote, indent) => `${quote}${indent}*Nothing here yet.*\n`) // indent keeps it in its list item
    .replace(DATAVIEW_ATTR_BEFORE_RULE, "\n");
}

// Repair only text outside fenced code, so a note that shows table or Dataview syntax in a code
// block keeps it as written. Indented (4-space) code blocks are not detected.
function tidyDataview(src) {
  const out = [];
  let text = [];
  let open = null;
  const flush = (beforeFence) => {
    if (!text.length) return;
    const chunk = text.join("\n");
    const fixed = repairTables(chunk);
    // A table replaced at the chunk's end gains a newline the join below already supplies.
    out.push(beforeFence && fixed.endsWith("\n") && !chunk.endsWith("\n") ? fixed.slice(0, -1) : fixed);
    text = [];
  };
  for (const line of src.split("\n")) {
    const f = line.match(FENCE);
    if (open) {
      out.push(line);
      if (f && f[2][0] === open[0] && f[2].length >= open.length && !f[3].trim()) open = null;
    } else if (f && !(f[2][0] === "`" && f[3].includes("`"))) {
      flush(true);
      out.push(line);
      open = f[2];
    } else {
      text.push(line);
    }
  }
  flush();
  return out.join("\n");
}

const WIKILINK = /\[\[([^\]|\\]*)(?:\\?\|([^\]]*))?\]\]/g;
const CALLOUT_MARKER = /\[![\w-]+\][+-]?\s*/g;
const linkLabel = (m, target, label) => (label || target.split("#")[0].split("/").pop()).trim();

// ---- table of contents ----
// The TOC is built from each heading's source text, so headings with a wikilink or a callout title
// showed "[[OT Layer|OT Layer]]" or "[!fail]- Anti-patterns" there (the headings themselves render fine).
// This transform runs after the base theme's htmlMinifier (userEleventySetup is called last in
// .eleventy.js), so it matches the minified markup; it warns if that markup stops matching.
const TOC_NAV = /<nav class="toc">[\s\S]*?<\/nav>/g;

function tocLabels(html) {
  return html.replace(TOC_NAV, (nav) => nav.replace(WIKILINK, linkLabel).replace(CALLOUT_MARKER, ""));
}

// ---- page descriptions ----
// <meta name="description"> for notes without dg-metatags. The head sees the note body before the
// layout's filters run: wikilinks are raw and callouts are still "<p>[!note]+ Title\nBody</p>".
// Order: a hub description from _data/rgBanners.json; "Reading notes on <title> by <author>" for
// books (their frontmatter `description` is the publisher's blurb); the note's own `description`;
// its first real paragraph; its list items. Template scaffolding, drafts' housekeeping and
// rendering leftovers are skipped, and a page with nothing real left gets no description.
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", middot: "·", rarr: "→", larr: "←" };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  }); // one pass, so "&amp;lt;" becomes the text "&lt;", never "<"

// Tags out, text kept. A character scan rather than regex replaces, so nested or broken markup
// ("<scr<em>ipt>", an unclosed "<iframe") can never leave or rebuild a tag. Inline tags vanish
// without a space ("<em>City</em>." stays "City."); script and style bodies are dropped whole.
const INLINE = new Set(["em", "strong", "b", "i", "a", "span", "code", "mark", "sup", "sub"]);
function stripTags(html) {
  const s = String(html);
  const lower = s.toLowerCase();
  let out = "";
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ">") { out += " "; i++; continue; }
    if (c !== "<") { out += c; i++; continue; }
    if (s.startsWith("<!--", i)) {                     // a comment may hold ">", so skip to "-->"
      const close = s.indexOf("-->", i + 2);           // from i + 2, so "<!-->" and "<!--->" end at once
      i = close === -1 ? s.length : close + 3;
      out += " ";
      continue;
    }
    const end = s.indexOf(">", i + 1);
    if (end === -1) { out += " "; i++; continue; }      // stray "<": drop it, keep the text
    const tag = s.slice(i + 1, end);
    const name = (/^\/?\s*([a-z][a-z0-9]*)/i.exec(tag) || [])[1]?.toLowerCase();
    i = end + 1;
    if ((name === "script" || name === "style") && tag[0] !== "/") {
      const close = lower.indexOf(`</${name}`, i);
      const closeEnd = close === -1 ? -1 : s.indexOf(">", close);
      i = closeEnd === -1 ? s.length : closeEnd + 1;
      out += " ";
      continue;
    }
    out += INLINE.has(name) ? "" : " ";
  }
  return out;
}

// Comments out, by index rather than regex (same reason as stripTags), so a commented-out
// "<p>draft</p>" is never found by the paragraph search below. An unclosed one runs to the end.
function dropComments(html) {
  let out = "";
  let i = 0;
  for (let open = html.indexOf("<!--"); open !== -1; open = html.indexOf("<!--", i)) {
    out += html.slice(i, open);
    const close = html.indexOf("-->", open + 2);
    i = close === -1 ? html.length : close + 3;
  }
  return out + html.slice(i);
}

const textOf = (html) =>
  decode(stripTags(html))
    .replace(WIKILINK, linkLabel)
    .replace(/\s+/g, " ")
    .trim();

// Template prompts, stubs and housekeeping that must never stand in for a page in search results.
const JUNK = [
  /\{\{|<%|p\.__/,                              // unfilled template fields
  /^</,                                         // "<Brief bio in your words…>"-style prompts
  /^\[!|^\|/,                                   // callout markup or a markdown table row left raw
  /^[a-z]+[\s,.;:]/,                            // a fragment cut loose from a broken table ("iOS …" is fine)
  /^(Revision|Indexed in|Used in|Molecule|Atoms?|Status|Tags):/i, // note housekeeping
  /Home\s*·|^Progress:/,                        // the note nav row, the reading bar
  /Not yet written|Add your 1–2 sentence|1–2 sentences in your words|One line per thought|Core idea in one line/i,
  /What problems did they tackle|Who\/what influenced them|throughline across periods|Typical forms \(novel|How this touches RDD\/PKM|Where it plugs in: link/i, // author + source templates
];
const isJunk = (t) => JUNK.some((re) => re.test(t));

const tidy = (t) =>
  t.replace(/https?:\/\/\S*[^\s.,;:!?)]/g, "")                // URLs read badly in a snippet and get cut mid-token
    // Close the gap a removed URL leaves ("see ." -> "see.") and the doubled mark it can leave
    // ("ed:." -> "ed:"). Only touch a mark that ends a word, and never a run that starts with a
    // period, so "C. A., Mermin", "to .NET" and "wait..." keep their punctuation.
    .replace(/\s+([.,;:])(?=\s|$)/g, "$1").replace(/([,;:])[.,;:]+(?=\s|$)/g, "$1")
    .replace(/\s+/g, " ").trim()
    .replace(/\s*External link:$/, "");            // label left behind once its URL is gone

function shorten(text, max = 160) {
  const chars = Array.from(text);                // whole code points, never half an emoji
  if (chars.length <= max) return text;
  let kept = chars.slice(0, max - 1);
  const space = kept.lastIndexOf(" ");             // counted in code points, like max
  if (space > max / 2) kept = kept.slice(0, space); // a word break, unless it would throw away most of the text
  return kept.join("").replace(/[\s,;:.–—-]+$/, "") + "…";
}

const names = (v) =>
  (Array.isArray(v) ? v : v ? [v] : [])
    .filter((a) => typeof a === "string")          // a number, date or object never reads as a name
    .map((a) => textOf(a))
    .filter((a) => a && !isJunk(a));

function rgDescription(content, data = {}) {
  const { banner, description, title, author, authors, tags, type } = data || {};
  if (banner && typeof banner.description === "string") return shorten(tidy(banner.description));

  const tagList = (Array.isArray(tags) ? tags : [tags]).map((t) => String(t || "").replace(/^#/, "").toLowerCase());
  const isBook = String(type || "").toLowerCase() === "book" || tagList.includes("booknotes") || tagList.includes("book");
  const name = typeof title === "string" ? textOf(title) : "";
  if (isBook && name && !isJunk(name)) {
    const who = names(authors).length ? names(authors) : names(author);
    const by = who.length > 1 ? `${who.slice(0, -1).join(", ")} and ${who.at(-1)}` : who[0];
    return shorten(`Reading notes on ${name}${by ? ` by ${by}` : ""}.`);
  }

  // A book's own `description` is the publisher's blurb: without a title, use the body instead.
  if (!isBook && typeof description === "string") {
    const own = tidy(textOf(description));
    if (own.length >= 40 && !isJunk(own)) return shorten(own);
  }

  const body = dropComments(String(content || "")).replace(/(<p[^>]*>)\s*\[![\w-]+\][+-]?[^\n<]*/g, "$1");
  const ok = (t) => t.length >= 40 && !isJunk(t);
  for (const m of body.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/g)) {
    const text = tidy(textOf(m[1]));
    if (ok(text)) return shorten(text);
  }
  const items = [...body.matchAll(/<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/g)]
    .map((m) => tidy(textOf(m[1])).replace(/[.;:,]+$/, ""))
    .filter(Boolean);
  if (items.some(isJunk)) return "";               // one scaffold item means the list is a template
  const list = items.join("; ");
  return ok(list) ? shorten(list) : "";
}

// ---- site menu (components/user/filetree/afterTitle/rg-nav.njk) ----
// The menu renders on every page, so each missing entry is reported once per build, not once per page.
const reported = new Set();
function warnOnce(message) {
  if (reported.has(message)) return;
  reported.add(message);
  console.warn(message);
}

const rgPublished = (items, notes) =>
  items.filter((item) => {
    const found = notes.some((n) => n.url === item.url);
    if (!found) warnOnce(`[rg-nav] left out, no published page at ${item.url}`);
    return found;
  });

// ---- home page featured panel (components/user/index/beforeContent/rg-featured.njk) ----
// `picked` is the home note's `featured:` list of wikilinks; when it is missing or none of it is
// published, the config's fallback is used. "[[Note|Label]]" relabels a card. An entry that isn't a
// published note is skipped with a build warning.
const SHELF_MAX = 14;
const first = (v) => (Array.isArray(v) ? v[0] : v);
// "2026-12-01", "2026-12" or "2026"; "" for anything that isn't year-first: other forms would sort wrongly.
function isoDay(d) {
  const text = d instanceof Date && !isNaN(d) ? d.toISOString() : String(d || "").replace(/\//g, "-");
  return /^\d{4}(-\d{2}){0,2}(?=$|[T ])/.test(text) ? text.slice(0, 10) : "";
}

// "Folder/2026-12-01-Note". Not filePathStem: Eleventy cuts a leading date from that.
const vaultPath = (note) => note.inputPath.replace(/^.*?\/notes\//, "").replace(/\.md$/, "");

// Open Library's medium size is plenty for a 112px cover; Google's page-curl effect goes.
const shelfCover = (url) =>
  url.replace(/^http:/, "https:").replace(/(covers\.openlibrary\.org\/b\/.*)-L\.jpg$/, "$1-M.jpg").replace("&edge=curl", "");

function shelfBooks(notes) {
  return notes
    .filter((n) => /(^|\/)Books\//.test(vaultPath(n)) && /^https?:/.test(first(n.data.cover) || ""))
    .map(({ url, fileSlug, data }) => {
      const status = first(data.status);
      const reading = status === "reading";
      const finished = data.date_finished || data.reading_finished;
      const done = status === "read" ? isoDay(data.date_finished) || isoDay(data.reading_finished) : "";
      if (status === "read" && finished && !done) {
        warnOnce(`[rg-featured] left off the shelf, finish date is not YYYY-MM-DD: ${data.title || fileSlug} (${finished})`);
      }
      return {
        url,
        title: String(data.title || fileSlug),
        cover: shelfCover(first(data.cover)),
        reading,
        done,
        note: reading ? "reading" : done.slice(0, 7),
      };
    })
    .filter((b) => b.reading || b.done)
    .sort((a, b) => b.reading - a.reading || b.done.localeCompare(a.done))
    .slice(0, SHELF_MAX);
}

function rgFeatured(notes, picked, config, banners = {}) {
  for (const url of config.shelf) {
    if (!notes.some((n) => n.url === url)) warnOnce(`[rg-featured] no book shelf, no published page at ${url}`);
  }
  // Unquoted, YAML reads [[Note]] as a list inside a list; flattening accepts it either way.
  const picks = [picked].flat(Infinity).filter((v) => typeof v === "string" && v.trim());
  const items = featuredItems(notes, picks, config, banners);
  if (!items.length) items.push(...featuredItems(notes, config.fallback, config, banners));
  return { items, books: items[0]?.shelf ? shelfBooks(notes) : [] };
}

function featuredItems(notes, links, config, banners) {
  const items = [];
  for (const raw of links) {
    const [target, label] = raw.trim().replace(/^!?\[\[|\]\]$/g, "").split("|");
    const path = target.split("#")[0].trim();
    // The full vault path first, then a shorter one ("Note" or "Folder/Note"), as Obsidian does.
    const note = notes.find((n) => vaultPath(n) === path)
      || notes.find((n) => vaultPath(n).endsWith(`/${path}`));
    if (!note) {
      warnOnce(`[rg-featured] skipped, not a published note: ${raw}`);
      continue;
    }
    items.push({
      url: note.url,
      title: label || banners[note.url]?.title || note.data.title || note.fileSlug,
      blurb: note.data.summary || "",
      shelf: items.length === 0 && config.shelf.includes(note.url),
    });
  }
  return items;
}

function userMarkdownSetup(md) {
  // The md parameter stands for the markdown-it instance used throughout the site generator.
  md.core.ruler.before("block", "rg-strip-dataview-errors", (state) => {
    state.src = tidyDataview(state.src.replace(DATAVIEW_ERROR, ""));
  });
}

// A wikilink to a note that doesn't exist, or isn't published, comes out of the stock template as
// <a class="internal-link is-unresolved" href="/404"> and looks like any working link, so readers
// click into a dead end (issue #119). Render it as plain text instead. Once the target note is
// published, the next build links it normally. The fix lives here, not in .eleventy.js, because
// template updates overwrite .eleventy.js.
function unresolvedLinksToText(html) {
  if (!html || !html.includes("is-unresolved")) return html;
  const root = parse(html);
  const links = root.querySelectorAll("a.is-unresolved");
  if (links.length === 0) return html;
  for (const link of links) {
    link.replaceWith(`<span class="rg-unresolved">${link.innerHTML}</span>`);
  }
  return root.toString();
}

// ---- book tables become cover grids ----
// Dataview publishes a book list as a table: a cover, a link to the book's page, then details. Only a
// table where every row has that shape is converted; any other table is left as it is. A book with no
// cover gets an empty frame, and one with no published page a plain title, but at least one row must
// link to a book. `titles` maps a book page's URL to its real title, because the published link text
// is often the file name.
const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cellsOf = (row) => row.childNodes.filter((n) => n.rawTagName === "td" || n.rawTagName === "th");

function bookRow(row) {
  const [cover, name, ...details] = cellsOf(row);
  const imgs = cover?.querySelectorAll("img") || [];
  const links = name?.querySelectorAll("a, .rg-unresolved") || [];
  if (imgs.length > 1 || links.length !== 1 || !["", "-"].includes(cover.text.trim())) return null;
  if (cover.querySelector("input, svg, iframe, audio, video")) return null;   // no text, but not an empty cover
  const [link] = links;
  const text = link.text.trim();
  if (name.text.trim() !== text || name.querySelector("img")) return null;
  const url = link.getAttribute("href") || "";   // "" for a book with no published page
  if (link.rawTagName === "a" && !/^\/(?!\/)(.*\/)?books\//.test(url)) return null;
  return { src: imgs[0]?.getAttribute("src") || "", text, url, details };
}

// "4.5" or "★★★★☆" -> { stars: "★★★★½", label: "4.5 out of 5" }; null for anything but whole or half stars.
function ratingOf(text) {
  const n = /^[★☆½]+$/.test(text)
    ? (text.match(/★/g) || []).length + (text.includes("½") ? 0.5 : 0)
    : Number(text);
  return n > 0 && n <= 5 && n % 0.5 === 0
    ? { stars: "★".repeat(Math.floor(n)) + (n % 1 ? "½" : ""), label: `${n} out of 5` }
    : null;
}

// Divs, not paragraphs: a cell may hold a list. A value with no special form is shown as written.
function bookDetail(head, cell) {
  const text = cell.text.trim();
  if (text === "-" || (!text && !cell.querySelector("img, svg, input"))) return "";
  if (head === "author") {
    for (const span of cell.querySelectorAll(".rg-unresolved")) span.replaceWith(span.innerHTML);
    const people = cell.querySelectorAll("li");
    const who = (people.length ? people : [cell]).map((p) => p.innerHTML.trim());
    return `<div class="rg-book-by">${who.join(", ")}</div>`;
  }
  const rating = head === "★" && ratingOf(text);
  if (rating) return `<div class="rg-book-stars" role="img" aria-label="${rating.label}">${rating.stars}</div>`;
  if (head === "summary") return `<div class="rg-book-summary">${cell.innerHTML.trim()}</div>`;
  return `<div class="rg-book-meta">${head && head !== "year" ? `${escapeHtml(head)} ` : ""}${cell.innerHTML.trim()}</div>`;
}

function bookTablesToGrids(html, titles = new Map()) {
  if (!html || !html.includes("<table") || !html.includes("/books/")) return html;
  const root = parse(html);
  let changed = false;
  for (const table of root.querySelectorAll("table")) {
    const [headRow, ...rows] = table.querySelectorAll("tr");
    const books = rows.map(bookRow);
    const headed = headRow && cellsOf(headRow).every((c) => c.rawTagName === "th");
    if (!headed || !books.some((b) => b?.url)) continue;
    if (books.includes(null)) {
      const odd = rows[books.indexOf(null)].text.trim().replace(/\s+/g, " ");
      warnOnce(`[rg-books] book table left as a table, this row is not a cover and a book link: ${odd}`);
      continue;
    }
    const heads = cellsOf(headRow).slice(2).map((h) => h.text.trim().toLowerCase());
    const cards = books.map(({ src, text, url, details }) => {
      const cover = src
        ? `<img src="${escapeHtml(shelfCover(src))}" alt="" width="112" height="168" loading="lazy" decoding="async">`
        : '<span class="rg-book-nocover"></span>';
      const book = `${cover}<span class="rg-book-title">${escapeHtml(titles.get(url.split("#")[0]) || text)}</span>`;
      // "internal-link" is what the hover preview looks for.
      const card = url ? `<a class="rg-book internal-link" href="${escapeHtml(url)}">${book}</a>` : `<div class="rg-book">${book}</div>`;
      return `<li>${card}${details.map((c, i) => bookDetail(heads[i], c)).join("")}</li>`;
    });
    // Safari stops announcing a list once its bullets are styled away, unless the role is spelled out.
    table.replaceWith(`<ul class="rg-books" role="list">${cards.join("")}</ul>`);
    changed = true;
  }
  return changed ? root.toString() : html;
}

// ---- section drawings ----
// Line-art scenes, one per section, shown in the page's banner (rg-banner.njk) and as its thumbnail in
// the home table. Inlined rather than linked, so styles/custom.css can move their parts.
const SCENES = path.join(__dirname, "../site/_includes/components/user/scenes");

// A missing file throws: a banner without its drawing should stop the build, not ship half empty.
const rgScene = (name) => {
  if (!name) throw new Error('an entry in _data/rgBanners.json has no "scene"');
  return fs.readFileSync(path.join(SCENES, `${name}.svg`), "utf8").trim();
};

const isPictureOrEmpty = (cell) =>
  !cell.text.trim() && cell.querySelectorAll("*").every((el) => el.tagName === "IMG");

// A table that lists sections shows them in the order of _data/rgBanners.json, then any other rows as they
// were. The notes' own `hub_order` can't be relied on: Dataview sorts a note without one to the top.
function orderSections(rows, order) {
  const rank = (row) => {
    const at = order.indexOf(cellsOf(row)[1]?.querySelector("a")?.getAttribute("href"));
    return at < 0 ? order.length : at;
  };
  if (rows.filter((row) => rank(row) < order.length).length < 2) return false;
  const sorted = [...rows].sort((a, b) => rank(a) - rank(b)).map((row) => row.innerHTML);
  if (sorted.every((cells, i) => cells === rows[i].innerHTML)) return false;
  rows.forEach((row, i) => row.set_content(sorted[i]));
  return true;
}

// Tables that list sections have an unlabeled first column for a picture, then a link. Where the
// linked page has a drawing, it replaces the published picture (or fills the gap when there is none).
function sectionThumbs(html, banners = rgBanners) {
  if (!html || !html.includes("<table")) return html;
  const root = parse(html);
  let changed = false;
  for (const table of root.querySelectorAll("table")) {
    const [headRow, ...rows] = table.querySelectorAll("tr");
    const [corner] = headRow ? cellsOf(headRow) : [];
    if (corner?.tagName !== "TH" || corner.text.trim()) continue;
    // One odd cell rules the table out: phones hide this whole column, so it may only hold pictures.
    if (!rows.every((row) => cellsOf(row)[0] && isPictureOrEmpty(cellsOf(row)[0]))) continue;
    for (const row of rows) {
      const [picture, name] = cellsOf(row);
      const url = name?.querySelector("a")?.getAttribute("href");
      const scene = banners[url]?.scene;
      if (!scene) continue;
      // The link beside it has the same target and the words, so this one is for the mouse only.
      picture.set_content(`<a class="rg-thumb" href="${escapeHtml(url)}" tabindex="-1" aria-hidden="true">${rgScene(scene)}</a>`);
      changed = true;
    }
    changed = orderSections(rows, Object.keys(banners)) || changed;
  }
  return changed ? root.toString() : html;
}

function userEleventySetup(eleventyConfig) {
  // The eleventyConfig parameter stands for the the config instantiated in /.eleventy.js.

  // Collections are built before any page renders, so the transform below has every title in time.
  const bookTitles = new Map();
  eleventyConfig.addCollection("rgBookTitles", (api) => {
    bookTitles.clear();
    reported.clear();   // each rebuild in watch mode reports afresh
    for (const { url, data } of api.getAll()) {
      if (url && url.includes("/books/") && typeof data.title === "string") bookTitles.set(url, data.title);
    }
    return [];
  });
  eleventyConfig.addFilter("rgDescription", rgDescription);
  eleventyConfig.addFilter("rgPublished", rgPublished);
  eleventyConfig.addFilter("rgFeatured", rgFeatured);
  eleventyConfig.addFilter("rgScene", rgScene);
  eleventyConfig.addTransform("rg-toc-labels", function (str) {
    const out = this.page && this.page.outputPath;
    if (!out || !out.endsWith(".html")) return str;
    if (str.includes('<nav class="toc">')) return tocLabels(str);
    if (/class=["']?toc\b/.test(str)) {
      console.warn(`[rg-toc-labels] TOC markup changed, labels not cleaned: ${this.page.url}`);
    }
    return str;
  });

  eleventyConfig.addTransform("rg-unresolved-links", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    return unresolvedLinksToText(content);
  });

  // After rg-unresolved-links, so an author without a page is already plain text.
  eleventyConfig.addTransform("rg-book-grids", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    return bookTablesToGrids(content, bookTitles);
  });

  eleventyConfig.addTransform("rg-section-thumbs", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    return sectionThumbs(content);
  });

  // feed.xml is not .html, and Nunjucks escapes the note HTML inside it, so the transform above never
  // sees its links. The stock "link" filter is what writes the unresolved anchors, so wrap it: on
  // non-HTML output (the feed) convert them right after the filter runs. HTML pages are left to the
  // transform, so their output is unchanged. This runs after .eleventy.js registers the stock filter.
  const stockLink = eleventyConfig.getFilter("link");
  if (stockLink) {
    eleventyConfig.addFilter("link", function (str) {
      const out = stockLink.call(this, str);
      if ((this?.page?.outputPath || "").endsWith(".html")) return out;
      return unresolvedLinksToText(out);
    });
  }
}

module.exports = { userMarkdownSetup, userEleventySetup, tocLabels, rgDescription, shorten, decode, tidyDataview, unresolvedLinksToText, rgPublished, rgFeatured, bookTablesToGrids, rgScene, sectionThumbs };
