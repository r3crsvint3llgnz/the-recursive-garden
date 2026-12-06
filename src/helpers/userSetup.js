// Plugin "filesToAdd": Digital Garden template updates never overwrite this file.

// When a DataviewJS query fails at publish time, the Digital Garden plugin writes the error into the
// note as a raw <pre class="dataview dataview-error"> block. Inside a callout the blockquote closes
// partway through that block, the tags end up unbalanced, and the site's HTML transforms
// (node-html-parser) drop the page's <main> element, so the whole note renders outside the layout.
// Strip those blocks from the source before rendering; the fix for the query itself is in the vault.
const DATAVIEW_ERROR = /<pre class="dataview dataview-error">[\s\S]*?<\/pre>/g;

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

// Repeat until nothing changes: one pass can rebuild a tag from nested input ("<scr<em>ipt>").
function stripTags(html) {
  let s = String(html);
  let prev;
  do {
    prev = s;
    s = s
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/?(?:em|strong|b|i|a|span|code|mark|sup|sub)\b[^>]*>/gi, "")
      .replace(/<[^>]*>/g, " ");
  } while (s !== prev);
  return s.replace(/[<>]/g, " "); // and no unclosed "<iframe" left over either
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
  /^[a-z]/,                                     // a fragment cut loose from a broken table
  /^(Revision|Indexed in|Used in|Molecule|Atoms?|Status|Tags):/i, // note housekeeping
  /Home\s*·|^Progress:/,                        // the note nav row, the reading bar
  /Not yet written|Add your 1–2 sentence|1–2 sentences in your words|One line per thought|Core idea in one line/i,
  /What problems did they tackle|Who\/what influenced them|throughline across periods|Typical forms \(novel|How this touches RDD\/PKM|Where it plugs in: link/i, // author + source templates
];
const isJunk = (t) => JUNK.some((re) => re.test(t));

const tidy = (t) =>
  t.replace(/https?:\/\/\S*[^\s.,;:!?)]/g, "")                // URLs read badly in a snippet and get cut mid-token
    .replace(/\s+([.,;:])/g, "$1").replace(/([.,;:])(?:[.,;:])+/g, "$1")
    .replace(/\s+/g, " ").trim()
    .replace(/\s*External link:$/, "");            // label left behind once its URL is gone

function shorten(text, max = 160) {
  const chars = Array.from(text);                // whole code points, never half an emoji
  if (chars.length <= max) return text;
  let cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  if (space > 0) cut = cut.slice(0, space);
  return cut.replace(/[\s,;:.–—-]+$/, "") + "…";
}

const names = (v) =>
  (Array.isArray(v) ? v : v ? [v] : [])
    .map((a) => textOf(String(a)))
    .filter(Boolean);

function rgDescription(content, data = {}) {
  const { banner, description, title, author, authors, tags, type } = data || {};
  if (banner && banner.description) return shorten(tidy(banner.description));

  const tagList = (Array.isArray(tags) ? tags : [tags]).map((t) => String(t || "").replace(/^#/, ""));
  if (String(type || "").toLowerCase() === "book" || tagList.includes("booknotes")) {
    const who = names(authors).length ? names(authors) : names(author);
    const by = who.length > 1 ? `${who.slice(0, -1).join(", ")} and ${who.at(-1)}` : who[0];
    return title ? shorten(`Reading notes on ${textOf(String(title))}${by ? ` by ${by}` : ""}.`) : "";
  }

  if (typeof description === "string") {
    const own = tidy(textOf(description));
    if (own.length >= 40 && !isJunk(own)) return shorten(own);
  }

  const body = String(content || "").replace(/(<p[^>]*>)\s*\[![\w-]+\][+-]?[^\n<]*/g, "$1");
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

function userMarkdownSetup(md) {
  // The md parameter stands for the markdown-it instance used throughout the site generator.
  md.core.ruler.before("block", "rg-strip-dataview-errors", (state) => {
    state.src = state.src.replace(DATAVIEW_ERROR, "");
  });
}

function userEleventySetup(eleventyConfig) {
  // The eleventyConfig parameter stands for the the config instantiated in /.eleventy.js.
  eleventyConfig.addFilter("rgDescription", rgDescription);
  eleventyConfig.addTransform("rg-toc-labels", function (str) {
    const out = this.page && this.page.outputPath;
    if (!out || !out.endsWith(".html")) return str;
    if (str.includes('<nav class="toc">')) return tocLabels(str);
    if (/class=["']?toc\b/.test(str)) {
      console.warn(`[rg-toc-labels] TOC markup changed, labels not cleaned: ${this.page.url}`);
    }
    return str;
  });
}

module.exports = { userMarkdownSetup, userEleventySetup, tocLabels, rgDescription, shorten, decode };
